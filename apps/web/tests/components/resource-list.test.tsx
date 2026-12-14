import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { ResourceList, type ResourceListProps } from "@/features/workspace/ResourceList";

function props(overrides: Partial<ResourceListProps> = {}): ResourceListProps {
  return {
    items: [],
    loading: false,
    error: null,
    onRetry: () => {},
    href: (id) => "/apps/" + id + "/tables",
    emptyTitle: "没有应用",
    emptyActionLabel: "新建应用",
    onEmptyAction: () => {},
    ...overrides,
  };
}

function renderList(overrides: Partial<ResourceListProps> = {}) {
  return render(
    <MemoryRouter>
      <ResourceList {...props(overrides)} />
    </MemoryRouter>,
  );
}

describe("ResourceList", () => {
  it("加载态给骨架（忙碌状态），不渲染列表", async () => {
    renderList({ loading: true });

    // 骨架延迟显形（本机取数很快）：等过延迟窗口才出现。
    const status = await screen.findByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveTextContent("加载中");
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("加载很快时不画骨架：150ms 内返回的取数不该闪一下", () => {
    const view = renderList({ loading: true });
    expect(screen.queryByRole("status")).toBeNull();

    view.rerender(
      <MemoryRouter>
        <ResourceList {...props({ loading: false, items: [{ id: "app-1", name: "市场部" }] })} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("错误态显示原因并可重试", () => {
    const onRetry = vi.fn<() => void>();
    renderList({ error: "请求失败（HTTP 502）", onRetry });
    expect(screen.getByRole("alert")).toHaveTextContent("请求失败（HTTP 502）");
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("空态显示标题与入口，不渲染列表，也不是加载或错误态", () => {
    renderList();

    expect(screen.getByText("没有应用")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建应用" })).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("空态入口把事件交给页面，空态本身不写说明句", () => {
    const onEmptyAction = vi.fn<() => void>();
    renderList({ onEmptyAction });

    fireEvent.click(screen.getByRole("button", { name: "新建应用" }));

    expect(onEmptyAction).toHaveBeenCalledTimes(1);
    // 约定第 3 条：空态只有标题与入口；提示位已随占位文案一起删掉。
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("每项按 id 生成链接，名称缺失时退回 id", () => {
    renderList({
      items: [{ id: "app-1", name: "应用一" }, { id: "app-2" }, { name: "没有 id 的项" }],
    });

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/apps/app-1/tables");
    expect(links[0]).toHaveTextContent("应用一");
    expect(links[1]).toHaveTextContent("app-2");
  });

  it("有数据时不再自己渲染页面标题：标题由页头从路由元数据接管", () => {
    renderList({ items: [{ id: "app-1", name: "应用一" }] });
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByRole("link", { name: "应用一" })).toBeInTheDocument();
  });

  it("有数据时在列表上方给新建入口，动作交给页面", () => {
    const onSelect = vi.fn<() => void>();
    renderList({
      items: [{ id: "app-1", name: "应用一" }],
      action: { label: "新建应用", onSelect },
    });

    fireEvent.click(screen.getByRole("button", { name: "新建应用" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("空态只有空态自己的入口，列表入口不重复出现", () => {
    renderList({ action: { label: "新建应用", onSelect: () => {} } });

    expect(screen.getAllByRole("button", { name: "新建应用" })).toHaveLength(1);
  });
});
