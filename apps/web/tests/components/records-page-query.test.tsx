import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RecordsPage } from "@/features/records/RecordsPage";

// 记录页的筛选排序接线（票 m2-frontend-07）：面板从当前视图的 config 回填，
// 「应用」把草稿变成 PATCH 补丁交给 useViews；这里断言的正是补丁的形状。
const state = vi.hoisted(() => ({
  narrow: false,
  filter: null as unknown,
  sort: [] as { field: string; direction: "asc" | "desc" }[],
  configConflict: null as string | null,
  configError: null as string | null,
  calls: [] as { viewId: string; patch: unknown }[],
}));

vi.mock("@/components/shell/useNarrowScreen", () => ({
  useNarrowScreen: () => state.narrow,
}));

vi.mock("@/hooks/useFields", () => ({
  useFields: () => ({
    fields: [
      { id: "name", name: "名称", type: "text" },
      { id: "budget", name: "预算", type: "number" },
      { id: "tags", name: "标签", type: "multi_select" },
    ],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

vi.mock("@/hooks/useRecords", () => ({
  useRecords: () => ({
    records: [{ id: "rec-1", values: { name: "项目一", budget: "100" } }],
    total: 1,
    hasNext: false,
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

// 本票（m2-frontend-04）的记录写入：这批用例只验证筛选排序接线，写入给空实现。
vi.mock("@/hooks/useRecordMutations", () => ({
  useRecordMutations: () => ({
    createRecord: async () => ({ ok: true, recordId: "rec-new" }),
    deleteRecord: async () => ({ ok: true }),
    readOnlyReason: null,
    pending: false,
  }),
}));

vi.mock("@/hooks/useViews", () => ({
  useViews: () => {
    // 每次渲染都从 state 取配置：用例在 render 之前改 state，面板才拿得到。
    const current = {
      id: "v1",
      name: "表格",
      type: "grid",
      version: 1,
      config: { filter: state.filter, sort: state.sort },
    };
    return {
      views: [current],
      gridViews: [current],
      current,
      loading: false,
      error: null,
      reload: () => {},
      select: () => {},
      createView: async () => ({ ok: true }),
      duplicateView: async () => false,
      renameView: async () => false,
      deleteView: async () => false,
      updateViewConfig: async (viewId: string, patch: unknown) => {
        state.calls.push({ viewId, patch });
        return true;
      },
      mutating: false,
      mutationError: null,
      configConflict: state.configConflict,
      configError: state.configError,
      configFeedbackSeq: 0,
    };
  },
}));

function renderPage() {
  const router = createMemoryRouter(
    [{ path: "/apps/:appId/tables/:tableId", element: <RecordsPage /> }],
    { initialEntries: ["/apps/app-1/tables/tbl-1"] },
  );
  render(<RouterProvider router={router} />);
}

function openFilter() {
  fireEvent.click(screen.getByRole("button", { name: "筛选" }));
  return screen.getByRole("dialog");
}

beforeEach(() => {
  state.narrow = false;
  state.filter = null;
  state.sort = [];
  state.configConflict = null;
  state.configError = null;
  state.calls = [];
});

// 批量粘贴（票 m2-frontend-05）的 hook：这批用例不覆盖粘贴，给一个不写任何行的替身。
vi.mock("@/hooks/usePasteWrite", () => ({
  usePasteWrite: () => ({
    paste: async () => ({ updated: 0, created: 0, skipped: [], failures: [], error: null }),
    pending: false,
    readOnlyReason: null,
  }),
}));

describe("记录页的筛选与排序接线", () => {
  it("应用筛选只写 filter 小节，记录页带着它交给视图配置写回", async () => {
    renderPage();
    const dialog = openFilter();

    fireEvent.click(within(dialog).getByRole("button", { name: "添加条件" }));
    const row = within(dialog).getByRole("group", { name: "条件 1" });
    fireEvent.change(within(row).getByRole("combobox", { name: "字段" }), {
      target: { value: "budget" },
    });
    fireEvent.change(within(row).getByRole("combobox", { name: "算子" }), {
      target: { value: "gt" },
    });
    fireEvent.change(within(row).getByRole("textbox", { name: "值" }), {
      target: { value: "100" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "应用" }));

    await waitFor(() => {
      expect(state.calls).toHaveLength(1);
    });
    expect(state.calls[0]).toEqual({
      viewId: "v1",
      patch: { filter: { and: [{ field: "budget", op: "gt", value: "100" }] } },
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("排序面板只列可排序字段，应用后写回 sort 键", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "排序" }));
    const dialog = screen.getByRole("dialog");

    fireEvent.click(within(dialog).getByRole("button", { name: "添加排序" }));
    const first = within(dialog).getByRole("group", { name: "排序 1" });
    expect(
      within(within(first).getByRole("combobox", { name: "字段" }))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["名称", "预算"]);

    fireEvent.change(within(first).getByRole("combobox", { name: "方向" }), {
      target: { value: "desc" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "添加排序" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "应用" }));

    await waitFor(() => {
      expect(state.calls).toHaveLength(1);
    });
    expect(state.calls[0]).toEqual({
      viewId: "v1",
      patch: {
        sort: [
          { field: "name", direction: "desc" },
          { field: "budget", direction: "asc" },
        ],
      },
    });
  });

  it("当前视图的筛选回填进面板：条件、算子与值都在", () => {
    state.filter = { and: [{ field: "budget", op: "gte", value: "500" }] };
    renderPage();

    const dialog = openFilter();
    const row = within(dialog).getByRole("group", { name: "条件 1" });
    expect(within(row).getByRole("combobox", { name: "字段" })).toHaveValue("budget");
    expect(within(row).getByRole("combobox", { name: "算子" })).toHaveValue("gte");
    expect(within(row).getByRole("textbox", { name: "值" })).toHaveValue("500");
  });

  it("配置写不回的形状只给清除：写回的是空 filter 小节", async () => {
    state.filter = { not: { field: "name", op: "eq", value: "项目一" } };
    renderPage();

    const dialog = openFilter();
    expect(within(dialog).getByRole("status")).toHaveTextContent("只能清除");
    fireEvent.click(within(dialog).getByRole("button", { name: "清除筛选" }));

    await waitFor(() => {
      expect(state.calls).toHaveLength(1);
    });
    expect(state.calls[0]).toEqual({ viewId: "v1", patch: { filter: {} } });
  });

  it("409 冲突提示写清后果：已重新载入视图配置", () => {
    state.configConflict = "视图已被他人修改";
    renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent("视图已被他人修改");
    expect(screen.getByRole("alert")).toHaveTextContent("已重新载入视图配置");
  });

  it("窄屏把筛选与排序收进视图配置抽屉", async () => {
    state.narrow = true;
    renderPage();
    expect(screen.queryByRole("button", { name: "筛选" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "视图配置" }));
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByRole("heading", { name: "筛选" })).toBeTruthy();
    expect(within(sheet).getByRole("heading", { name: "排序" })).toBeTruthy();

    fireEvent.click(within(sheet).getAllByRole("button", { name: "添加条件" })[0] as HTMLElement);
    fireEvent.click(within(sheet).getByRole("button", { name: "清除全部条件" }));
    fireEvent.click(within(sheet).getAllByRole("button", { name: "应用" })[0] as HTMLElement);

    await waitFor(() => {
      expect(state.calls).toHaveLength(1);
    });
    expect(state.calls[0]).toEqual({ viewId: "v1", patch: { filter: {} } });
  });
});
