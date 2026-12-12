import type { CellCommitResult, CellFieldError } from "./types";

/**
 * 后端写失败信封 → 网格接缝（CellCommitResult）的映射。
 *
 * details.fields[] 有两种形态（后端 internal/platform/errs）：
 * - validation.invalid：`[{ field, reason }]`；
 * - field.readonly：字段 ID 数组。
 * 形状不认识时按「没有逐字段信息」处理：整条原因照旧显示，不猜字段归属。
 */
export interface ApiFailure {
  code: string;
  message: string;
  details?: unknown;
}

/** 字段级只读的可读原因：服务端给的是英文（server-assigned fields are read-only），界面用中文。 */
export const SERVER_FIELD_READ_ONLY_REASON = "服务端维护的字段不能改：只读";

function fieldsOf(details: unknown): unknown[] {
  if (details === null || typeof details !== "object") return [];
  const fields = (details as { fields?: unknown }).fields;
  return Array.isArray(fields) ? fields : [];
}

/** validation.invalid 的一条逐字段原因：字段名必有，原因缺省为空串。 */
export interface ValidationFieldEntry {
  field: string;
  reason: string;
}

/**
 * 422 details.fields[] 的条目解析：缺 field 的条目丢弃，不猜它属于哪一列。
 * 网格接缝（逐字段写失败）与字段维护文案（422 的逐项原因）共用这一份。
 */
export function validationFieldEntriesOf(details: unknown): ValidationFieldEntry[] {
  const entries: ValidationFieldEntry[] = [];
  for (const entry of fieldsOf(details)) {
    if (entry === null || typeof entry !== "object") continue;
    const { field, reason } = entry as { field?: unknown; reason?: unknown };
    if (typeof field !== "string" || field === "") continue;
    entries.push({ field, reason: typeof reason === "string" ? reason : "" });
  }
  return entries;
}

/** validation.invalid 的逐字段原因；缺 field 的条目丢弃，不猜它属于哪一列。 */
export function fieldErrorsOf(details: unknown): CellFieldError[] {
  return validationFieldEntriesOf(details).map((entry) => ({
    fieldId: entry.field,
    message: entry.reason,
  }));
}

/** field.readonly 的字段 ID 列表；重复与空值去掉，顺序按服务端给的来。 */
export function readOnlyFieldIdsOf(details: unknown): string[] {
  const ids: string[] = [];
  for (const entry of fieldsOf(details)) {
    if (typeof entry !== "string" || entry === "") continue;
    if (!ids.includes(entry)) ids.push(entry);
  }
  return ids;
}

/**
 * 把一次写失败翻成网格接缝：field.readonly 归入字段级只读，其余带上逐字段原因。
 * 没有逐字段信息时只带原因——空数组会让人以为「后端说了这里没问题」。
 */
export function cellCommitFailureOf(error: ApiFailure): CellCommitResult {
  if (error.code === "field.readonly") {
    const readOnlyFields = readOnlyFieldIdsOf(error.details);
    if (readOnlyFields.length > 0) return { ok: false, reason: error.message, readOnlyFields };
    return { ok: false, reason: error.message };
  }
  const fieldErrors = fieldErrorsOf(error.details);
  if (fieldErrors.length > 0) return { ok: false, reason: error.message, fieldErrors };
  return { ok: false, reason: error.message };
}
