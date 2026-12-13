import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { createMockRecords, MOCK_FIELDS } from "@/grid/adapters/mock";
import { Grid, type CellActivation, type CellCommitHandler } from "@/grid/Grid";

const noop = () => {};

/** 行尾操作列是网格 props 接缝的一部分（票 m2-frontend-04）：调用方给节点，网格只留位置。 */
describe("Grid 行尾操作列", () => {
  it("给了 rowActions 就在每行末尾多一列，列头与 aria-colcount 同步", () => {
    render(
      <Grid
        fields={MOCK_FIELDS}
        records={createMockRecords(2)}
        onCellCommit={noop}
        rowActions={() => <span>操作</span>}
      />,
    );

    const grid = screen.getByRole("grid");
    expect(grid).toHaveAttribute("aria-colcount", String(MOCK_FIELDS.length + 1));
    expect(screen.getAllByRole("columnheader")).toHaveLength(MOCK_FIELDS.length + 1);
    expect(screen.getByRole("columnheader", { name: "记录操作" })).toBeInTheDocument();

    // 每行在数据格之后多一格，位次是最后一列；行号列不算数据列。
    const cells = screen.getAllByRole("gridcell");
    expect(cells).toHaveLength(MOCK_FIELDS.length * 2 + 2);
    expect(cells[MOCK_FIELDS.length]).toHaveAttribute(
      "aria-colindex",
      String(MOCK_FIELDS.length + 1),
    );
  });

  it("不给 rowActions 时不改变列数与 aria-colcount", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(1)} onCellCommit={noop} />);

    expect(screen.getByRole("grid")).toHaveAttribute("aria-colcount", String(MOCK_FIELDS.length));
    expect(screen.getAllByRole("columnheader")).toHaveLength(MOCK_FIELDS.length);
  });

  it("行操作的键鼠事件不冒泡成网格的选区与编辑", () => {
    const onCellCommit = vi.fn<CellCommitHandler>();
    const onCellActivate = vi.fn<(cell: CellActivation) => void>();
    render(
      <Grid
        fields={MOCK_FIELDS}
        records={createMockRecords(1)}
        onCellCommit={onCellCommit}
        onCellActivate={onCellActivate}
        rowActions={() => <button type="button">更多</button>}
      />,
    );

    const trigger = screen.getByRole("button", { name: "更多" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.click(trigger);

    // 行操作不是单元格：Enter 不能顺手打开首格的行内编辑，点按也不打开窄屏弹层。
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onCellActivate).not.toHaveBeenCalled();
    expect(onCellCommit).not.toHaveBeenCalled();
  });
});
