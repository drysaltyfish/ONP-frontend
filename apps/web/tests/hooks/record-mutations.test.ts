import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it } from "vitest";

import { useRecordMutations } from "@/hooks/useRecordMutations";
import { useRecords } from "@/hooks/useRecords";
import { clearReadOnlyReasons } from "@/hooks/readOnlyCache";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import { ApiError } from "@/lib/api";
import type { ApiFetchOptions } from "@/lib/api";

interface Call {
  path: string;
  method: string;
  body: string | null;
}

interface FakeRow {
  id: string;
  table_id: string;
  version: number;
  data: Record<string, unknown>;
}

const FIRST_ROW: FakeRow = {
  id: "rec-1",
  table_id: "tbl-1",
  version: 1,
  data: { title: "第一条" },
};

const CREATE_PATH = "/tables/tbl-1/records";
const DELETE_PATH = "/tables/tbl-1/records/rec-1";

/**
 * 传输层替身：记录调用顺序；rows 是服务端状态，POST/DELETE 会真的改它，
 * 这样「重取当前页后行数对不对」可以被断言，而不只是断言发过请求。
 */
function createTransport(options: { createError?: ApiError; deleteError?: ApiError } = {}) {
  const calls: Call[] = [];
  const rows: FakeRow[] = [{ ...FIRST_ROW, data: { ...FIRST_ROW.data } }];
  const transport = (async (path: string, init: ApiFetchOptions = {}) => {
    const method = (init.method ?? "GET").toUpperCase();
    calls.push({
      path,
      method,
      body: typeof init.body === "string" ? init.body : null,
    });
    if (method === "GET" && path.includes("/records?")) {
      return { items: rows.map((row) => ({ ...row, data: { ...row.data } })), total: rows.length };
    }
    if (method === "POST" && path === CREATE_PATH) {
      if (options.createError !== undefined) throw options.createError;
      const body = JSON.parse(init.body as string) as { data: Record<string, unknown> };
      const created: FakeRow = {
        id: "rec-" + (rows.length + 1),
        table_id: "tbl-1",
        version: 1,
        data: body.data,
      };
      rows.push(created);
      return created;
    }
    if (method === "DELETE" && path === DELETE_PATH) {
      if (options.deleteError !== undefined) throw options.deleteError;
      const index = rows.findIndex((row) => row.id === FIRST_ROW.id);
      if (index >= 0) rows.splice(index, 1);
      return undefined;
    }
    throw new Error("未预期的请求：" + method + " " + path);
  }) as ApiTransport;
  return { transport, calls, rows };
}

function setup(options: { createError?: ApiError; deleteError?: ApiError } = {}) {
  const { transport, calls, rows } = createTransport(options);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(TransportProvider, { value: transport }, children),
    );
  const view = renderHook(
    () => ({ records: useRecords("tbl-1"), mutations: useRecordMutations("tbl-1") }),
    { wrapper },
  );
  return { ...view, calls, rows, queryClient };
}

function requestsOf(calls: Call[], method: string): Call[] {
  return calls.filter((call) => call.method === method);
}

// 降级记忆是模块级的：用例之间必须清空，否则上一条的 403 会渗进下一条。
beforeEach(() => {
  clearReadOnlyReasons();
});

describe("记录新建与删除写入", () => {
  it("新建成功：POST 只带 data，成功后重取当前页并回记录 id", async () => {
    const { result, calls, queryClient, unmount } = setup();
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });
    const getsBefore = requestsOf(calls, "GET").length;

    let outcome: Awaited<ReturnType<typeof result.current.mutations.createRecord>> | null = null;
    await act(async () => {
      outcome = await result.current.mutations.createRecord({ title: "新记录" });
    });

    expect(outcome).toEqual({ ok: true, recordId: "rec-2" });
    const post = requestsOf(calls, "POST")[0];
    expect(post?.path).toBe(CREATE_PATH);
    expect(JSON.parse(post?.body ?? "{}")).toEqual({ data: { title: "新记录" } });
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(2);
    });
    expect(requestsOf(calls, "GET").length).toBeGreaterThan(getsBefore);

    unmount();
    queryClient.clear();
  });

  it("新建 422：逐字段原因回给表单，不降级整表也不重取", async () => {
    const invalid = new ApiError(422, "validation.invalid", "请求校验失败", undefined, {
      fields: [{ field: "title", reason: "must not be blank" }],
    });
    const { result, calls, queryClient, unmount } = setup({ createError: invalid });
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });
    const getsBefore = requestsOf(calls, "GET").length;

    let outcome: Awaited<ReturnType<typeof result.current.mutations.createRecord>> | null = null;
    await act(async () => {
      outcome = await result.current.mutations.createRecord({});
    });

    expect(outcome).toEqual({
      ok: false,
      kind: "invalid",
      reason: "请求校验失败",
      fieldErrors: [{ fieldId: "title", message: "must not be blank" }],
    });
    expect(result.current.mutations.readOnlyReason).toBeNull();
    // 422 是「这次提交不对」，不是服务端状态变了：不刷新当前页。
    expect(requestsOf(calls, "GET").length).toBe(getsBefore);

    unmount();
    queryClient.clear();
  });

  it("新建 403：整表降级并带原因，之后的写入不再发请求", async () => {
    const forbidden = new ApiError(403, "perm.denied", "没有新建记录的权限");
    const { result, calls, queryClient, unmount } = setup({ createError: forbidden });
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });

    let outcome: Awaited<ReturnType<typeof result.current.mutations.createRecord>> | null = null;
    await act(async () => {
      outcome = await result.current.mutations.createRecord({ title: "新记录" });
    });

    expect(outcome).toEqual({ ok: false, kind: "forbidden", reason: "没有新建记录的权限" });
    expect(result.current.mutations.readOnlyReason).toBe("没有新建记录的权限");
    const postsAfterFirst = requestsOf(calls, "POST").length;

    let second: Awaited<ReturnType<typeof result.current.mutations.createRecord>> | null = null;
    await act(async () => {
      second = await result.current.mutations.createRecord({ title: "再试" });
    });

    expect(second).toEqual({ ok: false, kind: "forbidden", reason: "没有新建记录的权限" });
    expect(requestsOf(calls, "POST").length).toBe(postsAfterFirst);

    unmount();
    queryClient.clear();
  });

  it("删除成功：DELETE 记录路径，204 后重取当前页", async () => {
    const { result, calls, rows, queryClient, unmount } = setup();
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });
    const getsBefore = requestsOf(calls, "GET").length;

    let outcome: Awaited<ReturnType<typeof result.current.mutations.deleteRecord>> | null = null;
    await act(async () => {
      outcome = await result.current.mutations.deleteRecord("rec-1");
    });

    expect(outcome).toEqual({ ok: true });
    expect(requestsOf(calls, "DELETE")[0]?.path).toBe(DELETE_PATH);
    expect(rows).toHaveLength(0);
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(0);
    });
    expect(requestsOf(calls, "GET").length).toBeGreaterThan(getsBefore);

    unmount();
    queryClient.clear();
  });

  it("删除 409：冲突原因回给确认框并重取当前页", async () => {
    const conflict = new ApiError(409, "record.version_conflict", "记录已被他人修改");
    const { result, calls, queryClient, unmount } = setup({ deleteError: conflict });
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });
    const getsBefore = requestsOf(calls, "GET").length;

    let outcome: Awaited<ReturnType<typeof result.current.mutations.deleteRecord>> | null = null;
    await act(async () => {
      outcome = await result.current.mutations.deleteRecord("rec-1");
    });

    expect(outcome).toEqual({ ok: false, kind: "conflict", reason: "记录已被他人修改" });
    // 冲突后界面必须回到服务端状态，不能让「看起来删掉了」的本地印象留着。
    await waitFor(() => {
      expect(requestsOf(calls, "GET").length).toBeGreaterThan(getsBefore);
    });

    unmount();
    queryClient.clear();
  });

  it("删除 429：限流原因回给确认框（可重试），不刷新当前页", async () => {
    const limited = new ApiError(429, "limit.rate_limited", "too many requests");
    const { result, calls, queryClient, unmount } = setup({ deleteError: limited });
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });
    const getsBefore = requestsOf(calls, "GET").length;

    let outcome: Awaited<ReturnType<typeof result.current.mutations.deleteRecord>> | null = null;
    await act(async () => {
      outcome = await result.current.mutations.deleteRecord("rec-1");
    });

    expect(outcome).toEqual({ ok: false, kind: "rate_limited", reason: "too many requests" });
    // 限流没有改变服务端状态：不刷新，用户原地重试即可。
    expect(requestsOf(calls, "GET").length).toBe(getsBefore);

    unmount();
    queryClient.clear();
  });
});
