import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RecordDetailSheet } from "@/features/records/RecordDetailSheet";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/**
 * 记录详情（票 ui-improve-13）：看板卡片点开后的只读详情。
 * 断言标题、字段值与「主字段不重复」，不断言弹层内部布局。
 */
const FIELDS: CellViewField[] = [
  { id: "name", name: "名称", type: "text", options: [] },
  {
    id: "status",
    name: "阶段",
    type: "single_select",
    options: [{ id: "o1", name: "进行中" }],
  },
  { id: "owner", name: "负责人", type: "text", options: [] },
];

const RECORD: CellViewRecord = {
  id: "r1",
  values: { name: "客户 A", status: "o1", owner: "张三" },
};

describe("记录详情", () => {
  it("标题是主字段，正文列出其余字段的投影值，主字段不重复", () => {
    render(
      <RecordDetailSheet
        record={RECORD}
        fields={FIELDS}
        primaryFieldId="name"
        onClose={() => {}}
      />,
    );

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "客户 A" })).toBeInTheDocument();
    expect(within(dialog).getByText("阶段")).toBeInTheDocument();
    expect(within(dialog).getByText("进行中")).toBeInTheDocument();
    expect(within(dialog).getByText("负责人")).toBeInTheDocument();
    expect(within(dialog).getByText("张三")).toBeInTheDocument();
    // 主字段已经是标题，正文里不再出现一遍字段名。
    expect(within(dialog).queryByText("名称")).toBeNull();
  });

  it("关闭按钮把动作交回容器", () => {
    const onClose = vi.fn<() => void>();
    render(
      <RecordDetailSheet record={RECORD} fields={FIELDS} primaryFieldId="name" onClose={onClose} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "关闭" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
