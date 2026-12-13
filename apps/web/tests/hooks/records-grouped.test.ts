import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { useAggregate } from "@/hooks/useAggregate";
import { useRecords } from "@/hooks/useRecords";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import type { ApiFetchOptions } from "@/lib/api";
import type { Filter } from "@/lib/contract";

/**
 * 分组取数的两个接缝（票 m2-frontend-16）：
 * 1. useRecords 把分组视图的 groups / groups_truncated / warnings 交出来，且只走 offset；
 * 2. useAggregate 的请求体与视图 config.group 对齐（后端 docs/queries.md「聚合与分组」）。
 */
interface Call {
  path: string;
  method: string;
  body: string | null;
}

function viewPage(offset: number) {
  if (offset === 0) {
    return {
      items: [
        { id: "r1", data: { status: "todo" } },
        { id: "r2", data: { status: "done" } },
      ],
      total: 120,
      groups: [{ field_id: "status", value: "todo", count: 2 }],
      groups_truncated: true,
      warnings: [{ field: "gone", code: "view.field_deleted", message: "ignored" }],
    };
  }
  return {
    items: [{ id: "r3", data: { status: "todo" } }],
    total: 120,
    groups: [{ field_id: "status", value: "todo", count: 3 }],
    groups_truncated: false,
    // 分组视图本不该有 cursor；给一个是为了验证 offsetOnly 不把游标带进下一页。
    next_cursor: "cursor-2",
  };
}

function createTransport() {
  const calls: Call[] = [];
  const transport = (async (path: string, options: ApiFetchOptions = {}) => {
    const method = (options.method ?? "GET").toUpperCase();
    calls.push({ path, method, body: typeof options.body === "string" ? options.body : null });
    if (path.startsWith("/views/v-group/records")) {
      const params = new URLSearchParams(path.slice(path.indexOf("?") + 1));
      return viewPage(Number(params.get("offset") ?? "0"));
    }
    if (path === "/tables/tbl-1/records:aggregate") {
      return {
        buckets: [
          { key: { status: "todo" }, metrics: { "sum:amount": 30 } },
          { key: { status: "done" }, metrics: { "sum:amount": null } },
        ],
        truncated: false,
      };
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

describe("分组视图的记录取数", () => {
  it("交出 groups、groups_truncated 与 warnings 的可读文案", async () => {
    const { wrapper, queryClient } = setup();
    const { result, unmount } = renderHook(
      () => useRecords("tbl-1", { viewId: "v-group", offsetOnly: true }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.records).toHaveLength(2));
    expect(result.current.groups).toEqual([{ field_id: "status", value: "todo", count: 2 }]);
    expect(result.current.groupsTruncated).toBe(true);
    expect(result.current.warnings).toEqual(["视图引用的字段已删除，相关配置已忽略"]);

    unmount();
    queryClient.clear();
  });

  it("只走 offset：即便响应带了 next_cursor，下一页仍用 offset 递增", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(
      () => useRecords("tbl-1", { viewId: "v-group", offsetOnly: true }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.records).toHaveLength(2));

    await act(async () => {
      result.current.nextPage();
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.records[0]?.id).toBe("r3"));
    const last = calls.at(-1)?.path ?? "";
    expect(last).toBe("/views/v-group/records?limit=50&offset=50");
    expect(last).not.toContain("cursor=");

    unmount();
    queryClient.clear();
  });
});

describe("聚合汇总", () => {
  it('请求体是 group_by + metrics:[{fn:"sum", field}]，桶原样交给调用方', async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(
      () => useAggregate("tbl-1", { groupBy: ["status"], field: "amount" }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.buckets).toHaveLength(2));
    const call = calls.find((entry) => entry.path === "/tables/tbl-1/records:aggregate");
    expect(call?.method).toBe("POST");
    expect(JSON.parse(call?.body ?? "{}")).toEqual({
      group_by: ["status"],
      metrics: [{ fn: "sum", field: "amount" }],
    });
    expect(result.current.error).toBeNull();

    unmount();
    queryClient.clear();
  });

  it("把视图筛选一起提交，保证小计与组头同一口径", async () => {
    const { wrapper, calls, queryClient } = setup();
    const filter: Filter = { and: [{ field: "status", op: "eq", value: "todo" }] };
    const { result, unmount } = renderHook(
      () => useAggregate("tbl-1", { groupBy: ["status"], field: "amount", filter }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.buckets).toHaveLength(2));
    const call = calls.find((entry) => entry.path === "/tables/tbl-1/records:aggregate");
    expect(JSON.parse(call?.body ?? "{}")).toEqual({
      filter,
      group_by: ["status"],
      metrics: [{ fn: "sum", field: "amount" }],
    });

    unmount();
    queryClient.clear();
  });

  it("清空后的空筛选不带 filter，避免服务端把 {} 当非法筛选", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(
      () => useAggregate("tbl-1", { groupBy: ["status"], field: "amount", filter: {} }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.buckets).toHaveLength(2));
    const call = calls.find((entry) => entry.path === "/tables/tbl-1/records:aggregate");
    expect(JSON.parse(call?.body ?? "{}")).toEqual({
      group_by: ["status"],
      metrics: [{ fn: "sum", field: "amount" }],
    });

    unmount();
    queryClient.clear();
  });

  it("没选汇总字段或没有分组维度时不发请求", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(
      () => useAggregate("tbl-1", { groupBy: ["status"], field: null }),
      { wrapper },
    );

    await Promise.resolve();
    expect(result.current.buckets).toEqual([]);
    expect(result.current.loading).toBe(false);
    expect(calls).toHaveLength(0);

    unmount();
    queryClient.clear();
  });
});
