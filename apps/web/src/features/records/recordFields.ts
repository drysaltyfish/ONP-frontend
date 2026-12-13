/**
 * 卡片与展开列表的正文字段（票 17 收口）：看板卡片与日历展开列表只有一份规则——
 * config.fields 的可见顺序里，去掉调用方排除的字段（分组 / 日期字段、主字段）后取前几个。
 * 未列出的字段默认可见（与列模型同一条规则，见 grid/adapters/view-model 的 columnConfigEntries）。
 */
import { columnConfigEntries, type ViewFieldEntry } from "@/grid/adapters/view-model";
import type { CellViewField } from "@/grid/types";

export function visibleRecordFields(
  fields: readonly CellViewField[],
  config: { fields?: readonly ViewFieldEntry[] } | null | undefined,
  exclude: readonly (string | null)[],
  limit: number,
): CellViewField[] {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const picked: CellViewField[] = [];
  for (const entry of columnConfigEntries(fields, config)) {
    if (entry.hidden || exclude.includes(entry.field)) continue;
    const field = byId.get(entry.field);
    if (field === undefined) continue;
    picked.push(field);
    if (picked.length === limit) break;
  }
  return picked;
}
