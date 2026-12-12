// 网格密度、行号与首列冻结的组件契约（票 ui-foundation-07）。
// 只断言可访问属性与调用方可见结果；粘列是否跟手、悬停是否跟行属于人工验收（约定第 6 条）。
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { createMockRecords, MOCK_FIELDS } from "@/grid/adapters/mock";
import { ROW_NUMBER_WIDTH } from "@/grid/columns";
import { Grid } from "@/grid/Grid";

const noop = () => {};

describe("网格密度、行号与首列冻结", () => {
  it("行号是非数据列：role=rowheader，首行可读标签为 1，且不计入 aria-colcount", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(5)} onCellCommit={noop} />);
    const grid = screen.getByRole("grid");
    expect(grid).toHaveAttribute("aria-colcount", "4");

    const rowHeaders = screen.getAllByRole("rowheader");
    expect(rowHeaders).toHaveLength(5);
    expect(rowHeaders[0]).toHaveAccessibleName("1");
    expect(rowHeaders[4]).toHaveAccessibleName("5");
    // 行号不占数据列位次：它若带 aria-colindex，4 列的 aria-colcount 就对不上
    expect(rowHeaders[0]).not.toHaveAttribute("aria-colindex");
  });

  it("点行号不改变选区，也不进入编辑", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(3)} onCellCommit={noop} />);
    const cells = screen.getAllByRole("gridcell");
    expect(cells[0]).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getAllByRole("rowheader")[1]!);
    fireEvent.doubleClick(screen.getAllByRole("rowheader")[1]!);

    expect(screen.getAllByRole("gridcell")[0]).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("密度由 props 选档，默认紧凑，行容器带密度标记", () => {
    const { unmount } = render(
      <Grid fields={MOCK_FIELDS} records={createMockRecords(3)} onCellCommit={noop} />,
    );
    expect(screen.getByRole("grid")).toHaveAttribute("data-density", "compact");
    unmount();

    render(
      <Grid
        density="comfortable"
        fields={MOCK_FIELDS}
        records={createMockRecords(3)}
        onCellCommit={noop}
      />,
    );
    expect(screen.getByRole("grid")).toHaveAttribute("data-density", "comfortable");
  });

  it("列头铺满内容宽度、首列按行号宽度偏移（粘列是否跟手属人工验收）", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(2)} onCellCommit={noop} />);
    const contentWidth =
      ROW_NUMBER_WIDTH + MOCK_FIELDS.reduce((sum, field) => sum + (field.width ?? 0), 0);
    // 列头只有铺满内容宽度，粘列的 containing block 才覆盖整段滚动范围
    expect(screen.getAllByRole("row")[0]).toHaveStyle({ width: contentWidth + "px" });

    // 首列粘在行号列的右边，不能和行号叠在一起
    const headers = screen.getAllByRole("columnheader");
    expect(headers[0]).toHaveStyle({ left: ROW_NUMBER_WIDTH + "px" });
    expect(headers[1]).not.toHaveStyle({ left: ROW_NUMBER_WIDTH + "px" });
  });

  it("视口高度是可选 prop，默认保留 480", () => {
    const { unmount } = render(
      <Grid fields={MOCK_FIELDS} records={createMockRecords(3)} onCellCommit={noop} />,
    );
    expect(screen.getByRole("grid")).toHaveStyle({ height: "480px" });
    unmount();

    render(
      <Grid
        viewportHeight={320}
        fields={MOCK_FIELDS}
        records={createMockRecords(3)}
        onCellCommit={noop}
      />,
    );
    expect(screen.getByRole("grid")).toHaveStyle({ height: "320px" });
  });
});
