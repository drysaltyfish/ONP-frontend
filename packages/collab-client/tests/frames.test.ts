import { describe, expect, it } from "vitest";

import { ProtocolError } from "../src/frames";
import { encodeClientFrame, parseServerFrame, parseServerFrameObject } from "../src/protocol";

/** 捕获协议错误：断言放在调用处，函数里不放 expect（避免「条件断言」这条规则）。 */
function captureError(action: () => unknown): ProtocolError {
  try {
    action();
  } catch (error) {
    if (error instanceof ProtocolError) return error;
    throw error;
  }
  throw new Error("期望抛出 ProtocolError，但没有抛");
}

describe("encodeClientFrame", () => {
  it("op 带上 id 与 base_version，text_update 允许 base64", () => {
    const raw = encodeClientFrame({
      type: "op",
      id: "c1",
      record_id: "r1",
      field_id: "f1",
      base_version: 7,
      text_update: "aGVsbG8=",
    });
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    expect(parsed["type"]).toBe("op");
    expect(parsed["base_version"]).toBe(7);
    expect(parsed["text_update"]).toBe("aGVsbG8=");
  });

  it("拒绝非 base64 的 text_update", () => {
    const error = captureError(() =>
      encodeClientFrame({
        type: "op",
        id: "c2",
        record_id: "r1",
        field_id: "f1",
        base_version: 1,
        text_update: "不是 base64",
      }),
    );
    expect(error.code).toBe("protocol.invalid_payload");
  });

  it("resume 的 since 必须是非负整数", () => {
    const error = captureError(() => encodeClientFrame({ type: "resume", since: -1 }));
    expect(error.code).toBe("protocol.invalid_payload");
  });
});

describe("parseServerFrame", () => {
  it("解析 hello", () => {
    const frame = parseServerFrame(
      JSON.stringify({
        type: "hello",
        table_id: "t1",
        seq: 12,
        session_id: "s1",
        heartbeat_seconds: 20,
        resume_max_ops: 10000,
      }),
    );
    expect(frame.type).toBe("hello");
    expect(frame.type === "hello" ? frame.seq : -1).toBe(12);
  });

  it("解析带 merge_report 的 op_applied", () => {
    const frame = parseServerFrame(
      JSON.stringify({
        type: "op_applied",
        seq: 13,
        record_id: "r1",
        field_id: "f1",
        value: "a\nb",
        previous_value: "a",
        overwritten: false,
        version: 7,
        actor_id: "u1",
        op_id: "c1",
        merge_report: { conflict_count: 1, conflicts: [{ paragraph: 1 }] },
      }),
    );
    if (frame.type !== "op_applied") throw new Error("类型收窄失败");
    expect(frame.merge_report?.conflict_count).toBe(1);
    expect(frame.value).toBe("a\nb");
  });

  it("解析增量块 ops 与快照帧", () => {
    const ops = parseServerFrame(
      JSON.stringify({
        type: "ops",
        ops: [{ type: "record_deleted", seq: 2, record_id: "r1", version: 3, actor_id: "u1" }],
        has_more: true,
      }),
    );
    if (ops.type !== "ops") throw new Error("类型收窄失败");
    expect(ops.ops).toHaveLength(1);
    expect(ops.has_more).toBe(true);

    const snapshot = parseServerFrame(
      JSON.stringify({
        type: "snapshot",
        records: [{ id: "r1" }],
        seq: 30,
        chunk: 1,
        total_chunks: 2,
      }),
    );
    if (snapshot.type !== "snapshot") throw new Error("类型收窄失败");
    expect(snapshot.total_chunks).toBe(2);
  });

  it("解析视图帧时要求 config 是对象", () => {
    const frame = parseServerFrame(
      JSON.stringify({
        type: "view_op",
        view_id: "v1",
        table_id: "t1",
        version: 2,
        config: { row_height: "tall" },
        actor_id: "u1",
        at: "2026-01-02T03:04:05Z",
      }),
    );
    if (frame.type !== "view_op") throw new Error("类型收窄失败");
    expect(frame.config["row_height"]).toBe("tall");
  });

  it("非法 JSON 与非对象都报协议错误", () => {
    expect(captureError(() => parseServerFrame("{")).code).toBe("protocol.invalid_json");
    expect(captureError(() => parseServerFrameObject([1, 2])).code).toBe(
      "protocol.invalid_payload",
    );
  });

  it("未知帧类型报 protocol.unknown_type", () => {
    expect(captureError(() => parseServerFrameObject({ type: "wat" })).code).toBe(
      "protocol.unknown_type",
    );
  });

  it("缺字段报 protocol.invalid_payload", () => {
    expect(captureError(() => parseServerFrameObject({ type: "hello", seq: 1 })).code).toBe(
      "protocol.invalid_payload",
    );
  });
});
