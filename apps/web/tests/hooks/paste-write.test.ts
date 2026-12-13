import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it } from "vitest";

import { clearReadOnlyReasons } from "@/hooks/readOnlyCache";
import { usePasteWrite } from "@/hooks/usePasteWrite";
import { useRecords } from "@/hooks/useRecords";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import { ApiError } from "@/lib/api";
import type { ApiFetchOptions } from "@/lib/api";
import type { PasteCreate, PastePlan, PasteUpdate } from "@/lib/paste";

const UPDATE_PATH = "/tables/tbl-1/records:batchUpdate";
const CREATE_PATH = "/tables/tbl-1/records:batchCreate";

interface Call {
  path: string;
  method: string;
  body: unknown;
}

type BatchKind = "update" | "create";
/** 批次替身：返回响应体，或抛 ApiError；调用序号从 0 起，方便断言「重试一次」。 */
type BatchHandler = (kind: BatchKind, records: unknown[], callIndex: number) => unknown;

const FIELD_NAMES = { amount: "金额", title: "标题" };

function updatePlan(count: number, startRow = 1): PastePlan {
  const updates: PasteUpdate[] = Array.from({ length: count }, (_, index) => ({
    row: startRow + index,
    recordId: "rec-" + (startRow + index),
    version: 3,
    values: { amount: String(startRow + index) },
  }));
  return { updates, creates: [], skipped: [], failures: [], fieldNames: FIELD_NAMES };
}

function createPlan(count: number, startRow = 1001): PastePlan {
  const creates: PasteCreate[] = Array.from({ length: count }, (_, index) => ({
    row: startRow + index,
    values: { title: "新行 " + (startRow + index) },
  }));
  return { updates: [], creates, skipped: [], failures: [], fieldNames: FIELD_NAMES };
}

function mergePlans(left: PastePlan, right: PastePlan): PastePlan {
  return {
    updates: [...left.updates, ...right.updates],
    creates: [...left.creates, ...right.creates],
    skipped: [...left.skipped, ...right.skipped],
    failures: [...left.failures, ...right.failures],
    fieldNames: { ...left.fieldNames, ...right.fieldNames },
  };
}

function setup(handler?: BatchHandler) {
  const calls: Call[] = [];
  const transport = (async (path: string, init: ApiFetchOptions = {}) => {
    const method = (init.method ?? "GET").toUpperCase();
    const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
    calls.push({ path, method, body });
    if (method === "GET" && path.includes("/records?")) return { items: [], total: 0 };
    const kind: BatchKind | null =
      method === "POST" && path === UPDATE_PATH
        ? "update"
        : method === "POST" && path === CREATE_PATH
          ? "create"
          : null;
    if (kind === null) throw new Error("未预期的请求：" + method + " " + path);
    const records = (body as { records: unknown[] }).records;
    if (handler !== undefined) {
      const outcome = handler(
        kind,
        records,
        calls.filter((call) => call.method === "POST").length - 1,
      );
      if (outcome instanceof Error) throw outcome;
      // 返回 undefined 表示「这一批按默认成功处理」，只有特殊批次给替身响应。
      if (outcome !== undefined) return outcome;
    }
    return {
      succeeded: true,
      applied: records.length,
      results: records.map((_, index) => ({ index, status: "ok" })),
    };
  }) as ApiTransport;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(TransportProvider, { value: transport }, children),
    );
  const view = renderHook(
    () => ({ records: useRecords("tbl-1"), paste: usePasteWrite("tbl-1", { retryDelayMs: 0 }) }),
    { wrapper },
  );
  return { ...view, calls, queryClient };
}

function posts(calls: Call[]): Call[] {
  return calls.filter((call) => call.method === "POST");
}

function recordsOf(call: Call | undefined): unknown[] {
  return ((call?.body ?? {}) as { records?: unknown[] }).records ?? [];
}

beforeEach(() => {
  clearReadOnlyReasons();
});

describe("批量粘贴写入", () => {
  it("更新与新建拆成两次调用，每请求 ≤200 行、串行发送", async () => {
    const { result, calls } = setup();
    const plan = mergePlans(updatePlan(250), createPlan(210));
    let report: Awaited<ReturnType<typeof result.current.paste.paste>> | null = null;

    await act(async () => {
      report = await result.current.paste.paste(plan);
    });

    const batchCalls = posts(calls);
    expect(batchCalls.map((call) => call.path)).toEqual([
      UPDATE_PATH,
      UPDATE_PATH,
      CREATE_PATH,
      CREATE_PATH,
    ]);
    expect(batchCalls.map((call) => recordsOf(call).length)).toEqual([200, 50, 200, 10]);
    // 更新的每条带 id 与版本（乐观锁基线）；新建只有 data。
    expect(recordsOf(batchCalls[0])[0]).toEqual({
      id: "rec-1",
      data: { amount: "1" },
      version: 3,
    });
    expect(recordsOf(batchCalls[2])[0]).toEqual({
      data: { title: "新行 1001" },
    });
    expect(report).toMatchObject({ updated: 250, created: 210, failures: [], error: null });
  });

  it("batchUpdate 逐条独立：一行被拒只记那一行，其余行仍算写成功", async () => {
    const { result, calls } = setup((kind, _records, callIndex) => {
      if (kind !== "update" || callIndex !== 0) return undefined;
      return {
        succeeded: true,
        applied: 1,
        results: [
          { index: 0, status: "ok" },
          {
            index: 1,
            status: "error",
            error: {
              error: {
                code: "validation.invalid",
                message: "校验失败",
                request_id: "req-1",
                details: { fields: [{ field: "amount", reason: "必须是数字" }] },
              },
            },
          },
        ],
      };
    });
    let report: Awaited<ReturnType<typeof result.current.paste.paste>> | null = null;

    await act(async () => {
      report = await result.current.paste.paste(updatePlan(2));
    });

    expect(report).toMatchObject({ updated: 1, created: 0, error: null });
    expect(report).toMatchObject({
      failures: [
        { source: "update", row: 2, fieldId: "amount", fieldName: "金额", reason: "必须是数字" },
      ],
    });
    expect(posts(calls)).toHaveLength(1);
  });

  it("batchCreate 全或无：一批被拒时这一批一行没写，更新部分不受影响", async () => {
    const { result } = setup((kind, _records, callIndex) => {
      if (kind === "create" && callIndex === 1) {
        return new ApiError(422, "validation.invalid", "请求校验失败", undefined, { index: 1 });
      }
      return undefined;
    });
    const plan = mergePlans(updatePlan(1), createPlan(2, 5));
    let report: Awaited<ReturnType<typeof result.current.paste.paste>> | null = null;

    await act(async () => {
      report = await result.current.paste.paste(plan);
    });

    expect(report).toMatchObject({ updated: 1, created: 0, error: null });
    expect(report).toMatchObject({
      failures: [
        {
          source: "create",
          row: 6,
          rowTo: 6,
          fieldId: null,
          fieldName: null,
          reason: "请求校验失败",
        },
      ],
    });
  });

  it("429 退避重试一次后成功", async () => {
    const { result, calls } = setup((_kind, _records, callIndex) => {
      if (callIndex === 0) return new ApiError(429, "limit.rate_limited", "too many requests");
      return undefined;
    });
    let report: Awaited<ReturnType<typeof result.current.paste.paste>> | null = null;

    await act(async () => {
      report = await result.current.paste.paste(updatePlan(1));
    });

    expect(posts(calls).filter((call) => call.path === UPDATE_PATH)).toHaveLength(2);
    expect(report).toMatchObject({ updated: 1, created: 0, failures: [], error: null });
  });

  it("429 再失败就停手：不再发剩下的批次，整体错误交给结果面板", async () => {
    const { result, calls } = setup(
      () => new ApiError(429, "limit.rate_limited", "too many requests"),
    );
    const plan = mergePlans(updatePlan(1), createPlan(1));
    let report: Awaited<ReturnType<typeof result.current.paste.paste>> | null = null;

    await act(async () => {
      report = await result.current.paste.paste(plan);
    });

    // 一次原始请求 + 一次退避重试，然后整片停手：新建批次不再发出。
    expect(calls.filter((call) => call.path === UPDATE_PATH)).toHaveLength(2);
    expect(calls.filter((call) => call.path === CREATE_PATH)).toHaveLength(0);
    expect(report).toMatchObject({
      updated: 0,
      created: 0,
      error: { kind: "rate_limited", reason: "too many requests" },
    });
  });

  it("limit.batch_size_exceeded 按服务端上限再切", async () => {
    const { result, calls } = setup((_kind, _records, callIndex) => {
      if (callIndex === 0) {
        return new ApiError(422, "limit.batch_size_exceeded", "批次超过上限", undefined, {
          current: 200,
          limit: 50,
        });
      }
      return undefined;
    });
    let report: Awaited<ReturnType<typeof result.current.paste.paste>> | null = null;

    await act(async () => {
      report = await result.current.paste.paste(updatePlan(200));
    });

    const sizes = posts(calls).map((call) => recordsOf(call).length);
    // 第一次 200 行被拒，之后按 50 行重切（200 = 4×50），全部成功。
    expect(sizes).toEqual([200, 50, 50, 50, 50]);
    expect(report).toMatchObject({ updated: 200, created: 0, error: null });
  });

  it("403 触发整表降级：当前片停手，之后的粘贴不再发请求", async () => {
    const { result, calls } = setup((kind) => {
      if (kind === "update") return new ApiError(403, "perm.denied", "没有更新记录的权限");
      return undefined;
    });

    let report: Awaited<ReturnType<typeof result.current.paste.paste>> | null = null;
    await act(async () => {
      report = await result.current.paste.paste(updatePlan(1));
    });

    expect(report).toMatchObject({ error: { kind: "forbidden", reason: "没有更新记录的权限" } });
    await waitFor(() => {
      expect(result.current.paste.readOnlyReason).toBe("没有更新记录的权限");
    });
    const postsBefore = posts(calls).length;

    let second: Awaited<ReturnType<typeof result.current.paste.paste>> | null = null;
    await act(async () => {
      second = await result.current.paste.paste(updatePlan(1));
    });

    expect(second).toMatchObject({ error: { kind: "forbidden", reason: "没有更新记录的权限" } });
    expect(posts(calls).length).toBe(postsBefore);
  });

  it("只有本地失败时一个请求都不发，失败清单原样带回", async () => {
    const { result, calls } = setup();
    const plan: PastePlan = {
      updates: [],
      creates: [],
      skipped: [{ fieldId: "seq", fieldName: "编号", reason: "自动编号由服务端分配：只读" }],
      failures: [
        { source: "update", row: 1, fieldId: "amount", fieldName: "金额", reason: "必须是数字" },
      ],
      fieldNames: FIELD_NAMES,
    };
    let report: Awaited<ReturnType<typeof result.current.paste.paste>> | null = null;

    await act(async () => {
      report = await result.current.paste.paste(plan);
    });

    expect(posts(calls)).toHaveLength(0);
    expect(report).toMatchObject({ updated: 0, created: 0, error: null });
    expect(report).toMatchObject({ failures: plan.failures, skipped: plan.skipped });
  });
});
