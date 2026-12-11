import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { useApps } from "@/hooks/useApps";
import { useFields } from "@/hooks/useFields";
import { useTables } from "@/hooks/useTables";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import { ApiError } from "@/lib/api";
import type { ApiFetchOptions } from "@/lib/api";

/** 传输替身：按端点回答，未预期请求立即失败。 */
function createTransport(failWith?: ApiError) {
  const calls: string[] = [];
  const transport = (async (path: string, _options: ApiFetchOptions = {}) => {
    calls.push(path);
    if (failWith !== undefined) throw failWith;
    if (path === "/apps") return { items: [{ id: "app-1", name: "应用一" }], total: 1 };
    if (path === "/apps/app-1/tables") {
      return { items: [{ id: "tbl-1", app_id: "app-1", name: "表一" }], total: 1 };
    }
    if (path === "/tables/tbl-1/fields") {
      return { items: [{ id: "fld-1", name: "标题", type: "text" }] };
    }
    throw new Error("未预期的请求：" + path);
  }) as ApiTransport;
  return { transport, calls };
}

function setup(failWith?: ApiError) {
  const { transport, calls } = createTransport(failWith);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(TransportProvider, { value: transport }, children),
    );
  return { queryClient, calls, wrapper };
}

describe("列表 hook 的共用形状", () => {
  it("应用列表走 /apps，并给出 items 与 total", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useApps(), { wrapper });

    await waitFor(() => {
      expect(result.current.apps).toHaveLength(1);
    });
    expect(calls).toEqual(["/apps"]);
    expect(result.current.total).toBe(1);
    expect(result.current.error).toBeNull();

    unmount();
    queryClient.clear();
  });

  it("表列表按应用 id 拼端点", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useTables("app-1"), { wrapper });

    await waitFor(() => {
      expect(result.current.tables).toHaveLength(1);
    });
    expect(calls).toEqual(["/apps/app-1/tables"]);
    expect(result.current.tables[0]?.name).toBe("表一");

    unmount();
    queryClient.clear();
  });

  it("字段列表按表 id 拼端点", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useFields("tbl-1"), { wrapper });

    await waitFor(() => {
      expect(result.current.fields).toHaveLength(1);
    });
    expect(calls).toEqual(["/tables/tbl-1/fields"]);
    expect(result.current.fields[0]?.type).toBe("text");

    unmount();
    queryClient.clear();
  });

  it("失败收敛成 ApiError，reload 再请求一次", async () => {
    const { wrapper, calls, queryClient } = setup(new ApiError(503, "unavailable", "服务暂不可用"));
    const { result, unmount } = renderHook(() => useApps(), { wrapper });

    await waitFor(() => {
      expect(result.current.error?.message).toBe("服务暂不可用");
    });
    expect(result.current.apps).toEqual([]);
    expect(calls).toHaveLength(1);

    await act(async () => {
      result.current.reload();
    });
    await waitFor(() => {
      expect(calls.length).toBeGreaterThanOrEqual(2);
    });

    unmount();
    queryClient.clear();
  });
});
