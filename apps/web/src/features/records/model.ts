/**
 * 记录页的视图模型：把契约 DTO 翻译成网格的「字段 + 记录 + 只读原因」。
 * 可写性后端仍未下发（docs/backend-gaps.md G1）：默认按只读；只有用户显式试写、
 * 或服务端用 403 明确拒绝后，才带上只读原因。
 */
import type { CellViewField, CellViewRecord } from "@/grid/types";
import type { Field, RecordRow } from "@/lib/contract";

export const UNKNOWN_WRITABILITY_REASON = "可写性未下发（G1）：暂按只读";

/** 这些字段类型还没有编辑形态（G9）：可读但不可写。 */
const READ_ONLY_TYPES = new Set(["formula", "attachment", "location", "stage", "button", "lookup"]);

export interface RecordsModelOptions {
  writeEnabled: boolean;
  readOnlyReason?: string | null;
}

export interface RecordsModel {
  fields: CellViewField[];
  records: CellViewRecord[];
  versions: Map<string, number | undefined>;
}

function kindOf(field: Field): CellViewField["kind"] {
  if (field.type === "date") return "date";
  if (field.type === "single_select") return "select";
  return "text";
}

export function cellText(value: unknown): string {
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

function fieldReadOnlyReason(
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

export function buildRecordsModel(
  fields: Field[],
  records: RecordRow[],
  options: RecordsModelOptions,
): RecordsModel {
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

  const viewFields: CellViewField[] = columns.map((field) => ({
    id: field.id,
    name: field.name ?? field.id,
    kind: kindOf(field),
    options: (field.options ?? []).map((option) => option.name ?? "").filter((name) => name !== ""),
    readOnlyReason: fieldReadOnlyReason(field, options.writeEnabled, tableReason),
  }));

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
