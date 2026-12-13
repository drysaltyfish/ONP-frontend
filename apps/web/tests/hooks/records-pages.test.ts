import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { useRecordsPages } from "@/hooks/useRecordsPages";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import type { ApiFetchOptions } from "@/lib/api";

/**
 * 看板取数的分页接缝（票 m2-frontend-13）：
 * 分组视图只走 offset、不返回 next_cursor，看板按页**追加**而不是替换当前页。
 * 这里断言的是请求形状（offset 递进、不带 cursor）与累积结果，与后端 docs/views.md 的分页规则对齐。
 */
interface Call {
  path: string;
}

function createTransport() {
  const calls: Call[] = [];
  const transport = (async (path: string, _options: ApiFetchOptions = {}) => {
    calls.push({ path });
    const params = new URLSearchParams(path.slice(path.indexOf("?") + 1));
    if (params.has("cursor")) throw new Error("分组视图不接受 cursor：" + path);
    const offset = Number(params.get("offset") ?? "0");
    if (offset === 0) {
      return {
        items: [{ id: "rec-1" }, { id: "rec-2" }],
        total: 120,
        groups: [{ field_id: "status", value: "todo", count: 2 }],
        groups_truncated: true,
        warnings: [{ field: "gone", code: "view.field_deleted", message: "ignored" }],
      };
    }
    if (offset === 50) return { items: [{ id: "rec-3" }], total: 120 };
    if (offset === 100) return { items: [{ id: "rec-4" }], total: 120 };
    throw new Error("未预期的偏移：" + offset);
  }) as ApiTransport;
  return { transport, calls };
}

function setup() {
  const fake = createTransport();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(TransportProvider, { value: fake.transport }, children),
    );
  return { ...fake, wrapper, queryClient };
}

/** 记录请求的 offset：分页断言只看这一项。 */
function offsets(calls: Call[]): (string | null)[] {
  return calls.map((call) => new URL(call.path, "http://localhost").searchParams.get("offset"));
}

describe("看板分页：全局 offset 追加", () => {
  it("首页按 offset=0 取数，groups_truncated 与 total 原样交给调用方", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useRecordsPages("tbl-1", { viewId: "v-kanban" }), {
      wrapper,
    });

    await waitFor(() => {
      expect(result.current.records.map((record) => record.id)).toEqual(["rec-1", "rec-2"]);
    });
    expect(result.current.groupsTruncated).toBe(true);
    expect(result.current.total).toBe(120);
    expect(result.current.hasNext).toBe(true);
    expect(calls[0]?.path).toBe("/views/v-kanban/records?limit=50&offset=0");

    unmount();
    queryClient.clear();
  });

  it("加载更多追加下一页：offset 递进，已加载的页不丢", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useRecordsPages("tbl-1", { viewId: "v-kanban" }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.records).toHaveLength(2));

    await act(async () => {
      result.current.nextPage();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.records.map((record) => record.id)).toEqual([
        "rec-1",
        "rec-2",
        "rec-3",
      ]);
    });
    expect(offsets(calls).slice(0, 2)).toEqual(["0", "50"]);

    // 第三页：仍然追加，页数到 total 之后不再有下一页。
    await act(async () => {
      result.current.nextPage();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.records.map((record) => record.id)).toEqual([
        "rec-1",
        "rec-2",
        "rec-3",
        "rec-4",
      ]);
    });
    expect(offsets(calls).at(-1)).toBe("100");
    expect(result.current.hasNext).toBe(false);

    // 没有下一页时再点也不发请求。
    const before = calls.length;
    await act(async () => {
      result.current.nextPage();
      await Promise.resolve();
    });
    expect(calls.length).toBe(before);

    unmount();
    queryClient.clear();
  });

  it("查询形状（筛选 + 排序）一变就回到第一页，不把上一形状的页拼进来", async () => {
    const { wrapper, queryClient } = setup();
    const { result, rerender, unmount } = renderHook(
      ({ revision }: { revision: string }) =>
        useRecordsPages("tbl-1", { viewId: "v-kanban", configRevision: revision }),
      { wrapper, initialProps: { revision: "shape-a" } },
    );
    await waitFor(() => expect(result.current.records).toHaveLength(2));
    await act(async () => {
      result.current.nextPage();
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.records).toHaveLength(3));

    rerender({ revision: "shape-b" });
    await waitFor(() => {
      expect(result.current.records.map((record) => record.id)).toEqual(["rec-1", "rec-2"]);
    });

    unmount();
    queryClient.clear();
  });

  it("交出服务端 warnings 的可读文案：四类视图共用的降级通道", async () => {
    const { wrapper, queryClient } = setup();
    const { result, unmount } = renderHook(() => useRecordsPages("tbl-1", { viewId: "v-kanban" }), {
      wrapper,
    });

    await waitFor(() => {
      expect(result.current.warnings).toEqual(["视图引用的字段已删除，相关配置已忽略"]);
    });
    // 降级说明与错误是两条通道：有 warnings 不代表请求失败。
    expect(result.current.error).toBeNull();

    unmount();
    queryClient.clear();
  });
});
