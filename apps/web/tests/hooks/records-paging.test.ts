import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { useRecords } from "@/hooks/useRecords";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import { useViews } from "@/hooks/useViews";
import type { ApiFetchOptions } from "@/lib/api";

/**
 * 分页位置与查询形状的关系（票 m2-frontend-08 一并修票 07 报的游标 bug）：
 * 游标绑定发起它的筛选与排序，形状一变就必须回到第一页，否则重取会带着旧游标吃 422。
 */
interface Call {
  path: string;
  method: string;
  body: string | null;
}

interface FakeView {
  id: string;
  name: string;
  type: string;
  version?: number;
  config?: Record<string, unknown>;
}

function createTransport() {
  const calls: Call[] = [];
  let views: FakeView[] = [
    {
      id: "v-grid",
      name: "表格",
      type: "grid",
      version: 1,
      config: { sort: [{ field: "f-number", direction: "desc" }] },
    },
  ];

  const page = (scope: string, path: string) => {
    const params = new URLSearchParams(path.slice(path.indexOf("?") + 1));
    if (params.has("cursor")) return { items: [{ id: "rec-cursor" }], total: 80 };
    return { items: [{ id: "rec-" + scope }], total: 80, next_cursor: "cursor-2" };
  };

  const transport = (async (path: string, options: ApiFetchOptions = {}) => {
    const method = (options.method ?? "GET").toUpperCase();
    calls.push({ path, method, body: typeof options.body === "string" ? options.body : null });

    if (path === "/tables/tbl-1/views" && method === "GET") return { items: views };

    if (path.startsWith("/views/") && method === "PATCH") {
      const viewId = path.slice("/views/".length);
      const body = JSON.parse(String(options.body)) as {
        config?: Record<string, unknown>;
        version?: number;
      };
      const target = views.find((view) => view.id === viewId);
      if (target === undefined) throw new Error("未预期的视图：" + viewId);
      target.config = { ...target.config, ...body.config };
      target.version = (target.version ?? 1) + 1;
      return target;
    }

    if (path.startsWith("/views/") && path.includes("/records")) {
      const viewId = path.slice("/views/".length, path.indexOf("/records"));
      return page("view-" + viewId, path);
    }

    throw new Error("未预期的请求：" + method + " " + path);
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

/** 记录页的组合：视图决定取数入口，查询形状（筛选 + 排序）决定分页位置的失效。 */
function useRecordsSlice() {
  const views = useViews("tbl-1");
  const shape = JSON.stringify([
    views.current?.config?.filter ?? null,
    views.current?.config?.sort ?? null,
  ]);
  const records = useRecords("tbl-1", {
    viewId: views.current?.id ?? null,
    enabled: !views.loading,
    configRevision: shape,
  });
  return { views, records, shape };
}

function recordCalls(calls: Call[]): Call[] {
  return calls.filter((call) => call.path.includes("/records"));
}

describe("分页位置与查询形状", () => {
  it("翻页到游标之后改排序，重新从第一页取（不把旧游标配给新排序）", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useRecordsSlice(), { wrapper });

    await waitFor(() => {
      expect(result.current.records.records[0]?.id).toBe("rec-view-v-grid");
    });

    await act(async () => {
      result.current.records.nextPage();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.records.records[0]?.id).toBe("rec-cursor");
    });
    expect(recordCalls(calls).at(-1)?.path).toBe("/views/v-grid/records?limit=50&cursor=cursor-2");

    await act(async () => {
      await result.current.views.updateViewConfig("v-grid", {
        sort: [{ field: "f-number", direction: "asc" }],
      });
    });

    // 形状变了：最后一次记录请求回到 offset=0，且不带旧游标。
    await waitFor(() => {
      expect(recordCalls(calls).at(-1)?.path).toBe("/views/v-grid/records?limit=50&offset=0");
    });
    expect(recordCalls(calls).some((call) => call.path.includes("cursor=cursor-2"))).toBe(true);

    unmount();
    queryClient.clear();
  });

  it("改列宽不重置分页：列显隐与宽度不影响服务端取数", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useRecordsSlice(), { wrapper });

    await waitFor(() => {
      expect(result.current.records.records[0]?.id).toBe("rec-view-v-grid");
    });
    await act(async () => {
      result.current.records.nextPage();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current.records.records[0]?.id).toBe("rec-cursor");
    });
    const before = recordCalls(calls).length;

    await act(async () => {
      await result.current.views.updateViewConfig("v-grid", {
        fields: [{ field: "f-number", width: 321 }],
      });
    });

    // 列宽写回不动记录取数：不重取，也没有把游标位置丢掉。
    expect(recordCalls(calls).length).toBe(before);
    expect(result.current.records.position).toEqual({ kind: "cursor", cursor: "cursor-2" });

    unmount();
    queryClient.clear();
  });
});
