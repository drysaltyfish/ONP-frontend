import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RecordsPage } from "@/features/records/RecordsPage";

/** 服务端视图降级说明：按用例改写，验证四类视图共用的 warnings 通道（票 m2-frontend-17）。 */
const viewWarnings = vi.hoisted(() => ({ items: [] as string[] }));

/** 窄屏开关：看板的筛选排序入口要和表格一致，窄屏进「视图配置」抽屉。 */
const ui = vi.hoisted(() => ({ narrow: false }));
vi.mock("@/components/shell/useNarrowScreen", () => ({
  useNarrowScreen: () => ui.narrow,
}));

/** 配置写回：看板页的筛选排序沿用表格的同一份面板与同一条写回通道。 */
const configCalls = vi.hoisted(() => [] as { viewId: string; patch: unknown }[]);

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
      updateViewConfig: async (viewId: string, patch: unknown) => {
        configCalls.push({ viewId, patch });
        return true;
      },
      mutating: false,
      mutationError: null,
      configConflict: null,
      configError: null,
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
  beforeEach(() => {
    ui.narrow = false;
    configCalls.length = 0;
  });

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

    expect(screen.getByRole("tablist", { name: "视图" })).toBeInTheDocument();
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

  it("看板页也有筛选入口：应用后只写 filter 小节", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "筛选" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "应用" }));

    await waitFor(() => {
      expect(configCalls).toHaveLength(1);
    });
    expect(configCalls[0]).toEqual({ viewId: "v-kanban", patch: { filter: {} } });
  });

  it("窄屏把筛选与排序收进视图配置抽屉，与表格同一形态", () => {
    ui.narrow = true;
    renderPage();
    expect(screen.queryByRole("button", { name: "筛选" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "视图配置" }));
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByRole("heading", { name: "筛选" })).toBeTruthy();
    expect(within(sheet).getByRole("heading", { name: "排序" })).toBeTruthy();
  });

  it("点卡片打开这条记录的详情：标题是主字段，正文给当前视图的字段", async () => {
    renderPage();

    fireEvent.click(
      within(screen.getByRole("region", { name: "待开始" })).getByRole("button", {
        name: /项目一/,
      }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "项目一" })).toBeInTheDocument();
    expect(within(dialog).getByText("状态")).toBeInTheDocument();
    expect(within(dialog).getByText("待开始")).toBeInTheDocument();
  });
});
