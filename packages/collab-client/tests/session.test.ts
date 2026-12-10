import { describe, expect, it } from "vitest";

import type { ClientFrame } from "../src/frames";
import { CollabSession, type SessionEvent } from "../src/session";

function setup(newOpId?: () => string) {
  const sent: ClientFrame[] = [];
  const session = new CollabSession({
    send: (frame) => sent.push(frame),
    newOpId,
  });
  const events: SessionEvent[] = [];
  session.on((event) => events.push(event));
  return { session, sent, events };
}

const hello = (seq: number) => ({
  type: "hello" as const,
  table_id: "t1",
  seq,
  session_id: "s1",
  heartbeat_seconds: 20,
  resume_max_ops: 10000,
});

describe("CollabSession", () => {
  it("hello 建立序号与表标识", () => {
    const { session, events } = setup();
    session.handleFrame(hello(12));
    expect(session.lastSeq).toBe(12);
    expect(session.table).toBe("t1");
    expect(events[0]?.kind).toBe("hello");
  });

  it("sendOp 分配幂等 id，op_applied 后清除待确认", () => {
    const { session, sent, events } = setup(() => "op-1");
    session.handleFrame(hello(0));
    const id = session.sendOp({ record_id: "r1", field_id: "f1", base_version: 3, value: "x" });
    expect(id).toBe("op-1");
    expect(session.pendingCount).toBe(1);
    expect(sent[0]?.type).toBe("op");

    session.handleFrame({
      type: "op_applied",
      seq: 1,
      record_id: "r1",
      field_id: "f1",
      value: "x",
      version: 4,
      actor_id: "u1",
      op_id: "op-1",
    });
    expect(session.pendingCount).toBe(0);
    expect(session.lastSeq).toBe(1);
    expect(events.some((event) => event.kind === "record_op")).toBe(true);
  });

  it("重复序号只报 duplicate，不重复应用", () => {
    const { session, events } = setup();
    session.handleFrame(hello(5));
    session.handleFrame({
      type: "record_deleted",
      seq: 5,
      record_id: "r1",
      version: 2,
      actor_id: "u1",
    });
    expect(events.filter((event) => event.kind === "record_op")).toHaveLength(0);
    expect(events.filter((event) => event.kind === "duplicate")).toHaveLength(1);
  });

  it("序号出现空洞时先报 gap 再接受该帧", () => {
    const { session, events } = setup();
    session.handleFrame(hello(5));
    session.handleFrame({
      type: "record_deleted",
      seq: 7,
      record_id: "r1",
      version: 2,
      actor_id: "u1",
    });
    expect(events.find((event) => event.kind === "gap")).toMatchObject({ kind: "gap", from: 6 });
    expect(session.lastSeq).toBe(7);
  });

  it("ops 分块按序号去重", () => {
    const { session, events } = setup();
    session.handleFrame(hello(0));
    session.handleFrame({
      type: "ops",
      ops: [
        { type: "record_deleted", seq: 1, record_id: "a", version: 1, actor_id: "u1" },
        { type: "record_deleted", seq: 2, record_id: "b", version: 1, actor_id: "u1" },
      ],
      has_more: true,
    });
    session.handleFrame({
      type: "ops",
      ops: [
        { type: "record_deleted", seq: 2, record_id: "b", version: 1, actor_id: "u1" },
        { type: "record_deleted", seq: 3, record_id: "c", version: 1, actor_id: "u1" },
      ],
      has_more: false,
    });
    expect(events.filter((event) => event.kind === "record_op")).toHaveLength(3);
    expect(events.filter((event) => event.kind === "duplicate")).toHaveLength(1);
    expect(session.lastSeq).toBe(3);
  });

  it("快照在最后一块才把序号推进到快照基线", () => {
    const { session, events } = setup();
    session.handleFrame(hello(0));
    session.handleFrame({ type: "snapshot_required", since: 0, oldest_seq: 500 });
    session.handleFrame({ type: "snapshot", records: [], seq: 40, chunk: 1, total_chunks: 2 });
    expect(session.lastSeq).toBe(0);
    session.handleFrame({ type: "snapshot", records: [], seq: 40, chunk: 2, total_chunks: 2 });
    expect(session.lastSeq).toBe(40);
    const snapshots = events.filter((event) => event.kind === "snapshot");
    expect(snapshots).toHaveLength(2);
    expect(snapshots[1]?.kind === "snapshot" && snapshots[1].done).toBe(true);
  });

  it("冲突与带 id 的错误都能被上层观察", () => {
    const { session, sent, events } = setup(() => "op-9");
    session.handleFrame(hello(0));
    session.sendOp({ record_id: "r1", field_id: "f1", base_version: 1, value: "x" });
    session.handleFrame({ type: "error", code: "validation.invalid", message: "坏了", id: "op-9" });
    expect(session.pendingCount).toBe(0);
    expect(events.some((event) => event.kind === "error")).toBe(true);

    session.handleFrame({
      type: "conflict",
      record_id: "r1",
      field_id: "f1",
      reason: "record_deleted",
      current_version: 4,
      current_value: null,
    });
    expect(events.some((event) => event.kind === "conflict")).toBe(true);
    expect(sent).toHaveLength(1);
  });

  it("resume 带上最后序号；文本帧会推进序号", () => {
    const { session, sent } = setup();
    session.handleFrame(hello(12));
    session.resume();
    expect(sent.at(-1)).toEqual({ type: "resume", since: 12 });

    session.handleFrame({
      type: "text_update",
      record_id: "r1",
      field_id: "f1",
      update: "aGVsbG8=",
      seq: 14,
      version: 8,
    });
    expect(session.lastSeq).toBe(14);
  });
});
