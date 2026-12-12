import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TablesPage } from "@/features/workspace/TablesPage";
import { ApiError } from "@/lib/api";

const mocks = vi.hoisted(() => ({
  tables: [] as { id: string; app_id: string; name: string }[],
  fields: [] as { id: string; name: string; type: string; is_primary: boolean }[],
  reload: vi.fn<() => void>(),
  reloadFields: vi.fn<() => void>(),
  createTable: vi.fn<(appId: string, input: unknown) => Promise<unknown>>(),
}));

vi.mock("@/hooks/useTables", () => ({
  useTables: () => ({
    tables: mocks.tables,
    total: mocks.tables.length,
    loading: false,
    error: null,
    reload: mocks.reload,
  }),
}));

vi.mock("@/hooks/useFields", () => ({
  useFields: () => ({
    fields: mocks.fields,
    loading: false,
    error: null,
    reload: mocks.reloadFields,
  }),
}));

vi.mock("@/hooks/useFieldMutations", () => ({
  useFieldMutations: () => ({
    createField: vi.fn<() => Promise<unknown>>(async () => ({ ok: true, field: { id: "f-new" } })),
    updateField: vi.fn<() => Promise<unknown>>(async () => ({ ok: true, field: { id: "f-new" } })),
    deleteField: vi.fn<() => Promise<unknown>>(async () => ({ ok: true, warnings: [] })),
    restoreField: vi.fn<() => Promise<unknown>>(async () => ({ ok: true, field: { id: "f-new" } })),
    reorderFields: vi.fn<() => Promise<unknown>>(async () => ({ ok: true })),
    mutating: false,
  }),
}));

vi.mock("@/hooks/useWorkspaceMutations", () => ({
  useWorkspaceMutations: () => ({
    createApp: vi.fn<(input: unknown) => Promise<unknown>>(),
    createTable: mocks.createTable,
  }),
}));

function RecordsProbe() {
  const { appId = "", tableId = "" } = useParams();
  return (
    <div>
      记录页：{appId}/{tableId}
    </div>
  );
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/apps/app-1/tables"]}>
      <Routes>
        <Route path="/apps/:appId/tables" element={<TablesPage />} />
        <Route path="/apps/:appId/tables/:tableId" element={<RecordsProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

function openForm() {
  fireEvent.click(screen.getByRole("button", { name: "新建数据表" }));
}

function submitForm() {
  fireEvent.click(screen.getByRole("button", { name: "创建" }));
}

beforeEach(() => {
  mocks.tables = [];
  mocks.fields = [{ id: "f-primary", name: "名称", type: "text", is_primary: true }];
  mocks.reload.mockReset();
  mocks.reloadFields.mockReset();
  mocks.createTable.mockReset();
});

describe("数据表列表页", () => {
  it("空态给标题与「新建数据表」入口", () => {
    renderPage();

    expect(screen.getByText("没有数据表")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建数据表" })).toBeInTheDocument();
  });

  it("填名称与初始字段后提交，成功后进入记录页", async () => {
    mocks.createTable.mockResolvedValue({ ok: true, tableId: "tbl-9" });
    renderPage();
    openForm();
    fireEvent.change(screen.getByLabelText("名称"), { target: { value: "客户表" } });
    fireEvent.click(screen.getByRole("button", { name: "添加初始字段" }));
    const row = screen.getByRole("group", { name: "初始字段 1" });
    fireEvent.change(within(row).getByLabelText("字段名"), { target: { value: "金额" } });
    fireEvent.change(within(row).getByLabelText("类型"), { target: { value: "number" } });
    submitForm();

    await waitFor(() => {
      expect(mocks.createTable).toHaveBeenCalledWith("app-1", {
        name: "客户表",
        fields: [{ name: "金额", type: "number" }],
      });
    });
    expect(mocks.reload).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("记录页：app-1/tbl-9")).toBeInTheDocument();
  });

  it("初始字段名称为空时指出第几行且不提交", async () => {
    renderPage();
    openForm();
    fireEvent.change(screen.getByLabelText("名称"), { target: { value: "客户表" } });
    fireEvent.click(screen.getByRole("button", { name: "添加初始字段" }));
    submitForm();

    expect(await screen.findByRole("alert")).toHaveTextContent("初始字段 1 的名称不能为空");
    expect(mocks.createTable).not.toHaveBeenCalled();
  });

  it.each([
    ["table.name_conflict", "该应用下已有同名数据表，换个名称再试"],
    ["limit.table_count_exceeded", "数据表数量已达当前套餐上限"],
  ])("%s 展示可读原因且表单不关闭", async (code, copy) => {
    mocks.createTable.mockResolvedValue({ ok: false, error: new ApiError(409, code, code) });
    renderPage();
    openForm();
    fireEvent.change(screen.getByLabelText("名称"), { target: { value: "客户表" } });
    submitForm();

    expect(await screen.findByRole("alert")).toHaveTextContent(copy);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("建表时可选单选并带上选项", async () => {
    mocks.createTable.mockResolvedValue({ ok: true, tableId: "tbl-9" });
    renderPage();
    openForm();
    fireEvent.change(screen.getByLabelText("名称"), { target: { value: "客户表" } });
    fireEvent.click(screen.getByRole("button", { name: "添加初始字段" }));
    const row = screen.getByRole("group", { name: "初始字段 1" });
    fireEvent.change(within(row).getByLabelText("字段名"), { target: { value: "状态" } });
    fireEvent.change(within(row).getByLabelText("类型"), { target: { value: "single_select" } });
    fireEvent.change(within(row).getByLabelText("选项"), {
      target: { value: "待开始、已完成" },
    });
    submitForm();

    await waitFor(() => {
      expect(mocks.createTable).toHaveBeenCalledWith("app-1", {
        name: "客户表",
        fields: [
          {
            name: "状态",
            type: "single_select",
            options: [{ name: "待开始" }, { name: "已完成" }],
          },
        ],
      });
    });
  });

  it("单选字段没填选项时指出第几行且不提交", async () => {
    renderPage();
    openForm();
    fireEvent.change(screen.getByLabelText("名称"), { target: { value: "客户表" } });
    fireEvent.click(screen.getByRole("button", { name: "添加初始字段" }));
    const row = screen.getByRole("group", { name: "初始字段 1" });
    fireEvent.change(within(row).getByLabelText("字段名"), { target: { value: "状态" } });
    fireEvent.change(within(row).getByLabelText("类型"), { target: { value: "multi_select" } });
    submitForm();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "初始字段 1 是单选或多选，至少需要一个选项",
    );
    expect(mocks.createTable).not.toHaveBeenCalled();
  });

  it("表列表的每一行都有字段管理入口，打开后显示该表的字段", async () => {
    mocks.tables = [{ id: "tbl-1", app_id: "app-1", name: "客户表" }];
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "字段「客户表」" }));

    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByText("「客户表」的字段")).toBeInTheDocument();
    expect(within(panel).getByText("名称")).toBeInTheDocument();
  });
});
