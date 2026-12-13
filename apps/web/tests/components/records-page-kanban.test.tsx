import { fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { RecordsPage } from "@/features/records/RecordsPage";

/** 服务端视图降级说明：按用例改写，验证四类视图共用的 warnings 通道（票 m2-frontend-17）。 */
const viewWarnings = vi.hoisted(() => ({ items: [] as string[] }));

/**
 * 记录页对看板的渲染分派（票 m2-frontend-13）：页面只做编排，
 * 把当前视图的 config、表级字段与分页结果交给看板，自己不再写第二套分列逻辑。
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
          { id: "doing", name: "进行中" },
        ],
      },
    ],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

// 看板不走表格取数：它仍会被调用（hooks 不能条件调用），但 enabled=false 时不该有结果。
vi.mock("@/hooks/useRecords", () => ({
  useRecords: () => ({
    records: [],
    total: undefined,
    hasNext: false,
    loading: false,
    error: null,
    reload: () => {},
    nextPage: () => {},
  }),
}));

const nextPage = vi.fn<() => void>();
vi.mock("@/hooks/useRecordsPages", () => ({
  useRecordsPages: () => ({
    records: [
      { id: "r1", data: { name: "项目一", status: "todo" } },
      { id: "r2", data: { name: "项目二", status: "todo" } },
      { id: "r3", data: { name: "项目三", status: "doing" } },
      { id: "r4", data: { name: "项目四", status: null } },
    ],
    total: 4,
    groupsTruncated: false,
    warnings: viewWarnings.items,
    hasNext: true,
    loading: false,
    pending: false,
    error: null,
    reload: () => {},
    nextPage: () => nextPage(),
  }),
}));

vi.mock("@/hooks/useCellWrite", () => ({
  useCellWrite: () => ({
    writeCell: async () => ({ ok: true }),
    conflict: null,
    readOnlyReason: null,
    error: null,
    feedbackSeq: 0,
    pending: false,
  }),
}));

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

vi.mock("@/hooks/useViews", async () => {
  const VIEWS = [
    { id: "v-grid", name: "表格", type: "grid", config: {} },
    {
      id: "v-kanban",
      name: "看板",
      type: "kanban",
      config: { group: ["status"], fields: [{ field: "name" }, { field: "status" }] },
    },
  ];
  return {
    useViews: () => ({
      views: VIEWS,
      gridViews: [VIEWS[0]],
      current: VIEWS[1],
      loading: false,
      error: null,
      reload: () => {},
      select: () => {},
      createView: async () => ({ ok: true }),
      duplicateView: async () => false,
      renameView: async () => false,
      deleteView: async () => false,
      updateViewConfig: async () => true,
      mutating: false,
      mutationError: null,
      configConflict: null,
      configError: null,
      configFeedbackSeq: 0,
    }),
  };
});

function renderPage() {
  const router = createMemoryRouter(
    [{ path: "/apps/:appId/tables/:tableId", element: <RecordsPage /> }],
    { initialEntries: ["/apps/app-1/tables/tbl-1"] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe("记录页接上看板视图", () => {
  it("当前视图是看板时渲染分列，而不是表格或未启用空态", () => {
    renderPage();

    expect(screen.queryByRole("grid")).toBeNull();
    expect(screen.queryByRole("heading", { name: "该视图类型尚未启用" })).toBeNull();
    expect(
      screen.getAllByRole("region").map((region) => region.getAttribute("aria-label")),
    ).toEqual(["待开始", "进行中", "未分组"]);
    expect(
      within(screen.getByRole("region", { name: "待开始" })).getAllByRole("listitem"),
    ).toHaveLength(2);
    expect(
      within(screen.getByRole("region", { name: "未分组" })).getAllByRole("listitem"),
    ).toHaveLength(1);
  });

  it("视图入口仍在：看板列脚也能翻页，切回表格的入口不被看板吃掉", () => {
    renderPage();

    expect(screen.getByRole("combobox", { name: "视图" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "加载更多（待开始）" }));
    expect(nextPage).toHaveBeenCalledTimes(1);
  });
  it("看板呈现服务端 warnings：独立的 status 提示，记录照常渲染", () => {
    viewWarnings.items = ["视图引用的字段已删除，相关配置已忽略"];
    renderPage();

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("视图配置已降级");
    expect(screen.getByRole("region", { name: "待开始" })).toBeInTheDocument();

    viewWarnings.items = [];
  });
});
