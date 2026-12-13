/**
 * 看板分列与卡片字段（票 m2-frontend-13）：纯函数，不碰数据访问。
 *
 * 分组值一律按**存储值**处理：单选是选项 ID，多选是 ID 数组，空是 null / []；
 * 显示名来自字段声明里的选项（grid/format.ts 与注册表是同一条投影），这里不解释值的业务含义。
 * 计数从 items 分桶得出，不用服务端的 groups 摘要：摘要是同一谓词下的另一次读，
 * 只有从卡片数出来的计数才保证「列头数字 = 列里卡片数」（后端 docs/views.md「视图取数」）。
 */
import { columnConfigEntries, type ViewFieldEntry } from "@/grid/adapters/view-model";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/** 本模块消费的配置子集：group 决定分列，fields 决定卡片正文的顺序与显隐。 */
export interface KanbanConfig {
  group?: readonly string[];
  fields?: readonly ViewFieldEntry[];
}

/** 一列：选项的存储值 + 显示名 + 落在这一列里的卡片（同一张卡可出现在多列）。 */
export interface KanbanColumn {
  /** 选项存储值；null 表示「未分组」列。 */
  readonly value: string | null;
  readonly label: string;
  readonly cards: CellViewRecord[];
}

/** 未分组列的标题：值不是任何选项（含 null、空数组、已删除的选项）的记录都落在这里。 */
export const UNGROUPED_LABEL = "未分组";

/** 卡片正文最多带几个非分组字段：一眼扫过，不做详情页。 */
const CARD_FIELD_LIMIT = 3;

/**
 * 分组字段：看板只认 config.group 的第一个维度（后端要求看板恰 1 个可枚举字段）。
 * 字段被删除或配置缺失时返回 undefined，渲染方给空态而不是猜一个字段。
 */
export function kanbanGroupField(
  fields: readonly CellViewField[],
  config: KanbanConfig | null | undefined,
): CellViewField | undefined {
  const fieldId = config?.group?.[0];
  if (fieldId === undefined || fieldId === "") return undefined;
  return fields.find((field) => field.id === fieldId);
}

/**
 * 记录在某分组字段上的存储值列表：多选是数组，其余按单值读。
 * 空串与非字符串一律视为没有值——它们没有对应的选项列。
 */
function storedValues(value: unknown, multiValue: boolean): string[] {
  if (multiValue) {
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is string => typeof item === "string" && item !== "");
  }
  return typeof value === "string" && value !== "" ? [value] : [];
}

/**
 * 分列：选项按字段声明顺序各占一列（没有记录的选项列也保留），最后追加「未分组」列。
 * 多选记录会出现在它命中的每一个选项列；命中不到任何选项（null、[]、未知 ID）的记录进未分组，
 * 未知 ID 不丢卡片——选项被删除后旧值仍在记录里，界面不该让它消失。
 */
export function kanbanColumns(
  field: CellViewField,
  records: readonly CellViewRecord[],
): KanbanColumn[] {
  const optionColumns: { value: string; label: string; cards: CellViewRecord[] }[] =
    field.options.map((option) => ({ value: option.id, label: option.name, cards: [] }));
  const byValue = new Map(optionColumns.map((column) => [column.value, column]));
  const ungrouped: KanbanColumn = { value: null, label: UNGROUPED_LABEL, cards: [] };
  const multiValue = field.type === "multi_select";

  for (const record of records) {
    const hits = new Set<string>();
    for (const value of storedValues(record.values[field.id], multiValue)) {
      if (byValue.has(value)) hits.add(value);
    }
    if (hits.size === 0) {
      ungrouped.cards.push(record);
      continue;
    }
    for (const value of hits) byValue.get(value)?.cards.push(record);
  }

  return [...optionColumns, ungrouped];
}

/**
 * 卡片正文的字段：config.fields 的可见顺序里，去掉分组字段与主字段后的前 3 个。
 * 主字段单独当标题，不重复出现在正文；未列出的字段默认可见（与列模型同一条规则）。
 */
export function kanbanCardFields(
  fields: readonly CellViewField[],
  config: KanbanConfig | null | undefined,
  groupFieldId: string,
  primaryFieldId: string | null,
): CellViewField[] {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const cardFields: CellViewField[] = [];
  for (const entry of columnConfigEntries(fields, config)) {
    if (entry.hidden || entry.field === groupFieldId || entry.field === primaryFieldId) continue;
    const field = byId.get(entry.field);
    if (field === undefined) continue;
    cardFields.push(field);
    if (cardFields.length === CARD_FIELD_LIMIT) break;
  }
  return cardFields;
}
