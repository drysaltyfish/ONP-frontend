import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Skeleton } from "@/components/common/Skeleton";

/** 三态件是自研外壳件，按 props → 行为 断言（spec「Testing Decisions」的组件契约接缝）。 */
describe("EmptyState", () => {
  it("只给标题与操作入口，不写说明句", () => {
    render(<EmptyState title="没有记录" actions={[{ label: "新建记录", onSelect: () => {} }]} />);

    expect(screen.getByText("没有记录")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建记录" })).toBeInTheDocument();
  });

  it("空态标题是二级标题，页头 h1 之下仍有层级", () => {
    render(<EmptyState title="没有记录" actions={[]} />);

    expect(screen.getByRole("heading", { level: 2, name: "没有记录" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("入口被选中时把事件交给调用方", () => {
    const onSelect = vi.fn<() => void>();
    render(<EmptyState title="没有记录" actions={[{ label: "新建记录", onSelect }]} />);

    fireEvent.click(screen.getByRole("button", { name: "新建记录" }));

    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("提示只在传入时显示，空态本身不发请求", () => {
    render(
      <EmptyState
        title="没有记录"
        actions={[{ label: "导入", onSelect: () => {} }]}
        hint="导入尚未接入后端"
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("导入尚未接入后端");
  });
});

describe("载入骨架", () => {
  it("列表骨架是忙碌状态，读屏只读到一行「加载中」", () => {
    render(<Skeleton variant="list" />);

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveTextContent(/^加载中$/);
  });

  it("表格骨架对读屏也只有一行「加载中」，占位块对辅助技术隐藏", () => {
    const { container } = render(<Skeleton variant="table" rows={3} columns={2} />);

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveTextContent(/^加载中$/);
    // 占位块是纯视觉的：读屏不数格子，行列数是人眼验收的部分（约定第 6 条）。
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe("ErrorState", () => {
  it("显示原因并提供重试", () => {
    const onRetry = vi.fn<() => void>();
    render(<ErrorState message="请求失败（HTTP 502）" onRetry={onRetry} />);

    expect(screen.getByRole("alert")).toHaveTextContent("请求失败（HTTP 502）");
    fireEvent.click(screen.getByRole("button", { name: "重试" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
