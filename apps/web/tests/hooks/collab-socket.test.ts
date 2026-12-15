import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CollabSocket, collabSocketUrl, type CollabSocketOptions } from "@/hooks/collab/socket";

import { FakeSocket } from "./collab-fakes";

function setup(overrides: Partial<CollabSocketOptions> = {}) {
  const sockets: FakeSocket[] = [];
  const statuses: string[] = [];
  const forbidden: string[] = [];
  const socket = new CollabSocket({
    tableId: "tbl-1",
    getToken: () => "tok",
    createSocket: (url) => {
      const created = new FakeSocket(url);
      sockets.push(created);
      return created;
    },
    onFrame: () => {},
    onStatus: (snapshot) => statuses.push(snapshot.status),
    onForbidden: (reason) => forbidden.push(reason),
    backoff: { random: () => 0.5 },
    origin: "http://localhost:5173",
    ...overrides,
  });
  return { socket, sockets, statuses, forbidden };
}

describe("协同 WebSocket 适配层", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("URL 同时带表与令牌，令牌放在查询串里（浏览器不能给握手加头）", () => {
    const url = collabSocketUrl("tbl/1", "tok en", "https://onp.example.com");
    expect(url).toBe("wss://onp.example.com/v1/collab?table_id=tbl%2F1&access_token=tok%20en");
  });

  it("hello 之前业务帧排队，presence 与 cursor 直接丢弃并计数", () => {
    const { socket, sockets } = setup();
    socket.start();
    expect(socket.status).toBe("connecting");
    sockets[0]?.open();
    expect(socket.status).toBe("open");

    socket.send({ type: "presence", state: "active" });
    socket.send({ type: "cursor", record_id: "rec-1", field_id: "f-1", offset: 3 });
    socket.send({
      type: "op",
      id: "c1",
      record_id: "rec-1",
      field_id: "f-1",
      base_version: 2,
      value: "改后",
    });

    expect(sockets[0]?.sent).toHaveLength(0);
    expect(socket.snapshot().droppedOutbound).toBe(2);
    expect(socket.snapshot().buffered).toBe(1);

    socket.notifyReady();
    expect(socket.status).toBe("ready");
    expect(socket.snapshot().buffered).toBe(0);
    expect(sockets[0]?.sent).toHaveLength(1);
    expect(JSON.parse(sockets[0]?.sent[0] ?? "{}").type).toBe("op");
  });

  it("断开后按指数退避重连，收到 hello 后计数归零", async () => {
    const { socket, sockets } = setup();
    socket.start();
    sockets[0]?.open();
    socket.notifyReady();

    sockets[0]?.serverClose(1001, "idle.timeout");
    expect(socket.status).toBe("reconnecting");
    expect(socket.snapshot().reconnectAttempt).toBe(1);

    await vi.advanceTimersByTimeAsync(999);
    expect(sockets).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sockets).toHaveLength(2);

    sockets[1]?.open();
    socket.notifyReady();
    expect(socket.status).toBe("ready");
    expect(socket.snapshot().reconnectAttempt).toBe(0);
  });

  it("4403 不重连，并带原因交给调用方降级", async () => {
    const { socket, sockets, forbidden } = setup();
    socket.start();
    sockets[0]?.open();
    socket.notifyReady();

    sockets[0]?.serverClose(4403, "perm.revoked");
    expect(socket.status).toBe("forbidden");
    expect(forbidden).toEqual(["perm.revoked"]);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(1);
  });

  it("连续两次握手失败后显式刷新一次令牌，再用新令牌重连", async () => {
    const refreshToken = vi.fn<() => Promise<boolean>>(async () => true);
    const { socket, sockets } = setup({ refreshToken });
    socket.start();
    sockets[0]?.serverClose(1006, "");

    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(2);
    sockets[1]?.serverClose(1006, "");

    await vi.advanceTimersByTimeAsync(0);
    expect(refreshToken).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sockets).toHaveLength(3);
  });

  it("刷新失败只标记离线并继续退避，不在这里登出", async () => {
    const refreshToken = vi.fn<() => Promise<boolean>>(async () => false);
    const { socket, sockets, forbidden } = setup({ refreshToken });
    socket.start();
    sockets[0]?.serverClose(1006, "");
    await vi.advanceTimersByTimeAsync(1_000);
    sockets[1]?.serverClose(1006, "");
    await vi.advanceTimersByTimeAsync(1);

    expect(socket.status).toBe("offline");
    expect(forbidden).toEqual([]);

    await vi.advanceTimersByTimeAsync(4_000);
    expect(sockets.length).toBeGreaterThanOrEqual(3);
  });

  it("等不到 hello 时主动放弃并重连，不把界面吊在「open」", async () => {
    const { socket, sockets } = setup();
    socket.start();
    sockets[0]?.open();

    await vi.advanceTimersByTimeAsync(10_000);
    expect(sockets[0]?.closed?.code).toBe(4000);
    expect(socket.status).toBe("reconnecting");

    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(2);
  });

  it("坏帧与非文本帧只记账，不断开连接", () => {
    const { socket, sockets } = setup({
      onFrame: () => {
        throw new Error("坏帧");
      },
    });
    socket.start();
    sockets[0]?.open();
    socket.notifyReady();

    sockets[0]?.message({ binary: true });
    sockets[0]?.message("not json");

    expect(socket.snapshot().droppedInbound).toBe(2);
    expect(socket.status).toBe("ready");
  });

  it("stop 之后不再重连", async () => {
    const { socket, sockets } = setup();
    socket.start();
    sockets[0]?.open();
    socket.stop();

    expect(socket.status).toBe("idle");
    expect(sockets[0]?.closed?.code).toBe(1000);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(1);
  });

  it("没有令牌时不建连，状态停在 offline", () => {
    const { socket, sockets } = setup({ getToken: () => null });
    socket.start();
    expect(socket.status).toBe("offline");
    expect(sockets).toHaveLength(0);
  });

  it("刷新后 access 令牌还没进内存：先续一次再建连，界面才不会一直「非实时」", async () => {
    let token: string | null = null;
    const refreshToken = vi.fn<() => Promise<boolean>>(async () => {
      token = "tok-2";
      return true;
    });
    const { socket, sockets } = setup({ getToken: () => token, refreshToken });

    socket.start();
    // 续期在飞时是 connecting，不是 offline：界面的「非实时」提示不该在这一瞬间闪。
    expect(socket.status).toBe("connecting");
    expect(refreshToken).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(0);
    expect(sockets).toHaveLength(1);
    expect(sockets[0]?.url).toContain("access_token=tok-2");
  });

  it("续不上令牌时不建连，停在 offline", async () => {
    const refreshToken = vi.fn<() => Promise<boolean>>(async () => false);
    const { socket, sockets } = setup({ getToken: () => null, refreshToken });

    socket.start();
    await vi.advanceTimersByTimeAsync(0);

    expect(refreshToken).toHaveBeenCalledTimes(1);
    expect(sockets).toHaveLength(0);
    expect(socket.status).toBe("offline");
  });
});
function op(id: string) {
  return {
    type: "op" as const,
    id,
    record_id: "rec-1",
    field_id: "f-1",
    base_version: 1,
    value: id,
  };
}

describe("出站队列与限额", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("队列满时拒绝而不是静默丢帧", () => {
    const { socket, sockets } = setup({ limits: { maxQueued: 1 } });
    socket.start();
    sockets[0]?.open();

    expect(socket.send(op("a"))).toEqual({ ok: true });
    expect(socket.send(op("b"))).toEqual({
      ok: false,
      reason: "queue-overflow",
      depth: 1,
      maxQueue: 1,
    });
    expect(socket.snapshot().buffered).toBe(1);
    expect(socket.snapshot().droppedOutbound).toBe(1);

    socket.notifyReady();
    expect(sockets[0]?.sent).toHaveLength(1);
  });

  it("单帧超过字节上限时拒绝并带限额", () => {
    const { socket, sockets } = setup({ limits: { maxFrameBytes: 40 } });
    socket.start();
    sockets[0]?.open();
    socket.notifyReady();

    const outcome = socket.send(op("a"));
    expect(outcome).toMatchObject({ ok: false, reason: "frame-too-large", maxBytes: 40 });
    expect(sockets[0]?.sent).toHaveLength(0);
    expect(socket.snapshot().droppedOutbound).toBe(1);
  });

  it("令牌用尽时排队，补充后继续发", async () => {
    const { socket, sockets } = setup({ limits: { burst: 1, perSecond: 1 } });
    socket.start();
    sockets[0]?.open();
    socket.notifyReady();

    expect(socket.send(op("a"))).toEqual({ ok: true });
    expect(socket.send(op("b"))).toEqual({ ok: true });
    expect(sockets[0]?.sent).toHaveLength(1);
    expect(socket.snapshot().buffered).toBe(1);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets[0]?.sent).toHaveLength(2);
    expect(JSON.parse(sockets[0]?.sent[1] ?? "{}").value).toBe("b");
    expect(socket.snapshot().buffered).toBe(0);
  });

  it("4403 之后不再收帧：提交能立刻知道发不出去", () => {
    const { socket, sockets } = setup();
    socket.start();
    sockets[0]?.open();
    socket.notifyReady();
    sockets[0]?.serverClose(4403, "perm.revoked");

    expect(socket.send(op("a"))).toEqual({ ok: false, reason: "not-ready" });
  });

  it("未就绪时瞬时帧直接丢弃，但不算发送失败", () => {
    const { socket, sockets } = setup();
    socket.start();
    sockets[0]?.open();

    expect(socket.send({ type: "presence", state: "active" })).toEqual({ ok: true });
    expect(socket.snapshot().droppedOutbound).toBe(1);
    expect(socket.snapshot().buffered).toBe(0);
  });
});
