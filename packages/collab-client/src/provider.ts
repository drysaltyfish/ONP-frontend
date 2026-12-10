import { CellTextDoc } from "./doc";
import type {
  ClientFrame,
  ConflictFrame,
  ErrorFrame,
  OpFrame,
  RecordOpFrame,
  ServerFrame,
} from "./frames";
import { CollabSession, type SessionEvent } from "./session";
import { RateLimiter } from "./throttle";

/** 传输由调用方注入：浏览器写 WebSocket.send，测试写一个内存对端。 */
export interface Transport {
  send(frame: ClientFrame): void;
}

export interface ProviderOptions {
  transport: Transport;
  limiter?: RateLimiter;
}

export type ProviderEvent =
  | { kind: "ready"; seq: number }
  | { kind: "record"; frame: RecordOpFrame }
  | { kind: "text"; recordId: string; fieldId: string; value: string; replaced: boolean }
  | { kind: "gap"; from: number }
  | { kind: "conflict"; frame: ConflictFrame }
  | { kind: "error"; frame: ErrorFrame };

/**
 * 把会话状态机、Yjs 文档与入站限速接在一起。
 * 它不做重连（连接生命周期归 WebSocket 适配层），也不碰 React。
 */
export class CollabProvider {
  readonly session: CollabSession;
  private readonly limiter: RateLimiter;
  private readonly docs = new Map<string, CellTextDoc>();
  private readonly listeners = new Set<(event: ProviderEvent) => void>();

  constructor(options: ProviderOptions) {
    this.limiter = options.limiter ?? new RateLimiter();
    const transport = options.transport;
    this.session = new CollabSession({
      send: (frame) => {
        this.limiter.enqueue(() => transport.send(frame));
      },
    });
    this.session.on((event) => this.handle(event));
  }

  on(listener: (event: ProviderEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  handleFrame(raw: string | ServerFrame): void {
    this.session.handleFrame(raw);
  }

  sendOp(op: Omit<OpFrame, "type">): string {
    return this.session.sendOp(op);
  }

  /** 文本补齐：带上本地状态向量，服务端只会回增量或快照。 */
  requestText(recordId: string, fieldId: string): void {
    const doc = this.document(recordId, fieldId);
    this.session.sendTextState(recordId, fieldId, doc.stateVector());
  }

  resume(): void {
    this.session.resume();
  }

  document(recordId: string, fieldId: string): CellTextDoc {
    const key = recordId + ":" + fieldId;
    const existing = this.docs.get(key);
    if (existing !== undefined) return existing;
    const created = new CellTextDoc();
    this.docs.set(key, created);
    return created;
  }

  dispose(): void {
    for (const doc of this.docs.values()) doc.destroy();
    this.docs.clear();
    this.listeners.clear();
    this.limiter.dispose();
  }

  private handle(event: SessionEvent): void {
    switch (event.kind) {
      case "hello":
        this.emit({ kind: "ready", seq: event.frame.seq });
        return;
      case "record_op": {
        if (event.frame.type === "op_applied" && event.frame.text_update !== undefined) {
          const doc = this.document(event.frame.record_id, event.frame.field_id);
          doc.applyUpdate(event.frame.text_update);
          this.emit({
            kind: "text",
            recordId: event.frame.record_id,
            fieldId: event.frame.field_id,
            value: doc.value,
            replaced: false,
          });
        }
        this.emit({ kind: "record", frame: event.frame });
        return;
      }
      case "text": {
        const doc = this.document(event.frame.record_id, event.frame.field_id);
        const replaced = event.frame.type === "text_snapshot";
        if (replaced) doc.replaceWithSnapshot(event.frame.update);
        else doc.applyUpdate(event.frame.update);
        this.emit({
          kind: "text",
          recordId: event.frame.record_id,
          fieldId: event.frame.field_id,
          value: doc.value,
          replaced,
        });
        return;
      }
      case "gap":
        this.emit({ kind: "gap", from: event.from });
        return;
      case "conflict":
        this.emit({ kind: "conflict", frame: event.frame });
        return;
      case "error":
        this.emit({ kind: "error", frame: event.frame });
        return;
      default:
        return;
    }
  }

  private emit(event: ProviderEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}
