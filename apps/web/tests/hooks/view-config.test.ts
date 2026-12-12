import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { useViews } from "@/hooks/useViews";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import { ApiError, type ApiFetchOptions } from "@/lib/api";
import type { Filter } from "@/lib/contract";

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

const VIEWS: FakeView[] = [
  { id: "v-kanban", name: "看板", type: "kanban" },
  {
    id: "v-grid",
    name: "表格",
    type: "grid",
    version: 1,
    config: {
      filter: { field: "f-text", op: "eq", value: "旧值" },
      sort: [{ field: "f-number", direction: "desc" }],
    },
  },
];

interface Options {
  /** PATCH 挂起，用来观察乐观更新；resolve 由用例手动触发。 */
  deferPatch?: boolean;
  failure?: ApiError;
}

/** 传输替身：视图列表与视图配置写回，记录取数只做占位。 */
function setup(options: Options = {}) {
  const calls: Call[] = [];
  let views = VIEWS.map((view) => ({ ...view, config: { ...view.config } }));
  let releasePatch: (() => void) | null = null;
  const gate = new Promise<void>((resolve) => {
    releasePatch = resolve;
  });

  const transport = (async (path: string, request: ApiFetchOptions = {}) => {
    const method = (request.method ?? "GET").toUpperCase();
    calls.push({
      path,
      method,
      body: typeof request.body === "string" ? request.body : null,
    });
    if (path === "/tables/tbl-1/views" && method === "GET") return { items: views };

    if (path.startsWith("/views/") && method === "PATCH") {
      if (options.deferPatch === true) await gate;
      if (options.failure !== undefined) throw options.failure;
      const viewId = path.slice("/views/".length);
      const body = JSON.parse(String(request.body)) as {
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
      return { items: [{ id: "rec-1" }], total: 1 };
    }
    throw new Error("未预期的请求：" + method + " " + path);
  }) as ApiTransport;

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(TransportProvider, { value: transport }, children),
    );
  return {
    wrapper,
    calls,
    queryClient,
    releasePatch: () => releasePatch?.(),
    viewsOf: () => views,
  };
}

const FILTER: Filter = {
  and: [{ field: "f-text", op: "contains", value: "张" }],
};

describe("视图配置写回", () => {
  it("改筛选后 PATCH body 只含 filter 小节，不带 sort 与 name", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useViews("tbl-1"), { wrapper });
    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-grid");
    });

    let ok = false;
    await act(async () => {
      ok = await result.current.updateViewConfig("v-grid", { filter: FILTER });
    });

    expect(ok).toBe(true);
    const patch = calls.find((call) => call.method === "PATCH");
    expect(patch?.path).toBe("/views/v-grid");
    const body = JSON.parse(patch?.body ?? "{}") as Record<string, unknown>;
    expect(body).toEqual({ config: { filter: FILTER }, version: 1 });
    expect(body).not.toHaveProperty("name");
    expect(JSON.parse(patch?.body ?? "{}")).toMatchObject({ config: { filter: FILTER } });
    expect((JSON.parse(patch?.body ?? "{}") as { config: object }).config).not.toHaveProperty(
      "sort",
    );

    unmount();
    queryClient.clear();
  });

  it("乐观更新：请求在飞时当前视图已经带上新筛选，成功后换成服务端返回的配置", async () => {
    const { wrapper, releasePatch, queryClient } = setup({ deferPatch: true });
    const { result, unmount } = renderHook(() => useViews("tbl-1"), { wrapper });
    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-grid");
    });

    let pending: Promise<boolean> | null = null;
    act(() => {
      pending = result.current.updateViewConfig("v-grid", { filter: FILTER });
    });

    await waitFor(() => {
      expect(result.current.current?.config?.filter).toEqual(FILTER);
    });
    // 未被响应覆盖前就已经是新值——这就是乐观更新本身。
    expect(result.current.current?.version).toBe(1);

    await act(async () => {
      releasePatch();
      await pending;
    });
    await waitFor(() => {
      expect(result.current.current?.version).toBe(2);
      expect(result.current.current?.config?.filter).toEqual(FILTER);
    });

    unmount();
    queryClient.clear();
  });

  it("清除排序时写回空数组，filter 小节不出现", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useViews("tbl-1"), { wrapper });
    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-grid");
    });

    await act(async () => {
      await result.current.updateViewConfig("v-grid", { sort: [] });
    });

    const body = JSON.parse(calls.find((call) => call.method === "PATCH")?.body ?? "{}") as {
      config: unknown;
    };
    expect(body.config).toEqual({ sort: [] });

    unmount();
    queryClient.clear();
  });

  it("409 冲突：重取视图列表、给出冲突原因并撤掉乐观值", async () => {
    const failure = new ApiError(409, "view.version_conflict", "视图已被他人修改");
    const { wrapper, calls, queryClient } = setup({ failure });
    const { result, unmount } = renderHook(() => useViews("tbl-1"), { wrapper });
    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-grid");
    });

    let ok = true;
    await act(async () => {
      ok = await result.current.updateViewConfig("v-grid", { filter: FILTER });
    });

    expect(ok).toBe(false);
    expect(result.current.configConflict).toBe("视图已被他人修改");
    expect(result.current.configFeedbackSeq).toBeGreaterThan(0);
    // 冲突后回到服务端值：乐观写进去的筛选不能留在界面上。
    expect(result.current.current?.config?.filter).toEqual(VIEWS[1]?.config?.filter);
    const listCalls = calls.filter(
      (call) => call.method === "GET" && call.path === "/tables/tbl-1/views",
    );
    expect(listCalls.length).toBe(2);

    unmount();
    queryClient.clear();
  });

  it("其它失败收敛成可显示原因，不当成冲突", async () => {
    const failure = new ApiError(422, "validation.operator_not_supported", "算子不适用于该字段");
    const { wrapper, queryClient } = setup({ failure });
    const { result, unmount } = renderHook(() => useViews("tbl-1"), { wrapper });
    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-grid");
    });

    let ok = true;
    await act(async () => {
      ok = await result.current.updateViewConfig("v-grid", { filter: FILTER });
    });

    expect(ok).toBe(false);
    expect(result.current.configError).toBe("算子不适用于该字段");
    expect(result.current.configConflict).toBeNull();

    unmount();
    queryClient.clear();
  });
});
