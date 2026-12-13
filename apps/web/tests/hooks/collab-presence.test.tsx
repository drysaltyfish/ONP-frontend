import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useCollabConnection } from "@/hooks/useCollabConnection";
import { useCollabPresence } from "@/hooks/useCollabPresence";
import { clearSession, setSession } from "@/lib/session";

import { FakeSocket } from "./collab-fakes";

function hello(): string {
  return JSON.stringify({
    type: "hello",
    table_id: "tbl-1",
    seq: 12,
    session_id: "s-1",
    heartbeat_seconds: 20,
    resume_max_ops: 10000,
  });
}

function setup() {
  const sockets: FakeSocket[] = [];
  const view = renderHook(
    () => {
      const collab = useCollabConnection("tbl-1", {
        createSocket: (url) => {
          const socket = new FakeSocket(url);
          sockets.push(socket);
          return socket;
        },
        origin: "http://localhost:5173",
      });
      const presence = useCollabPresence(collab);
      return { collab, presence };
    },
    { initialProps: {} },
  );
  return { ...view, sockets };
}

async function ready(sockets: FakeSocket[]) {
  await waitFor(() => expect(sockets).toHaveLength(1));
  act(() => sockets[0]?.open());
  act(() => sockets[0]?.message(hello()));
}

beforeEach(() => {
  setSession({ accessToken: "tok", refreshToken: "refresh" });
});

afterEach(() => {
  act(() => clearSession());
});

describe("在线状态与光标", () => {
  it("presence 帧变成成员列表，光标按用户保留最新一格", async () => {
    const { result, sockets } = setup();
    await ready(sockets);

    act(() =>
      sockets[0]?.message(
        JSON.stringify({
          type: "presence",
          users: [
            { user_id: "u-1", state: "active" },
            { user_id: "u-2", state: "active" },
          ],
          at: "2026-12-13T10:00:00Z",
        }),
      ),
    );
    expect(result.current.presence.users).toEqual([
      { userId: "u-1", state: "active" },
      { userId: "u-2", state: "active" },
    ]);

    act(() =>
      sockets[0]?.message(
        JSON.stringify({
          type: "cursor",
          user_id: "u-2",
          record_id: "rec-1",
          field_id: "f-1",
          offset: 0,
        }),
      ),
    );
    expect(result.current.presence.cursors.size).toBe(1);

    act(() =>
      sockets[0]?.message(
        JSON.stringify({
          type: "cursor",
          user_id: "u-1",
          record_id: "rec-1",
          field_id: "f-1",
          offset: 2,
        }),
      ),
    );
    expect(result.current.presence.cursors.get("rec-1:f-1")).toEqual([
      { userId: "u-2", recordId: "rec-1", fieldId: "f-1" },
      { userId: "u-1", recordId: "rec-1", fieldId: "f-1" },
    ]);

    // 同一用户移到另一格：旧格不再留下残影。
    act(() =>
      sockets[0]?.message(
        JSON.stringify({
          type: "cursor",
          user_id: "u-1",
          record_id: "rec-2",
          field_id: "f-1",
          offset: 0,
        }),
      ),
    );
    expect(result.current.presence.cursors.get("rec-1:f-1")).toEqual([
      { userId: "u-2", recordId: "rec-1", fieldId: "f-1" },
    ]);
    expect(result.current.presence.cursors.get("rec-2:f-1")).toEqual([
      { userId: "u-1", recordId: "rec-2", fieldId: "f-1" },
    ]);
  });

  it("发送光标按 100ms 节流，同格连点只发一次", async () => {
    const { result, sockets } = setup();
    await ready(sockets);
    const sentBefore = sockets[0]?.sent.length ?? 0;

    act(() => {
      result.current.presence.sendCursor("rec-1", "f-1");
      result.current.presence.sendCursor("rec-1", "f-1");
    });
    const cursors = () =>
      (sockets[0]?.sent ?? []).slice(sentBefore).map((raw) => JSON.parse(raw) as { type: string });
    expect(cursors().filter((frame) => frame.type === "cursor")).toHaveLength(1);

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 120));
    });
    act(() => result.current.presence.sendCursor("rec-2", "f-1"));
    expect(cursors().filter((frame) => frame.type === "cursor")).toHaveLength(2);
  });

  it("断线清空成员与光标", async () => {
    const { result, sockets } = setup();
    await ready(sockets);
    act(() =>
      sockets[0]?.message(
        JSON.stringify({
          type: "presence",
          users: [{ user_id: "u-1", state: "active" }],
          at: "2026-12-13T10:00:00Z",
        }),
      ),
    );
    expect(result.current.presence.users).toHaveLength(1);

    act(() => sockets[0]?.serverClose(1001, "idle.timeout"));
    expect(result.current.presence.users).toHaveLength(0);
    expect(result.current.presence.cursors.size).toBe(0);
  });
});
