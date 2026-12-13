/**
 * 分组结构与求和桶映射（票 m2-frontend-16）：纯函数，不碰数据访问。
 *
 * 组的**顺序**来自视图取数返回的 items：后端已按「分组键（配置顺序）→ 视图排序 → 记录 ID」
 * 排好，一页的 items 里同一组是连续的，渲染方不需要再排一次（后端 docs/views.md「视图取数」）。
 * 组的**条数**优先取 groups 摘要：它是同一谓词下的全量计数，items 只是当前页；
 * 摘要被截断或缺失时退回本页记录数，界面上组头仍能显示一个诚实的数（不是总数）。
 *
 * 组名走字段注册表的文本投影：单选/多选是选项 ID、日期是规范文本、人员是用户 ID、
 * 复选框是布尔——格式化规则只有注册表一处，分组不另写一套类型分支。
 */
import { fieldRegistry } from "@/grid/fields/registry";
import type { CellViewField, CellViewRecord } from "@/grid/types";
import type { AggregateBucket, GroupSummary } from "@/lib/contract";

/** 空值组的组名：null 是合法分组值（后端单独成组），界面上要能看到它。 */
export const EMPTY_GROUP_LABEL = "空值";

/** 一个组（一维时是叶子；二维时外层带 children）。 */
export interface GroupNode {
  /** 这一层的分组字段 id。 */
  readonly fieldId: string;
  /** 组的存储值（单选是选项 ID、多选是数组、空值是 null）。 */
  readonly value: unknown;
  /** 组名：字段注册表的文本投影，空值是 EMPTY_GROUP_LABEL。 */
  readonly label: string;
  /** 组内条数：摘要计数优先，缺失时为本页记录数。 */
  readonly count: number;
  /** count 是否来自服务端摘要：false 表示它只代表本页，界面不得当成总数。 */
  readonly totalKnown: boolean;
  /** 本页落在这个组里的记录数（外层组是内层之和），用于「本页 M 条」。 */
  readonly pageCount: number;
  /** 折叠与汇总用的稳定键（二维的叶子键包含两层维度）。 */
  readonly key: string;
  /** 本页落在这个组里的记录；外层组为空，记录在叶子上。 */
  readonly records: readonly CellViewRecord[];
  /** 二维分组的内层组；一维时为空数组。 */
  readonly children: readonly GroupNode[];
}

/**
 * 组键：字段 id 与存储值的规范文本。
 * 数组按 JSON 整体比较（多选/多值人员的桶就是数组整体），缺值与 null 同键。
 */
export function groupKeyOf(
  fieldIds: readonly string[],
  valueOf: (fieldId: string) => unknown,
): string {
  return fieldIds.map((fieldId) => fieldId + "=" + valueKeyOf(valueOf(fieldId))).join("|");
}

function valueKeyOf(value: unknown): string {
  if (value === undefined || value === null) return "null";
  try {
    return JSON.stringify(value) ?? "null";
  } catch {
    // 循环引用之类不该出现在记录值里；退化成字符串仍能保持同一渲染内一致。
    return String(value);
  }
}

/** 组名的文本投影：注册表给空值返回空串时换成 EMPTY_GROUP_LABEL。 */
function labelOf(field: CellViewField, value: unknown): string {
  const text = fieldRegistry.get(field.type).toText(value, field).trim();
  return text === "" ? EMPTY_GROUP_LABEL : text;
}

/** 摘要一条对应的叶子组键：二维用 key（叶子标识），一维用 value。 */
function summaryKeyOf(fieldIds: readonly string[], summary: GroupSummary): string | null {
  if (summary.key !== undefined) {
    return groupKeyOf(fieldIds, (fieldId) => summary.key?.[fieldId]);
  }
  if (summary.field_id === undefined || fieldIds.length !== 1) return null;
  return groupKeyOf(fieldIds, (fieldId) => (fieldId === summary.field_id ? summary.value : null));
}

/** 摘要一条对应的外层组键：二维时从 key 取外层维度，一维时就是叶子键。 */
function summaryOuterKeyOf(fieldIds: readonly string[], summary: GroupSummary): string | null {
  const outerId = fieldIds[0];
  if (outerId === undefined) return null;
  if (summary.key !== undefined && outerId in summary.key) {
    return groupKeyOf([outerId], (fieldId) => summary.key?.[fieldId]);
  }
  if (summary.field_id !== outerId) return null;
  return groupKeyOf([outerId], () => summary.value);
}

interface DraftGroup {
  fieldId: string;
  value: unknown;
  label: string;
  key: string;
  records: CellViewRecord[];
  children: DraftGroup[];
  childrenByKey: Map<string, DraftGroup>;
}

function draftOf(field: CellViewField, value: unknown, key: string): DraftGroup {
  return {
    fieldId: field.id,
    value,
    label: labelOf(field, value),
    key,
    records: [],
    children: [],
    childrenByKey: new Map(),
  };
}

/**
 * 把一页 items 折成组树。
 *
 * `groupFieldIds` 里有字段在当前表字段列表里找不到时（配置降级、字段被删）该维度丢弃；
 * 全部维度都不可用就不分组，页面按平铺表格以外的空态处理（服务端同时给 warnings）。
 */
export function buildGroups(
  fields: readonly CellViewField[],
  groupFieldIds: readonly string[],
  records: readonly CellViewRecord[],
  summaries: readonly GroupSummary[] = [],
): GroupNode[] {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const dimensions = groupFieldIds
    .map((fieldId) => byId.get(fieldId))
    .filter((field): field is CellViewField => field !== undefined)
    .slice(0, 2);
  const fieldIds = dimensions.map((field) => field.id);
  if (fieldIds.length === 0) return [];

  // 摘要计数：叶子按完整键、外层按外层键各记一份。外层单独累计，
  // 这样翻到组的中段时外层条数仍是全量而不是本页那一段（后端 groups 是全量摘要）。
  const leafCounts = new Map<string, number>();
  const outerCounts = new Map<string, number>();
  for (const summary of summaries) {
    const count = summary.count;
    if (typeof count !== "number") continue;
    const key = summaryKeyOf(fieldIds, summary);
    if (key !== null) leafCounts.set(key, count);
    const outerKey = summaryOuterKeyOf(fieldIds, summary);
    if (outerKey !== null) outerCounts.set(outerKey, (outerCounts.get(outerKey) ?? 0) + count);
  }

  const drafts: DraftGroup[] = [];
  const byOuterKey = new Map<string, DraftGroup>();
  for (const record of records) {
    const values = fieldIds.map((fieldId) => record.values[fieldId] ?? null);
    const outerField = dimensions[0];
    if (outerField === undefined) break;
    const outerKey = groupKeyOf([outerField.id], () => values[0]);
    let outer = byOuterKey.get(outerKey);
    if (outer === undefined) {
      outer = draftOf(outerField, values[0], outerKey);
      byOuterKey.set(outerKey, outer);
      drafts.push(outer);
    }
    const innerField = dimensions[1];
    if (innerField === undefined) {
      outer.records.push(record);
      continue;
    }
    const leafKey = groupKeyOf(fieldIds, (fieldId) => record.values[fieldId] ?? null);
    let inner = outer.childrenByKey.get(leafKey);
    if (inner === undefined) {
      inner = draftOf(innerField, values[1], leafKey);
      outer.childrenByKey.set(leafKey, inner);
      outer.children.push(inner);
    }
    inner.records.push(record);
  }

  const finalize = (draft: DraftGroup): GroupNode => {
    if (draft.children.length === 0) {
      return {
        fieldId: draft.fieldId,
        value: draft.value,
        label: draft.label,
        key: draft.key,
        records: draft.records,
        children: [],
        count: leafCounts.get(draft.key) ?? draft.records.length,
        totalKnown: leafCounts.has(draft.key),
        pageCount: draft.records.length,
      };
    }
    const children = draft.children.map(finalize);
    const pageCount = children.reduce((total, child) => total + child.pageCount, 0);
    return {
      fieldId: draft.fieldId,
      value: draft.value,
      label: draft.label,
      key: draft.key,
      records: [],
      children,
      count:
        outerCounts.get(draft.key) ?? children.reduce((total, child) => total + child.count, 0),
      totalKnown: outerCounts.has(draft.key),
      pageCount,
    };
  };

  return drafts.map(finalize);
}

/**
 * 组头条数文案（票 17 的统一口径）：组头取摘要里的全量，表体只列当前页；
 * 两者不同时注明「本页 M 条」，没有摘要时只写本页——不把本页当总数。
 */
export function groupCountLabel(
  node: Pick<GroupNode, "count" | "totalKnown" | "pageCount">,
): string {
  if (!node.totalKnown) return "本页 " + node.pageCount + " 条";
  if (node.count === node.pageCount) return node.count + " 条";
  return node.count + " 条 · 本页 " + node.pageCount + " 条";
}

/**
 * 聚合桶 → 组键的求和值。
 *
 * 指标键是后端的 `<fn>:<字段 ID>`（docs/queries.md「聚合与分组」），求和值按规范十进制返回，
 * 也可能为 null（该组没有数值）。桶键与组键用同一套规范文本，所以两层分组也能对上叶子组。
 */
export function sumsByGroupKey(
  groupFieldIds: readonly string[],
  buckets: readonly AggregateBucket[],
  metricField: string,
): Map<string, number | null> {
  const metricKey = "sum:" + metricField;
  const sums = new Map<string, number | null>();
  for (const bucket of buckets) {
    const metric = bucket.metrics?.[metricKey];
    const key = groupKeyOf(groupFieldIds, (fieldId) => bucket.key?.[fieldId]);
    if (typeof metric === "number" && Number.isFinite(metric)) {
      sums.set(key, metric);
    } else if (metric === null) {
      sums.set(key, null);
    } else if (typeof metric === "string" && metric.trim() !== "") {
      const parsed = Number(metric);
      if (Number.isFinite(parsed)) sums.set(key, parsed);
    }
  }
  return sums;
}
