/**
 * 视图排序键的增删改（票 m2-frontend-07）。
 *
 * 后端口径（docs/queries.md「排序与分页」、internal/query/sort.go 的 sortableField）：
 * 最多 3 键；多选、复选框与关联/查找引用没有有意义的存储顺序，返回 422 validation.sort_not_supported；
 * 其余 M1 类型按存储形态排序。本模块只在能确定可排序的类型上给入口，未知类型不提供，
 * 免得界面先让用户选、再吃 422。
 *
 * 与注册表的关系：注册表声明筛选算子（filterOperators），但不声明排序能力——可排序与可筛选
 * 不是一回事（复选框可筛不可排，多选可筛不可排）。后端 sortableField 是排序白名单的来源，
 * 这张允许集因此放在本模块；若将来注册表补上 sortable 声明，这里应改成查注册表，保持单一来源。
 *
 * 排序存在服务端视图的 config.sort 里（docs/views.md「配置语义」：出现的小节整体替换）。
 */
import type { SortKey } from "@/lib/contract";

/** 编辑器需要的字段信息：只依赖 id 与类型，不搬契约 DTO。 */
export interface SortFieldRef {
  id: string;
  type: string;
}

/** 后端接受的最多排序键数（docs/queries.md「排序与分页」）。 */
export const MAX_SORT_KEYS = 3;

/**
 * 可排序的 M1 类型白名单。与后端 sortableField 的排除法等价，但写成允许集：
 * 未注册的类型（未来的公式等）同样不提供排序入口。
 */
const SORTABLE_TYPES: ReadonlySet<string> = new Set([
  "text",
  "number",
  "single_select",
  "date",
  "user",
  "phone",
  "url",
  "auto_number",
  "created_time",
  "created_by",
  "updated_time",
  "updated_by",
]);

export function isSortableField(type: string): boolean {
  return SORTABLE_TYPES.has(type);
}

export function canAddSortKey(sort: readonly SortKey[]): boolean {
  return sort.length < MAX_SORT_KEYS;
}

/** 追加一个升序键；同一字段已在列表里或已满 3 键时原样返回。 */
export function addSortKey(
  sort: readonly SortKey[],
  field: string,
  direction: SortKey["direction"] = "asc",
): SortKey[] {
  if (sort.some((key) => key.field === field) || !canAddSortKey(sort)) return [...sort];
  return [...sort, { field, direction }];
}

export function withSortDirection(
  sort: readonly SortKey[],
  field: string,
  direction: SortKey["direction"],
): SortKey[] {
  return sort.map((key) => (key.field === field ? { ...key, direction } : key));
}

export function toggleSortDirection(sort: readonly SortKey[], field: string): SortKey[] {
  return sort.map((key) =>
    key.field === field ? { ...key, direction: key.direction === "asc" ? "desc" : "asc" } : key,
  );
}

export function removeSortKey(sort: readonly SortKey[], field: string): SortKey[] {
  return sort.filter((key) => key.field !== field);
}

export function clearSort(): SortKey[] {
  return [];
}

/**
 * 读回视图配置：字段已删或类型不再可排序的键丢掉（后端取数时同样丢弃并报 warning），
 * 超过 3 键时截断——服务端保存时已校验过上限，这里防的是历史数据与手写配置。
 */
export function sortFromConfig(
  sort: readonly SortKey[] | undefined,
  fields: readonly SortFieldRef[],
): SortKey[] {
  if (sort === undefined) return [];
  const byId = new Map(fields.map((field) => [field.id, field]));
  const keys: SortKey[] = [];
  for (const key of sort) {
    const field = byId.get(key.field);
    if (field === undefined || !isSortableField(field.type)) continue;
    if (keys.some((existing) => existing.field === key.field)) continue;
    keys.push({ field: key.field, direction: key.direction });
    if (keys.length === MAX_SORT_KEYS) break;
  }
  return keys;
}
