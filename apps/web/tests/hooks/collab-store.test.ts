import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CollabConnectionStore } from "@/hooks/collab/store";
import { clearSession, setSession } from "@/lib/session";

import { FakeSocket } from "./collab-fakes";

function hello(seq: number): string {
  return JSON.stringify({
    type: "hello",
    table_id: "tbl-1",
    seq,
    session_id: "s-1",
    heartbeat_seconds: 20,
    resume_max_ops: 10000,
  });
}

const OP_13 = JSON.stringify({
  type: "op_applied",
  seq: 13,
  record_id: "rec-1",
  field_id: "f-1",
  value: "b",
  previous_value: "a",
  overwritten: false,
  version: 4,
  actor_id: "u-1",
});

function setup() {
  const sockets: FakeSocket[] = [];
  const store = new CollabConnectionStore("tbl-1", {
    createSocket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    origin: "http://localhost:5173",
    backoff: { initialMs: 10, maxMs: 10, jitter: 0.2, random: () => 0.5 },
  });
  return { store, sockets };
}

beforeEach(() => {
  vi.useFakeTimers();
  setSession({ accessToken: "tok", refreshToken: "refresh" });
});

afterEach(() => {
  vi.useRealTimers();
  clearSession();
});

describe("协同连接状态容器", () => {
  it("重连时先补最后序号，再放行新帧", async () => {
    const { store, sockets } = setup();
    store.start();
    sockets[0]?.open();
    sockets[0]?.message(hello(12));
    sockets[0]?.message(OP_13);
    expect(store.getSnapshot().sync).toBe("ready");
    expect(store.getSnapshot().writeMode).toBe("realtime");

    sockets[0]?.serverClose(1001, "idle.timeout");
    await vi.advanceTimersByTimeAsync(20);
    expect(sockets).toHaveLength(2);

    sockets[1]?.open();
    sockets[1]?.message(hello(15));

    // 新连接上的第一帧必须是 resume(13)：补齐排在待发写入之前。
    expect(JSON.parse(sockets[1]?.sent[0] ?? "{}")).toEqual({ type: "resume", since: 13 });
    // 补齐完成前停在 catching-up：写入由调用方退回 REST。
    expect(store.getSnapshot().sync).toBe("catching-up");
    expect(store.getSnapshot().writeMode).toBe("catching-up");
    sockets[1]?.message(JSON.stringify({ type: "ops", ops: [], has_more: false }));
    expect(store.getSnapshot().sync).toBe("ready");
    expect(store.getSnapshot().writeMode).toBe("realtime");
    expect(store.getSnapshot().status).toBe("ready");
    store.stop();
  });

  it("没有缺口时不发 resume", async () => {
    const { store, sockets } = setup();
    store.start();
    sockets[0]?.open();
    sockets[0]?.message(hello(12));
    sockets[0]?.serverClose(1001, "idle.timeout");

    await vi.advanceTimersByTimeAsync(20);
    sockets[1]?.open();
    sockets[1]?.message(hello(12));

    expect(sockets[1]?.sent).toEqual([]);
    store.stop();
  });

  it("握手后暴露心跳间隔；停掉连接回到 idle", () => {
    const { store, sockets } = setup();
    store.start();
    sockets[0]?.open();
    sockets[0]?.message(hello(12));
    expect(store.getSnapshot().heartbeatSeconds).toBe(20);

    store.stop();
    expect(store.getSnapshot()).toMatchObject({ status: "idle", ready: false, sync: "idle" });
  });

  it("4403 关闭原因进快照，供界面说明权限或表状态", () => {
    const { store, sockets } = setup();
    store.start();
    sockets[0]?.open();
    sockets[0]?.message(hello(12));
    sockets[0]?.serverClose(4403, "perm.revoked");

    expect(store.getSnapshot()).toMatchObject({
      status: "forbidden",
      forbiddenReason: "perm.revoked",
      writeMode: "forbidden",
    });
    store.stop();
  });
});
