/**
 * 列配置模型（票 m2-frontend-08）：config.fields 是列序、显隐与宽度的唯一权威。
 *
 * 这里只做「服务端配置 → 规范条目」与「条目 → 新条目」的纯变换，页面拿着它渲染并写回；
 * 不另存第二套列状态（spec「视图是配置的唯一权威」）。渲染侧的映射仍归 grid/adapters/view-model.ts，
 * 两处共用同一份 config.fields 语义：未列出的字段按表序追加、hidden 不出列、width 覆盖缺省。
 */
import { clampColumnWidth } from "@/grid/columns";
import type { CellViewField } from "@/grid/types";

/** config.fields 的一条：字段 id、是否隐藏、列宽（像素）。 */
export interface ColumnConfigEntry {
  field: string;
  hidden: boolean;
  width?: number;
}

/** 本模块消费的配置子集：只读 fields 一节，其它小节与列无关。 */
export interface ColumnConfigSource {
  fields?: readonly {
    field?: string;
    hidden?: boolean;
    width?: number;
  }[];
}

/**
 * 服务端配置 → 规范条目：先按 config.fields 的顺序，未列出的字段按表序追加。
 *
 * 未列出的字段默认可见，与 layoutViewFields 同一条规则（后端字段重排会改写各视图的字段列表，
 * 未列出的只会是新增字段或降级遗留）。指向已删除字段的条目忽略，重复字段只认第一条。
 * 配置里的宽度原样保留：它可能超出网格的可拖范围，越界只影响拖动，不影响已保存的值。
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

/** 把拖动得到的像素宽度夹进网格的可拖范围：写回的永远是用户能拖出来的值。 */
export function withColumnWidth(
  entries: readonly ColumnConfigEntry[],
  fieldId: string,
  width: number,
): readonly ColumnConfigEntry[] {
  if (!entries.some((entry) => entry.field === fieldId)) return entries;
  const clamped = clampColumnWidth(width);
  return entries.map((entry) => (entry.field === fieldId ? { ...entry, width: clamped } : entry));
}

/** 可见列：至少保留一列，否则表格没有列头可操作，也再没有入口把列显示回来。 */
function visibleEntries(entries: readonly ColumnConfigEntry[]): ColumnConfigEntry[] {
  return entries.filter((entry) => !entry.hidden);
}

export function visibleColumnIds(entries: readonly ColumnConfigEntry[]): string[] {
  return visibleEntries(entries).map((entry) => entry.field);
}

/**
 * 隐藏一列。已经隐藏、字段不存在、或隐藏后没有可见列时原样返回（引用不变），
 * 调用方据此跳过这次写回：无效操作不该发请求。
 */
export function hideColumn(
  entries: readonly ColumnConfigEntry[],
  fieldId: string,
): readonly ColumnConfigEntry[] {
  const target = entries.find((entry) => entry.field === fieldId);
  if (target === undefined || target.hidden) return entries;
  if (visibleEntries(entries).length <= 1) return entries;
  return entries.map((entry) => (entry.field === fieldId ? { ...entry, hidden: true } : entry));
}

/** 显示全部：清掉 hidden，顺序与宽度保持不变；没有隐藏列时原样返回。 */
export function showAllColumns(
  entries: readonly ColumnConfigEntry[],
): readonly ColumnConfigEntry[] {
  if (entries.every((entry) => !entry.hidden)) return entries;
  return entries.map((entry) => (entry.hidden ? { ...entry, hidden: false } : entry));
}

/**
 * 左移 / 右移一列：与相邻的**可见**列交换数组位次。
 * 隐藏列留在原下标，不会因为别人移动而改变自己的位置；到头时原样返回。
 */
export function moveColumn(
  entries: readonly ColumnConfigEntry[],
  fieldId: string,
  direction: -1 | 1,
): readonly ColumnConfigEntry[] {
  const from = entries.findIndex((entry) => entry.field === fieldId);
  if (from === -1) return entries;
  let to = from + direction;
  while (to >= 0 && to < entries.length && entries[to]?.hidden === true) to += direction;
  if (to < 0 || to >= entries.length) return entries;

  const next = [...entries];
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return entries;
  next.splice(to, 0, moved);
  return next;
}

/** PATCH body 的字段节：hidden 只在隐藏时出现，没有宽度就不带 width（服务端整节替换）。 */
export function columnPatch(
  entries: readonly ColumnConfigEntry[],
): { field: string; hidden?: boolean; width?: number }[] {
  return entries.map((entry) => ({
    field: entry.field,
    ...(entry.hidden ? { hidden: true } : {}),
    ...(entry.width === undefined ? {} : { width: entry.width }),
  }));
}
