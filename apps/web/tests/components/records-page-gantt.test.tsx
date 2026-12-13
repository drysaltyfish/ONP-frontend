import { fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { RecordsPage } from "@/features/records/RecordsPage";

/**
 * 记录页对甘特的渲染分派（票 m2-frontend-15）：页面只做编排，
 * 把当前视图的 config、表级字段与分页结果交给甘特，自己不算窗口与条。
 */
const feed = vi.hoisted(() => ({
  config: { start_field: "start", end_field: "end" } as Record<string, unknown>,
  warnings: [] as string[],
}));

vi.mock("@/hooks/useFields", () => ({
  useFields: () => ({
    fields: [
      { id: "name", name: "名称", type: "text", is_primary: true },
      { id: "start", name: "开始", type: "date" },
      { id: "end", name: "结束", type: "date" },
    ],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

/** 表格取数不该为甘特白跑一页：记录每次收到 enabled 都留下来断言。 */
const gridEnabledFlags: (boolean | undefined)[] = [];
vi.mock("@/hooks/useRecords", () => ({
  useRecords: (_tableId: string, options: { enabled?: boolean }) => {
    gridEnabledFlags.push(options.enabled);
    return {
      records: [],
      total: undefined,
      hasNext: false,
      loading: false,
      error: null,
      reload: () => {},
      nextPage: () => {},
    };
  },
}));

const nextPage = vi.fn<() => void>();
vi.mock("@/hooks/useRecordsPages", () => ({
  useRecordsPages: () => ({
    records: [
      { id: "r1", data: { name: "项目一", start: "2026-02-03", end: "2026-02-10" } },
      { id: "r2", data: { name: "未排期项目", start: null, end: "2026-02-01" } },
    ],
    total: 2,
    groupsTruncated: false,
    warnings: feed.warnings,
    hasNext: true,
    loading: false,
    pending: false,
    error: null,
    reload: () => {},
    nextPage: () => nextPage(),
  }),
}));

vi.mock("@/hooks/useCollabCellWrite", () => ({
  useCollabCellWrite: () => ({
    writeCell: async () => ({ ok: true }),
    conflict: null,
    readOnlyReason: null,
    error: null,
    feedbackSeq: 0,
    pending: false,
    mode: "rest",
    collabStatus: "offline",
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
    { id: "v-gantt", name: "甘特", type: "gantt", config: feed.config },
  ];
  return {
    useViews: () => ({
      views: VIEWS,
      gridViews: [VIEWS[0]],
      // 每个测试可能换一份配置：按调用时读，不缓存工厂执行那一刻的对象。
      current: { ...VIEWS[1], config: feed.config },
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

describe("记录页接上甘特视图", () => {
  it("当前视图是甘特时渲染时间轴，而不是表格或未启用空态", () => {
    feed.config = { start_field: "start", end_field: "end" };
    renderPage();

    expect(screen.queryByRole("grid")).toBeNull();
    expect(screen.queryByRole("heading", { name: "该视图类型尚未启用" })).toBeNull();
    expect(screen.getByRole("button", { name: "月" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "周" })).toBeInTheDocument();
    expect(screen.getByText("仅显示已加载 2 条，共 2 条")).toBeInTheDocument();

    // 未排期区证明记录与起止字段确实交给了甘特。
    const unscheduled = screen.getByRole("region", { name: "未排期" });
    expect(within(unscheduled).getByText("未排期项目")).toBeInTheDocument();
  });

  it("视图入口仍在：甘特页脚也能翻页，切回表格的入口不被甘特吃掉", () => {
    feed.config = { start_field: "start", end_field: "end" };
    renderPage();

    expect(screen.getByRole("combobox", { name: "视图" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "加载更多" }));
    expect(nextPage).toHaveBeenCalledTimes(1);
  });

  it("甘特走自己的 offset 追加取数，表格取数不白跑第一页", () => {
    feed.config = { start_field: "start", end_field: "end" };
    renderPage();

    expect(gridEnabledFlags.at(-1)).toBe(false);
  });

  it("起止字段缺失时给空态，不猜两个日期字段", () => {
    feed.config = {};
    renderPage();

    expect(screen.getByRole("heading", { name: "甘特视图未配置起止日期字段" })).toBeInTheDocument();
  });

  it("甘特呈现服务端 warnings：独立的 status 提示，时间轴照常渲染", () => {
    feed.config = { start_field: "start", end_field: "end" };
    feed.warnings = ["视图引用的字段已删除，相关配置已忽略"];
    renderPage();

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("视图配置已降级");
    expect(screen.getByRole("button", { name: "周" })).toBeInTheDocument();

    feed.warnings = [];
  });
});
