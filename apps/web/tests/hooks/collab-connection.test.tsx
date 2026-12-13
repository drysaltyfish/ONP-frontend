import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { BridgeEffect } from "@onp/collab-client";

import { useCollabConnection } from "@/hooks/useCollabConnection";
import { clearSession, setSession } from "@/lib/session";

import { FakeSocket } from "./collab-fakes";

function hello(tableId: string, seq = 0): string {
  return JSON.stringify({
    type: "hello",
    table_id: tableId,
    seq,
    session_id: "session-1",
    heartbeat_seconds: 20,
    resume_max_ops: 10000,
  });
}

function setup() {
  const sockets: FakeSocket[] = [];
  const view = renderHook(
    ({ tableId }: { tableId: string }) =>
      useCollabConnection(tableId, {
        createSocket: (url) => {
          const socket = new FakeSocket(url);
          sockets.push(socket);
          return socket;
        },
        origin: "http://localhost:5173",
      }),
    { initialProps: { tableId: "tbl-1" } },
  );
  return { ...view, sockets };
}

beforeEach(() => {
  setSession({ accessToken: "tok", refreshToken: "refresh" });
});

afterEach(() => {
  // 会话结束会通知仍挂载的连接：用 act 包住，避免测试清理阶段触发未包裹的状态更新。
  act(() => clearSession());
});

describe("协同连接 hook", () => {
  it("建连只带表与令牌，收到 hello 才就绪", async () => {
    const { result, sockets } = setup();
    await waitFor(() => expect(sockets).toHaveLength(1));

    expect(sockets[0]?.url).toContain("/v1/collab?table_id=tbl-1");
    expect(sockets[0]?.url).toContain("access_token=tok");
    expect(result.current.status).toBe("connecting");
    expect(result.current.ready).toBe(false);

    act(() => sockets[0]?.open());
    expect(result.current.status).toBe("open");
    expect(result.current.ready).toBe(false);

    act(() => sockets[0]?.message(hello("tbl-1")));
    expect(result.current.status).toBe("ready");
    expect(result.current.ready).toBe(true);
    expect(result.current.writeMode).toBe("realtime");
  });

  it("桥把帧翻成影响交给订阅者，订阅随表切换重建", async () => {
    const { result, sockets, rerender } = setup();
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0]?.open());
    act(() => sockets[0]?.message(hello("tbl-1")));

    const effects: BridgeEffect[] = [];
    act(() => {
      result.current.subscribe((effect) => effects.push(effect));
    });
    act(() =>
      sockets[0]?.message(
        JSON.stringify({
          type: "presence",
          users: [{ user_id: "u-1", state: "active" }],
          at: "2026-12-13T10:00:00Z",
        }),
      ),
    );
    expect(effects.some((effect) => effect.kind === "presence")).toBe(true);

    rerender({ tableId: "tbl-2" });
    await waitFor(() => expect(sockets).toHaveLength(2));
    expect(sockets[0]?.closed?.code).toBe(1000);
    expect(sockets[1]?.url).toContain("table_id=tbl-2");
  });

  it("卸载时关闭连接，不再重连", async () => {
    const { sockets, unmount } = setup();
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0]?.open());
    act(() => sockets[0]?.message(hello("tbl-1")));

    unmount();
    expect(sockets[0]?.closed?.code).toBe(1000);
  });

  it("没有令牌时不建连", async () => {
    clearSession();
    const { result, sockets } = setup();
    await waitFor(() => expect(result.current.status).toBe("offline"));
    expect(sockets).toHaveLength(0);
  });
});
