import { describe, expect, it } from "vitest";

import { clampPosition, moveSelection } from "@/lib/grid/selection";

describe("moveSelection", () => {
  const bounds = { rowCount: 10, colCount: 4 };

  it("在边界内按增量移动", () => {
    const moved = moveSelection({ row: 3, col: 1 }, { row: 1, col: 1 }, bounds);
    expect(moved).toEqual({ row: 4, col: 2 });
  });

  it("越界时夹回边界", () => {
    const topLeft = moveSelection({ row: 0, col: 0 }, { row: -1, col: -1 }, bounds);
    expect(topLeft).toEqual({ row: 0, col: 0 });
    const bottomRight = moveSelection({ row: 9, col: 3 }, { row: 1, col: 1 }, bounds);
    expect(bottomRight).toEqual({ row: 9, col: 3 });
  });
});

describe("clampPosition", () => {
  it("空数据时退化为原点", () => {
    const clamped = clampPosition({ row: 5, col: 5 }, { rowCount: 0, colCount: 0 });
    expect(clamped).toEqual({ row: 0, col: 0 });
  });
});
