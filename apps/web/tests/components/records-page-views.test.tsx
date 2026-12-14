import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RecordsPage } from "@/features/records/RecordsPage";

/** 表格取数的服务端降级说明：按用例改写，验证四类视图共用的 warnings 通道（票 m2-frontend-17）。 */
const feed = vi.hoisted(() => ({ warnings: [] as string[] }));

/** 视图配置写回：分组入口（票 17 补 W2 缺口）断言的是 PATCH 补丁的形状。 */
const configCalls = vi.hoisted(() => [] as { viewId: string; patch: unknown }[]);

// 记录页的视图接线：字段与记录来自 hooks，视图列表换成可切换的替身，
// 断言的是「config 决定列与行高」以及「切换视图重挂网格」（票 m2-frontend-06）。
vi.mock("@/hooks/useFields", () => ({
  useFields: () => ({
    fields: [
      { id: "name", name: "名称", type: "text" },
      { id: "budget", name: "预算", type: "number" },
    ],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

/** 表格取数的开关：未实现 / 未知类型不该发 /views/{id}/records，页面这层要把它关掉。 */
const recordsFeed = vi.hoisted(() => ({ enabled: [] as (boolean | undefined)[] }));
vi.mock("@/hooks/useRecords", () => ({
  useRecords: (_tableId: string, options: { enabled?: boolean } = {}) => {
    recordsFeed.enabled.push(options.enabled);
    return {
      records: [{ id: "rec-1", values: { name: "项目一", budget: "100" } }],
      total: 1,
      warnings: feed.warnings,
      hasNext: false,
      loading: false,
      error: null,
      reload: () => {},
      nextPage: () => {},
    };
  },
}));

vi.mock("@/hooks/useCellWrite", async () => {
  const { cellWriteMock } = await import("../helpers/collabMocks");
  return cellWriteMock();
});

// 本票（m2-frontend-04）的记录写入：这批用例只验证视图配置接线，写入给空实现。
vi.mock("@/hooks/useRecordMutations", () => ({
  useRecordMutations: () => ({
    createRecord: async () => ({ ok: true, recordId: "rec-new" }),
    deleteRecord: async () => ({ ok: true }),
    readOnlyReason: null,
    pending: false,
  }),
}));

vi.mock("@/hooks/useViews", async () => {
  const { useCallback, useMemo, useState } = await import("react");
  const VIEWS = [
    {
      id: "v1",
      name: "表格",
      type: "grid",
      config: {
        fields: [
          { field: "name", width: 321 },
          { field: "budget", hidden: true },
        ],
        row_height: "medium",
      },
    },
    {
      id: "v2",
      name: "本周",
      type: "grid",
      config: { fields: [{ field: "name", width: 240 }, { field: "budget" }] },
    },
    // 看板（票 m2-frontend-13）缺分组配置：渲染分派接上了，但没有可分列的字段，给空态。
    { id: "v3", name: "看板", type: "kanban", config: {} },
    { id: "v4", name: "时间轴", type: "timeline", config: {} },
  ];

  return {
    useViews: () => {
      const [currentId, setCurrentId] = useState("v1");
      const current = useMemo(
        () => VIEWS.find((view) => view.id === currentId) ?? null,
        [currentId],
      );
      const select = useCallback((viewId: string) => setCurrentId(viewId), []);
      return {
        views: VIEWS,
        gridViews: VIEWS,
        current,
        loading: false,
        error: null,
        reload: () => {},
        select,
        createView: async () => ({ ok: true }),
        duplicateView: async () => false,
        renameView: async () => false,
        deleteView: async () => false,
        // 票 m2-frontend-08 的列配置写回；分组用例断言 patch 形状，其余用例只关心列与密度。
        updateViewConfig: async (viewId: string, patch: unknown) => {
          configCalls.push({ viewId, patch });
          return false;
        },
        mutating: false,
        mutationError: null,
        configConflict: null,
        configError: null,
      };
    },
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

function firstHandle(): HTMLElement {
  return screen.getAllByRole("separator")[0]!;
}

/** 视图标签条按名称切换：标签条与选择器是同一个入口，只是形态不同。 */
const VIEW_NAMES: Record<string, string> = { v1: "表格", v2: "本周", v3: "看板", v4: "时间轴" };

function switchTo(viewId: string) {
  fireEvent.click(screen.getByRole("tab", { name: VIEW_NAMES[viewId] ?? viewId }));
}

// 看板的分页取数（票 m2-frontend-13）：这批用例只验证分派，取数给空页。
vi.mock("@/hooks/useRecordsPages", () => ({
  useRecordsPages: () => ({
    records: [],
    total: 0,
    groupsTruncated: false,
    hasNext: false,
    loading: false,
    pending: false,
    error: null,
    reload: () => {},
    nextPage: () => {},
  }),
}));

// 批量粘贴（票 m2-frontend-05）的 hook：这批用例不覆盖粘贴，给一个不写任何行的替身。
vi.mock("@/hooks/usePasteWrite", () => ({
  usePasteWrite: () => ({
    paste: async () => ({ updated: 0, created: 0, skipped: [], failures: [], error: null }),
    pending: false,
    readOnlyReason: null,
  }),
}));

describe("记录页按视图配置渲染", () => {
  beforeEach(() => {
    configCalls.length = 0;
  });

  it("config.fields 决定列：hidden 的字段不出列，width 覆盖默认，row_height 决定密度", () => {
    renderPage();

    // 数据列之外还有行尾的「记录操作」列头（票 m2-frontend-04），按名称查数据列。
    expect(screen.getByRole("columnheader", { name: "名称" })).toHaveStyle({ width: "321px" });
    expect(screen.queryByRole("columnheader", { name: "预算" })).toBeNull();
    expect(screen.getByRole("grid")).toHaveAttribute("data-density", "comfortable");
  });

  it("切换视图后列与行高各自跟随视图，会话内调过的列宽不串到另一个视图", async () => {
    renderPage();

    const handle = firstHandle();
    handle.focus();
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "337");

    await act(async () => {
      switchTo("v2");
    });

    expect(screen.getByRole("columnheader", { name: "名称" })).toHaveStyle({ width: "240px" });
    // 切到第二个视图后隐藏的预算列回来（隐藏与否按视图配置，不按上一视图）。
    expect(screen.getByRole("columnheader", { name: "预算" })).toBeInTheDocument();
    expect(screen.getByRole("grid")).toHaveAttribute("data-density", "compact");

    await act(async () => {
      switchTo("v1");
    });

    // 回到第一个视图：列宽回到视图配置的值，上一次会话的拖动不跟回来。
    expect(screen.getAllByRole("columnheader")[0]).toHaveStyle({ width: "321px" });
    expect(screen.getByRole("grid")).toHaveAttribute("data-density", "comfortable");
  });

  it("看板接上渲染器；仍不认识的类型给空态，选择器都能切回表格", async () => {
    renderPage();

    // 标签条列出全部视图，包括还不认识的类型（别的客户端建的）。
    expect(
      within(screen.getByRole("tablist", { name: "视图" }))
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["表格", "本周", "看板", "时间轴"]);

    await act(async () => {
      switchTo("v3");
    });
    // 看板缺分组配置（服务端本不该存下这种视图，这里验证的是降级路径）：
    // 不崩、不退回表格，也不显示「尚未启用」。
    expect(screen.getByRole("heading", { name: "未配置分组字段" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "该视图类型尚未启用" })).toBeNull();
    expect(screen.queryByRole("grid")).toBeNull();

    // 不认识的类型同样不崩：仍然是同一块空态。
    await act(async () => {
      switchTo("v4");
    });
    expect(screen.getByRole("heading", { name: "该视图类型尚未启用" })).toBeInTheDocument();

    await act(async () => {
      switchTo("v1");
    });
    expect(screen.getByRole("grid")).toBeInTheDocument();
  });

  it("表格视图把服务端 warnings 呈现为独立的 status 提示，不混进错误态", () => {
    feed.warnings = ["视图引用的字段已删除，相关配置已忽略"];
    renderPage();

    // 协同未就绪时页面还有一条「非实时」状态：按文案挑出视图降级那一条。
    const status = screen
      .getAllByRole("status")
      .find((element) => element.textContent?.includes("视图配置已降级"));
    expect(status).toHaveTextContent("视图引用的字段已删除，相关配置已忽略");
    expect(screen.queryByRole("alert")).toBeNull();

    feed.warnings = [];
  });

  it("未实现或未知的类型不发记录请求：表格取数保持关闭，切回表格再打开", async () => {
    renderPage();
    await act(async () => {
      switchTo("v4");
    });
    expect(screen.getByRole("heading", { name: "该视图类型尚未启用" })).toBeInTheDocument();
    expect(recordsFeed.enabled.at(-1)).toBe(false);

    await act(async () => {
      switchTo("v1");
    });
    expect(recordsFeed.enabled.at(-1)).toBe(true);
  });

  it("表格工具栏的分组入口写回 config.group 小节", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "分组" }));
    // 快捷下拉先出现，「自定义分组」才开编辑弹层（票 ui-improve 体验修复）。
    fireEvent.click(screen.getByRole("button", { name: "自定义分组…" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "添加分组" }));
    fireEvent.change(within(dialog).getByRole("combobox", { name: "分组字段 1" }), {
      target: { value: "name" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "应用" }));

    await waitFor(() => {
      expect(configCalls).toHaveLength(1);
    });
    expect(configCalls[0]).toEqual({ viewId: "v1", patch: { group: ["name"] } });
  });
});
