import { CellTextDoc } from "./doc";
import type {
  ClientFrame,
  ConflictFrame,
  ErrorFrame,
  MergeReport,
  OpFrame,
  PresenceServerFrame,
  RecordOpFrame,
  ServerFrame,
  SnapshotFrame,
  TextSnapshotFrame,
  TextUpdateFrame,
  ViewDeletedFrame,
  ViewOpFrame,
} from "./frames";
import { newOpId } from "./ids";
import { encodeClientFrame, parseServerFrame } from "./protocol";
import { CollabSession, type SessionEvent } from "./session";

/**
 * 协同桥：接缝在「编辑意图 → 待确认操作」与「服务端帧 → 本地影响」两侧，
 * 不在帧上（architecture spec「桥的接口」）。它不碰 React、不建连接、不做重连。
 *
 * 与 provider 的分工：provider 是「收帧、发帧」的转发器，桥是调用方直接消费的角色。
 * 桥自己驱动会话状态机与出站队列，所以删掉 provider 的转发层不影响桥的调用方。
 */

/** 会话状态：连接、补齐、就绪、空洞、冲突、错误各有状态（spec 的「会话状态显式化」）。 */
export type BridgeStatus = "connecting" | "catching-up" | "ready" | "gap" | "conflict" | "error";

/** 一次单元格提交意图。baseVersion 是编辑开始时看到的版本，协议乐观锁的基线。 */
export interface EditingIntent {
  recordId: string;
  fieldId: string;
  /** 后端接受的原始 JSON 值（文本、数字、布尔、多选数组）。 */
  value: unknown;
  baseVersion: number;
  /** 长文本单元格的 Yjs 增量（base64）；带它时服务端走字符级 CRDT 合并。 */
  textUpdate?: string;
}

/** 待确认操作：已写出、服务端尚未确认的那一条意图。 */
export interface PendingOperation {
  readonly opId: string;
  readonly recordId: string;
  readonly fieldId: string;
  readonly value: unknown;
  readonly baseVersion: number;
}

/** 提交被桥拒绝的原因；两种都同时产生一条 limit 事件，不静默丢弃。 */
export type SubmitFailure = "frame-too-large" | "queue-overflow";

export type SubmitResult =
  | { readonly accepted: true; readonly pending: PendingOperation }
  | { readonly accepted: false; readonly reason: SubmitFailure };

/**
 * 服务端帧翻译出的本地影响。渲染层只处理「这一格变成了什么」，不处理协议（spec US2）。
 * 状态变化也是影响：它不是隐式副作用。
 */
export type BridgeEffect =
  | {
      kind: "hello";
      seq: number;
      heartbeatSeconds: number;
      sessionId: string;
      /** 重连时本地最后收到的序号；首次建连或没有缺口时为 null。 */
      resumeFrom: number | null;
    }
  | { kind: "status"; status: BridgeStatus }
  | { kind: "acknowledged"; opId: string }
  | {
      kind: "cell";
      recordId: string;
      fieldId: string;
      value: unknown;
      version: number;
      actorId: string;
      opId?: string;
      /** 本次写入覆盖了他人同时提交的值（LWW 的后写胜）。 */
      overwritten?: boolean;
      previousValue?: unknown;
      /** 文本合并的瞬时结果：降级时带原因，渲染层据此提示。 */
      mergeReport?: MergeReport;
    }
  | { kind: "text"; recordId: string; fieldId: string; value: string; replaced: boolean }
  | { kind: "record-deleted"; recordId: string; version: number; actorId: string }
  | { kind: "record-restored"; recordId: string; version: number; actorId: string }
  | {
      kind: "snapshot";
      seq: number;
      chunk: number;
      totalChunks: number;
      records: Record<string, unknown>[];
      done: boolean;
    }
  | { kind: "snapshot-required"; since: number; oldestSeq: number }
  | { kind: "gap"; from: number }
  | {
      kind: "conflict";
      recordId: string;
      fieldId: string;
      reason: ConflictFrame["reason"];
      currentVersion: number;
      currentValue: unknown;
    }
  | { kind: "error"; code: string; message: string; opId?: string }
  | { kind: "view"; viewId: string; version: number; config: Record<string, unknown> | null }
  /** 版本回退：配置被丢弃，调用方据此拉一次视图快照对齐（协议文档「补齐语义：快照一致」）。 */
  | { kind: "view-stale"; viewId: string; version: number; localVersion: number }
  | { kind: "presence"; users: { userId: string; state: "active" | "away" }[]; at: string }
  | { kind: "cursor"; userId: string; recordId: string; fieldId: string; offset: number }
  | { kind: "limit"; limit: "frame-bytes"; bytes: number; maxBytes: number }
  | { kind: "limit"; limit: "rate"; deferred: number }
  | { kind: "limit"; limit: "queue"; depth: number; maxQueue: number };

/** 桥对外暴露的只读状态；渲染层与测试都从这里读，不反射内部字段。 */
export interface BridgeState {
  readonly status: BridgeStatus;
  readonly lastSeq: number | null;
  readonly pending: readonly PendingOperation[];
}

/** 协议限额取 ONP-backend 的 docs/api/collab-protocol.md「背压与限额」的默认值。 */
export interface BridgeLimits {
  /** 单条消息上限，对应 collab.message_bytes。 */
  maxFrameBytes: number;
  /** 每连接出站帧率，对应 collab.inbound_per_second（服务端视角的入站）。 */
  perSecond: number;
  /** 令牌桶突发上限，协议为速率的 2 倍。 */
  burst: number;
  /** 待发队列上限，对应 collab.queue_messages。 */
  queueMessages: number;
}

export const PROTOCOL_LIMITS: BridgeLimits = {
  maxFrameBytes: 65536,
  perSecond: 50,
  burst: 100,
  queueMessages: 256,
};

export interface CollabBridgeOptions {
  /** 传输由调用方注入：浏览器写 WebSocket.send，测试写内存对端；桥不建连接。 */
  transport: { send(frame: ClientFrame): void };
  limits?: Partial<BridgeLimits>;
  /** 幂等键的生成器；测试用它固定 op_id。 */
  newOpId?: () => string;
}

export interface ViewState {
  readonly version: number;
  /** 被删除的视图是 null；配置永远是整份，不是增量。 */
  readonly config: Record<string, unknown> | null;
}

const encoder = new TextEncoder();

/** 帧按 UTF-8 字节计长，与协议的消息字节限额同一口径。 */
function byteLength(text: string): number {
  return encoder.encode(text).length;
}

export class CollabBridge {
  readonly session: CollabSession;
  private readonly transport: { send(frame: ClientFrame): void };
  private readonly limits: BridgeLimits;
  private readonly makeOpId: () => string;
  private readonly listeners = new Set<(effect: BridgeEffect) => void>();
  private readonly pendingOps = new Map<string, PendingOperation>();
  private readonly docs = new Map<string, CellTextDoc>();
  private readonly viewVersions = new Map<string, number>();
  private readonly viewConfigs = new Map<string, Record<string, unknown> | null>();
  private outbox: ClientFrame[] = [];
  private tokens: number;
  private refillTimer: ReturnType<typeof setTimeout> | null = null;
  private statusValue: BridgeStatus = "connecting";
  private collecting: BridgeEffect[] | null = null;
  private resumeFromValue: number | null = null;

  constructor(options: CollabBridgeOptions) {
    this.transport = options.transport;
    this.limits = { ...PROTOCOL_LIMITS, ...options.limits };
    this.tokens = this.limits.burst;
    this.makeOpId = options.newOpId ?? newOpId;
    this.session = new CollabSession({ send: (frame) => this.pushFrame(frame) });
    this.session.on((event) => this.translate(event));
  }

  get state(): BridgeState {
    return {
      status: this.statusValue,
      lastSeq: this.session.lastSeq,
      pending: [...this.pendingOps.values()],
    };
  }

  get status(): BridgeStatus {
    return this.statusValue;
  }

  /** 待确认操作，按提交顺序。 */
  get pending(): readonly PendingOperation[] {
    return [...this.pendingOps.values()];
  }

  on(listener: (effect: BridgeEffect) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * 提交一个编辑意图，返回待确认操作。
   * 超限（单帧过大、待发队列已满）时拒绝并留下 limit 事件，不悄悄截断也不悄悄丢帧。
   */
  submit(intent: EditingIntent): SubmitResult {
    const opId = this.makeOpId();
    const frame: OpFrame = {
      type: "op",
      id: opId,
      record_id: intent.recordId,
      field_id: intent.fieldId,
      base_version: intent.baseVersion,
      value: intent.value,
    };
    // 降级路径：同时带 value 时，服务端在 Yjs 文档不可用时仍能段落级合并（协议文档「降级」）。
    if (intent.textUpdate !== undefined) frame.text_update = intent.textUpdate;

    const bytes = byteLength(encodeClientFrame(frame));
    if (bytes > this.limits.maxFrameBytes) {
      this.emit({
        kind: "limit",
        limit: "frame-bytes",
        bytes,
        maxBytes: this.limits.maxFrameBytes,
      });
      return { accepted: false, reason: "frame-too-large" };
    }
    if (this.outbox.length >= this.limits.queueMessages) {
      this.emit({
        kind: "limit",
        limit: "queue",
        depth: this.outbox.length,
        maxQueue: this.limits.queueMessages,
      });
      return { accepted: false, reason: "queue-overflow" };
    }

    const pending: PendingOperation = {
      opId,
      recordId: intent.recordId,
      fieldId: intent.fieldId,
      value: intent.value,
      baseVersion: intent.baseVersion,
    };
    this.pendingOps.set(opId, pending);
    this.session.sendOp({
      id: opId,
      record_id: intent.recordId,
      field_id: intent.fieldId,
      base_version: intent.baseVersion,
      ...(intent.textUpdate === undefined
        ? { value: intent.value }
        : { value: intent.value, text_update: intent.textUpdate }),
    });
    return { accepted: true, pending };
  }

  /** 断线补齐：从最后收到的序号继续；协议要求窗口内增量、窗口外快照。 */
  resume(since?: number): void {
    this.setStatus("catching-up");
    this.session.resume(since);
  }

  /** 光标与在线状态是瞬时帧：不排队确认，未就绪时由传输层直接丢弃。 */
  sendCursor(recordId: string, fieldId: string, offset = 0): void {
    this.session.sendCursor(recordId, fieldId, offset);
  }

  sendPresence(state: "active" | "away"): void {
    this.session.sendPresence(state);
  }

  /** 文本补齐：带上本地状态向量，服务端只回增量或快照。 */
  requestText(recordId: string, fieldId: string): void {
    const doc = this.textCell(recordId, fieldId);
    this.session.sendTextState(recordId, fieldId, doc.stateVector());
  }

  /**
   * 一个单元格的 Yjs 文档；生命周期跟着编辑会话走：会话结束由调用方 releaseText 释放，
   * dispose 统一兜底销毁（约定第 13 条第 3 款：`Y.Doc` 不进全局 store）。
   */
  textCell(recordId: string, fieldId: string): CellTextDoc {
    const key = recordId + ":" + fieldId;
    const existing = this.docs.get(key);
    if (existing !== undefined) return existing;
    const created = new CellTextDoc();
    this.docs.set(key, created);
    return created;
  }

  /** 已打开的单元格文档；远端帧不得为没在编辑的格新建文档（约定第 13 条第 3 款）。 */
  textDocument(recordId: string, fieldId: string): CellTextDoc | undefined {
    return this.docs.get(recordId + ":" + fieldId);
  }

  /**
   * 释放一个单元格的文本文档：编辑会话结束时调用，之后同键会得到一份新的空文档。
   * 返回是否真的释放了存在的文档；重复释放是安全的空操作。
   */
  releaseText(recordId: string, fieldId: string): boolean {
    const key = recordId + ":" + fieldId;
    const doc = this.docs.get(key);
    if (doc === undefined) return false;
    doc.destroy();
    this.docs.delete(key);
    return true;
  }

  viewState(viewId: string): ViewState | null {
    const version = this.viewVersions.get(viewId);
    if (version === undefined) return null;
    return { version, config: this.viewConfigs.get(viewId) ?? null };
  }

  /** 放弃等待某条 op 的确认（确认超时）：只清本地待确认表，不撤销服务端可能已生效的写入。 */
  abandon(opId: string): boolean {
    return this.pendingOps.delete(opId);
  }

  /** 入站：把一条服务端帧翻译成本地影响列表；状态变化也在这条返回里。 */
  receive(raw: string | ServerFrame): BridgeEffect[] {
    const frame = typeof raw === "string" ? parseServerFrame(raw) : raw;
    if (frame.type === "hello") {
      // 握手前先记下本地最后序号：CollabSession 收到 hello 会把 seq 覆盖成服务端序号。
      const last = this.session.lastSeq;
      this.resumeFromValue = last !== null && frame.seq > last ? last : null;
    }
    this.collecting = [];
    try {
      if (this.aheadOfHole(frame)) {
        // 越序的记录帧不应用：先补齐，否则补回来的缺帧会被当成重复丢掉（协议「序号、补齐与快照」）。
        this.emit({ kind: "gap", from: (this.session.lastSeq ?? 0) + 1 });
        this.setStatus("gap");
        this.resume(this.session.lastSeq ?? 0);
        return this.collecting;
      }
      this.session.handleFrame(frame);
      // 会话只把「补到哪了」交给分块帧本身：ops 的 has_more 决定是否还在补齐。
      if (frame.type === "ops") this.setStatus(frame.has_more ? "catching-up" : "ready");
      return this.collecting ?? [];
    } finally {
      this.collecting = null;
    }
  }

  dispose(): void {
    if (this.refillTimer !== null) clearTimeout(this.refillTimer);
    this.refillTimer = null;
    this.outbox = [];
    for (const doc of this.docs.values()) doc.destroy();
    this.docs.clear();
    this.listeners.clear();
    this.pendingOps.clear();
  }

  /** 出站统一在这里排队：令牌桶 + 队列，超限都可观察。 */
  private pushFrame(frame: ClientFrame): void {
    this.outbox.push(frame);
    this.drain();
    if (this.outbox.length > 0) {
      this.emit({ kind: "limit", limit: "rate", deferred: this.outbox.length });
    }
  }

  private drain(): void {
    while (this.outbox.length > 0 && this.tokens >= 1) {
      this.tokens -= 1;
      const frame = this.outbox.shift();
      if (frame !== undefined) this.transport.send(frame);
    }
    if (this.outbox.length > 0 && this.refillTimer === null) {
      this.refillTimer = setTimeout(() => {
        this.tokens = this.limits.burst;
        this.refillTimer = null;
        this.drain();
      }, 1000);
    }
  }

  private translate(event: SessionEvent): void {
    switch (event.kind) {
      case "hello": {
        const resumeFrom = this.resumeFromValue;
        this.emit({
          kind: "hello",
          seq: event.frame.seq,
          heartbeatSeconds: event.frame.heartbeat_seconds,
          sessionId: event.frame.session_id,
          resumeFrom,
        });
        this.resumeFromValue = null;
        // 有缺口时先停在补齐态：ops 收完才回到 ready，期间的写入由调用方退回 REST。
        this.setStatus(resumeFrom === null ? "ready" : "catching-up");
        return;
      }
      case "duplicate":
        // 重放：序号已经应用过，不产生第二次影响。
        return;
      case "gap":
        this.emit({ kind: "gap", from: event.from });
        this.setStatus("gap");
        // 协议：客户端发现空洞应主动 resume，从最后收到的序号续上。
        this.resume(this.session.lastSeq ?? 0);
        return;
      case "record_op":
        this.translateRecordOp(event.frame);
        this.advance();
        return;
      case "text":
        this.translateText(event.frame);
        this.advance();
        return;
      case "snapshot_required":
        this.emit({
          kind: "snapshot-required",
          since: event.frame.since,
          oldestSeq: event.frame.oldest_seq,
        });
        this.setStatus("catching-up");
        return;
      case "snapshot":
        this.translateSnapshot(event.frame, event.done);
        return;
      case "conflict":
        this.translateConflict(event.frame);
        return;
      case "error":
        this.translateError(event.frame);
        return;
      case "presence":
        this.translatePresence(event.frame);
        return;
      case "view":
        this.translateView(event.frame);
        return;
      case "cursor":
        this.emit({
          kind: "cursor",
          userId: event.frame.user_id,
          recordId: event.frame.record_id,
          fieldId: event.frame.field_id,
          offset: event.frame.offset,
        });
        return;
    }
  }

  private translateRecordOp(frame: RecordOpFrame): void {
    if (frame.type === "record_deleted") {
      this.emit({
        kind: "record-deleted",
        recordId: frame.record_id,
        version: frame.version,
        actorId: frame.actor_id,
      });
      return;
    }
    if (frame.type === "record_restored") {
      this.emit({
        kind: "record-restored",
        recordId: frame.record_id,
        version: frame.version,
        actorId: frame.actor_id,
      });
      return;
    }
    if (frame.op_id !== undefined && this.pendingOps.has(frame.op_id)) {
      this.pendingOps.delete(frame.op_id);
      this.emit({ kind: "acknowledged", opId: frame.op_id });
    }
    if (frame.text_update !== undefined) {
      const doc = this.textDocument(frame.record_id, frame.field_id);
      if (doc !== undefined) {
        doc.applyUpdate(frame.text_update);
        this.emit({
          kind: "text",
          recordId: frame.record_id,
          fieldId: frame.field_id,
          value: doc.value,
          replaced: false,
        });
      }
    }
    this.emit({
      kind: "cell",
      recordId: frame.record_id,
      fieldId: frame.field_id,
      value: frame.value,
      version: frame.version,
      actorId: frame.actor_id,
      ...(frame.op_id === undefined ? {} : { opId: frame.op_id }),
      ...(frame.overwritten === undefined ? {} : { overwritten: frame.overwritten }),
      ...(frame.previous_value === undefined ? {} : { previousValue: frame.previous_value }),
      ...(frame.merge_report === undefined ? {} : { mergeReport: frame.merge_report }),
    });
  }

  private translateText(frame: TextUpdateFrame | TextSnapshotFrame): void {
    const doc = this.textDocument(frame.record_id, frame.field_id);
    if (doc === undefined) return;
    const replaced = frame.type === "text_snapshot";
    if (replaced) doc.replaceWithSnapshot(frame.update);
    else doc.applyUpdate(frame.update);
    this.emit({
      kind: "text",
      recordId: frame.record_id,
      fieldId: frame.field_id,
      value: doc.value,
      replaced,
    });
  }

  private translateSnapshot(frame: SnapshotFrame, done: boolean): void {
    this.emit({
      kind: "snapshot",
      seq: frame.seq,
      chunk: frame.chunk,
      totalChunks: frame.total_chunks,
      records: frame.records,
      done,
    });
    this.setStatus(done ? "ready" : "catching-up");
  }

  private translateConflict(frame: ConflictFrame): void {
    // 冲突帧不带 op_id，只能按 (record, field) 结算本地待确认操作。
    for (const [opId, op] of this.pendingOps) {
      if (op.recordId === frame.record_id && op.fieldId === frame.field_id) {
        this.pendingOps.delete(opId);
      }
    }
    this.emit({
      kind: "conflict",
      recordId: frame.record_id,
      fieldId: frame.field_id,
      reason: frame.reason,
      currentVersion: frame.current_version,
      currentValue: frame.current_value,
    });
    this.setStatus("conflict");
  }

  private translateError(frame: ErrorFrame): void {
    let opId: string | undefined;
    if (frame.id !== undefined && this.pendingOps.has(frame.id)) {
      this.pendingOps.delete(frame.id);
      opId = frame.id;
    }
    this.emit({
      kind: "error",
      code: frame.code,
      message: frame.message,
      ...(opId === undefined ? {} : { opId }),
    });
    this.setStatus("error");
  }

  private translatePresence(frame: PresenceServerFrame): void {
    this.emit({
      kind: "presence",
      users: frame.users.map((user) => ({ userId: user.user_id, state: user.state })),
      at: frame.at,
    });
  }

  /**
   * 视图配置按自己的版本空间收敛：大于本地则替换，相等忽略，小于本地视为乱序丢弃并提示拉快照。
   * 视图帧不占表序号，所以这里不碰 lastSeq（协议文档「视图配置通道」）。
   */
  private translateView(frame: ViewOpFrame | ViewDeletedFrame): void {
    const local = this.viewVersions.get(frame.view_id);
    const deleted = frame.type === "view_deleted";
    if (local !== undefined) {
      if (frame.version < local) {
        this.emit({
          kind: "view-stale",
          viewId: frame.view_id,
          version: frame.version,
          localVersion: local,
        });
        return;
      }
      if (frame.version === local) {
        // 删除不递增版本，所以同版本上的「配置 → 删除」仍然要生效；同版本重放才忽略。
        const alreadyDeleted = this.viewConfigs.get(frame.view_id) === null;
        if (!deleted || alreadyDeleted) return;
      }
    }
    this.viewVersions.set(frame.view_id, frame.version);
    if (frame.type === "view_deleted") {
      this.viewConfigs.set(frame.view_id, null);
      this.emit({ kind: "view", viewId: frame.view_id, version: frame.version, config: null });
      return;
    }
    this.viewConfigs.set(frame.view_id, frame.config);
    this.emit({
      kind: "view",
      viewId: frame.view_id,
      version: frame.version,
      config: frame.config,
    });
  }

  /** 只对带表序号的记录帧判定：大于「最后序号 + 1」就是空洞之后的越序帧。 */
  private aheadOfHole(frame: ServerFrame): boolean {
    const last = this.session.lastSeq;
    if (last === null) return false;
    if (
      frame.type !== "op_applied" &&
      frame.type !== "record_deleted" &&
      frame.type !== "record_restored"
    ) {
      return false;
    }
    return frame.seq > last + 1;
  }

  /** 一条帧已经对齐到服务端序号：冲突与错误状态随之回到就绪。 */
  private advance(): void {
    if (this.statusValue === "conflict" || this.statusValue === "error") this.setStatus("ready");
  }

  private setStatus(next: BridgeStatus): void {
    if (this.statusValue === next) return;
    this.statusValue = next;
    this.emit({ kind: "status", status: next });
  }

  private emit(effect: BridgeEffect): void {
    this.collecting?.push(effect);
    for (const listener of this.listeners) listener(effect);
  }
}
