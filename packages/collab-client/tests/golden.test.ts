import { describe, expect, it } from "vitest";

import { CollabBridge, type BridgeEffect } from "../src/bridge";
import type { ClientFrame } from "../src/frames";
import {
  ACTOR_ID,
  AT,
  CONFLICT_BASE_AHEAD,
  FIELD_ID,
  GOLDEN_SCENARIOS,
  OTHER_RECORD_ID,
  RECORD_ID,
  TABLE_ID,
  VIEW_ID,
} from "./fixtures/collab-frames";

/**
 * 黄金样例驱动：一串后端真实帧进去，一串确定的本地影响出来。
 * 期望值照协议文档手写，不由实现推导——协议改了形状，这里先红。
 */
function open() {
  const sent: ClientFrame[] = [];
  const bridge = new CollabBridge({
    transport: {
      send: (frame) => {
        sent.push(frame);
        return { ok: true };
      },
    },
  });
  const effects: BridgeEffect[] = [];
  bridge.on((effect) => effects.push(effect));
  const step = (frame: string) => bridge.receive(frame);
  return { bridge, sent, effects, step };
}

function scenario(index: number) {
  const found = GOLDEN_SCENARIOS[index];
  if (found === undefined) throw new Error("缺少黄金样例场景：" + index);
  return found;
}

const CELL = (
  value: unknown,
  version: number,
  opId?: string,
  previousValue?: unknown,
  overwritten = false,
  mergeReport?: Extract<BridgeEffect, { kind: "cell" }>["mergeReport"],
): BridgeEffect => ({
  kind: "cell",
  recordId: RECORD_ID,
  fieldId: FIELD_ID,
  value,
  version,
  actorId: ACTOR_ID,
  ...(opId === undefined ? {} : { opId }),
  overwritten,
  ...(previousValue === undefined ? {} : { previousValue }),
  ...(mergeReport === undefined ? {} : { mergeReport }),
});

/** 握手帧的两条影响：hello（心跳）先于 ready，渲染层两者都要能看见。 */
const HELLO: BridgeEffect = {
  kind: "hello",
  seq: 12,
  heartbeatSeconds: 20,
  sessionId: "01JGZ7Z9K4QW3T5B8N2M6P1RZG",
  resumeFrom: null,
};

describe("协同桥的黄金样例", () => {
  it("场景清单覆盖握手、单条、分块、空洞、快照、冲突、错误、视图与在线状态", () => {
    expect(GOLDEN_SCENARIOS.map((scenario) => scenario.name)).toEqual([
      "握手与单条写入",
      "增量分块补齐",
      "空洞触发补齐并按序应用",
      "超窗转快照",
      "冲突与错误",
      "视图配置与删除",
      "在线状态",
    ]);
  });

  it("握手与单条写入：序号推进到 13，重复投递不再产生影响", () => {
    const [handshake, singleOp, duplicate] = scenario(0).frames;
    const { bridge, step } = open();

    expect(step(handshake!)).toEqual([HELLO, { kind: "status", status: "ready" }]);
    expect(step(singleOp!)).toEqual([
      { kind: "acknowledged", opId: "c1" },
      CELL("a\nb", 7, "c1", "a", false, {
        conflict_count: 1,
        conflicts: [{ paragraph: 1, base: "x", client: "y", server: "z" }],
      }),
    ]);
    expect(bridge.state.lastSeq).toBe(13);

    expect(step(duplicate!)).toEqual([]);
    expect(bridge.state.lastSeq).toBe(13);
    expect(bridge.status).toBe("ready");
  });

  it("增量分块补齐：块内按序应用，has_more 结束时回到就绪", () => {
    const [handshake, chunkOne, chunkTwo] = scenario(1).frames;
    const { bridge, step } = open();

    expect(step(handshake!)).toEqual([HELLO, { kind: "status", status: "ready" }]);
    expect(step(chunkOne!)).toEqual([
      CELL("b", 8, undefined, "a", true),
      { kind: "record-deleted", recordId: OTHER_RECORD_ID, version: 2, actorId: ACTOR_ID },
      { kind: "status", status: "catching-up" },
    ]);
    expect(bridge.state.lastSeq).toBe(14);

    expect(step(chunkTwo!)).toEqual([
      { kind: "record-restored", recordId: OTHER_RECORD_ID, version: 3, actorId: ACTOR_ID },
      { kind: "status", status: "ready" },
    ]);
    expect(bridge.state.lastSeq).toBe(15);
  });

  it("空洞触发补齐：越序帧不应用，从最后序号 resume 后按序补回", () => {
    const [handshake, ahead, fill] = scenario(2).frames;
    const { bridge, sent, step } = open();

    expect(step(handshake!)).toEqual([HELLO, { kind: "status", status: "ready" }]);
    expect(step(ahead!)).toEqual([
      { kind: "gap", from: 13 },
      { kind: "status", status: "gap" },
      { kind: "status", status: "catching-up" },
    ]);
    // 越序帧没有被应用，序号停在 12。
    expect(bridge.state.lastSeq).toBe(12);
    // 协议要求客户端从最后收到的序号续上，而不是从头开始。
    expect(sent).toEqual([{ type: "resume", since: 12 }]);

    expect(step(fill!)).toEqual([
      CELL("b", 8, undefined, "a"),
      CELL("c", 9, undefined, "b"),
      { kind: "acknowledged", opId: "c9" },
      CELL("d", 10, "c9", "c"),
      { kind: "status", status: "ready" },
    ]);
    expect(bridge.state.lastSeq).toBe(15);
  });

  it("超窗转快照：snapshot_required 后分块快照，最后一块才推进序号", () => {
    const [handshake, required, chunkOne, chunkTwo] = scenario(3).frames;
    const { bridge, step } = open();

    expect(step(handshake!)).toEqual([HELLO, { kind: "status", status: "ready" }]);
    expect(step(required!)).toEqual([
      { kind: "snapshot-required", since: 12, oldestSeq: 40 },
      { kind: "status", status: "catching-up" },
    ]);
    expect(step(chunkOne!)).toEqual([
      {
        kind: "snapshot",
        seq: 60,
        chunk: 1,
        totalChunks: 2,
        records: [{ id: RECORD_ID, table_id: TABLE_ID, data: { [FIELD_ID]: "a" }, version: 1 }],
        done: false,
      },
    ]);
    expect(bridge.state.lastSeq).toBe(12);

    expect(step(chunkTwo!)).toEqual([
      {
        kind: "snapshot",
        seq: 60,
        chunk: 2,
        totalChunks: 2,
        records: [
          { id: OTHER_RECORD_ID, table_id: TABLE_ID, data: { [FIELD_ID]: "b" }, version: 1 },
        ],
        done: true,
      },
      { kind: "status", status: "ready" },
    ]);
    expect(bridge.state.lastSeq).toBe(60);
  });

  it("冲突与错误：冲突有明确结果，随后对齐的帧让状态回到就绪", () => {
    const [handshake, conflict, later, error] = scenario(4).frames;
    const { bridge, step } = open();

    expect(step(handshake!)).toEqual([HELLO, { kind: "status", status: "ready" }]);
    expect(step(conflict!)).toEqual([
      {
        kind: "conflict",
        recordId: RECORD_ID,
        fieldId: FIELD_ID,
        reason: "base_version_ahead",
        currentVersion: 9,
        currentValue: "server",
      },
      { kind: "status", status: "conflict" },
    ]);
    expect(step(later!)).toEqual([
      { kind: "acknowledged", opId: "c2" },
      CELL("c", 9, "c2", "b"),
      { kind: "status", status: "ready" },
    ]);
    expect(step(error!)).toEqual([
      { kind: "error", code: "validation.invalid", message: "unknown frame type" },
      { kind: "status", status: "error" },
    ]);
    expect(bridge.state.lastSeq).toBe(13);
  });

  it("视图配置与删除：按自身版本收敛，删除不递增版本也生效", () => {
    const [handshake, first, second, deletion] = scenario(5).frames;
    const { bridge, step } = open();

    expect(step(handshake!)).toEqual([HELLO, { kind: "status", status: "ready" }]);
    expect(step(first!)).toEqual([
      {
        kind: "view",
        viewId: VIEW_ID,
        version: 7,
        config: {
          row_height: "tall",
          fields: [{ field: FIELD_ID, hidden: false }],
          group: [FIELD_ID],
          form: {},
        },
      },
    ]);
    expect(bridge.viewState(VIEW_ID)).toMatchObject({ version: 7 });

    expect(step(second!)).toMatchObject([{ kind: "view", version: 8 }]);
    expect(step(deletion!)).toEqual([{ kind: "view", viewId: VIEW_ID, version: 8, config: null }]);
    expect(bridge.viewState(VIEW_ID)).toEqual({ version: 8, config: null });
    // 视图帧不占表序号。
    expect(bridge.state.lastSeq).toBe(12);
  });

  it("在线状态：按用户聚合的 presence 直接成为本地影响", () => {
    const [, presence] = scenario(6).frames;
    const { step } = open();

    expect(step(presence!)).toEqual([
      { kind: "presence", users: [{ userId: ACTOR_ID, state: "active" }], at: AT },
    ]);
  });

  it("冲突原因只有协议定义的两种", () => {
    const { step } = open();
    expect(step(CONFLICT_BASE_AHEAD)[0]).toMatchObject({
      kind: "conflict",
      reason: "base_version_ahead",
    });
  });
});
