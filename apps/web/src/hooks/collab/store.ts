/**
 * 协同连接的外部状态容器（票 m2-frontend-18）。
 *
 * 连接与桥的生命周期属于「外部系统」，不进 React 的 state/ref：`useSyncExternalStore` 读快照，
 * 快照只在连接状态、丢弃计数或心跳变化时更新。effect 只负责 start/stop；
 * StrictMode 的卸载/重挂会停掉旧运行时、再建一套新的桥与 socket。
 */
import {
  CollabBridge,
  type BridgeEffect,
  type BridgeStatus,
  type ClientFrame,
} from "@onp/collab-client";

import {
  CollabSocket,
  type CollabSocketLike,
  type CollabSocketStatus,
  type SocketBackoff,
} from "@/hooks/collab/socket";
import { refreshAccessToken } from "@/lib/api";
import { getAccessToken } from "@/lib/session";

export interface CollabConnectionOptions {
  /** 测试注入 WebSocket 替身；缺省用浏览器的 `new WebSocket`。 */
  createSocket?: (url: string) => CollabSocketLike;
  /** 测试用；缺省取 `window.location.origin`。 */
  origin?: string;
  /** 测试用：缩短退避，避免用例等秒级定时器。 */
  backoff?: Partial<SocketBackoff>;
}

export interface CollabConnectionSnapshot {
  status: CollabSocketStatus;
  /** 收到 hello 之后才算就绪：只有此时 op 才会被服务端处理。 */
  ready: boolean;
  /** hello 声明的服务端心跳间隔；只做展示，前端不按它主动探活。 */
  heartbeatSeconds: number | null;
  /** 4403 关闭原因（perm.revoked / table.deleted / tenant.suspended）；null 表示没有。 */
  forbiddenReason: string | null;
  /** 桥的同步状态：catching-up / gap 时写入退回 REST，界面标「同步中」。 */
  sync: BridgeStatus | "idle";
  reconnectAttempt: number;
  droppedInbound: number;
  droppedOutbound: number;
  /** 已排队、还没发出去的帧数（未就绪或断线期间）。 */
  buffered: number;
  lastFrameAt: number | null;
}

export const IDLE_COLLAB_SNAPSHOT: CollabConnectionSnapshot = {
  status: "idle",
  ready: false,
  heartbeatSeconds: null,
  forbiddenReason: null,
  sync: "idle",
  reconnectAttempt: 0,
  droppedInbound: 0,
  droppedOutbound: 0,
  buffered: 0,
  lastFrameAt: null,
};

interface Runtime {
  bridge: CollabBridge;
  socket: CollabSocket;
}

function defaultCreateSocket(url: string): CollabSocketLike {
  return new WebSocket(url) as unknown as CollabSocketLike;
}

export class CollabConnectionStore {
  readonly tableId: string;
  private readonly options: CollabConnectionOptions;
  private runtime: Runtime | null = null;
  private runtimeUnsubscribe: (() => void) | null = null;
  private heartbeatSeconds: number | null = null;
  private forbiddenReason: string | null = null;
  private sync: BridgeStatus | "idle" = "idle";
  private snapshot: CollabConnectionSnapshot = IDLE_COLLAB_SNAPSHOT;
  private readonly listeners = new Set<() => void>();

  constructor(tableId: string, options: CollabConnectionOptions) {
    this.tableId = tableId;
    this.options = options;
  }

  /** 当前桥；(`start` 之前或 `stop` 之后为 null）。 */
  get bridge(): CollabBridge | null {
    return this.runtime?.bridge ?? null;
  }

  start(): void {
    if (this.runtime !== null) return;
    let socket: CollabSocket | null = null;
    const bridge = new CollabBridge({
      transport: {
        send: (frame: ClientFrame) => {
          socket?.send(frame);
        },
      },
    });
    const unsubscribeBridge = bridge.on((effect) => {
      // hello 之前的业务帧会被服务端忽略：收到 hello 才放行排队帧。
      if (effect.kind === "status" && effect.status === "ready") socket?.notifyReady();
      if (effect.kind === "status") {
        this.sync = effect.status;
        this.publish();
      }
      if (effect.kind === "hello") {
        this.heartbeatSeconds = effect.heartbeatSeconds;
        // 重连时先补齐再放行新写入：resume 帧排在 socket 的待发队列前面。
        if (effect.resumeFrom !== null) bridge.resume(effect.resumeFrom);
        // 有缺口时桥停在 catching-up，socket 仍需放行 resume 并发送缓冲帧。
        socket?.notifyReady();
        this.publish();
      }
    });
    socket = new CollabSocket({
      tableId: this.tableId,
      getToken: getAccessToken,
      createSocket: this.options.createSocket ?? defaultCreateSocket,
      onFrame: (raw) => {
        bridge.receive(raw);
      },
      onStatus: () => this.publish(),
      onForbidden: (reason) => {
        this.forbiddenReason = reason;
        this.publish();
      },
      refreshToken: refreshAccessToken,
      ...(this.options.origin === undefined ? {} : { origin: this.options.origin }),
      ...(this.options.backoff === undefined ? {} : { backoff: this.options.backoff }),
    });
    this.runtime = { bridge, socket };
    this.runtimeUnsubscribe = unsubscribeBridge;
    this.heartbeatSeconds = null;
    this.forbiddenReason = null;
    this.sync = "idle";
    socket.start();
    this.publish();
  }

  /** 停止连接并释放桥；再次 `start` 会建一套新的运行时（StrictMode 的卸载/重挂走这里）。 */
  stop(): void {
    const runtime = this.runtime;
    this.runtime = null;
    this.runtimeUnsubscribe?.();
    this.runtimeUnsubscribe = null;
    runtime?.socket.stop();
    runtime?.bridge.dispose();
    this.heartbeatSeconds = null;
    this.forbiddenReason = null;
    this.sync = "idle";
    this.publish();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): CollabConnectionSnapshot => this.snapshot;

  /** 订阅桥翻译出的影响；桥尚未建立时返回空退订（调用方在 effect 里订阅，start 已先跑）。 */
  subscribeEffects = (listener: (effect: BridgeEffect) => void): (() => void) =>
    this.runtime?.bridge.on(listener) ?? (() => {});

  resume = (): void => {
    this.runtime?.bridge.resume();
  };

  private publish(): void {
    const runtime = this.runtime;
    const socket = runtime?.socket;
    const next: CollabConnectionSnapshot =
      socket === undefined
        ? IDLE_COLLAB_SNAPSHOT
        : {
            status: socket.status,
            ready: socket.status === "ready",
            heartbeatSeconds: this.heartbeatSeconds,
            forbiddenReason: this.forbiddenReason,
            sync: this.sync,
            reconnectAttempt: socket.snapshot().reconnectAttempt,
            droppedInbound: socket.snapshot().droppedInbound,
            droppedOutbound: socket.snapshot().droppedOutbound,
            buffered: socket.snapshot().buffered,
            lastFrameAt: socket.snapshot().lastFrameAt,
          };
    if (sameSnapshot(this.snapshot, next)) return;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
}

function sameSnapshot(left: CollabConnectionSnapshot, right: CollabConnectionSnapshot): boolean {
  return (
    left.status === right.status &&
    left.ready === right.ready &&
    left.heartbeatSeconds === right.heartbeatSeconds &&
    left.forbiddenReason === right.forbiddenReason &&
    left.sync === right.sync &&
    left.reconnectAttempt === right.reconnectAttempt &&
    left.droppedInbound === right.droppedInbound &&
    left.droppedOutbound === right.droppedOutbound &&
    left.buffered === right.buffered &&
    left.lastFrameAt === right.lastFrameAt
  );
}
