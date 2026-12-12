// @vitest-environment node
// 粘列与列宽约束的纯函数接缝：不加载 jsdom，只钉住规则本身。
import { describe, expect, it } from "vitest";

import {
  clampColumnWidth,
  DEFAULT_COLUMN_WIDTH,
  FROZEN_COLUMN_INDEX,
  isFrozenColumn,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  stepColumnWidth,
} from "@/grid/columns";

describe("粘列判定", () => {
  it("主字段是第 0 列", () => {
    expect(FROZEN_COLUMN_INDEX).toBe(0);
    expect(isFrozenColumn(0)).toBe(true);
  });

  it("其余列不粘", () => {
    expect(isFrozenColumn(1)).toBe(false);
    expect(isFrozenColumn(3)).toBe(false);
  });
});

describe("列宽约束", () => {
  it("刻度是 80 到 480，缺省 200", () => {
    expect(MIN_COLUMN_WIDTH).toBe(80);
    expect(MAX_COLUMN_WIDTH).toBe(480);
    expect(DEFAULT_COLUMN_WIDTH).toBe(200);
  });

  it("clamp 把越界值与坏值收进刻度", () => {
    expect(clampColumnWidth(79)).toBe(MIN_COLUMN_WIDTH);
    expect(clampColumnWidth(481)).toBe(MAX_COLUMN_WIDTH);
    expect(clampColumnWidth(216)).toBe(216);
    expect(clampColumnWidth(200.4)).toBe(200);
    expect(clampColumnWidth(Number.NaN)).toBe(DEFAULT_COLUMN_WIDTH);
  });

  it("方向键步进到边界就停住", () => {
    expect(stepColumnWidth(200, 1)).toBe(216);
    expect(stepColumnWidth(200, -1)).toBe(184);
    expect(stepColumnWidth(MAX_COLUMN_WIDTH, 1)).toBe(MAX_COLUMN_WIDTH);
    expect(stepColumnWidth(MIN_COLUMN_WIDTH, -1)).toBe(MIN_COLUMN_WIDTH);
  });
});
