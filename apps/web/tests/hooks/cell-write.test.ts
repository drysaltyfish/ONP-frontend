import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import type { CellCommitResult } from "@/grid/types";
import { useCellWrite } from "@/hooks/useCellWrite";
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

function createTransport(patchError?: ApiError) {
  const calls: Call[] = [];
  const transport = (async (path: string, options: ApiFetchOptions = {}) => {
    calls.push({
      path,
      method: (options.method ?? "GET").toUpperCase(),
      body: typeof options.body === "string" ? options.body : null,
    });
    if (path.startsWith("/tables/tbl-1/records?")) {
      return { items: [RECORD], total: 1 };
    }
    if (path === "/tables/tbl-1/records/rec-1") {
      if (patchError !== undefined) throw patchError;
      return { ...RECORD, version: 4, data: { title: "改后" } };
    }
    throw new Error("未预期的请求：" + path);
  }) as ApiTransport;
  return { transport, calls };
}

function harness(tableId: string) {
  return { records: useRecords(tableId), write: useCellWrite(tableId) };
}

function setup(patchError?: ApiError) {
  const { transport, calls } = createTransport(patchError);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(TransportProvider, { value: transport }, children),
    );
  const view = renderHook(() => harness("tbl-1"), { wrapper });
  return { ...view, calls, queryClient };
}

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
    expect(result.current.write.conflict).toBe("记录已被他人修改");
    expect(result.current.write.readOnlyReason).toBeNull();
    const patch = calls.find((call) => call.method === "PATCH");
    expect(JSON.parse(patch?.body ?? "{}")).toEqual({ data: { title: "改后" }, version: 3 });
    await waitFor(() => {
      expect(calls.filter((call) => call.method === "GET").length).toBeGreaterThan(before);
    });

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
    const firstSeq = result.current.write.feedbackSeq;
    expect(firstSeq).toBeGreaterThan(0);

    await act(async () => {
      await result.current.write.writeCell("rec-1", 3, "title", "再改");
    });
    expect(result.current.write.conflict).toBe("记录已被他人修改");
    expect(result.current.write.feedbackSeq).toBeGreaterThan(firstSeq);

    unmount();
    queryClient.clear();
  });

  it("403 触发权限降级并带原因，之后不再发出写入", async () => {
    const forbidden = new ApiError(403, "field.forbidden", "字段不可写");
    const { result, calls, queryClient, unmount } = setup(forbidden);
    await waitFor(() => {
      expect(result.current.records.records).toHaveLength(1);
    });

    await act(async () => {
      await result.current.write.writeCell("rec-1", 3, "title", "改后");
    });

    expect(result.current.write.readOnlyReason).toBe("字段不可写");
    expect(result.current.write.conflict).toBeNull();
    const patchesAfterFirst = calls.filter((call) => call.method === "PATCH").length;

    let second: CellCommitResult | null = null;
    await act(async () => {
      second = await result.current.write.writeCell("rec-1", 3, "title", "再改");
    });

    expect(second).toEqual({ ok: false, reason: "字段不可写" });
    expect(calls.filter((call) => call.method === "PATCH").length).toBe(patchesAfterFirst);

    unmount();
    queryClient.clear();
  });
});
