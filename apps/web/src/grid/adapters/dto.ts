import type { Field, RecordRow } from "@/lib/contract";

import type { CellViewField, CellViewRecord, FieldKind } from "../types";

/**
 * 契约 DTO → 单元格视图模型：网格模块的 DTO adapter（grid-kernel spec「两个 adapter 证明接缝是真的」）。
 * 生成类型的别名收在 lib/contract.ts，这里只搬运，不判断业务语义。
 *
 * 可写性由服务端随记录下发（can_write / fields_writable，后端 ADR-0017）：行级布尔与字段集合
 * 分别落到 CellViewRecord 上，判定在 access.ts。字段类型没有编辑形态、或 403 之后整表降级
 * 仍是本地已知的只读来源；两者都缺省时按可写处理（乐观编辑，docs/adr/0010）。
 */

/** 这些字段类型还没有编辑形态（G9）：可读但不可写。 */
const READ_ONLY_TYPES = new Set(["formula", "attachment", "location", "stage", "button", "lookup"]);

export interface RecordMappingOptions {
  /**
   * 服务端拒绝写（403）之后整表只读的原因；它落在每条记录上，压过字段级原因。
   * 必填无默认值：调用方忘了传就等于悄悄丢掉降级，写不出原因时显式传 null。
   */
  readOnlyReason: string | null;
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

function readOnlyReasonOf(field: Field): string | undefined {
  if (field.type !== undefined && READ_ONLY_TYPES.has(field.type)) {
    return "字段类型暂不支持编辑：只读";
  }
  return undefined;
}

/**
 * 字段 → 列。被响应裁剪的字段已经在调用方过滤；这里决定列的顺序无关，顺序由 toViewModel 统一排。
 */
function toViewField(field: Field & { id: string }): CellViewField {
  return {
    id: field.id,
    name: field.name ?? field.id,
    kind: kindOf(field),
    options: (field.options ?? []).map((option) => option.name ?? "").filter((name) => name !== ""),
    readOnlyReason: readOnlyReasonOf(field),
  };
}

/**
 * 一次翻译三件事：列（字段）、行（记录值）与每条记录的版本。
 * 行级只读原因（403 降级）只落在记录上，不混进单元格值。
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

  const tableReason = options.readOnlyReason ?? undefined;
  const viewFields = columns.map((field) => toViewField(field));

  const viewRecords: CellViewRecord[] = records.map((record, index) => ({
    id: record.id ?? "row-" + index,
    values: Object.fromEntries(
      viewFields.map((field) => [field.id, cellText(record.data?.[field.id])]),
    ),
    rowReadOnlyReason: tableReason,
    canWrite: record.can_write,
    writableFields:
      record.fields_writable === undefined ? undefined : new Set(record.fields_writable),
  }));

  const versions = new Map<string, number | undefined>();
  for (const record of records) {
    if (record.id !== undefined) versions.set(record.id, record.version);
  }

  return { fields: viewFields, records: viewRecords, versions };
}
