import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ViewBar, type ViewBarProps } from "@/features/records/ViewBar";

function props(overrides: Partial<ViewBarProps> = {}): ViewBarProps {
  return {
    views: [
      { id: "v1", name: "表格" },
      { id: "v2", name: "本周" },
    ],
    currentId: "v1",
    busy: false,
    error: null,
    onRetry: () => {},
    onSelect: () => {},
    onCreate: () => {},
    onRename: () => {},
    onDelete: () => {},
    ...overrides,
  };
}

describe("视图切换入口", () => {
  it("把视图列表与当前视图交给选择器，切换时发出视图 id", () => {
    const onSelect = vi.fn<(viewId: string) => void>();
    render(<ViewBar {...props({ onSelect })} />);

    const select = screen.getByRole("combobox", { name: "视图" });
    expect(select).toHaveValue("v1");
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["表格", "本周"]);

    fireEvent.change(select, { target: { value: "v2" } });
    expect(onSelect).toHaveBeenCalledWith("v2");
  });

  it("没有表格视图时不给选择器，只留新建入口", () => {
    render(<ViewBar {...props({ views: [], currentId: null })} />);

    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByRole("button", { name: "新建视图" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "重命名" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "删除" })).toBeDisabled();
  });
});

describe("视图维护入口", () => {
  it("新建：预填一个未被占用的名称，提交后发出 onCreate", () => {
    const onCreate = vi.fn<(name: string) => void>();
    render(<ViewBar {...props({ onCreate })} />);

    fireEvent.click(screen.getByRole("button", { name: "新建视图" }));
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByRole("textbox", { name: "名称" });
    expect(name).toHaveValue("视图");

    fireEvent.change(name, { target: { value: "本周" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "创建" }));

    expect(onCreate).toHaveBeenCalledWith("本周");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("新建：名称已有同名视图时预填序号，空名称不能提交", () => {
    render(<ViewBar {...props({ views: [{ id: "v1", name: "视图" }] })} />);

    fireEvent.click(screen.getByRole("button", { name: "新建视图" }));
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByRole("textbox", { name: "名称" });
    expect(name).toHaveValue("视图 2");

    fireEvent.change(name, { target: { value: "  " } });
    expect(within(dialog).getByRole("button", { name: "创建" })).toBeDisabled();
  });

  it("重命名：预填当前视图名，提交后发出 id 与新名称", () => {
    const onRename = vi.fn<(viewId: string, name: string) => void>();
    render(<ViewBar {...props({ onRename })} />);

    fireEvent.click(screen.getByRole("button", { name: "重命名" }));
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByRole("textbox", { name: "名称" });
    expect(name).toHaveValue("表格");

    fireEvent.change(name, { target: { value: "全部" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));

    expect(onRename).toHaveBeenCalledWith("v1", "全部");
  });

  it("删除：确认框写清后果，确认后发出当前视图 id", () => {
    const onDelete = vi.fn<(viewId: string) => void>();
    render(<ViewBar {...props({ onDelete })} />);

    fireEvent.click(screen.getByRole("button", { name: "删除" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("表格");
    expect(dialog).toHaveTextContent("记录不受影响");

    fireEvent.click(within(dialog).getByRole("button", { name: "删除视图" }));
    expect(onDelete).toHaveBeenCalledWith("v1");
  });

  it("维护请求在飞时禁用全部入口", () => {
    render(<ViewBar {...props({ busy: true })} />);

    expect(screen.getByRole("combobox", { name: "视图" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "新建视图" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "重命名" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "删除" })).toBeDisabled();
  });

  it("列表或维护失败时给出原因，重试走页面传入的 reload", () => {
    const onRetry = vi.fn<() => void>();
    render(<ViewBar {...props({ error: "视图名称已存在", onRetry })} />);

    expect(screen.getByRole("alert")).toHaveTextContent("视图名称已存在");
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
