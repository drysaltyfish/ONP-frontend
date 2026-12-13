import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it } from "vitest";

import type { CellCommitResult } from "@/grid/types";
import { useCellWrite } from "@/hooks/useCellWrite";
import { clearReadOnlyReasons } from "@/hooks/readOnlyCache";
import { useRecords } from "@/hooks/useRecords";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import { ApiError } from "@/lib/api";
import type { ApiFetchOptions } from "@/lib/api";

interface Call {
  path: string;
  method: string;
  body: string | null;
}

const RECORD = {
  id: "rec-1",
  table_id: "tbl-1",
  version: 3,
  data: { title: "第一条" },
};

const TABLE_OF_PATH = /^\/tables\/([^/]+)\//;

/**
 * 传输层替身：记录调用顺序；写失败按给定错误抛出。
 * forbiddenTableIds 为空时对所有表都抛，非空时只对列出的表抛（换表用例要一拒一放）。
 */
function createTransport(patchError?: ApiError, forbiddenTableIds: readonly string[] = []) {
  const calls: Call[] = [];
  const transport = (async (path: string, options: ApiFetchOptions = {}) => {
    const tableId = TABLE_OF_PATH.exec(path)?.[1] ?? "";
    const forbidden = forbiddenTableIds.length === 0 || forbiddenTableIds.includes(tableId);
    calls.push({
      path,
      method: (options.method ?? "GET").toUpperCase(),
      body: typeof options.body === "string" ? options.body : null,
    });
    if (path.includes("/records?")) {
      return { items: [{ ...RECORD, table_id: tableId }], total: 1 };
    }
    if (path.endsWith("/records/rec-1")) {
      if (patchError !== undefined && forbidden) throw patchError;
      return { ...RECORD, table_id: tableId, version: 4, data: { title: "改后" } };
    }
    throw new Error("未预期的请求：" + path);
  }) as ApiTransport;
  return { transport, calls };
}

function harness(tableId: string) {
  return { records: useRecords(tableId), write: useCellWrite(tableId) };
}

function setup(patchError?: ApiError, forbiddenTableIds: readonly string[] = []) {
  const { transport, calls } = createTransport(patchError, forbiddenTableIds);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(TransportProvider, { value: transport }, children),
    );
  const view = renderHook(({ tableId }: { tableId: string }) => harness(tableId), {
    wrapper,
    initialProps: { tableId: "tbl-1" },
  });
  return { ...view, calls, queryClient };
}

function patches(calls: Call[]): Call[] {
  return calls.filter((call) => call.method === "PATCH");
}

// 降级记忆是模块级的：用例之间必须清空，否则上一条的 403 会渗进下一条。
beforeEach(() => {
  clearReadOnlyReasons();
});

describe("单格写入", () => {
  it("提交带记录 version；409 提示冲突并重取当前页", async () => {
    const conflict = new ApiError(409, "record.version_conflict", "记录已被他人修改");
    const { result, calls, queryClient, unmount } = setup(conflict);
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });
    const before = calls.filter((call) => call.method === "GET").length;

    let outcome: CellCommitResult | null = null;
    await act(async () => {
      outcome = await result.current.write.writeCell("rec-1", 3, "title", "改后");
    });

    expect(outcome).toEqual({ ok: false, reason: "记录已被他人修改" });
    expect(result.current.write.notice).toMatchObject({
      source: "write",
      message: "写入冲突：记录已被他人修改，已重新载入当前页",
    });
    expect(result.current.write.readOnlyReason).toBeNull();
    const patch = patches(calls)[0];
    expect(JSON.parse(patch?.body ?? "{}")).toEqual({ data: { title: "改后" }, version: 3 });
    await waitFor(() => {
      expect(calls.filter((call) => call.method === "GET").length).toBeGreaterThan(before);
    });

    unmount();
    queryClient.clear();
  });

  it("422 validation.invalid 的逐字段原因随结果回给编辑会话", async () => {
    const invalid = new ApiError(422, "validation.invalid", "请求校验失败", undefined, {
      fields: [{ field: "amount", reason: "must be a decimal number" }],
    });
    const { result, queryClient, unmount } = setup(invalid);
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });

    let outcome: CellCommitResult | null = null;
    await act(async () => {
      outcome = await result.current.write.writeCell("rec-1", 3, "amount", "12a");
    });

    expect(outcome).toEqual({
      ok: false,
      reason: "请求校验失败",
      fieldErrors: [{ fieldId: "amount", message: "must be a decimal number" }],
    });
    // 422 不是权限问题：不降级整表，也不当作冲突，只报一次失败事件。
    expect(result.current.write.readOnlyReason).toBeNull();
    expect(result.current.write.notice?.message).toBe("写入失败：请求校验失败，已重新载入当前页");

    unmount();
    queryClient.clear();
  });

  it("422 field.readonly 把字段归入只读原因（结果里带上字段 ID）", async () => {
    const readonly = new ApiError(
      422,
      "field.readonly",
      "server-assigned fields are read-only",
      undefined,
      { fields: ["created_time"] },
    );
    const { result, queryClient, unmount } = setup(readonly);
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });

    let outcome: CellCommitResult | null = null;
    await act(async () => {
      outcome = await result.current.write.writeCell("rec-1", 3, "created_time", "2026-03-05");
    });

    expect(outcome).toEqual({
      ok: false,
      reason: "server-assigned fields are read-only",
      readOnlyFields: ["created_time"],
    });
    // field.readonly 是字段级判定，不该把整表打成只读。
    expect(result.current.write.readOnlyReason).toBeNull();

    unmount();
    queryClient.clear();
  });

  it("同一原因的第二次冲突也给出新的事件序号（Toast 去重靠它，不靠文案）", async () => {
    const conflict = new ApiError(409, "record.version_conflict", "记录已被他人修改");
    const { result, queryClient, unmount } = setup(conflict);
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });

    await act(async () => {
      await result.current.write.writeCell("rec-1", 3, "title", "改后");
    });
    const firstSeq = result.current.write.notice?.seq ?? 0;
    expect(firstSeq).toBeGreaterThan(0);

    await act(async () => {
      await result.current.write.writeCell("rec-1", 3, "title", "再改");
    });
    expect(result.current.write.notice).toMatchObject({
      source: "write",
      message: "写入冲突：记录已被他人修改，已重新载入当前页",
    });
    expect(result.current.write.notice?.seq ?? 0).toBeGreaterThan(firstSeq);

    unmount();
    queryClient.clear();
  });

  it("403 触发权限降级并带原因，同时给出事件序号（一次性 Toast 靠它），之后不再发出写入", async () => {
    const forbidden = new ApiError(403, "field.forbidden", "字段不可写");
    const { result, calls, queryClient, unmount } = setup(forbidden);
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });

    await act(async () => {
      await result.current.write.writeCell("rec-1", 3, "title", "改后");
    });

    expect(result.current.write.readOnlyReason).toBe("字段不可写");
    // 降级也是一次性事件：用户要看到「这张表已转为只读」，不能只靠工具栏那行常驻状态。
    expect(result.current.write.notice).toMatchObject({
      source: "write",
      message: "写入被拒绝：字段不可写，本表已转为只读",
    });
    expect(result.current.write.notice?.seq ?? 0).toBeGreaterThan(0);
    const patchesAfterFirst = patches(calls).length;

    let second: CellCommitResult | null = null;
    await act(async () => {
      second = await result.current.write.writeCell("rec-1", 3, "title", "再改");
    });

    expect(second).toEqual({ ok: false, reason: "字段不可写" });
    expect(patches(calls).length).toBe(patchesAfterFirst);

    unmount();
    queryClient.clear();
  });

  it("同一张表的降级在本页会话内记住：重新挂载后仍是只读，也不再发写入", async () => {
    const forbidden = new ApiError(403, "field.forbidden", "字段不可写");
    const first = setup(forbidden);
    await waitFor(() => {
      expect(first.result.current.records.records).toHaveLength(1);
    });
    await act(async () => {
      await first.result.current.write.writeCell("rec-1", 3, "title", "改后");
    });
    expect(first.result.current.write.readOnlyReason).toBe("字段不可写");
    first.unmount();
    first.queryClient.clear();

    // 重新挂载（换路由再回来）：同一 tableId 不该再吃一次 403。
    const second = setup(forbidden);
    await waitFor(() => {
      expect(second.result.current.records.records).toHaveLength(1);
    });
    expect(second.result.current.write.readOnlyReason).toBe("字段不可写");

    await act(async () => {
      await second.result.current.write.writeCell("rec-1", 3, "title", "再改");
    });
    expect(patches(second.calls)).toHaveLength(0);

    second.unmount();
    second.queryClient.clear();
  });

  it("降级按表记录：换到另一张表不沿用上一张表的只读原因", async () => {
    const forbidden = new ApiError(403, "field.forbidden", "字段不可写");
    const { result, rerender, calls, queryClient, unmount } = setup(forbidden, ["tbl-1"]);
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });
    await act(async () => {
      await result.current.write.writeCell("rec-1", 3, "title", "改后");
    });
    expect(result.current.write.readOnlyReason).toBe("字段不可写");

    rerender({ tableId: "tbl-2" });
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });

    expect(result.current.write.readOnlyReason).toBeNull();
    let outcome: CellCommitResult | null = null;
    await act(async () => {
      outcome = await result.current.write.writeCell("rec-1", 3, "title", "改后");
    });
    expect(outcome).toEqual({ ok: true });
    expect(patches(calls).at(-1)?.path).toBe("/tables/tbl-2/records/rec-1");

    unmount();
    queryClient.clear();
  });

  it("会话结束清空降级：换身份后同一张表回到可写", async () => {
    const forbidden = new ApiError(403, "field.forbidden", "字段不可写");
    const { result, queryClient, unmount } = setup(forbidden);
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });
    await act(async () => {
      await result.current.write.writeCell("rec-1", 3, "title", "改后");
    });
    expect(result.current.write.readOnlyReason).toBe("字段不可写");

    act(() => {
      clearReadOnlyReasons();
    });

    expect(result.current.write.readOnlyReason).toBeNull();

    unmount();
    queryClient.clear();
  });
});
