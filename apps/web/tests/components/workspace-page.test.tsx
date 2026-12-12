import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WorkspacePage } from "@/features/workspace/WorkspacePage";
import { ApiError } from "@/lib/api";

// 页面只通过 hooks 取数与写入（约定第 1 条）：这里替换 hooks，保留真实页面与弹层。
const mocks = vi.hoisted(() => ({
  apps: [] as { id: string; name: string }[],
  reload: vi.fn<() => void>(),
  createApp: vi.fn<(input: { name: string }) => Promise<unknown>>(),
}));

vi.mock("@/hooks/useApps", () => ({
  useApps: () => ({
    apps: mocks.apps,
    total: mocks.apps.length,
    loading: false,
    error: null,
    reload: mocks.reload,
  }),
}));

vi.mock("@/hooks/useWorkspaceMutations", () => ({
  useWorkspaceMutations: () => ({
    createApp: mocks.createApp,
    createTable: vi.fn<(appId: string, input: unknown) => Promise<unknown>>(),
  }),
}));

function TablesProbe() {
  const { appId = "" } = useParams();
  return <div>表列表：{appId}</div>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<WorkspacePage />} />
        <Route path="/apps/:appId/tables" element={<TablesProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

function openForm() {
  fireEvent.click(screen.getByRole("button", { name: "新建应用" }));
}

function submitForm() {
  fireEvent.click(screen.getByRole("button", { name: "创建" }));
}

beforeEach(() => {
  mocks.apps = [];
  mocks.reload.mockReset();
  mocks.createApp.mockReset();
});

describe("应用列表页", () => {
  it("空态给标题与「新建应用」入口", () => {
    renderPage();

    expect(screen.getByText("没有应用")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建应用" })).toBeInTheDocument();
  });

  it("已有应用时列表上方仍有入口", () => {
    mocks.apps = [{ id: "app-1", name: "应用一" }];
    renderPage();

    expect(screen.getByRole("link", { name: "应用一" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建应用" })).toBeInTheDocument();
  });

  it("点入口打开表单，不直接发请求", () => {
    renderPage();
    openForm();

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("名称")).toBeInTheDocument();
    // 占位入口已删（票 11）：点入口只开表单，不发请求，也没有「尚未接入后端」的提示。
    expect(screen.queryByRole("status")).toBeNull();
    expect(mocks.createApp).not.toHaveBeenCalled();
  });

  it("名称为空时不提交并说明原因", async () => {
    renderPage();
    openForm();
    submitForm();

    expect(await screen.findByRole("alert")).toHaveTextContent("名称不能为空");
    expect(mocks.createApp).not.toHaveBeenCalled();
  });

  it("创建成功后进入该应用的表列表", async () => {
    mocks.createApp.mockResolvedValue({ ok: true, appId: "app-9" });
    renderPage();
    openForm();
    fireEvent.change(screen.getByLabelText("名称"), { target: { value: "  客户管理  " } });
    submitForm();

    await waitFor(() => {
      expect(mocks.createApp).toHaveBeenCalledWith({ name: "客户管理" });
    });
    // 成功后先刷新列表（下次回到列表就是新数据），再进入新应用。
    expect(mocks.reload).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("表列表：app-9")).toBeInTheDocument();
  });

  it("取消后重新打开是空表单，不带着上一次的草稿", () => {
    renderPage();
    openForm();
    fireEvent.change(screen.getByLabelText("名称"), { target: { value: "客户管理" } });
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    openForm();
    expect(screen.getByLabelText("名称")).toHaveValue("");
  });

  it("名称冲突时展示原因且表单不关闭", async () => {
    mocks.createApp.mockResolvedValue({
      ok: false,
      error: new ApiError(409, "app.name_conflict", "an app with this name already exists"),
    });
    renderPage();
    openForm();
    fireEvent.change(screen.getByLabelText("名称"), { target: { value: "客户管理" } });
    submitForm();

    expect(await screen.findByRole("alert")).toHaveTextContent("已有同名应用，换个名称再试");
    expect(mocks.reload).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("名称")).toHaveValue("客户管理");
  });
});
