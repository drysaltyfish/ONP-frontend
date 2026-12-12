// 视图配置 → 列布局与密度（票 m2-frontend-06、08）。
// 配置来自服务端视图（docs/views.md「数据模型」「配置语义」），前端只读它：
// config.fields 决定列序、显隐与列宽，config.row_height 决定密度档位。
// config.fields 的语义只在这一处实现：列模型（features/records/columnConfig.ts）消费
// columnConfigEntries 做条目级读写，布局与列模型共用同一份「排序 → 追加 → 过滤」规则。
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
  fields?: readonly ViewFieldEntry[];
  row_height?: "short" | "medium" | "tall";
}

/** 列模型消费的配置子集：只读 fields 一节，其它小节与列无关。 */
export interface ColumnConfigSource {
  fields?: readonly ViewFieldEntry[];
}

/** config.fields 规范后的一条：字段 id、是否隐藏、列宽（像素）。 */
export interface ColumnConfigEntry {
  field: string;
  hidden: boolean;
  width?: number;
}

/**
 * 服务端配置 → 规范条目：先按 config.fields 的顺序，未列出的字段按表序追加。
 *
 * 未列出的字段默认可见（后端字段重排会改写各视图的字段列表，未列出的只会是新增字段或降级遗留）；
 * 指向已删除字段的条目忽略，重复字段只认第一条。配置里的宽度原样保留：
 * 它可能超出网格的可拖范围，越界只影响拖动，不影响已保存的值。
 */
export function columnConfigEntries(
  fields: readonly CellViewField[],
  config: ColumnConfigSource | null | undefined,
): ColumnConfigEntry[] {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const listed = new Set<string>();
  const entries: ColumnConfigEntry[] = [];

  for (const entry of config?.fields ?? []) {
    const fieldId = entry.field;
    if (fieldId === undefined || listed.has(fieldId) || !byId.has(fieldId)) continue;
    listed.add(fieldId);
    entries.push({
      field: fieldId,
      hidden: entry.hidden === true,
      ...(entry.width === undefined ? {} : { width: entry.width }),
    });
  }

  for (const field of fields) {
    if (listed.has(field.id)) continue;
    entries.push({ field: field.id, hidden: false });
  }
  return entries;
}

/**
 * 按视图配置重排、过滤并覆盖列宽：列序与显隐来自 columnConfigEntries，
 * 这里只把条目翻回字段模型并覆盖宽度，不另写一遍 config.fields 的语义。
 */
export function layoutViewFields(
  fields: readonly CellViewField[],
  config: ViewLayoutConfig | null | undefined,
): CellViewField[] {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const laidOut: CellViewField[] = [];

  for (const entry of columnConfigEntries(fields, config)) {
    if (entry.hidden) continue;
    const field = byId.get(entry.field);
    if (field === undefined) continue;
    laidOut.push(entry.width === undefined ? field : { ...field, width: entry.width });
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
