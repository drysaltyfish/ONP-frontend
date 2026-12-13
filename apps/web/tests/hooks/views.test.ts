import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { useRecords } from "@/hooks/useRecords";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import { useViews } from "@/hooks/useViews";
import type { ViewMutationResult } from "@/hooks/useViews";
import { ApiError } from "@/lib/api";
import type { ApiFetchOptions } from "@/lib/api";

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

const TABLE_VIEWS: FakeView[] = [
  { id: "v-kanban", name: "看板", type: "kanban" },
  { id: "v-grid", name: "表格", type: "grid", version: 1, config: { fields: [] } },
  { id: "v-grid-2", name: "本周", type: "grid", version: 4, config: { fields: [] } },
];

/** 传输替身：回答视图列表、视图维护与两种取数入口，未预期请求立即失败。 */
function createTransport(initial: FakeView[] = TABLE_VIEWS, failure?: ApiError) {
  const calls: Call[] = [];
  let views = [...initial];

  const page = (scope: string, path: string) => {
    const params = new URLSearchParams(path.slice(path.indexOf("?") + 1));
    if (params.has("cursor")) return { items: [{ id: "rec-cursor" }], total: 80 };
    return { items: [{ id: "rec-" + scope }], total: 80, next_cursor: "cursor-2" };
  };

  const transport = (async (path: string, options: ApiFetchOptions = {}) => {
    const method = (options.method ?? "GET").toUpperCase();
    calls.push({ path, method, body: typeof options.body === "string" ? options.body : null });

    if (failure !== undefined && method !== "GET") throw failure;

    if (path === "/tables/tbl-1/views") {
      if (method === "GET") return { items: views };
      if (method === "POST") {
        const body = JSON.parse(String(options.body)) as {
          name: string;
          type: string;
          config?: Record<string, unknown>;
        };
        const created: FakeView = {
          id: "v-created",
          name: body.name,
          type: body.type,
          version: 1,
          config: body.config ?? {},
        };
        views = [...views, created];
        return created;
      }
    }

    if (path.startsWith("/views/") && path.endsWith("/duplicate") && method === "POST") {
      const sourceId = path.slice("/views/".length, -"/duplicate".length);
      const source = views.find((view) => view.id === sourceId);
      const copy: FakeView = {
        id: "v-copy",
        name: (source?.name ?? "视图") + " 副本",
        type: source?.type ?? "grid",
        version: 1,
        config: source?.config ?? {},
      };
      views = [...views, copy];
      return copy;
    }

    if (path.startsWith("/views/") && method === "PATCH") {
      const viewId = path.slice("/views/".length);
      const body = JSON.parse(String(options.body)) as { name?: string };
      views = views.map((view) =>
        view.id === viewId
          ? { ...view, name: body.name ?? view.name, version: (view.version ?? 1) + 1 }
          : view,
      );
      return views.find((view) => view.id === viewId);
    }

    if (path.startsWith("/views/") && method === "DELETE") {
      const viewId = path.slice("/views/".length);
      views = views.filter((view) => view.id !== viewId);
      return undefined;
    }

    if (path.startsWith("/views/") && path.includes("/records")) {
      const viewId = path.slice("/views/".length, path.indexOf("/records"));
      return page("view-" + viewId, path);
    }

    if (path.startsWith("/tables/tbl-1/records")) return page("table", path);

    throw new Error("未预期的请求：" + method + " " + path);
  }) as ApiTransport;

  return { transport, calls, viewsOf: () => views };
}

function setup(initial: FakeView[] = TABLE_VIEWS, failure?: ApiError) {
  const fake = createTransport(initial, failure);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(TransportProvider, { value: fake.transport }, children),
    );
  return { ...fake, wrapper, queryClient };
}

/**
 * 记录页的组合：视图决定取数入口，两者共用一个游标 / 偏移状态。
 * 默认视图的回落顺序由页面按视图类型注册表传进来（票 m2-frontend-17）。
 */
function useRecordsSlice(implementedTypes?: readonly string[]) {
  const views = useViews("tbl-1", implementedTypes === undefined ? {} : { implementedTypes });
  const records = useRecords("tbl-1", {
    viewId: views.current?.id ?? null,
    enabled: !views.loading,
  });
  return { views, records };
}
describe("视图列表与当前视图", () => {
  it("视图列表露出全部类型，默认取第一个表格视图", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useViews("tbl-1"), { wrapper });

    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-grid");
    });
    expect(result.current.gridViews.map((view) => view.id)).toEqual(["v-grid", "v-grid-2"]);
    expect(result.current.views.map((view) => view.id)).toEqual(["v-kanban", "v-grid", "v-grid-2"]);
    expect(result.current.current?.type).toBe("grid");
    expect(calls[0]).toMatchObject({ path: "/tables/tbl-1/views", method: "GET" });

    unmount();
    queryClient.clear();
  });

  it("按 id 选中非表格视图时当前视图带类型，取数走该视图入口", async () => {
    const { wrapper, queryClient } = setup();
    const { result, unmount } = renderHook(() => useRecordsSlice(), { wrapper });

    await waitFor(() => {
      expect(result.current.views.current?.id).toBe("v-grid");
    });

    act(() => {
      result.current.views.select("v-kanban");
    });

    await waitFor(() => {
      expect(result.current.views.current?.type).toBe("kanban");
      expect(result.current.records.records[0]?.id).toBe("rec-view-v-kanban");
    });

    unmount();
    queryClient.clear();
  });

  it("没有表格视图时回落到第一个已实现渲染器的视图，取数走视图入口", async () => {
    const { wrapper, calls, queryClient } = setup([
      { id: "v-kanban", name: "看板", type: "kanban" },
    ]);
    const { result, unmount } = renderHook(
      () => useRecordsSlice(["grid", "kanban", "calendar", "gantt"]),
      { wrapper },
    );

    await waitFor(() => {
      expect(result.current.views.current?.id).toBe("v-kanban");
      expect(result.current.records.records[0]?.id).toBe("rec-view-v-kanban");
    });
    expect(calls.some((call) => call.path.startsWith("/tables/tbl-1/records"))).toBe(false);

    unmount();
    queryClient.clear();
  });

  it("没有表格视图时日历与甘特同样是默认回落目标", async () => {
    for (const type of ["calendar", "gantt"] as const) {
      const { wrapper, queryClient } = setup([{ id: "v-other", name: "其它", type }]);
      const { result, unmount } = renderHook(
        () => useRecordsSlice(["grid", "kanban", "calendar", "gantt"]),
        { wrapper },
      );

      await waitFor(() => {
        expect(result.current.views.current?.type).toBe(type);
        expect(result.current.records.records[0]?.id).toBe("rec-view-v-other");
      });

      unmount();
      queryClient.clear();
    }
  });

  it("多个非表格视图并存时按列表顺序回落，不按类型优先级猜", async () => {
    const { wrapper, queryClient } = setup([
      { id: "v-gantt", name: "甘特", type: "gantt" },
      { id: "v-calendar", name: "日历", type: "calendar" },
    ]);
    const { result, unmount } = renderHook(
      () => useRecordsSlice(["grid", "kanban", "calendar", "gantt"]),
      { wrapper },
    );

    await waitFor(() => {
      expect(result.current.views.current?.id).toBe("v-gantt");
    });

    unmount();
    queryClient.clear();
  });
});

describe("按视图取数", () => {
  it("有当前视图时记录走 /views/{id}/records，不再请求表格入口", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useRecordsSlice(), { wrapper });

    await waitFor(() => {
      expect(result.current.records.records[0]?.id).toBe("rec-view-v-grid");
    });
    const recordCalls = calls.filter((call) => call.path.includes("/records"));
    expect(recordCalls.map((call) => call.path)).toEqual([
      "/views/v-grid/records?limit=50&offset=0",
    ]);

    unmount();
    queryClient.clear();
  });

  it("切换视图后换取数入口并回到第一页，不把上一视图的游标带过去", async () => {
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

    act(() => {
      result.current.views.select("v-grid-2");
    });

    await waitFor(() => {
      expect(result.current.records.records[0]?.id).toBe("rec-view-v-grid-2");
    });
    const switched = calls.filter((call) => call.path.startsWith("/views/v-grid-2/records"));
    expect(switched.at(-1)?.path).toBe("/views/v-grid-2/records?limit=50&offset=0");

    unmount();
    queryClient.clear();
  });
});
describe("视图维护的最简入口", () => {
  it("按请求体创建视图后重取列表，并把新视图设为当前", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useViews("tbl-1"), { wrapper });

    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-grid");
    });

    let created: ViewMutationResult = { ok: false, error: new ApiError(0, "test", "未调用") };
    await act(async () => {
      created = await result.current.createView({
        name: "本周",
        type: "kanban",
        config: { group: ["f-status"] },
      });
    });

    expect(created.ok).toBe(true);
    const post = calls.find(
      (call) => call.method === "POST" && call.path === "/tables/tbl-1/views",
    );
    expect(JSON.parse(post?.body ?? "{}")).toEqual({
      name: "本周",
      type: "kanban",
      config: { group: ["f-status"] },
    });
    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-created");
      expect(result.current.current?.type).toBe("kanban");
    });
    const listCalls = calls.filter(
      (call) => call.method === "GET" && call.path === "/tables/tbl-1/views",
    );
    expect(listCalls.length).toBe(2);

    unmount();
    queryClient.clear();
  });

  it("复制视图调用 duplicate 接口，并把副本设为当前", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useViews("tbl-1"), { wrapper });

    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-grid");
    });

    let ok = false;
    await act(async () => {
      ok = await result.current.duplicateView("v-grid");
    });

    expect(ok).toBe(true);
    expect(
      calls.some((call) => call.method === "POST" && call.path === "/views/v-grid/duplicate"),
    ).toBe(true);
    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-copy");
      expect(result.current.current?.type).toBe("grid");
    });

    unmount();
    queryClient.clear();
  });

  it("创建失败把完整原因交回表单，不写进工具栏错误", async () => {
    const invalid = new ApiError(422, "validation.invalid", "参数校验失败", "req-1", {
      fields: [{ field: "config.group", reason: "分组字段必须是单选" }],
    });
    const { wrapper, queryClient } = setup(TABLE_VIEWS, invalid);
    const { result, unmount } = renderHook(() => useViews("tbl-1"), { wrapper });

    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-grid");
    });

    let created: ViewMutationResult = { ok: true };
    await act(async () => {
      created = await result.current.createView({
        name: "看板",
        type: "kanban",
        config: { group: ["f-status"] },
      });
    });

    expect(created).toMatchObject({
      ok: false,
      error: {
        status: 422,
        details: { fields: [{ field: "config.group", reason: "分组字段必须是单选" }] },
      },
    });
    // 创建失败由表单显示（含逐项原因），工具栏不重复同一条。
    expect(result.current.mutationError).toBeNull();

    unmount();
    queryClient.clear();
  });

  it("重命名当前视图后列表跟着更新", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useViews("tbl-1"), { wrapper });

    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-grid");
    });

    let ok = false;
    await act(async () => {
      ok = await result.current.renameView("v-grid", "全部");
    });

    expect(ok).toBe(true);
    const patch = calls.find((call) => call.method === "PATCH");
    expect(patch?.path).toBe("/views/v-grid");
    expect(JSON.parse(patch?.body ?? "{}")).toEqual({ name: "全部" });
    await waitFor(() => {
      expect(result.current.current?.name).toBe("全部");
    });

    unmount();
    queryClient.clear();
  });

  it("删除当前视图后回落到列表里的下一个表格视图", async () => {
    const { wrapper, calls, queryClient } = setup();
    const { result, unmount } = renderHook(() => useViews("tbl-1"), { wrapper });

    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-grid");
    });

    let ok = false;
    await act(async () => {
      ok = await result.current.deleteView("v-grid");
    });

    expect(ok).toBe(true);
    expect(calls.some((call) => call.method === "DELETE" && call.path === "/views/v-grid")).toBe(
      true,
    );
    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-grid-2");
    });

    unmount();
    queryClient.clear();
  });

  it("维护失败时收敛服务端原因，当前视图不变", async () => {
    const conflict = new ApiError(409, "view.name_conflict", "视图名称已存在");
    const { wrapper, queryClient } = setup(TABLE_VIEWS, conflict);
    const { result, unmount } = renderHook(() => useViews("tbl-1"), { wrapper });

    await waitFor(() => {
      expect(result.current.current?.id).toBe("v-grid");
    });

    let ok = true;
    await act(async () => {
      ok = await result.current.renameView("v-grid", "全部");
    });

    expect(ok).toBe(false);
    expect(result.current.mutationError).toBe("视图名称已存在");
    expect(result.current.current?.id).toBe("v-grid");

    // 重试入口只重取列表：上一次的失败原因不能继续挂在工具栏上。
    act(() => {
      result.current.reload();
    });
    expect(result.current.mutationError).toBeNull();

    unmount();
    queryClient.clear();
  });
});
