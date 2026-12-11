import type { Field, RecordRow } from "@/lib/contract";

import type { CellViewField, CellViewRecord, FieldKind } from "../types";

/**
 * 契约 DTO → 单元格视图模型：网格模块的 DTO adapter（grid-kernel spec「两个 adapter 证明接缝是真的」）。
 * 生成类型的别名收在 lib/contract.ts，这里只搬运，不判断业务语义。
 * 可写性后端仍未下发（docs/backend-gaps.md G1）：默认按只读；只有服务端 403 之后才带上具体原因。
 */

export const UNKNOWN_WRITABILITY_REASON = "可写性未下发（G1）：暂按只读";

/** 这些字段类型还没有编辑形态（G9）：可读但不可写。 */
const READ_ONLY_TYPES = new Set(["formula", "attachment", "location", "stage", "button", "lookup"]);

export interface RecordMappingOptions {
  /** 用户是否显式试写；未开启时整表只读并说明原因。 */
  writeEnabled: boolean;
  /** 服务端拒绝写（403）给出的原因，压过默认文案。 */
  readOnlyReason?: string | null;
}

export interface RecordViewModel {
  fields: CellViewField[];
  records: CellViewRecord[];
  /** 记录 id → 版本号；写入的乐观锁基线，缺失时调用方按不可提交处理。 */
  versions: Map<string, number | undefined>;
}

function kindOf(field: Field): FieldKind {
  if (field.type === "date") return "date";
  if (field.type === "single_select") return "select";
  return "text";
}

/** 单元格值的文本形态：网格只渲染文本，数组与对象在这里收敛。 */
function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(cellText).join("、");
  if (typeof value === "object") {
    const label = (value as { label?: unknown }).label;
    if (typeof label === "string") return label;
  }
  return "";
}

function readOnlyReasonOf(
  field: Field,
  writeEnabled: boolean,
  tableReason: string | undefined,
): string | undefined {
  if (!writeEnabled) return tableReason;
  if (field.type !== undefined && READ_ONLY_TYPES.has(field.type)) {
    return "字段类型暂不支持编辑：只读";
  }
  return undefined;
}

/**
 * 字段 → 列。被响应裁剪的字段已经在调用方过滤；这里决定列的顺序无关，顺序由 toViewModel 统一排。
 */
function toViewField(
  field: Field & { id: string },
  options: RecordMappingOptions,
  tableReason: string | undefined,
): CellViewField {
  return {
    id: field.id,
    name: field.name ?? field.id,
    kind: kindOf(field),
    options: (field.options ?? []).map((option) => option.name ?? "").filter((name) => name !== ""),
    readOnlyReason: readOnlyReasonOf(field, options.writeEnabled, tableReason),
  };
}

/**
 * 一次翻译三件事：列（字段）、行（记录值）与每条记录的版本。
 * 行级只读原因只落在记录上，不混进单元格值。
 */
export function toViewModel(
  fields: Field[],
  records: RecordRow[],
  options: RecordMappingOptions,
): RecordViewModel {
  const omitted = new Set<string>();
  for (const record of records) {
    for (const fieldId of record.fields_omitted ?? []) omitted.add(fieldId);
  }

  const columns = fields
    .filter((field): field is Field & { id: string } => field.id !== undefined)
    .filter((field) => !omitted.has(field.id))
    .sort((left, right) => (left.position ?? 0) - (right.position ?? 0));

  const tableReason =
    options.readOnlyReason ?? (options.writeEnabled ? undefined : UNKNOWN_WRITABILITY_REASON);
  const viewFields = columns.map((field) => toViewField(field, options, tableReason));

  const viewRecords: CellViewRecord[] = records.map((record, index) => ({
    id: record.id ?? "row-" + index,
    values: Object.fromEntries(
      viewFields.map((field) => [field.id, cellText(record.data?.[field.id])]),
    ),
    rowReadOnlyReason: tableReason,
  }));

  const versions = new Map<string, number | undefined>();
  for (const record of records) {
    if (record.id !== undefined) versions.set(record.id, record.version);
  }

  return { fields: viewFields, records: viewRecords, versions };
}
