import * as Y from "yjs";

import { fromBase64, toBase64 } from "../src/base64";
import type { ClientFrame, RecordOpFrame, ServerFrame } from "../src/frames";

/** 内存版服务端：只实现 provider 契约测试需要的那几条帧。 */
export interface MockServer {
  readonly received: ClientFrame[];
  readonly history: RecordOpFrame[];
  attach(handler: (raw: string) => void): void;
  connect(): void;
  push(frame: ServerFrame): void;
  insertText(recordId: string, fieldId: string, text: string): void;
  handle(frame: ClientFrame): void;
}

const TEXT_KEY = "text";

export function createMockServer(): MockServer {
  const received: ClientFrame[] = [];
  const history: RecordOpFrame[] = [];
  const docs = new Map<string, Y.Doc>();
  let handler: ((raw: string) => void) | null = null;
  let seq = 10;

  const keyOf = (recordId: string, fieldId: string) => recordId + ":" + fieldId;
  const docFor = (recordId: string, fieldId: string): Y.Doc => {
    const key = keyOf(recordId, fieldId);
    const existing = docs.get(key);
    if (existing !== undefined) return existing;
    const created = new Y.Doc();
    docs.set(key, created);
    return created;
  };
  const send = (frame: ServerFrame): void => {
    handler?.(JSON.stringify(frame));
  };
  const bump = (): number => {
    seq += 1;
    return seq;
  };

  return {
    received,
    history,
    attach(next) {
      handler = next;
    },
    connect() {
      send({
        type: "hello",
        table_id: "t1",
        seq,
        session_id: "s1",
        heartbeat_seconds: 20,
        resume_max_ops: 10000,
      });
    },
    push(frame) {
      send(frame);
    },
    insertText(recordId, fieldId, text) {
      const doc = docFor(recordId, fieldId);
      const before = Y.encodeStateVector(doc);
      doc.getText(TEXT_KEY).insert(0, text);
      const next = bump();
      const frame: RecordOpFrame = {
        type: "op_applied",
        seq: next,
        record_id: recordId,
        field_id: fieldId,
        value: doc.getText(TEXT_KEY).toString(),
        version: next,
        actor_id: "server",
        text_update: toBase64(Y.encodeStateAsUpdate(doc, before)),
      };
      history.push(frame);
      send(frame);
    },
    handle(frame) {
      received.push(frame);
      if (frame.type === "op") {
        const doc = docFor(frame.record_id, frame.field_id);
        if (frame.text_update !== undefined && frame.text_update !== "") {
          Y.applyUpdate(doc, fromBase64(frame.text_update));
        }
        const next = bump();
        const applied: RecordOpFrame = {
          type: "op_applied",
          seq: next,
          record_id: frame.record_id,
          field_id: frame.field_id,
          value: doc.getText(TEXT_KEY).toString(),
          version: next,
          actor_id: "server",
        };
        if (frame.id !== undefined) applied.op_id = frame.id;
        if (frame.text_update !== undefined) applied.text_update = frame.text_update;
        history.push(applied);
        send(applied);
        return;
      }
      if (frame.type === "resume") {
        const ops = history.filter((item) => item.seq > frame.since);
        send({ type: "ops", ops, has_more: false });
        return;
      }
      if (frame.type === "text_state") {
        const doc = docFor(frame.record_id, frame.field_id);
        const next = bump();
        send({
          type: "text_snapshot",
          record_id: frame.record_id,
          field_id: frame.field_id,
          update: toBase64(Y.encodeStateAsUpdate(doc)),
          state_vector: toBase64(Y.encodeStateVector(doc)),
          seq: next,
          version: next,
        });
      }
    },
  };
}
