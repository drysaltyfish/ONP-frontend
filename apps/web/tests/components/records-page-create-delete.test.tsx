import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RecordsPage } from "@/features/records/RecordsPage";

/**
 * 记录页的新建与删除：字段、记录与写入 hook 都换成替身，记录放在一块共享的内存表里。
 * 判据是「提交后列表真的变了」——只断言发过请求，会漏掉页面没把结果接回去的情况。
 */
const table = vi.hoisted(() => {
  type Row = { id: string; table_id: string; version: number; data: Record<string, unknown> };
  type Failure = {
    ok: false;
    kind: string;
    reason: string;
    fieldErrors?: Array<{ fieldId: string; message: string }>;
  };
  const listeners = new Set<() => void>();
  const state = { rows: [] as Row[], snapshot: [] as Row[] };
  const publish = (rows: Row[]) => {
    state.rows = rows;
    state.snapshot = rows;
    for (const listener of listeners) listener();
  };
  return {
    state,
    createCalls: [] as Array<Record<string, unknown>>,
    deleteCalls: [] as string[],
    failure: null as Failure | null,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reset(rows: Row[]) {
      publish(rows);
    },
    add(row: Row) {
      publish([...state.rows, row]);
    },
    remove(id: string) {
      publish(state.rows.filter((row) => row.id !== id));
    },
  };
});

vi.mock("@/hooks/useFields", () => ({
  useFields: () => ({
    fields: [
      { id: "title", name: "标题", type: "text", is_primary: true, position: 0 },
      { id: "amount", name: "金额", type: "number", position: 1 },
    ],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

vi.mock("@/hooks/useRecords", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useRecords: () => ({
      records: useSyncExternalStore(table.subscribe, () => table.state.snapshot),
      total: table.state.snapshot.length,
      hasNext: false,
      position: { kind: "offset", offset: 0 },
      loading: false,
      error: null,
      reload: () => {},
      nextPage: () => {},
    }),
  };
});

vi.mock("@/hooks/useRecordMutations", () => ({
  useRecordMutations: () => ({
    createRecord: async (data: Record<string, unknown>) => {
      table.createCalls.push(data);
      if (table.failure !== null) return table.failure;
      const row = { id: "rec-new", table_id: "tbl-1", version: 1, data };
      table.add(row);
      return { ok: true, recordId: row.id };
    },
    deleteRecord: async (recordId: string) => {
      table.deleteCalls.push(recordId);
      table.remove(recordId);
      return { ok: true };
    },
    readOnlyReason: null,
    pending: false,
  }),
}));

vi.mock("@/hooks/useCellWrite", async () => {
  const { cellWriteMock } = await import("../helpers/collabMocks");
  return cellWriteMock();
});

vi.mock("@/hooks/useViews", () => ({
  useViews: () => ({
    views: [],
    gridViews: [],
    current: null,
    loading: false,
    error: null,
    reload: () => {},
    select: () => {},
    createView: async () => ({ ok: true }),
    duplicateView: async () => false,
    renameView: async () => false,
    deleteView: async () => false,
    updateViewConfig: async () => false,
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

function rowOf(id: string, title: string) {
  return { id, table_id: "tbl-1", version: 1, data: { title } };
}

function openRowMenu(label: string) {
  // Radix 的下拉在指针按下时打开（不是 click）。
  fireEvent.pointerDown(screen.getByRole("button", { name: "记录操作：" + label }), { button: 0 });
}

beforeEach(() => {
  table.reset([]);
  table.createCalls.length = 0;
  table.deleteCalls.length = 0;
  table.failure = null;
});

// 批量粘贴（票 m2-frontend-05）的 hook：这批用例不覆盖粘贴，给一个不写任何行的替身。
vi.mock("@/hooks/usePasteWrite", () => ({
  usePasteWrite: () => ({
    paste: async () => ({ updated: 0, created: 0, skipped: [], failures: [], error: null }),
    pending: false,
    readOnlyReason: null,
  }),
}));

describe("记录页新建记录", () => {
  it("空表从空态入口新建一条：表单只列可写字段，提交后列表出现 1 行", async () => {
    renderPage();

    expect(screen.getByText("没有记录")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "新建记录" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("标题")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("金额")).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText("标题"), {
      target: { value: "第一条" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "创建" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(table.createCalls).toEqual([{ title: "第一条" }]);
    // 列表真的出现了这一行：空态让位给网格。
    expect(await screen.findByText("第一条")).toBeInTheDocument();
    expect(screen.getByRole("grid")).toBeInTheDocument();
    expect(screen.queryByText("没有记录")).toBeNull();
  });

  it("非空表给两个入口：工具栏主操作与网格底部常驻的「+」行", async () => {
    table.reset([rowOf("rec-1", "第一条")]);
    renderPage();

    // 工具栏那个是主操作，另一个是飞书形态的底部「+」行：两者都打开同一个表单。
    const entries = screen.getAllByRole("button", { name: "新建记录" });
    expect(entries).toHaveLength(2);
    const toolbarEntry = within(screen.getByRole("toolbar")).getByRole("button", {
      name: "新建记录",
    });
    const rowEntry = entries.find((entry) => entry !== toolbarEntry);
    expect(rowEntry).toBeDefined();

    fireEvent.click(rowEntry!);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("标题")).toHaveValue("");
  });

  it("表尾「+」行在网格里、排在最后一条记录之后（随内容滚动）", () => {
    table.reset([rowOf("rec-1", "第一条"), rowOf("rec-2", "第二条")]);
    renderPage();

    const grid = screen.getByRole("grid");
    const rows = within(grid).getAllByRole("row");
    const last = rows.at(-1)!;
    expect(within(last).getByRole("button", { name: "新建记录" })).toBeInTheDocument();
    // 表头占第 1 行，两条记录占 2、3，表尾行是第 4 行。
    expect(last).toHaveAttribute("aria-rowindex", "4");
  });

  it("表尾行的加号与文字是同一个按钮：整行都可点，不是只有文字", () => {
    table.reset([rowOf("rec-1", "第一条")]);
    renderPage();

    const last = within(screen.getByRole("grid")).getAllByRole("row").at(-1)!;
    const button = within(last).getByRole("button", { name: "新建记录" });
    // 加号在按钮内部：它不再是按钮旁边一块不可点的装饰。
    expect(button.querySelector("svg")).not.toBeNull();
  });

  it("主字段为空时前端先拦下：不发请求，原因挂在主字段上", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "新建记录" }));
    const dialog = await screen.findByRole("dialog");

    fireEvent.click(within(dialog).getByRole("button", { name: "创建" }));

    expect(await within(dialog).findByText("「标题」不能为空")).toBeInTheDocument();
    expect(table.createCalls).toHaveLength(0);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("服务端 422 的逐字段原因落到字段上，表单不关闭、草稿不丢", async () => {
    table.failure = {
      ok: false,
      kind: "invalid",
      reason: "请求校验失败",
      fieldErrors: [{ fieldId: "title", message: "must not be blank" }],
    };
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "新建记录" }));
    const dialog = await screen.findByRole("dialog");

    fireEvent.change(within(dialog).getByLabelText("标题"), {
      target: { value: "第一条" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "创建" }));

    expect(await within(dialog).findByText("must not be blank")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("标题")).toHaveValue("第一条");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("记录页删除记录", () => {
  it("行菜单打开确认框并写清后果；取消后行保留，确认后行消失", async () => {
    table.reset([rowOf("rec-1", "第一条")]);
    renderPage();

    openRowMenu("第一条");
    fireEvent.click(await screen.findByRole("menuitem", { name: "删除记录" }));

    let dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAccessibleName("删除「第一条」");
    // 删除必须写后果（约定第 3 条）：30 天内可恢复是用户做决定需要的信息。
    expect(within(dialog).getByText(/30 天内可恢复/)).toBeInTheDocument();
    expect(dialog).toHaveAccessibleDescription("记录会被归档，30 天内可恢复。");

    fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(screen.getByText("第一条")).toBeInTheDocument();
    expect(table.deleteCalls).toHaveLength(0);

    openRowMenu("第一条");
    fireEvent.click(await screen.findByRole("menuitem", { name: "删除记录" }));
    dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "删除" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await waitFor(() => {
      expect(screen.queryByText("第一条")).toBeNull();
    });
    expect(table.deleteCalls).toEqual(["rec-1"]);
    // 删掉唯一一条记录后回到空态，入口仍在。
    expect(screen.getByText("没有记录")).toBeInTheDocument();
  });
});

// 记录页就地新建字段（ui-improve-10）：与字段管理面板共用同一份表单与请求体。
const fieldWrites = vi.hoisted(() => ({ calls: [] as Array<Record<string, unknown>> }));
vi.mock("@/hooks/useFieldMutations", () => ({
  useFieldMutations: () => ({
    createField: async (input: Record<string, unknown>) => {
      fieldWrites.calls.push(input);
      return { ok: true, field: { id: "f-new", name: String(input.name) } };
    },
    updateField: async () => ({ ok: false, error: new Error("unused") }),
    deleteField: async () => ({ ok: false, error: new Error("unused") }),
    restoreField: async () => ({ ok: false, error: new Error("unused") }),
    reorderFields: async () => ({ ok: false, error: new Error("unused") }),
    mutating: false,
  }),
}));

describe("记录页管理字段", () => {
  it("工具栏「管理字段」打开字段面板，从面板里新建单选字段：类型与选项都进请求体", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "管理字段" }));
    const dialog = await screen.findByRole("dialog");
    // 面板先给字段列表，「添加字段」是列表里的入口（与表列表页同一块面板）。
    expect(within(dialog).getByRole("heading", { name: "字段" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "添加字段" }));

    fireEvent.change(within(dialog).getByLabelText("名称"), { target: { value: "阶段" } });
    fireEvent.change(within(dialog).getByLabelText("类型"), {
      target: { value: "single_select" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "添加选项" }));
    fireEvent.change(within(dialog).getAllByLabelText("选项名")[0]!, {
      target: { value: "待开始" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(fieldWrites.calls).toHaveLength(1);
    });
    expect(fieldWrites.calls[0]).toEqual({
      name: "阶段",
      type: "single_select",
      required: false,
      unique: false,
      options: [{ name: "待开始" }],
    });
  });
});
