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
  it("加载态显示状态文本，不渲染列表", () => {
    renderList({ loading: true });
    expect(screen.getByRole("status")).toHaveTextContent("加载中");
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("错误态显示原因并可重试", () => {
    const onRetry = vi.fn<() => void>();
    renderList({ error: "请求失败（HTTP 502）", onRetry });
    expect(screen.getByRole("alert")).toHaveTextContent("请求失败（HTTP 502）");
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("空态不渲染列表，也不显示加载或错误", () => {
    renderList();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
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

  it("不再自己渲染页面标题：标题由页头从路由元数据接管", () => {
    renderList({ items: [{ id: "app-1", name: "应用一" }] });
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByRole("link", { name: "应用一" })).toBeInTheDocument();
  });
});
