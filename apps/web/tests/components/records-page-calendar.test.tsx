import { fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { RecordsPage } from "@/features/records/RecordsPage";

/**
 * 记录页对日历的渲染分派（票 m2-frontend-14）：页面只做编排，
 * 把当前视图的 config、表级字段与分页结果交给日历，自己不再写第二套分桶逻辑。
 * 记录故意只给「未排期」那一条：它不受当前月份影响，测试不依赖真实时钟。
 */
const feed = vi.hoisted(() => ({
  config: { date_field: "due", fields: [{ field: "name" }, { field: "due" }] } as Record<
    string,
    unknown
  >,
  warnings: [] as string[],
}));

vi.mock("@/hooks/useFields", () => ({
  useFields: () => ({
    fields: [
      { id: "name", name: "名称", type: "text", is_primary: true },
      { id: "due", name: "截止", type: "date" },
    ],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

/** 表格取数不该为日历白跑一页：记录每次收到 enabled 都留下来断言。 */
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
      { id: "r1", data: { name: "未排期项目", due: null } },
      { id: "r2", data: { name: "已排期项目", due: "2026-02-03" } },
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
    { id: "v-cal", name: "日历", type: "calendar", config: feed.config },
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

describe("记录页接上日历视图", () => {
  it("当前视图是日历时渲染月视图，而不是表格或未启用空态", () => {
    feed.config = { date_field: "due", fields: [{ field: "name" }, { field: "due" }] };
    renderPage();

    expect(screen.queryByRole("grid")).toBeNull();
    expect(screen.queryByRole("heading", { name: "该视图类型尚未启用" })).toBeNull();
    expect(screen.getByRole("button", { name: "上个月" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "下个月" })).toBeInTheDocument();
    expect(screen.getByText("仅显示已加载 2 条")).toBeInTheDocument();

    // 未排期区证明记录与日期字段确实交给了日历（它不受当前月影响）。
    const unscheduled = screen.getByRole("region", { name: "未排期" });
    expect(within(unscheduled).getByText("未排期项目")).toBeInTheDocument();
  });

  it("视图入口仍在：日历页脚也能翻页，切回表格的入口不被日历吃掉", () => {
    feed.config = { date_field: "due", fields: [{ field: "name" }, { field: "due" }] };
    renderPage();

    expect(screen.getByRole("combobox", { name: "视图" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "加载更多" }));
    expect(nextPage).toHaveBeenCalledTimes(1);
  });

  it("日历走自己的 offset 追加取数，表格取数不白跑第一页", () => {
    feed.config = { date_field: "due", fields: [{ field: "name" }, { field: "due" }] };
    renderPage();

    // 最后一次调用是日历自己的取数入口：表格入口必须关掉。
    expect(gridEnabledFlags.at(-1)).toBe(false);
  });

  it("日期字段缺失时给空态，不猜一个日期字段", () => {
    feed.config = {};
    renderPage();

    expect(screen.getByRole("heading", { name: "日历视图未配置日期字段" })).toBeInTheDocument();
  });

  it("日历呈现服务端 warnings：独立的 status 提示，月网格照常渲染", () => {
    feed.config = { date_field: "due", fields: [{ field: "name" }, { field: "due" }] };
    feed.warnings = ["视图引用的字段已删除，相关配置已忽略"];
    renderPage();

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("视图配置已降级");
    expect(screen.getByRole("button", { name: "上个月" })).toBeInTheDocument();

    feed.warnings = [];
  });
});
