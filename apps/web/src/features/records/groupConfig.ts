/**
 * 表格视图的分组配置（票 17 补 W2 界面缺口）：候选、增删维度与写回的小节。
 *
 * 后端 docs/views.md「配置语义」：config.group 最多 2 个字段、不得重复、必须是本表活跃字段，
 * 且类型可枚举——text / single_select / multi_select / date / checkbox / user / link / duplex_link。
 * 白名单只在这里声明一份；字段注册表负责「这个类型认不认识」，未知类型与无 id 的条目不进候选。
 * PATCH 对出现的小节整体替换，清空分组写 []（不是省略小节）。
 */
import { fieldRegistry } from "@/grid/fields/registry";
import type { Field } from "@/lib/contract";

/** 与聚合的 group_by 上限一致（后端 docs/views.md「配置语义」）。 */
export const MAX_GROUP_FIELDS = 2;

/** 后端可枚举的类型白名单：分组维度的唯一声明处。 */
const GROUPABLE_TYPES: readonly string[] = [
  "text",
  "single_select",
  "multi_select",
  "date",
  "checkbox",
  "user",
  "link",
  "duplex_link",
];

/** 一个可选的分组维度：只要 id 与名称，界面不关心契约里的其它成员。 */
export interface GroupFieldCandidate {
  id: string;
  name: string;
}

/** 类型能否当分组维度：白名单 + 注册表认识（新类型上线时不会被旧白名单静默放行）。 */
export function isGroupableField(type: string): boolean {
  return GROUPABLE_TYPES.includes(type) && fieldRegistry.has(type);
}

/** 分组候选：本表里类型可枚举且有 id 与名称的字段，顺序沿用字段列表。 */
export function groupFieldCandidates(fields: readonly Field[]): GroupFieldCandidate[] {
  const candidates: GroupFieldCandidate[] = [];
  for (const field of fields) {
    if (field.id === undefined || field.id === "" || field.name === undefined) continue;
    if (!isGroupableField(field.type ?? "")) continue;
    candidates.push({ id: field.id, name: field.name });
  }
  return candidates;
}

function candidateHas(candidates: readonly GroupFieldCandidate[], fieldId: string): boolean {
  return candidates.some((candidate) => candidate.id === fieldId);
}

/**
 * 读回已保存的分组：只保留仍是候选的字段（字段被删或类型不再可枚举时降级为不分组），
 * 去重并截到上限——服务端保存时已校验过，这里防的是历史数据与手写配置。
 */
export function groupFromConfig(
  group: readonly string[] | undefined,
  candidates: readonly GroupFieldCandidate[],
): string[] {
  const kept: string[] = [];
  for (const fieldId of group ?? []) {
    if (!candidateHas(candidates, fieldId) || kept.includes(fieldId)) continue;
    kept.push(fieldId);
    if (kept.length === MAX_GROUP_FIELDS) break;
  }
  return kept;
}

/** 追加一个分组维度；已满、重复或不在候选里时原样返回一份新数组。 */
export function addGroupField(
  group: readonly string[],
  fieldId: string,
  candidates: readonly GroupFieldCandidate[],
): string[] {
  if (group.length >= MAX_GROUP_FIELDS) return [...group];
  if (!candidateHas(candidates, fieldId) || group.includes(fieldId)) return [...group];
  return [...group, fieldId];
}

/** 替换某个位置的维度；下标越界、字段不在候选或已在另一维时原样返回。 */
export function replaceGroupField(
  group: readonly string[],
  index: number,
  fieldId: string,
  candidates: readonly GroupFieldCandidate[],
): string[] {
  if (index < 0 || index >= group.length) return [...group];
  if (!candidateHas(candidates, fieldId)) return [...group];
  if (group.some((existing, position) => position !== index && existing === fieldId)) {
    return [...group];
  }
  return group.map((existing, position) => (position === index ? fieldId : existing));
}

/** 删除某一维；下标越界时原样返回。 */
export function withoutGroupField(group: readonly string[], index: number): string[] {
  if (index < 0 || index >= group.length) return [...group];
  return group.filter((_, position) => position !== index);
}
