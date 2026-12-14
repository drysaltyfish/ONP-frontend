import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { GroupConfigBar, type GroupConfigProps } from "@/features/records/GroupConfigBar";

/**
 * 表格工具栏的分组入口（票 17 补 W2 界面缺口）：最多两个可枚举维度，
 * 应用时把字段 id 数组交回页面（清空是 []）。断言外部行为，不断言内部草稿状态。
 */
const FIELDS = [
  { id: "name", name: "名称" },
  { id: "status", name: "状态" },
];

function props(overrides: Partial<GroupConfigProps> = {}): GroupConfigProps {
  return {
    fields: FIELDS,
    group: [],
    busy: false,
    onApply: () => {},
    ...overrides,
  };
}

function openDialog() {
  fireEvent.click(screen.getByRole("button", { name: "分组" }));
  // 快捷下拉先出现，「自定义分组」才开编辑弹层。
  fireEvent.click(screen.getByRole("button", { name: "自定义分组…" }));
  return screen.getByRole("dialog");
}

describe("分组入口", () => {
  it("快捷下拉直接切维度：点一下写回一次，不必进弹层", () => {
    const onApply = vi.fn<(group: string[]) => void>();
    render(<GroupConfigBar {...props({ onApply })} />);

    fireEvent.click(screen.getByRole("button", { name: "分组" }));
    fireEvent.click(screen.getByRole("button", { name: "状态" }));

    expect(onApply).toHaveBeenCalledWith(["status"]);
    // 留在下拉里（还可以接着点第二个维度），但没进「自定义分组」的编辑弹层。
    expect(screen.queryByRole("combobox", { name: "分组字段 1" })).toBeNull();
  });

  it("选字段并应用：交回字段 id 数组", () => {
    const onApply = vi.fn<(group: string[]) => void>();
    render(<GroupConfigBar {...props({ onApply })} />);

    const dialog = openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "添加分组" }));
    fireEvent.change(within(dialog).getByRole("combobox", { name: "分组字段 1" }), {
      target: { value: "status" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "应用" }));

    expect(onApply).toHaveBeenCalledWith(["status"]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("已有两个维度时添加入口禁用；第二个维度只列未用过的字段", () => {
    render(<GroupConfigBar {...props({ group: ["name", "status"] })} />);

    const dialog = openDialog();
    expect(within(dialog).getByRole("button", { name: "添加分组" })).toBeDisabled();
    expect(
      within(within(dialog).getByRole("combobox", { name: "分组字段 2" }))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["不分组", "状态"]);
  });

  it("清除分组写回空数组，而不是省略小节", () => {
    const onApply = vi.fn<(group: string[]) => void>();
    render(<GroupConfigBar {...props({ group: ["status"], onApply })} />);

    const dialog = openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "清除分组" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "应用" }));

    expect(onApply).toHaveBeenCalledWith([]);
  });

  it("没有可分组字段时入口禁用，原因常驻可见（不依赖 hover）", () => {
    render(<GroupConfigBar {...props({ fields: [] })} />);

    const entry = screen.getByRole("button", { name: "分组" });
    expect(entry).toBeDisabled();
    const reason = screen.getByText("没有可分组的字段");
    expect(reason).toBeVisible();
    expect(entry).toHaveAttribute("aria-describedby", reason.id);
  });
});
