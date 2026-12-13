import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CellTextDoc } from "@onp/collab-client";

import { useCellWrite } from "@/hooks/useCellWrite";
import { useCollabConnection } from "@/hooks/useCollabConnection";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import type { CellCommitResult } from "@/grid/types";
import type { ApiFetchOptions } from "@/lib/api";
import { queryKeys } from "@/lib/queryKeys";
import { clearSession, setSession } from "@/lib/session";

import { FakeSocket } from "./collab-fakes";

const RECORD = {
  id: "rec-1",
  table_id: "tbl-1",
  version: 3,
  data: { title: "旧值" },
};

const PAGE = queryKeys.recordsPage("tbl-1", { kind: "offset", offset: 0 });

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

interface Call {
  path: string;
  method: string;
}

function setup() {
  const sockets: FakeSocket[] = [];
  const calls: Call[] = [];
  const transport = (async (path: string, options: ApiFetchOptions = {}) => {
    calls.push({ path, method: (options.method ?? "GET").toUpperCase() });
    if (path.includes("/records?")) return { items: [{ ...RECORD }], total: 1 };
    if (path.includes("/records/rec-1")) {
      return { ...RECORD, version: 4, data: { title: "REST 改后" } };
    }
    throw new Error("未预期的请求：" + path);
  }) as ApiTransport;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(PAGE, { items: [{ ...RECORD }], total: 1 });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(TransportProvider, { value: transport }, children),
    );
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
      const write = useCellWrite("tbl-1", collab);
      return { collab, write };
    },
    { wrapper },
  );
  return { ...view, sockets, calls, queryClient };
}

function page(queryClient: QueryClient): {
  items: { data: Record<string, unknown>; version: number }[];
} {
  return queryClient.getQueryData(PAGE) as {
    items: { data: Record<string, unknown>; version: number }[];
  };
}

beforeEach(() => {
  setSession({ accessToken: "tok", refreshToken: "refresh" });
});

afterEach(() => {
  act(() => clearSession());
});

describe("单元格写入走协同", () => {
  it("就绪后提交 op，本地先显示草稿，收到 op_applied 才确认并写入版本", async () => {
    const { result, sockets, queryClient } = setup();
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0]?.open());
    act(() => sockets[0]?.message(hello()));
    expect(result.current.collab.ready).toBe(true);
    expect(result.current.collab.writeMode).toBe("realtime");

    let outcome: Promise<CellCommitResult> | null = null;
    act(() => {
      outcome = result.current.write.writeCell("rec-1", 3, "title", "改后");
    });

    const sent = sockets[0]?.sent.at(-1) ?? "{}";
    const op = JSON.parse(sent) as {
      id: string;
      type: string;
      value: unknown;
      base_version: number;
    };
    expect(op).toMatchObject({
      type: "op",
      record_id: "rec-1",
      field_id: "title",
      base_version: 3,
      value: "改后",
    });
    // 确认之前就有本地草稿。
    expect(page(queryClient).items[0]?.data.title).toBe("改后");

    act(() =>
      sockets[0]?.message(
        JSON.stringify({
          type: "op_applied",
          seq: 13,
          record_id: "rec-1",
          field_id: "title",
          value: "改后",
          previous_value: "旧值",
          overwritten: false,
          version: 4,
          actor_id: "u-1",
          op_id: op.id,
        }),
      ),
    );
    await act(async () => {
      await outcome;
    });

    expect(page(queryClient).items[0]?.version).toBe(4);
    expect(result.current.write.notice).toBeNull();
  });

  it("未就绪时退回 REST，并在状态里标成非实时", async () => {
    const { result, calls } = setup();
    expect(result.current.collab.writeMode).toBe("rest");

    let outcome: CellCommitResult | null = null;
    await act(async () => {
      outcome = await result.current.write.writeCell("rec-1", 3, "title", "改后");
    });

    expect(outcome).toEqual({ ok: true });
    expect(
      calls.some((call) => call.method === "PATCH" && call.path.endsWith("/records/rec-1")),
    ).toBe(true);
  });

  it("冲突帧把服务端值写回缓存，并让这次提交失败", async () => {
    const { result, sockets, queryClient } = setup();
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0]?.open());
    act(() => sockets[0]?.message(hello()));

    let outcome: Promise<CellCommitResult> | null = null;
    act(() => {
      outcome = result.current.write.writeCell("rec-1", 3, "title", "我的值");
    });
    act(() =>
      sockets[0]?.message(
        JSON.stringify({
          type: "conflict",
          record_id: "rec-1",
          field_id: "title",
          reason: "base_version_ahead",
          current_version: 5,
          current_value: "他人值",
        }),
      ),
    );

    let resultValue: CellCommitResult | null = null;
    await act(async () => {
      resultValue = await outcome;
    });
    expect(resultValue).toEqual({ ok: false, reason: "记录已被他人修改，已显示服务端值" });
    expect(page(queryClient).items[0]?.data.title).toBe("他人值");
    expect(page(queryClient).items[0]?.version).toBe(5);
    expect(result.current.write.notice).toMatchObject({
      source: "write",
      message: "写入冲突：记录已被他人修改，已显示服务端值，已重新载入当前页",
    });
  });

  it("远端 op_applied 直接更新缓存，不重取整页", async () => {
    const { result, sockets, queryClient } = setup();
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0]?.open());
    act(() => sockets[0]?.message(hello()));

    act(() =>
      sockets[0]?.message(
        JSON.stringify({
          type: "op_applied",
          seq: 13,
          record_id: "rec-1",
          field_id: "title",
          value: "别人改的",
          previous_value: "旧值",
          overwritten: true,
          version: 7,
          actor_id: "u-2",
        }),
      ),
    );

    expect(page(queryClient).items[0]?.data.title).toBe("别人改的");
    expect(page(queryClient).items[0]?.version).toBe(7);
    expect(result.current.collab.writeMode).toBe("realtime");
  });

  it("自己的写入覆盖了他人同时提交的值时给出提示", async () => {
    const { result, sockets } = setup();
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0]?.open());
    act(() => sockets[0]?.message(hello()));

    let outcome: Promise<CellCommitResult> | null = null;
    act(() => {
      outcome = result.current.write.writeCell("rec-1", 3, "title", "我的值");
    });
    const op = JSON.parse(sockets[0]?.sent.at(-1) ?? "{}") as { id: string };

    act(() =>
      sockets[0]?.message(
        JSON.stringify({
          type: "op_applied",
          seq: 13,
          record_id: "rec-1",
          field_id: "title",
          value: "我的值",
          previous_value: "他人值",
          overwritten: true,
          version: 4,
          actor_id: "u-1",
          op_id: op.id,
        }),
      ),
    );
    await act(async () => {
      await outcome;
    });

    expect(result.current.write.notice).toMatchObject({
      source: "write",
      message: "已覆盖他人同时提交的修改",
    });
  });

  it("文本单元格：编辑会话建文档，提交带 text_update；结束后退回普通值", async () => {
    const { result, sockets } = setup();
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0]?.open());
    act(() => sockets[0]?.message(hello()));

    act(() => result.current.write.beginText("rec-1", "title"));
    const stateFrame = JSON.parse(sockets[0]?.sent.at(-1) ?? "{}") as { type: string };
    expect(stateFrame.type).toBe("text_state");

    const seed = new CellTextDoc();
    seed.insert("旧值");
    const update = seed.updateSince("");
    seed.destroy();
    act(() =>
      sockets[0]?.message(
        JSON.stringify({
          type: "text_snapshot",
          record_id: "rec-1",
          field_id: "title",
          update,
          seq: 12,
          version: 3,
        }),
      ),
    );

    let outcome: Promise<CellCommitResult> | null = null;
    act(() => {
      outcome = result.current.write.writeCell("rec-1", 3, "title", "旧值改");
    });
    const op = JSON.parse(sockets[0]?.sent.at(-1) ?? "{}") as {
      id: string;
      value: unknown;
      text_update?: string;
    };
    expect(op.value).toBe("旧值改");
    expect(op.text_update).toBeTruthy();

    act(() =>
      sockets[0]?.message(
        JSON.stringify({
          type: "op_applied",
          seq: 13,
          record_id: "rec-1",
          field_id: "title",
          value: "旧值改",
          previous_value: "旧值",
          overwritten: false,
          version: 4,
          actor_id: "u-1",
          op_id: op.id,
        }),
      ),
    );
    await act(async () => {
      await outcome;
    });

    // 编辑会话结束后文档销毁：下一次提交回到普通值（段落级合并）。
    act(() => result.current.write.endText("rec-1", "title"));
    let next: Promise<CellCommitResult> | null = null;
    act(() => {
      next = result.current.write.writeCell("rec-1", 4, "title", "再改");
    });
    const plain = JSON.parse(sockets[0]?.sent.at(-1) ?? "{}") as {
      id: string;
      text_update?: string;
    };
    expect(plain.text_update).toBeUndefined();
    act(() =>
      sockets[0]?.message(
        JSON.stringify({
          type: "op_applied",
          seq: 14,
          record_id: "rec-1",
          field_id: "title",
          value: "再改",
          previous_value: "旧值改",
          overwritten: false,
          version: 5,
          actor_id: "u-1",
          op_id: plain.id,
        }),
      ),
    );
    await act(async () => {
      await next;
    });
  });

  it("确认超时按失败结算并重取当前页", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { result, sockets } = setup();
      await waitFor(() => expect(sockets).toHaveLength(1));
      act(() => sockets[0]?.open());
      act(() => sockets[0]?.message(hello()));

      let outcome: Promise<CellCommitResult> | null = null;
      act(() => {
        outcome = result.current.write.writeCell("rec-1", 3, "title", "改后");
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8_000);
      });
      let value: CellCommitResult | null = null;
      await act(async () => {
        value = await outcome;
      });
      expect(value).toMatchObject({ ok: false });
      expect(result.current.write.notice).toMatchObject({
        source: "write",
        message: "写入失败：协同确认超时，已重新载入当前页",
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
