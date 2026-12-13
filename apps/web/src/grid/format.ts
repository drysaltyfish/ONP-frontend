import type { CellViewField } from "./types";

/** 空值的统一占位：所有只读渲染都经过它，界面上不出现 undefined 或空白。 */
export const EMPTY_CELL_TEXT = "-";

/** 用户 ID 只显示尾段时保留的字符数：完整 ID 放 title，界面不被长 ID 撑爆。 */
const READABLE_ID_LENGTH = 8;

/**
 * 原始 JSON 值的文本投影：复制、无障碍名称与搜索摘要用它，不参与渲染决策。
 * 数组用顿号连接、对象取 label 或 name；仍未识别的对象给 JSON 文本，避免静默丢值。
 */
export function formatRawCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(formatRawCell).join("、");
  if (typeof value === "object") {
    const record = value as { label?: unknown; name?: unknown };
    if (typeof record.label === "string") return record.label;
    if (typeof record.name === "string") return record.name;
    try {
      return JSON.stringify(value);
    } catch {
      return "";
    }
  }
  return "";
}

/** 编辑器草稿的初始文本：字符串原样，其它形态走原始值投影（日期等存的是规范文本）。 */
export function formatDraftCell(value: unknown): string {
  return typeof value === "string" ? value : formatRawCell(value);
}

/** 规范日期/时间文本的解析：日期之后的时间部分可选，存储值带不带时间都能解析。 */
const DATE_PARTS = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/;

/** 日期显示成斜杠形态；解析不了的值原样返回，不吞掉用户看到的内容。 */
export function formatDateCell(value: string): string {
  if (value === "") return "";
  const matched = DATE_PARTS.exec(value);
  if (matched === null) return value;
  return matched[1] + "/" + matched[2] + "/" + matched[3];
}

/**
 * 日期时间显示：存储值是 UTC，默认直接展示存储的 UTC 时刻；
 * 字段声明了时区时按该时区换算，设备本地时区不参与，保证同一数据在哪台设备上都一样。
 */
export function formatDateTimeCell(value: string, timezone?: string): string {
  if (value === "") return "";
  if (timezone !== undefined && timezone !== "") return formatZonedDateTime(value, timezone);
  const matched = DATE_PARTS.exec(value);
  if (matched === null) return value;
  if (matched[4] === undefined || matched[5] === undefined) return formatDateCell(value);
  return formatDateCell(value) + " " + matched[4] + ":" + matched[5];
}

function formatZonedDateTime(value: string, timezone: string): string {
  // 只有日期的值没有时区可换算，按日期显示。
  if (!/[T ]\d{2}:\d{2}/.test(value)) return formatDateCell(value);
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return value;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(instant);
    const pick = (type: string): string => parts.find((part) => part.type === type)?.value ?? "";
    return (
      pick("year") +
      "/" +
      pick("month") +
      "/" +
      pick("day") +
      " " +
      pick("hour") +
      ":" +
      pick("minute")
    );
  } catch {
    // 认不出的时区名不报错：退回 UTC 展示，保持可读优先。
    return formatDateTimeCell(value);
  }
}

/** 日期字段的精度/时区声明：认不出的形态按后端默认（date、UTC）。 */
export function dateFormatOf(field: CellViewField): "date" | "datetime" {
  return field.property?.["format"] === "datetime" ? "datetime" : "date";
}

export function dateTimezoneOf(field: CellViewField): string | undefined {
  const timezone = field.property?.["timezone"];
  return typeof timezone === "string" && timezone !== "" ? timezone : undefined;
}

/** 日期字段的只读文本：按字段声明的格式显示；值里带时间时也显示时间，不静默截掉。 */
export function formatDateValue(value: unknown, field: CellViewField): string {
  if (typeof value !== "string") return formatRawCell(value);
  if (value === "") return "";
  if (dateFormatOf(field) === "datetime" || /[T ]\d{2}:\d{2}/.test(value)) {
    return formatDateTimeCell(value, dateTimezoneOf(field));
  }
  return formatDateCell(value);
}

/** 系统时间字段（created_time / updated_time）的只读文本：存储值是 UTC RFC3339。 */
export function formatTimestampCell(value: unknown): string {
  return typeof value === "string" ? formatDateTimeCell(value) : formatRawCell(value);
}

/**
 * 字段声明的精度（契约里是 0–6 的整数）；没声明时返回 undefined。
 * 显示要按后端默认值 0 补零，提交时不补零只舍入（票 m2-frontend-03），两种用途不能共用同一个默认值。
 */
export function declaredNumberPrecision(field: CellViewField): number | undefined {
  const precision = field.property?.["precision"];
  if (typeof precision !== "number" || !Number.isFinite(precision)) return undefined;
  return Math.min(Math.max(Math.trunc(precision), 0), 6);
}

/** 数字字段精度：契约里是 0–6 的整数，认不出时按后端的默认值 0。 */
export function numberPrecision(field: CellViewField): number {
  return declaredNumberPrecision(field) ?? 0;
}

/**
 * 数字的只读投影：按字段精度补零、按千分位分组；认不出的形态原样返回。
 * 精度只补零、不截断：后端已按精度归一化，多出来的小数位宁可显示也不静默丢弃。
 */
export function formatNumberCell(value: unknown, precision: number): string {
  if (value === null || value === undefined) return "";
  let text = "";
  if (typeof value === "string") text = value.trim();
  else if (typeof value === "number" && Number.isFinite(value)) text = String(value);
  if (text === "") return "";
  const matched = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (matched === null) return text;
  const sign = matched[1] ?? "";
  const integer = matched[2] ?? "";
  const fraction = matched[3] ?? "";
  const digits = Number.isFinite(precision) ? Math.min(Math.max(Math.trunc(precision), 0), 6) : 0;
  const decimals = fraction.length >= digits ? fraction : fraction.padEnd(digits, "0");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return sign + grouped + (decimals === "" ? "" : "." + decimals);
}

/** 单选值存的是选项 ID；按 ID 找名称，未知 ID 保留可读提示，不显示成空白。 */
export function formatSelectCell(value: string, field: CellViewField): string {
  if (value === "") return "";
  const option = field.options.find((candidate) => candidate.id === value);
  return option === undefined ? "未知选项：" + value : option.name;
}

/** 多选值是选项 ID 数组；未知 ID 逐项标记，不静默丢值。 */
export function formatMultiSelectCell(value: unknown, field: CellViewField): string {
  if (!Array.isArray(value)) return formatRawCell(value);
  return value
    .map((item) => (typeof item === "string" ? formatSelectCell(item, field) : formatRawCell(item)))
    .join("、");
}

/** 复选框显示成是/否；其它形态走原值投影。 */
export function formatCheckboxCell(value: unknown): string {
  if (value === true) return "是";
  if (value === false) return "否";
  return formatRawCell(value);
}

function readableId(id: string): string {
  const trimmed = id.trim();
  if (trimmed.length <= READABLE_ID_LENGTH) return trimmed;
  return "…" + trimmed.slice(-READABLE_ID_LENGTH);
}

/** 人员值的 ID 列表：单值是字符串，多值是字符串数组（接口契约）。 */
export function userIds(value: unknown): string[] {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? [] : [trimmed];
  }
  if (!Array.isArray(value)) return [];
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item === "string" && item.trim() !== "") ids.push(item.trim());
  }
  return ids;
}

/**
 * 人员字段的只读文本：用户 ID 尾段。
 * 值只有用户 ID——/users 是租户管理接口，普通成员可能读不到，渲染阶段不引入用户目录请求。
 */
export function formatUserCell(value: unknown): string {
  return userIds(value).map(readableId).join("、");
}

/** 人员字段的 title 文案：说明显示的是用户 ID，并保留完整值供追溯。 */
export function formatUserCellTitle(value: unknown): string {
  const ids = userIds(value);
  return ids.length === 0 ? "" : "用户 ID：" + ids.join("、");
}

function relationEntryText(entry: unknown): string {
  if (typeof entry === "string") return readableId(entry);
  if (entry === null || typeof entry !== "object") return formatRawCell(entry);
  const summary = entry as { id?: unknown; label?: unknown; dangling?: unknown };
  if (summary.dangling === true) return "悬空";
  if (typeof summary.label === "string" && summary.label !== "") return summary.label;
  // label 为 null 表示调用者读不到目标主字段；退回可读 ID，不把引用显示成空白。
  return typeof summary.id === "string" ? readableId(summary.id) : "";
}

/** 关联字段的只读文本：读响应是 {id,label,dangling} 摘要，单值与多值共用这一条投影。 */
export function formatRelationCell(value: unknown): string {
  if (Array.isArray(value)) return value.map(relationEntryText).join("、");
  return relationEntryText(value);
}

function lookupEntryText(entry: unknown): string {
  if (entry === null || typeof entry !== "object") return formatRawCell(entry);
  const summary = entry as { value?: unknown; dangling?: unknown };
  if (summary.dangling === true) return "悬空";
  return formatRawCell(summary.value);
}

/** 查找引用的只读文本：对端字段值的文本投影（只跳一层）；悬空时明确标记。 */
export function formatLookupCell(value: unknown): string {
  if (Array.isArray(value)) return value.map(lookupEntryText).join("、");
  return lookupEntryText(value);
}
