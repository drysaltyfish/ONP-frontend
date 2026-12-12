import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { createMockRecords, MOCK_FIELDS } from "@/grid/adapters/mock";
import { Grid, type CellActivation } from "@/grid/Grid";

const noop = () => {};

describe("Grid 单元格点按", () => {
  it("单次点按把行列与记录/字段 id 交给出入口（触屏与鼠标同一条路径）", () => {
    const onCellActivate = vi.fn<(cell: CellActivation) => void>();
    render(
      <Grid
        fields={MOCK_FIELDS}
        records={createMockRecords(3)}
        onCellCommit={noop}
        onCellActivate={onCellActivate}
      />,
    );

    fireEvent.click(screen.getByText("需求评审 1"));

    expect(onCellActivate).toHaveBeenCalledTimes(1);
    expect(onCellActivate).toHaveBeenCalledWith({
      row: 0,
      col: 0,
      recordId: "rec-00001",
      fieldId: "title",
    });
  });

  it("接了单次点按出口时，双击不再叠加行内编辑", () => {
    render(
      <Grid
        fields={MOCK_FIELDS}
        records={createMockRecords(1)}
        onCellCommit={noop}
        onCellActivate={noop}
      />,
    );

    fireEvent.doubleClick(screen.getByText("需求评审 1"));

    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("没接点按出口时，双击仍按桌面形态进入行内编辑", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(1)} onCellCommit={noop} />);

    fireEvent.doubleClick(screen.getByText("需求评审 1"));

    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });
});
