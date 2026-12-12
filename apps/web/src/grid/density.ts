/**
 * 网格密度：行高与字号按 tokens.css 的两档刻度走，默认紧凑（票 ui-foundation-07）。
 * 虚拟器按像素算行位置，CSS 变量到不了 JS，所以这里保留一份读数；
 * tests/grid/density.test.ts 比对 tokens.css，避免改了 token 忘改读数。
 */
export type GridDensity = "compact" | "comfortable";

export const DEFAULT_DENSITY: GridDensity = "compact";

const ROW_HEIGHT_PX: Record<GridDensity, number> = { compact: 32, comfortable: 40 };

export function rowHeight(density: GridDensity): number {
  return ROW_HEIGHT_PX[density];
}
