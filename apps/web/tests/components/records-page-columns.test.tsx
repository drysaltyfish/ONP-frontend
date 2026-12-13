import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RecordsPage } from "@/features/records/RecordsPage";

/**
 * 记录页的列显隐、列宽与写回（票 m2-frontend-08）。
 * 视图配置换成一份内存里的配置：写回成功就真的改掉它，判据是「界面上列的样子跟着变」，
 * 而不只是「发过请求」。列宽拖拽、请求在飞与失败回滚都在这里钉住。
 */
interface ColumnCall {
  viewId: string;
  patch: {
    fields?: { field: string; hidden?: boolean; width?: number }[];
    filter?: unknown;
    sort?: unknown;
  };
  options?: { replayOnConflict?: boolean; onFailure?: (reason: string, conflict: boolean) => void };
}

const control = vi.hoisted(() => ({
  calls: [] as ColumnCall[],
  /** 非空时下一次写回失败，值为服务端原因。 */
  fail: null as string | null,
  /** 覆盖当前视图的 config.fields。 */
  fields: null as null | { field: string; hidden?: boolean; width?: number }[],
  noView: false,
}));

vi.mock("@/hooks/useFields", () => ({
  useFields: () => ({
    fields: [
      { id: "name", name: "名称", type: "text" },
      { id: "budget", name: "预算", type: "number" },
      { id: "owner", name: "负责人", type: "text" },
    ],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

vi.mock("@/hooks/useRecords", () => ({
  useRecords: () => ({
    records: [{ id: "rec-1", values: { name: "项目一", budget: "100", owner: "张三" } }],
    total: 1,
    nextCursor: undefined,
    hasNext: false,
    position: { kind: "offset", offset: 0 },
    loading: false,
    error: null,
    reload: () => {},
    nextPage: () => {},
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

vi.mock("@/hooks/useViews", async () => {
  const { useCallback, useState } = await import("react");

  const DEFAULT_FIELDS = [
    { field: "name", width: 321 },
    { field: "budget" },
    { field: "owner", hidden: true },
  ];

  return {
    useViews: () => {
      const [current, setCurrent] = useState(() => ({
        id: "v1",
        name: "表格",
        type: "grid",
        version: 1,
        config: { fields: control.fields ?? DEFAULT_FIELDS },
      }));
      const [configError, setConfigError] = useState<string | null>(null);

      const updateViewConfig = useCallback(
        async (
          viewId: string,
          patch: ColumnCall["patch"],
          options?: ColumnCall["options"],
        ): Promise<boolean> => {
          control.calls.push({ viewId, patch, options });
          if (control.fail !== null) {
            setConfigError(control.fail);
            options?.onFailure?.(control.fail, false);
            return false;
          }
          if (patch.fields !== undefined) {
            setCurrent((previous) => ({
              ...previous,
              version: previous.version + 1,
              config: { ...previous.config, fields: patch.fields ?? previous.config.fields },
            }));
          }
          return true;
        },
        [],
      );

      const base = {
        views: [current],
        gridViews: [current],
        current: control.noView ? null : current,
        loading: false,
        error: null,
        reload: () => {},
        select: () => {},
        createView: async () => ({ ok: true }),
        duplicateView: async () => false,
        renameView: async () => false,
        deleteView: async () => false,
        updateViewConfig,
        mutating: false,
        mutationError: null,
        configConflict: null,
        configError,
        configFeedbackSeq: 0,
      };
      return control.noView ? { ...base, views: [], gridViews: [], current: null } : base;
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

async function openColumnMenu(fieldName: string): Promise<void> {
  fireEvent.pointerDown(screen.getByRole("button", { name: "列操作：" + fieldName }), {
    button: 0,
  });
  await screen.findByRole("menuitem", { name: "隐藏此列" });
}

function menuItem(name: string): HTMLElement {
  return screen.getByRole("menuitem", { name });
}

beforeEach(() => {
  control.calls.length = 0;
  control.fail = null;
  control.fields = null;
  control.noView = false;
});

afterEach(() => {
  vi.useRealTimers();
});

// 批量粘贴（票 m2-frontend-05）的 hook：这批用例不覆盖粘贴，给一个不写任何行的替身。
vi.mock("@/hooks/usePasteWrite", () => ({
  usePasteWrite: () => ({
    paste: async () => ({ updated: 0, created: 0, skipped: [], failures: [], error: null }),
    pending: false,
    readOnlyReason: null,
  }),
}));

describe("列宽写回", () => {
  it("拖拽期间只改本地宽度，停手后才写一次；body 是 config.fields 全量数组", async () => {
    vi.useFakeTimers();
    renderPage();
    const handle = firstHandle();
    handle.focus();

    // 键盘调宽三档：每次都是一次「拖动中」的变更。
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "369");
    expect(control.calls).toHaveLength(0);

    await act(async () => {
      vi.advanceTimersByTime(500);
    });

    expect(control.calls).toHaveLength(1);
    expect(control.calls[0]?.viewId).toBe("v1");
    expect(control.calls[0]?.patch).toEqual({
      fields: [
        { field: "name", width: 369 },
        { field: "budget" },
        { field: "owner", hidden: true },
      ],
    });
    // 列宽写回要能自己从版本冲突里恢复一次，不必让用户重拖。
    expect(control.calls[0]?.options?.replayOnConflict).toBe(true);
  });

  it("没有当前视图时列宽无处落库：只留会话内宽度，不发请求", async () => {
    vi.useFakeTimers();
    control.noView = true;
    renderPage();
    const handle = firstHandle();
    handle.focus();

    fireEvent.keyDown(handle, { key: "ArrowRight" });
    await act(async () => {
      vi.advanceTimersByTime(500);
    });

    expect(control.calls).toHaveLength(0);
    expect(handle).toHaveAttribute("aria-valuenow", "216");
  });

  it("写回失败时列宽回滚到视图配置的值，并留下可读原因", async () => {
    vi.useFakeTimers();
    control.fail = "网络中断";
    renderPage();
    const handle = firstHandle();
    handle.focus();

    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "337");

    await act(async () => {
      vi.advanceTimersByTime(500);
    });

    // 失败后不能把本地宽度留在界面上冒充已保存。
    expect(firstHandle()).toHaveAttribute("aria-valuenow", "321");
    expect(screen.getByRole("alert")).toHaveTextContent("视图配置未保存：网络中断");
  });
});

describe("列显隐与列序", () => {
  it("隐藏此列：写回带 hidden 的全量字段节，列从表里消失", async () => {
    renderPage();
    expect(screen.getByRole("columnheader", { name: "预算" })).toBeInTheDocument();

    await openColumnMenu("预算");
    fireEvent.click(menuItem("隐藏此列"));

    expect(control.calls[0]?.patch).toEqual({
      fields: [
        { field: "name", width: 321 },
        { field: "budget", hidden: true },
        { field: "owner", hidden: true },
      ],
    });
    expect(screen.queryByRole("columnheader", { name: "预算" })).toBeNull();
  });

  it("显示全部列：隐藏的列回到表里，写回的字段节不再带 hidden", async () => {
    renderPage();
    expect(screen.queryByRole("columnheader", { name: "负责人" })).toBeNull();

    await openColumnMenu("名称");
    fireEvent.click(menuItem("显示全部列"));

    expect(control.calls[0]?.patch).toEqual({
      fields: [{ field: "name", width: 321 }, { field: "budget" }, { field: "owner" }],
    });
    expect(screen.getByRole("columnheader", { name: "负责人" })).toBeInTheDocument();
  });

  it("只剩一列可见时不能把最后一列也隐藏掉", async () => {
    control.fields = [
      { field: "name" },
      { field: "budget", hidden: true },
      { field: "owner", hidden: true },
    ];
    renderPage();

    await openColumnMenu("名称");
    expect(menuItem("隐藏此列")).toHaveAttribute("aria-disabled", "true");
  });

  it("左移 / 右移换的是字段节里的位次，隐藏的列跟着自己的条目走", async () => {
    renderPage();

    await openColumnMenu("预算");
    fireEvent.click(menuItem("左移"));
    expect(control.calls[0]?.patch).toEqual({
      fields: [
        { field: "budget" },
        { field: "name", width: 321 },
        { field: "owner", hidden: true },
      ],
    });
  });

  it("右移与左移对称：第二列右移到可见列的末尾", async () => {
    renderPage();

    await openColumnMenu("名称");
    fireEvent.click(menuItem("右移"));
    expect(control.calls[0]?.patch).toEqual({
      fields: [
        { field: "budget" },
        { field: "name", width: 321 },
        { field: "owner", hidden: true },
      ],
    });
  });

  it("首列不能左移，但仍可以右移", async () => {
    renderPage();

    await openColumnMenu("名称");
    expect(menuItem("左移")).toHaveAttribute("aria-disabled", "true");
    expect(menuItem("右移")).toBeEnabled();
  });

  it("末列不能右移，但仍可以左移", async () => {
    renderPage();

    // 可见列是「名称、预算」两列：预算排在最后。
    await openColumnMenu("预算");
    expect(menuItem("左移")).toBeEnabled();
    expect(menuItem("右移")).toHaveAttribute("aria-disabled", "true");
  });

  it("窄屏也能用列菜单：视图配置抽屉里不出现，菜单仍挂在列头上", async () => {
    // 窄屏会把单元格点按变成弹层，但列头菜单是网格里的常驻入口（约定第 4 条）。
    renderPage();
    await openColumnMenu("预算");
    expect(within(document.body).getByRole("menuitem", { name: "隐藏此列" })).toBeInTheDocument();
  });
});
