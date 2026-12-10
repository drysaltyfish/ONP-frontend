import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Grid } from "@/components/grid/Grid";
import { createMockRecords, MOCK_FIELDS } from "@/lib/grid/mock";

describe("Grid", () => {
  it("渲染表头与虚拟化行，而不是全量行", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(50)} />);
    const grid = screen.getByRole("grid");
    expect(grid).toHaveAttribute("aria-rowcount", "51");
    expect(grid).toHaveAttribute("aria-colcount", "4");
    expect(screen.getAllByRole("columnheader")).toHaveLength(4);
    expect(screen.getByRole("columnheader", { name: "标题" })).toBeTruthy();
    const rows = screen.getAllByRole("row");
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.length).toBeLessThan(51);
  });

  it("字段级只读格带 aria-readonly，可写格不带", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(3)} />);
    const cells = screen.getAllByRole("gridcell");
    expect(cells[0]).toHaveAttribute("aria-readonly", "false");
    expect(cells[3]).toHaveAttribute("aria-readonly", "true");
  });

  it("Enter 进入编辑，提交后本地值更新", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(3)} />);
    const grid = screen.getByRole("grid");
    fireEvent.keyDown(grid, { key: "Enter" });
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "改过的标题" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("改过的标题")).toBeTruthy();
  });

  it("Esc 取消编辑，不写入", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(1)} />);
    const grid = screen.getByRole("grid");
    fireEvent.keyDown(grid, { key: "Enter" });
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "不该留下" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByText("不该留下")).toBeNull();
  });

  it("只读格不进入编辑", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(1)} />);
    const grid = screen.getByRole("grid");
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "Enter" });
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
