import type {
  ClientFrame,
  ConflictFrame,
  ErrorFrame,
  HelloFrame,
  OpFrame,
  PresenceServerFrame,
  RecordOpFrame,
  ServerFrame,
  SnapshotFrame,
  SnapshotRequiredFrame,
  TextSnapshotFrame,
  TextUpdateFrame,
  CursorServerFrame,
  ViewDeletedFrame,
  ViewOpFrame,
} from "./frames";
import { newOpId } from "./ids";
import { parseServerFrame } from "./protocol";

export type SessionEvent =
  | { kind: "hello"; frame: HelloFrame }
  | { kind: "record_op"; frame: RecordOpFrame }
  | { kind: "duplicate"; frame: RecordOpFrame }
  | { kind: "gap"; from: number }
  | { kind: "snapshot_required"; frame: SnapshotRequiredFrame }
  | { kind: "snapshot"; frame: SnapshotFrame; done: boolean }
  | { kind: "conflict"; frame: ConflictFrame }
  | { kind: "error"; frame: ErrorFrame }
  | { kind: "text"; frame: TextUpdateFrame | TextSnapshotFrame }
  | { kind: "presence"; frame: PresenceServerFrame }
  | { kind: "cursor"; frame: CursorServerFrame }
  | { kind: "view"; frame: ViewOpFrame | ViewDeletedFrame };

export type SessionListener = (event: SessionEvent) => void;

export interface CollabSessionOptions {
  /** 传输由调用方注入：浏览器里写 WebSocket.send，测试里写一个收集器。 */
  send: (frame: ClientFrame) => void;
  newOpId?: () => string;
}

/**
 * 序号、幂等与补齐的状态机，不持有连接。
 * 职责边界：它决定「这条帧要不要应用、要不要补」，但不碰 React 状态与 Yjs 文档。
 */
export class CollabSession {
  private readonly send: (frame: ClientFrame) => void;
  private readonly makeOpId: () => string;
  private readonly listeners = new Set<SessionListener>();
  private seq: number | null = null;
  private tableId: string | null = null;
  private readonly pending = new Map<string, OpFrame>();

  constructor(options: CollabSessionOptions) {
    this.send = options.send;
    this.makeOpId = options.newOpId ?? newOpId;
  }

  on(listener: SessionListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  get lastSeq(): number | null {
    return this.seq;
  }

  get table(): string | null {
    return this.tableId;
  }

  get pendingCount(): number {
    return this.pending.size;
  }

  /** 发一条单元格写入；返回的 id 同时是幂等键。 */
  sendOp(op: Omit<OpFrame, "type" | "id"> & { id?: string }): string {
    const id = op.id ?? this.makeOpId();
    const frame: OpFrame = { ...op, type: "op", id };
    this.pending.set(id, frame);
    this.send(frame);
    return id;
  }

  sendTextState(recordId: string, fieldId: string, stateVector?: string): void {
    const frame = { type: "text_state", record_id: recordId, field_id: fieldId } as ClientFrame;
    if (stateVector !== undefined) Object.assign(frame, { state_vector: stateVector });
    this.send(frame);
  }

  /** 光标是瞬时状态：服务端按连接与单元格节流，不落库、不进序号。 */
  sendCursor(recordId: string, fieldId: string, offset = 0): void {
    this.send({ type: "cursor", record_id: recordId, field_id: fieldId, offset });
  }

  sendPresence(state: "active" | "away"): void {
    this.send({ type: "presence", state });
  }

  /** 断线补齐：从最后收到的序号继续；协议要求窗口内增量，窗口外转快照。 */
  resume(since: number = this.seq ?? 0): void {
    this.seq = since;
    this.send({ type: "resume", since });
  }

  handleFrame(raw: string | ServerFrame): void {
    const frame = typeof raw === "string" ? parseServerFrame(raw) : raw;
    switch (frame.type) {
      case "hello":
        this.seq = frame.seq;
        this.tableId = frame.table_id;
        this.emit({ kind: "hello", frame });
        return;
      case "op_applied":
      case "record_deleted":
      case "record_restored":
        this.acceptRecordOp(frame);
        if (frame.type === "op_applied" && frame.op_id !== undefined)
          this.pending.delete(frame.op_id);
        return;
      case "ops":
        for (const op of frame.ops) this.acceptRecordOp(op);
        return;
      case "snapshot_required":
        this.emit({ kind: "snapshot_required", frame });
        return;
      case "snapshot":
        this.acceptSnapshot(frame);
        return;
      case "conflict":
        this.emit({ kind: "conflict", frame });
        return;
      case "error":
        if (frame.id !== undefined) this.pending.delete(frame.id);
        this.emit({ kind: "error", frame });
        return;
      case "text_update":
      case "text_snapshot":
        if (this.seq !== null && frame.seq > this.seq) this.seq = frame.seq;
        this.emit({ kind: "text", frame });
        return;
      case "presence":
        this.emit({ kind: "presence", frame });
        return;
      case "cursor":
        this.emit({ kind: "cursor", frame });
        return;
      case "view_op":
      case "view_deleted":
        this.emit({ kind: "view", frame });
        return;
    }
  }

  private acceptRecordOp(frame: RecordOpFrame): void {
    if (this.seq !== null) {
      if (frame.seq <= this.seq) {
        this.emit({ kind: "duplicate", frame });
        return;
      }
      if (frame.seq > this.seq + 1) {
        this.emit({ kind: "gap", from: this.seq + 1 });
      }
    }
    this.seq = frame.seq;
    this.emit({ kind: "record_op", frame });
  }

  private acceptSnapshot(frame: SnapshotFrame): void {
    const done = frame.chunk >= frame.total_chunks;
    if (done) this.seq = frame.seq;
    this.emit({ kind: "snapshot", frame, done });
  }

  private emit(event: SessionEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}
