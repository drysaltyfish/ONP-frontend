import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { createMockRecords, MOCK_FIELDS } from "@/grid/adapters/mock";
import { Grid, type GridPaste } from "@/grid/Grid";

const noop = () => {};

function cellAt(row: number, col: number): HTMLElement {
  const cell = document.querySelector<HTMLElement>(
    '[data-row="' + row + '"][data-col="' + col + '"]',
  );
  if (cell === null) throw new Error("找不到单元格 " + row + "," + col);
  return cell;
}

function clipboard(text: string) {
  return { clipboardData: { getData: () => text } };
}

/**
 * 粘贴接缝（票 m2-frontend-05）：网格只负责「哪一格、粘了什么文本」；
 * 矩阵解析、字段映射与请求都留在调用方（features/records）。
 */
describe("Grid 粘贴接缝", () => {
  it("粘贴把聚焦单元格与剪贴板文本交给调用方，并拦下浏览器默认行为", () => {
    const onPaste = vi.fn<(paste: GridPaste) => void>();
    render(
      <Grid
        fields={MOCK_FIELDS}
        records={createMockRecords(3)}
        onCellCommit={noop}
        onPaste={onPaste}
      />,
    );

    fireEvent.click(cellAt(1, 1));
    const handled = fireEvent.paste(cellAt(1, 1), clipboard("a\tb\r\nc\td"));

    expect(onPaste).toHaveBeenCalledWith({ row: 1, col: 1, text: "a\tb\r\nc\td" });
    // 网格不是可编辑元素，但接了粘贴就必须自己拦默认行为，免得调用方与浏览器各做一半。
    expect(handled).toBe(false);
  });

  it("没接 onPaste 时不拦默认粘贴", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(1)} onCellCommit={noop} />);

    expect(fireEvent.paste(cellAt(0, 0), clipboard("x"))).toBe(true);
  });

  it("编辑会话里的粘贴归编辑器：网格不接管、不重复提交", () => {
    const onPaste = vi.fn<(paste: GridPaste) => void>();
    render(
      <Grid
        fields={MOCK_FIELDS}
        records={createMockRecords(1)}
        onCellCommit={noop}
        onPaste={onPaste}
      />,
    );

    const grid = screen.getByRole("grid");
    grid.focus();
    fireEvent.keyDown(grid, { key: "Enter" });
    const input = screen.getByRole("textbox");
    fireEvent.paste(input, clipboard("粘贴到编辑器"));

    expect(onPaste).not.toHaveBeenCalled();
  });

  it("锚点跟着键盘选区移动", () => {
    const onPaste = vi.fn<(paste: GridPaste) => void>();
    render(
      <Grid
        fields={MOCK_FIELDS}
        records={createMockRecords(3)}
        onCellCommit={noop}
        onPaste={onPaste}
      />,
    );

    const grid = screen.getByRole("grid");
    grid.focus();
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.paste(grid, clipboard("一片数据"));

    expect(onPaste).toHaveBeenCalledWith({ row: 1, col: 1, text: "一片数据" });
  });
});
