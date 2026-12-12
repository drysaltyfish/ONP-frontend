/** 主字段列：横向滚动时粘住，行号列在它左边（票 ui-foundation-07）。 */
export const FROZEN_COLUMN_INDEX = 0;

export function isFrozenColumn(colIndex: number): boolean {
  return colIndex === FROZEN_COLUMN_INDEX;
}

/** 行号列占的宽度：它不占数据列位次，但占位置。 */
export const ROW_NUMBER_WIDTH = 48;
