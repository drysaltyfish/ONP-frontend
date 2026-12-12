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
  it("刻度是服务端的 40 到 1000，缺省 200", () => {
    expect(MIN_COLUMN_WIDTH).toBe(40);
    expect(MAX_COLUMN_WIDTH).toBe(1000);
    expect(DEFAULT_COLUMN_WIDTH).toBe(200);
  });

  it("clamp 把越界值与坏值收进刻度", () => {
    expect(clampColumnWidth(39)).toBe(MIN_COLUMN_WIDTH);
    expect(clampColumnWidth(1001)).toBe(MAX_COLUMN_WIDTH);
    expect(clampColumnWidth(216)).toBe(216);
    expect(clampColumnWidth(200.4)).toBe(200);
    expect(clampColumnWidth(Number.NaN)).toBe(DEFAULT_COLUMN_WIDTH);
  });

  it("服务端给的宽度原样留下：40 与 900 都不被网格的旧刻度改写", () => {
    expect(clampColumnWidth(40)).toBe(40);
    expect(clampColumnWidth(900)).toBe(900);
    expect(clampColumnWidth(1000)).toBe(1000);
  });

  it("方向键步进到边界就停住", () => {
    expect(stepColumnWidth(200, 1)).toBe(216);
    expect(stepColumnWidth(200, -1)).toBe(184);
    expect(stepColumnWidth(MAX_COLUMN_WIDTH, 1)).toBe(MAX_COLUMN_WIDTH);
    expect(stepColumnWidth(MIN_COLUMN_WIDTH, -1)).toBe(MIN_COLUMN_WIDTH);
  });
});
