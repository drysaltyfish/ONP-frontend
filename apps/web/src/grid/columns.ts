/** 主字段列：横向滚动时粘住，行号列在它左边（票 ui-foundation-07）。 */
export const FROZEN_COLUMN_INDEX = 0;

export function isFrozenColumn(colIndex: number): boolean {
  return colIndex === FROZEN_COLUMN_INDEX;
}

/** 行号列占的宽度：它不占数据列位次，但占位置（票 ui-foundation-07）。 */
export const ROW_NUMBER_WIDTH = 40;

/**
 * 列宽刻度（票 ui-foundation-08 / m2-frontend-11）：缺省值，以及可拖动的上下限。
 * 上下限对齐后端配置里 width 的合法范围 40–1000：服务端存下的宽度原样渲染（900 就是 900），
 * 拖拽只在这个区间内加减；否则第一次拖动会把它改写成网格的旧上限（票 11 裁决）。
 */
export const DEFAULT_COLUMN_WIDTH = 200;
export const MIN_COLUMN_WIDTH = 40;
export const MAX_COLUMN_WIDTH = 1000;
/** 方向键一次调 16px；越界的部分交给 clamp，边界上再按不越界。 */
export const COLUMN_WIDTH_STEP = 16;

export function clampColumnWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_COLUMN_WIDTH;
  return Math.min(Math.max(Math.round(width), MIN_COLUMN_WIDTH), MAX_COLUMN_WIDTH);
}

export function stepColumnWidth(width: number, direction: 1 | -1): number {
  return clampColumnWidth(width + direction * COLUMN_WIDTH_STEP);
}
