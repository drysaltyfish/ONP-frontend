import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Grid } from "@/grid/Grid";
import type { CellViewField, CellViewRecord } from "@/grid/types";

const FIELDS: CellViewField[] = [
  { id: "title", name: "标题", type: "text", options: [] },
  { id: "amount", name: "金额", type: "number", options: [] },
];
const RECORDS: CellViewRecord[] = [{ id: "r1", values: { title: "旧值", amount: "12" } }];

describe("文本编辑会话的起止", () => {
  it("进入文本格编辑时上报，取消后上报结束", async () => {
    const onEditBegin = vi.fn<(recordId: string, fieldId: string) => void>();
    const onEditEnd = vi.fn<(recordId: string, fieldId: string) => void>();
    render(
      <Grid
        fields={FIELDS}
        records={RECORDS}
        onCellCommit={() => {}}
        onEditBegin={onEditBegin}
        onEditEnd={onEditEnd}
      />,
    );

    fireEvent.doubleClick(screen.getByText("旧值"));
    await waitFor(() => expect(onEditBegin).toHaveBeenCalledWith("r1", "title"));

    fireEvent.keyDown(screen.getByRole("textbox", { name: "标题 编辑" }), { key: "Escape" });
    await waitFor(() => expect(onEditEnd).toHaveBeenCalledWith("r1", "title"));
  });

  it("非文本格不创建文本会话", async () => {
    const onEditBegin = vi.fn<(recordId: string, fieldId: string) => void>();
    render(
      <Grid fields={FIELDS} records={RECORDS} onCellCommit={() => {}} onEditBegin={onEditBegin} />,
    );

    fireEvent.doubleClick(screen.getByText("12"));
    expect(screen.getByRole("spinbutton", { name: "金额 编辑" })).toBeInTheDocument();
    expect(onEditBegin).not.toHaveBeenCalled();
  });
});
