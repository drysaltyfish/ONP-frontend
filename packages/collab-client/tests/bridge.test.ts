import { describe, expect, it, vi } from "vitest";

import { CollabBridge, type BridgeEffect } from "../src/bridge";
import { CellTextDoc } from "../src/doc";
import type { ClientFrame, ServerFrame } from "../src/frames";
import { createMockServer } from "./mock-server";

/** 新接缝：调用方只提交意图、只消费本地影响，不认识帧。 */
function openBridge() {
  const server = createMockServer();
  const bridge = new CollabBridge({ transport: { send: (frame) => server.handle(frame) } });
  server.attach((raw) => bridge.receive(raw));
  const effects: BridgeEffect[] = [];
  bridge.on((effect) => effects.push(effect));
  const push = (frame: ServerFrame) => {
    effects.length = 0;
    bridge.receive(frame);
    return [...effects];
  };
  server.connect();
  return { server, bridge, effects, push };
}

const VIEW_ID = "01JGZ7Z9K4QW3T5B8N2M6P1RXC";
const TABLE_ID = "01JGZ7Z9K4QW3T5B8N2M6P1RYA";
const ACTOR_ID = "01JGZ7Z9K4QW3T5B8N2M6P1RZB";
const FIELD_ID = "01JGZ7Z9K4QW3T5B8N2M6P1RZC";
const RECORD_ID = "01JGZ7Z9K4QW3T5B8N2M6P1RZD";
const AT = "2026-01-02T03:04:05Z";

/** 协议文档「视图配置通道」里的 view_op：config 永远是整份配置，version 是独立版本空间。 */
function viewOp(version: number, rowHeight: string): ServerFrame {
  return {
    type: "view_op",
    view_id: VIEW_ID,
    table_id: TABLE_ID,
    version,
    config: {
      row_height: rowHeight,
      fields: [{ field: FIELD_ID, hidden: false }],
      group: [FIELD_ID],
      form: {},
    },
    actor_id: ACTOR_ID,
    at: AT,
  };
}

describe("协同桥", () => {
  it("同一视图版本 7 之后 8 只生效一次，版本回退被丢弃", () => {
    const { bridge, push } = openBridge();

    expect(push(viewOp(7, "tall"))).toMatchObject([{ kind: "view", version: 7 }]);
    expect(push(viewOp(8, "medium"))).toMatchObject([{ kind: "view", version: 8 }]);
    // 重复投递同一版本：已经收敛，不产生第二次影响。
    expect(push(viewOp(8, "medium"))).toEqual([]);
    // 迟到的旧版本：乱序丢弃，配置不回退，只提示拉一次快照。
    expect(push(viewOp(7, "tall"))).toMatchObject([
      { kind: "view-stale", viewId: VIEW_ID, version: 7, localVersion: 8 },
    ]);

    expect(bridge.viewState(VIEW_ID)).toMatchObject({
      version: 8,
      config: { row_height: "medium" },
    });
  });

  it("一条重复的 op_applied 只产生一次影响", () => {
    const { push } = openBridge();

    const applied: ServerFrame = {
      type: "op_applied",
      seq: 11,
      record_id: RECORD_ID,
      field_id: FIELD_ID,
      value: "a",
      previous_value: "",
      overwritten: false,
      version: 2,
      actor_id: ACTOR_ID,
      op_id: "c1",
    };
    expect(push(applied)).toMatchObject([{ kind: "cell", value: "a", version: 2 }]);
    expect(push(applied)).toEqual([]);
  });
});
describe("协同桥的提交侧", () => {
  it("编辑意图变成待确认操作，服务端确认后结算", () => {
    const sent: ClientFrame[] = [];
    const bridge = new CollabBridge({
      transport: { send: (frame) => sent.push(frame) },
      newOpId: () => "c1",
    });

    const result = bridge.submit({
      recordId: RECORD_ID,
      fieldId: FIELD_ID,
      value: "b",
      baseVersion: 2,
    });
    expect(result).toEqual({
      accepted: true,
      pending: { opId: "c1", recordId: RECORD_ID, fieldId: FIELD_ID, value: "b", baseVersion: 2 },
    });
    expect(bridge.state.pending).toHaveLength(1);
    // 出站的是协议 op 帧，id 同时是幂等键。
    expect(sent).toEqual([
      {
        type: "op",
        id: "c1",
        record_id: RECORD_ID,
        field_id: FIELD_ID,
        base_version: 2,
        value: "b",
      },
    ]);

    const effects = bridge.receive({
      type: "op_applied",
      seq: 11,
      record_id: RECORD_ID,
      field_id: FIELD_ID,
      value: "b",
      version: 3,
      actor_id: ACTOR_ID,
      op_id: "c1",
    });
    expect(effects[0]).toEqual({ kind: "acknowledged", opId: "c1" });
    expect(bridge.state.pending).toEqual([]);
  });

  it("带 id 的错误结算掉那一条待确认操作", () => {
    const bridge = new CollabBridge({ transport: { send: () => {} }, newOpId: () => "c3" });
    bridge.submit({ recordId: RECORD_ID, fieldId: FIELD_ID, value: "b", baseVersion: 2 });

    const effects = bridge.receive({
      type: "error",
      code: "validation.invalid",
      message: "base_version 必须是整数",
      id: "c3",
    });
    expect(effects[0]).toEqual({
      kind: "error",
      code: "validation.invalid",
      message: "base_version 必须是整数",
      opId: "c3",
    });
    expect(bridge.state.pending).toEqual([]);
  });

  it("冲突按单元格结算待确认操作，最终值以服务端为准", () => {
    const bridge = new CollabBridge({ transport: { send: () => {} }, newOpId: () => "c4" });
    bridge.submit({ recordId: RECORD_ID, fieldId: FIELD_ID, value: "mine", baseVersion: 2 });

    bridge.receive({
      type: "conflict",
      record_id: RECORD_ID,
      field_id: FIELD_ID,
      reason: "base_version_ahead",
      current_version: 5,
      current_value: "theirs",
    });
    expect(bridge.state.pending).toEqual([]);
    expect(bridge.status).toBe("conflict");
  });
});

describe("协同桥的文本单元格", () => {
  it("按单元格释放文档，释放后重新取到的是空文档", () => {
    const bridge = new CollabBridge({ transport: { send: () => {} } });
    const doc = bridge.textCell(RECORD_ID, FIELD_ID);
    doc.insert("草稿");

    expect(doc.value).toBe("草稿");
    expect(bridge.releaseText(RECORD_ID, FIELD_ID)).toBe(true);
    // 重复释放是安全的空操作，不抛也不影响别人。
    expect(bridge.releaseText(RECORD_ID, FIELD_ID)).toBe(false);

    const fresh = bridge.textCell(RECORD_ID, FIELD_ID);
    expect(fresh).not.toBe(doc);
    expect(fresh.value).toBe("");
  });

  it("释放只影响这一格，其它格子的文档还在", () => {
    const bridge = new CollabBridge({ transport: { send: () => {} } });
    const title = bridge.textCell(RECORD_ID, FIELD_ID);
    const note = bridge.textCell(RECORD_ID, "note");
    title.insert("标题");
    note.insert("备注");

    bridge.releaseText(RECORD_ID, FIELD_ID);

    expect(bridge.textCell(RECORD_ID, "note")).toBe(note);
    expect(bridge.textCell(RECORD_ID, "note").value).toBe("备注");
  });

  it("释放后入站文本帧不重建文档：文档只跟编辑会话", () => {
    const bridge = new CollabBridge({ transport: { send: () => {} } });
    bridge.textCell(RECORD_ID, FIELD_ID).insert("旧草稿");
    bridge.releaseText(RECORD_ID, FIELD_ID);

    const source = new CellTextDoc();
    const updates: string[] = [];
    source.onUpdate((update) => updates.push(update));
    source.insert("服务端值");

    const effects = bridge.receive({
      type: "text_update",
      record_id: RECORD_ID,
      field_id: FIELD_ID,
      update: updates[0] ?? "",
      seq: 12,
      version: 5,
    });
    expect(effects).toEqual([]);
    expect(bridge.textDocument(RECORD_ID, FIELD_ID)).toBeUndefined();
    // 没有会话时不会为远端帧建文档；下次打开编辑会话才重新取状态。
    expect(bridge.textCell(RECORD_ID, FIELD_ID).value).toBe("");
  });
});

describe("协同桥的限额可观察", () => {
  it("单帧超过 message_bytes 时拒绝并留下事件", () => {
    const bridge = new CollabBridge({ transport: { send: () => {} } });
    const effects: BridgeEffect[] = [];
    bridge.on((effect) => effects.push(effect));

    const result = bridge.submit({
      recordId: RECORD_ID,
      fieldId: FIELD_ID,
      value: "x".repeat(70000),
      baseVersion: 1,
    });
    expect(result).toEqual({ accepted: false, reason: "frame-too-large" });
    expect(bridge.state.pending).toEqual([]);
    expect(effects).toHaveLength(1);
    expect(effects[0]).toMatchObject({ kind: "limit", limit: "frame-bytes", maxBytes: 65536 });
  });

  it("待发队列满时拒绝提交而不是静默丢帧", () => {
    const sent: ClientFrame[] = [];
    const bridge = new CollabBridge({
      transport: { send: (frame) => sent.push(frame) },
      limits: { perSecond: 1, burst: 1, queueMessages: 1 },
    });
    const effects: BridgeEffect[] = [];
    bridge.on((effect) => effects.push(effect));

    const first = bridge.submit({
      recordId: RECORD_ID,
      fieldId: FIELD_ID,
      value: "a",
      baseVersion: 1,
    });
    expect(first.accepted).toBe(true);
    expect(sent).toHaveLength(1);

    // 令牌用尽，第二帧排在队列里：限速可观察。
    const second = bridge.submit({
      recordId: RECORD_ID,
      fieldId: FIELD_ID,
      value: "b",
      baseVersion: 2,
    });
    expect(second.accepted).toBe(true);
    expect(sent).toHaveLength(1);
    expect(effects.at(-1)).toEqual({ kind: "limit", limit: "rate", deferred: 1 });

    // 队列已满，第三帧被拒：配额可观察。
    const third = bridge.submit({
      recordId: RECORD_ID,
      fieldId: FIELD_ID,
      value: "c",
      baseVersion: 3,
    });
    expect(third).toEqual({ accepted: false, reason: "queue-overflow" });
    expect(effects.at(-1)).toEqual({ kind: "limit", limit: "queue", depth: 1, maxQueue: 1 });
  });

  it("令牌补充后排队帧继续发出", () => {
    vi.useFakeTimers();
    try {
      const sent: ClientFrame[] = [];
      const bridge = new CollabBridge({
        transport: { send: (frame) => sent.push(frame) },
        limits: { perSecond: 1, burst: 1 },
      });
      bridge.submit({ recordId: RECORD_ID, fieldId: FIELD_ID, value: "a", baseVersion: 1 });
      bridge.submit({ recordId: RECORD_ID, fieldId: FIELD_ID, value: "b", baseVersion: 2 });
      expect(sent).toHaveLength(1);

      vi.advanceTimersByTime(1000);
      expect(sent).toHaveLength(2);
      expect(sent[1]).toMatchObject({ type: "op", value: "b" });
    } finally {
      vi.useRealTimers();
    }
  });
});
