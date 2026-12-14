/**
 * `/v1/collab` 的 WebSocket 适配层（票 m2-frontend-18 / 评审候选 5）。
 *
 * 它负责「连接怎么活」与「帧怎么排队」：建连、hello 之前的排队、断线后的指数退避、握手反复失败时的令牌刷新、
 * 出站队列与协议限额（单帧字节、帧率、队列深度），以及把关闭码翻译成可展示的状态。
 * 帧的含义、序号与补齐归 `@onp/collab-client` 的 CollabSession；React 状态归 `useCollabConnection`。
 * 浏览器 WebSocket 只允许出现在数据访问层（约定第 1 条）。
 */
import { encodeClientFrame, type ClientFrame, type SendResult } from "@onp/collab-client";

export type CollabSocketStatus =
  | "idle"
  | "connecting"
  | "open"
  | "ready"
  | "reconnecting"
  | "offline"
  | "forbidden";

/** 只声明用得到的那部分 WebSocket：测试用内存替身，浏览器里由 `new WebSocket` 满足。 */
export interface CollabSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
}

export interface CollabSocketSnapshot {
  status: CollabSocketStatus;
  /** 已失败并等待重连的次数；收到 hello 后归零。 */
  reconnectAttempt: number;
  droppedInbound: number;
  droppedOutbound: number;
  /** 已排队、还没发出去的帧数（未就绪、限额未放行或断线期间）。 */
  buffered: number;
  /** 最近一次收到服务端帧的本地时间；没有收到过时为 null。 */
  lastFrameAt: number | null;
}

export interface SocketBackoff {
  initialMs: number;
  maxMs: number;
  /** 抖动比例：实际等待 = 基准 × (1 ± jitter × random)。 */
  jitter: number;
  random: () => number;
}

/** 协议限额取 ONP-backend 的 docs/api/collab-protocol.md「背压与限额」的默认值。 */
export interface SocketLimits {
  /** 单条消息上限，对应 collab.message_bytes。 */
  maxFrameBytes: number;
  /** 每连接出站帧率，对应 collab.inbound_per_second（服务端视角的入站）。 */
  perSecond: number;
  /** 令牌桶突发上限，协议为速率的 2 倍。 */
  burst: number;
  /** 待发队列上限，对应 collab.queue_messages。 */
  maxQueued: number;
}

const DEFAULT_LIMITS: SocketLimits = {
  maxFrameBytes: 65536,
  perSecond: 50,
  burst: 100,
  maxQueued: 256,
};

const encoder = new TextEncoder();

export interface CollabSocketOptions {
  tableId: string;
  getToken: () => string | null;
  createSocket: (url: string) => CollabSocketLike;
  /** 每收到一条文本帧调用一次；抛错按「丢弃一条入站帧」计数，连接保持。 */
  onFrame: (raw: string) => void;
  onStatus?: (snapshot: CollabSocketSnapshot) => void;
  /** 权限撤销 / 表删除 / 租户挂起（4403）：不再重连，界面据此降级。 */
  onForbidden?: (reason: string) => void;
  /** 握手反复失败时显式续一次令牌；返回 false 按会话结束处理。 */
  refreshToken?: () => Promise<boolean>;
  backoff?: Partial<SocketBackoff>;
  /** 出站队列与协议限额；缺省取 DEFAULT_LIMITS。 */
  limits?: Partial<SocketLimits>;
  /** 连上后等 hello 的上限；超时按连接失败重连，避免停在「open 但不可用」。 */
  helloTimeoutMs?: number;
  /** 测试用；缺省取 `window.location.origin`。 */
  origin?: string;
}

const DEFAULT_BACKOFF: SocketBackoff = {
  initialMs: 1_000,
  maxMs: 30_000,
  jitter: 0.2,
  random: Math.random,
};

/** 只有业务帧值得在未就绪时排队：presence / cursor 是瞬时状态，断线期间补发没有意义。 */
function isQueueable(type: ClientFrame["type"]): boolean {
  return type !== "presence" && type !== "cursor";
}

export function collabSocketUrl(tableId: string, token: string, origin: string): string {
  const secure = origin.startsWith("https:") || origin.startsWith("wss:");
  const host = origin.replace(/^(?:https?|wss?):\/\//, "");
  // 浏览器无法给 WebSocket 握手加自定义头，令牌只能进查询串；协议约定访问日志不记录查询串。
  const query =
    "?table_id=" + encodeURIComponent(tableId) + "&access_token=" + encodeURIComponent(token);
  return (secure ? "wss://" : "ws://") + host + "/v1/collab" + query;
}

export class CollabSocket {
  private readonly options: CollabSocketOptions;
  private readonly backoff: SocketBackoff;
  private readonly limits: SocketLimits;
  private readonly helloTimeoutMs: number;
  private readonly origin: string;
  private socket: CollabSocketLike | null = null;
  private statusValue: CollabSocketStatus = "idle";
  private attempt = 0;
  /** 已编码、等待发送或限额放行的帧（FIFO）。 */
  private queue: string[] = [];
  private tokens: number;
  private refillTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private helloTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;
  /** 本次断线周期里是否成功打开过（判断握手失败还是连接中途断开）。 */
  private opened = false;
  private refreshTried = false;
  private droppedInboundValue = 0;
  private droppedOutboundValue = 0;
  private lastFrameAtValue: number | null = null;

  constructor(options: CollabSocketOptions) {
    this.options = options;
    this.backoff = { ...DEFAULT_BACKOFF, ...options.backoff };
    this.limits = { ...DEFAULT_LIMITS, ...options.limits };
    this.tokens = this.limits.burst;
    this.helloTimeoutMs = options.helloTimeoutMs ?? 10_000;
    this.origin = options.origin ?? globalThis.location?.origin ?? "http://localhost";
  }

  get status(): CollabSocketStatus {
    return this.statusValue;
  }

  snapshot(): CollabSocketSnapshot {
    return {
      status: this.statusValue,
      reconnectAttempt: this.attempt,
      droppedInbound: this.droppedInboundValue,
      droppedOutbound: this.droppedOutboundValue,
      buffered: this.queue.length,
      lastFrameAt: this.lastFrameAtValue,
    };
  }

  /** 开始连接；重复调用是空操作。 */
  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.attempt = 0;
    this.connect();
  }

  /** 主动断开：不再重连（卸载、切表、会话结束），队列一起丢弃。 */
  stop(): void {
    this.stopped = true;
    this.clearTimer(this.reconnectTimer);
    this.reconnectTimer = null;
    this.clearTimer(this.helloTimer);
    this.helloTimer = null;
    this.clearTimer(this.refillTimer);
    this.refillTimer = null;
    const socket = this.socket;
    this.socket = null;
    if (socket !== null && socket.readyState < 2) socket.close(1000, "client closed");
    this.queue = [];
    this.tokens = this.limits.burst;
    this.setStatus("idle");
  }

  /** 收到 hello 之后调用：此刻服务端才开始处理业务帧。 */
  notifyReady(): void {
    if (this.stopped) return;
    this.clearTimer(this.helloTimer);
    this.helloTimer = null;
    this.attempt = 0;
    this.refreshTried = false;
    this.opened = false;
    this.setStatus("ready");
    this.drain();
  }

  /**
   * 发送一帧：连接层回答「收下了 / 排队了 / 拒绝」。
   * 拒绝是确定的（队列满、超过单帧字节、连接已停止或已被 4403 关闭），调用方据此退回 REST，
   * 不需要等 8 秒确认超时才知道没发出去。
   */
  send(frame: ClientFrame): SendResult {
    if (this.stopped || this.statusValue === "forbidden") {
      return { ok: false, reason: "not-ready" };
    }
    let raw: string;
    try {
      raw = encodeClientFrame(frame);
    } catch {
      this.dropOutbound();
      return { ok: false, reason: "invalid-frame" };
    }
    const bytes = encoder.encode(raw).length;
    if (bytes > this.limits.maxFrameBytes) {
      this.dropOutbound();
      return {
        ok: false,
        reason: "frame-too-large",
        bytes,
        maxBytes: this.limits.maxFrameBytes,
      };
    }
    if (!isQueueable(frame.type) && this.statusValue !== "ready") {
      this.dropOutbound();
      return { ok: true };
    }
    if (this.queue.length >= this.limits.maxQueued) {
      this.dropOutbound();
      return {
        ok: false,
        reason: "queue-overflow",
        depth: this.queue.length,
        maxQueue: this.limits.maxQueued,
      };
    }
    this.queue.push(raw);
    this.drain();
    this.publish();
    return { ok: true };
  }

  private connect(): void {
    if (this.stopped) return;
    const token = this.options.getToken();
    if (token === null || token === "") {
      // 刷新页面后 access 令牌还没回到内存（docs/adr/0004：access 只驻内存、refresh 进
      // sessionStorage）。先拿 refresh 换一次再连：REST 层自己续期成功也不会回来叫这个 socket，
      // 不在这里补一次，界面就会一直停在「非实时」。
      this.refreshThenConnect();
      return;
    }
    this.setStatus(this.attempt === 0 && !this.opened ? "connecting" : "reconnecting");
    let socket: CollabSocketLike;
    try {
      socket = this.options.createSocket(collabSocketUrl(this.options.tableId, token, this.origin));
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    this.opened = false;
    socket.onopen = () => {
      if (this.socket !== socket || this.stopped) return;
      this.opened = true;
      this.setStatus("open");
      this.helloTimer = setTimeout(() => {
        this.helloTimer = null;
        if (this.socket !== socket || this.statusValue === "ready") return;
        // 连上了却等不到 hello：按连接失败处理，重连而不是把界面吊在「连接中」。
        this.closeSocket(socket, 4000, "hello timeout");
      }, this.helloTimeoutMs);
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket || this.stopped) return;
      const data: unknown = event.data;
      if (typeof data !== "string") {
        this.droppedInboundValue += 1;
        this.publish();
        return;
      }
      this.lastFrameAtValue = Date.now();
      try {
        this.options.onFrame(data);
      } catch {
        // 一帧坏了不代表连接坏了：丢弃这一帧并计数，下一帧继续。
        this.droppedInboundValue += 1;
      }
      this.publish();
    };
    socket.onerror = () => {
      // 浏览器不给握手失败的详情，统一交给 close 处理。
    };
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.clearTimer(this.helloTimer);
      this.helloTimer = null;
      if (this.stopped) {
        this.setStatus("idle");
        return;
      }
      if (event.code === 4403) {
        // 权限撤销 / 表删除 / 租户挂起：重连只会被再次拒绝，交给调用方降级。
        this.queue = [];
        this.setStatus("forbidden");
        this.options.onForbidden?.(event.reason || "collab.forbidden");
        return;
      }
      this.setStatus("reconnecting");
      this.scheduleReconnect();
    };
  }

  /**
   * 缺 access 令牌时的补救：先续一次再连。
   * 与 401 的静默续期共用同一次在飞请求（lib/api 的单飞），不会并发轮换 refresh 令牌；
   * 续不上（未登录或 refresh 失效）就停在 offline，等调用方重新 start。
   */
  private refreshThenConnect(): void {
    const refresh = this.options.refreshToken;
    if (refresh === undefined || this.refreshTried) {
      this.setStatus("offline");
      return;
    }
    this.refreshTried = true;
    this.setStatus("connecting");
    void refresh()
      .then((refreshed) => {
        if (this.stopped) return;
        if (!refreshed) {
          this.setStatus("offline");
          return;
        }
        this.connect();
      })
      .catch(() => {
        if (!this.stopped) this.setStatus("offline");
      });
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer !== null) return;
    this.attempt += 1;
    // 握手失败在浏览器里只有 1006：连续两次连不上就当成令牌可能过期，显式续一次。
    const shouldRefresh =
      !this.opened &&
      this.attempt >= 2 &&
      !this.refreshTried &&
      this.options.refreshToken !== undefined;
    const delay = shouldRefresh ? 0 : this.delayFor(this.attempt);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.stopped) return;
      if (!shouldRefresh) {
        this.connect();
        return;
      }
      this.refreshTried = true;
      const refresh = this.options.refreshToken;
      if (refresh === undefined) {
        this.connect();
        return;
      }
      void refresh().then((refreshed) => {
        if (this.stopped) return;
        if (!refreshed) {
          // 刷新失败可能只是网络断了：不在这里登出（REST 的 401 才是会话结束的出口），
          // 标记离线并继续退避，恢复后旧令牌仍可能有效。
          this.setStatus("offline");
          this.scheduleReconnect();
          return;
        }
        this.connect();
      });
    }, delay);
  }

  private delayFor(attempt: number): number {
    const base = Math.min(
      this.backoff.maxMs,
      this.backoff.initialMs * Math.pow(2, Math.max(0, attempt - 1)),
    );
    const factor = 1 + (this.backoff.random() * 2 - 1) * this.backoff.jitter;
    return Math.round(base * factor);
  }

  /** 队列的唯一出口：就绪且令牌足够才发；发不出去就留在队列里等下一次窗口。 */
  private drain(): void {
    const socket = this.socket;
    if (socket === null || this.statusValue !== "ready") return;
    while (this.queue.length > 0 && this.tokens >= 1) {
      const raw = this.queue[0];
      if (raw === undefined) return;
      try {
        socket.send(raw);
      } catch {
        // 发送失败按未就绪处理：帧留在队列里，重连后补发。
        return;
      }
      this.queue.shift();
      this.tokens -= 1;
    }
    if (this.queue.length > 0 && this.refillTimer === null) {
      this.refillTimer = setTimeout(() => {
        this.refillTimer = null;
        // 按协议的每连接帧率补充，不一次回满：积压时也不会在一个窗口里把服务端打穿。
        this.tokens = Math.min(this.limits.burst, this.tokens + this.limits.perSecond);
        this.drain();
      }, 1_000);
    }
  }

  private closeSocket(socket: CollabSocketLike, code: number, reason: string): void {
    if (socket.readyState < 2) socket.close(code, reason);
  }

  private dropOutbound(): void {
    this.droppedOutboundValue += 1;
    this.publish();
  }

  private setStatus(status: CollabSocketStatus): void {
    if (this.statusValue === status) {
      this.publish();
      return;
    }
    this.statusValue = status;
    this.publish();
  }

  private publish(): void {
    this.options.onStatus?.(this.snapshot());
  }

  private clearTimer(timer: ReturnType<typeof setTimeout> | null): void {
    if (timer !== null) clearTimeout(timer);
  }
}
