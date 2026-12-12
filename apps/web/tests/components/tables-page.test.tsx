import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TablesPage } from "@/features/workspace/TablesPage";
import { ApiError } from "@/lib/api";

const mocks = vi.hoisted(() => ({
  tables: [] as { id: string; app_id: string; name: string }[],
  reload: vi.fn<() => void>(),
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
  mocks.reload.mockReset();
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
    fireEvent.change(within(row).getByLabelText("字段名"), { target: { value: "状态" } });
    fireEvent.change(within(row).getByLabelText("类型"), { target: { value: "single_select" } });
    submitForm();

    await waitFor(() => {
      expect(mocks.createTable).toHaveBeenCalledWith("app-1", {
        name: "客户表",
        fields: [{ name: "状态", type: "single_select" }],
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
});
