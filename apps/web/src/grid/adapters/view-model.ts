/**
 * 视图配置 → 列布局与密度（票 m2-frontend-06）。
 * 配置来自服务端视图（docs/views.md「数据模型」「配置语义」），前端只读它：
 * config.fields 决定列序、显隐与列宽，config.row_height 决定密度档位。
 * DTO → 字段视图模型仍归 dto.ts，这里只重排与覆盖已经映射好的列，不重复搬契约。
 */
import { DEFAULT_DENSITY, type GridDensity } from "../density";
import type { CellViewField } from "../types";

/** config.fields 的一条：字段 id、是否隐藏、列宽（像素）。未知成员不在这里解释。 */
export interface ViewFieldEntry {
  field?: string;
  hidden?: boolean;
  width?: number;
}

/** 本模块消费的配置子集：只取影响表格列与行高的两节。 */
export interface ViewLayoutConfig {
  fields?: ViewFieldEntry[];
  row_height?: "short" | "medium" | "tall";
}

/**
 * 按视图配置重排、过滤并覆盖列宽。
 *
 * 顺序：先按 config.fields 的顺序，未列出的活跃字段按表序追加在后面——
 * 后端字段重排会把所有视图的字段列表改写成新表序，未列出的只会是新增字段或降级遗留，
 * 让它们默认可见符合「新增字段不会在所有视图里消失」（docs/views.md）。
 * hidden 的字段不出列；引用已删除字段的条目忽略（取数侧同样忽略并报 warning），不造空列。
 */
export function layoutViewFields(
  fields: readonly CellViewField[],
  config: ViewLayoutConfig | null | undefined,
): CellViewField[] {
  const entries = config?.fields;
  if (entries === undefined || entries.length === 0) return [...fields];

  const byId = new Map(fields.map((field) => [field.id, field]));
  const listed = new Set<string>();
  const laidOut: CellViewField[] = [];

  for (const entry of entries) {
    const fieldId = entry.field;
    if (fieldId === undefined || listed.has(fieldId)) continue;
    const field = byId.get(fieldId);
    listed.add(fieldId);
    if (field === undefined || entry.hidden === true) continue;
    laidOut.push(entry.width === undefined ? field : { ...field, width: entry.width });
  }

  for (const field of fields) {
    if (!listed.has(field.id)) laidOut.push(field);
  }
  return laidOut;
}

/**
 * 行高映射到网格密度。现有 token 只有两档（styles/tokens.css 的 row-height-compact / comfortable），
 * 所以 tall 暂时与 medium 同档；需要第三档时先加 token 再改这张表（spec「行高」）。
 */
const DENSITY_BY_ROW_HEIGHT: Record<NonNullable<ViewLayoutConfig["row_height"]>, GridDensity> = {
  short: "compact",
  medium: "comfortable",
  tall: "comfortable",
};

export function densityForRowHeight(
  rowHeight: ViewLayoutConfig["row_height"] | undefined,
): GridDensity {
  if (rowHeight === undefined) return DEFAULT_DENSITY;
  return DENSITY_BY_ROW_HEIGHT[rowHeight] ?? DEFAULT_DENSITY;
}
