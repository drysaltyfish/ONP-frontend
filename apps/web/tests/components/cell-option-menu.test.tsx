import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CellOptionMenu } from "@/features/records/CellOptionMenu";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/**
 * 桌面态的选项下拉（票 ui-improve 体验修复）：贴着单元格出现、选一项就地写回。
 * 窄屏仍走 CellSheet 的底部弹层，这里不重复覆盖。
 */

const ANCHOR = { left: 8, top: 8, right: 108, bottom: 40, width: 100, height: 32 } as DOMRect;

const statusField: CellViewField = {
  id: "status",
  name: "状态",
  type: "single_select",
  options: [
    { id: "o1", name: "待开始" },
    { id: "o2", name: "进行中" },
  ],
};

const tagsField: CellViewField = {
  id: "tags",
  name: "标签",
  type: "multi_select",
  options: [
    { id: "o1", name: "前端" },
    { id: "o2", name: "后端" },
  ],
};

function open(field: CellViewField, value: unknown, onSubmit: (next: unknown) => unknown) {
  const record: CellViewRecord = { id: "rec-1", values: { [field.id]: value } };
  const onClose = vi.fn<() => void>();
  render(
    <CellOptionMenu
      field={field}
      record={record}
      anchor={ANCHOR}
      onClose={onClose}
      onSubmit={onSubmit as never}
    />,
  );
  return { onClose };
}

describe("桌面选项下拉", () => {
  it("单选标出当前值，点另一项就地写回并关闭", async () => {
    const onSubmit = vi.fn<(next: unknown) => void>();
    const { onClose } = open(statusField, "o1", onSubmit);

    const group = screen.getByRole("group", { name: "状态" });
    expect(within(group).getByRole("button", { name: "待开始" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(within(group).getByRole("button", { name: "进行中" }));

    expect(onSubmit).toHaveBeenCalledWith("o2");
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("多选逐项切换，每次写回完整数组且菜单不关", () => {
    const onSubmit = vi.fn<(next: unknown) => void>();
    const { onClose } = open(tagsField, ["o1"], onSubmit);

    const group = screen.getByRole("group", { name: "标签" });
    expect(within(group).getByRole("button", { name: "前端" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(within(group).getByRole("button", { name: "后端" }));

    expect(onSubmit).toHaveBeenCalledWith(["o1", "o2"]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("清除提交空值：单选给 null，多选给空数组", () => {
    const onSubmit = vi.fn<(next: unknown) => void>();
    open(tagsField, ["o1"], onSubmit);

    fireEvent.click(screen.getByRole("button", { name: "清除" }));
    expect(onSubmit).toHaveBeenCalledWith([]);
  });
});
