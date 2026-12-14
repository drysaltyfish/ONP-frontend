import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { RecordsPage } from "@/features/records/RecordsPage";

/**
 * 记录页对分组视图的分派（票 m2-frontend-16）：表格视图带 config.group 时走分组渲染器，
 * 不是网格内核；视图入口与筛选排序仍在，编辑与新建入口不在。
 */
vi.mock("@/hooks/useFields", () => ({
  useFields: () => ({
    fields: [
      { id: "name", name: "名称", type: "text", is_primary: true },
      {
        id: "status",
        name: "状态",
        type: "single_select",
        options: [
          { id: "todo", name: "待开始" },
          { id: "done", name: "已完成" },
        ],
      },
    ],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

// 分组视图仍走 useRecords 的 offset 路径：页面把它交给分组渲染器，自己不再平铺。
vi.mock("@/hooks/useRecords", () => ({
  useRecords: () => ({
    records: [
      { id: "r1", data: { name: "一", status: "todo" } },
      { id: "r2", data: { name: "二", status: "todo" } },
      { id: "r3", data: { name: "三", status: "done" } },
    ],
    total: 3,
    groups: [
      { field_id: "status", value: "todo", count: 2 },
      { field_id: "status", value: "done", count: 1 },
    ],
    groupsTruncated: false,
    warnings: [],
    hasNext: false,
    position: { kind: "offset", offset: 0 },
    loading: false,
    error: null,
    reload: () => {},
    nextPage: () => {},
  }),
}));

vi.mock("@/hooks/useAggregate", () => ({
  useAggregate: () => ({ buckets: [], truncated: false, loading: false, error: null }),
}));

vi.mock("@/hooks/useCellWrite", async () => {
  const { cellWriteMock } = await import("../helpers/collabMocks");
  return cellWriteMock();
});

vi.mock("@/hooks/useRecordMutations", () => ({
  useRecordMutations: () => ({
    createRecord: async () => ({ ok: true, recordId: "rec-new" }),
    deleteRecord: async () => ({ ok: true }),
    readOnlyReason: null,
    pending: false,
  }),
}));

vi.mock("@/hooks/usePasteWrite", () => ({
  usePasteWrite: () => ({
    paste: async () => ({ updated: 0, created: 0, skipped: [], failures: [], error: null }),
    pending: false,
    readOnlyReason: null,
  }),
}));

const GROUPED_VIEW = {
  id: "v-group",
  name: "分组表格",
  type: "grid",
  config: { group: ["status"], fields: [{ field: "name" }, { field: "status" }] },
};

/** 分组写回：分组视图里清空分组必须还能走到 updateViewConfig。 */
const configCalls = vi.hoisted(() => [] as { viewId: string; patch: unknown }[]);

vi.mock("@/hooks/useViews", () => ({
  useViews: () => ({
    views: [GROUPED_VIEW],
    gridViews: [GROUPED_VIEW],
    current: GROUPED_VIEW,
    loading: false,
    error: null,
    reload: () => {},
    select: () => {},
    createView: async () => ({ ok: true }),
    duplicateView: async () => false,
    renameView: async () => false,
    deleteView: async () => false,
    updateViewConfig: async (viewId: string, patch: unknown) => {
      configCalls.push({ viewId, patch });
      return true;
    },
    mutating: false,
    mutationError: null,
    configConflict: null,
    configError: null,
  }),
}));

function renderPage() {
  const router = createMemoryRouter(
    [{ path: "/apps/:appId/tables/:tableId", element: <RecordsPage /> }],
    { initialEntries: ["/apps/app-1/tables/tbl-1"] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe("记录页接上分组视图", () => {
  it("当前表格视图配了分组时渲染组头与记录行，而不是平铺网格", () => {
    renderPage();

    const headers = screen.getAllByRole("rowheader");
    expect(headers.map((header) => header.getAttribute("aria-label"))).toEqual([
      "待开始，2 条",
      "已完成，1 条",
    ]);
    expect(screen.queryByRole("grid")).toBeNull();
    // 组头条数与表体同一口径：摘要总数与页面条数一致时只写总量。
    expect(within(headers[0] as HTMLElement).getByText("2 条")).toBeInTheDocument();
  });

  it("视图入口仍在，分组视图不给新建与行操作入口", () => {
    renderPage();

    expect(screen.getByRole("tablist", { name: "视图" })).toBeInTheDocument();
    expect(screen.getByText("分组视图只读，编辑请切回未分组视图")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "新建记录" })).toBeNull();
    expect(screen.queryByRole("button", { name: /记录操作/ })).toBeNull();
  });

  it("分组视图里分组面板还在：能清空分组，不被锁在分组视图里", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "分组" }));
    const panel = screen.getByRole("dialog");
    fireEvent.click(within(panel).getByRole("button", { name: "清除分组" }));
    fireEvent.click(within(panel).getByRole("button", { name: "应用" }));

    await waitFor(() => {
      expect(configCalls.at(-1)).toEqual({ viewId: "v-group", patch: { group: [] } });
    });
  });
});
