import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ViewBar, type ViewBarProps } from "@/features/records/ViewBar";
import type { Field } from "@/lib/contract";

const FIELDS: Field[] = [
  { id: "f-status", name: "状态", type: "single_select" },
  { id: "f-due", name: "截止", type: "date" },
];

function props(overrides: Partial<ViewBarProps> = {}): ViewBarProps {
  return {
    views: [
      { id: "v1", name: "表格" },
      { id: "v2", name: "本周" },
    ],
    fields: FIELDS,
    currentId: "v1",
    busy: false,
    error: null,
    onRetry: () => {},
    onSelect: () => {},
    onCreate: async () => null,
    onDuplicate: () => {},
    onRename: () => {},
    onDelete: () => {},
    ...overrides,
  };
}

/** 维护动作收在「视图操作」菜单里：Radix 的触发器走 pointerdown。 */
async function openMenu(): Promise<HTMLElement> {
  fireEvent.pointerDown(screen.getByRole("button", { name: "视图操作" }), { button: 0 });
  return screen.findByRole("menu");
}

function item(name: string): HTMLElement {
  return screen.getByRole("menuitem", { name });
}

describe("视图切换入口", () => {
  it("把视图列表与当前视图交给标签条，切换时发出视图 id", () => {
    const onSelect = vi.fn<(viewId: string) => void>();
    render(<ViewBar {...props({ onSelect })} />);

    const tabs = within(screen.getByRole("tablist", { name: "视图" })).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["表格", "本周"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[1]).toHaveAttribute("aria-selected", "false");

    fireEvent.click(tabs[1]!);
    expect(onSelect).toHaveBeenCalledWith("v2");
  });

  it("没有视图时不给标签条，只留新建入口", async () => {
    render(<ViewBar {...props({ views: [], currentId: null })} />);

    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("button", { name: "新建视图" })).toBeEnabled();

    await openMenu();
    expect(item("复制视图")).toHaveAttribute("aria-disabled", "true");
    expect(item("重命名")).toHaveAttribute("aria-disabled", "true");
    expect(item("删除")).toHaveAttribute("aria-disabled", "true");
  });
});

describe("新建视图", () => {
  it("类型只列已实现的视图类型，提交后发出注册表构造的请求体", async () => {
    const onCreate = vi.fn<ViewBarProps["onCreate"]>(async () => null);
    render(<ViewBar {...props({ onCreate })} />);

    fireEvent.click(screen.getByRole("button", { name: "新建视图" }));
    const dialog = screen.getByRole("dialog");
    const type = within(dialog).getByRole("combobox", { name: "类型" });
    expect(type).toHaveValue("grid");
    expect(
      within(type)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["表格", "看板", "日历", "甘特"]);

    const name = within(dialog).getByRole("textbox", { name: "名称" });
    expect(name).toHaveValue("视图");
    fireEvent.change(name, { target: { value: "本周" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "创建" }));

    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith({ name: "本周", type: "grid" });
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("名称已有同名视图时预填序号，空名称不能提交", () => {
    render(<ViewBar {...props({ views: [{ id: "v1", name: "视图" }] })} />);

    fireEvent.click(screen.getByRole("button", { name: "新建视图" }));
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByRole("textbox", { name: "名称" });
    expect(name).toHaveValue("视图 2");

    fireEvent.change(name, { target: { value: "  " } });
    expect(within(dialog).getByRole("button", { name: "创建" })).toBeDisabled();
  });
});

describe("视图维护入口", () => {
  it("复制：把当前视图 id 交给页面", async () => {
    const onDuplicate = vi.fn<(viewId: string) => void>();
    render(<ViewBar {...props({ onDuplicate })} />);

    await openMenu();
    fireEvent.click(item("复制视图"));
    expect(onDuplicate).toHaveBeenCalledWith("v1");
  });

  it("重命名：预填当前视图名，提交后发出 id 与新名称", async () => {
    const onRename = vi.fn<(viewId: string, name: string) => void>();
    render(<ViewBar {...props({ onRename })} />);

    await openMenu();
    fireEvent.click(item("重命名"));
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByRole("textbox", { name: "名称" });
    expect(name).toHaveValue("表格");

    fireEvent.change(name, { target: { value: "全部" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));

    expect(onRename).toHaveBeenCalledWith("v1", "全部");
  });

  it("删除：确认框写清后果，确认后发出当前视图 id", async () => {
    const onDelete = vi.fn<(viewId: string) => void>();
    render(<ViewBar {...props({ onDelete })} />);

    await openMenu();
    fireEvent.click(item("删除"));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("表格");
    expect(dialog).toHaveTextContent("记录不受影响");

    fireEvent.click(within(dialog).getByRole("button", { name: "删除视图" }));
    expect(onDelete).toHaveBeenCalledWith("v1");
  });

  it("删除：只剩一个视图时禁用入口，原因常驻可见且被菜单项引用", async () => {
    render(<ViewBar {...props({ views: [{ id: "v1", name: "表格" }] })} />);

    await openMenu();
    const remove = item("删除");
    expect(remove).toHaveAttribute("aria-disabled", "true");
    // ADR-0008：禁用原因不依赖 hover——可见文本常驻，菜单项用 aria-describedby 指向它。
    expect(remove).not.toHaveAttribute("title");
    const reason = screen.getByText("至少保留一个视图");
    expect(reason).toBeVisible();
    expect(remove).toHaveAttribute("aria-describedby", reason.id);
  });

  it("维护请求在飞时禁用全部入口", async () => {
    render(<ViewBar {...props({ busy: true })} />);

    for (const tab of screen.getAllByRole("tab")) {
      expect(tab).toBeDisabled();
    }
    expect(screen.getByRole("button", { name: "新建视图" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "视图操作" })).toBeDisabled();
  });

  it("列表或维护失败时给出原因，重试走页面传入的 reload", () => {
    const onRetry = vi.fn<() => void>();
    render(<ViewBar {...props({ error: "视图名称已存在", onRetry })} />);

    expect(screen.getByRole("alert")).toHaveTextContent("视图名称已存在");
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
