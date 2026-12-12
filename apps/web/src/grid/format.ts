import type { CellViewField } from "./types";

/**
 * 原始 JSON 值的文本投影：复制、无障碍名称与搜索摘要用它，不参与渲染决策。
 * 数组用顿号连接、对象取 label；认不出的形态返回空串（兜底注册据此保住原值）。
 */
export function formatRawCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(formatRawCell).join("、");
  if (typeof value === "object") {
    const label = (value as { label?: unknown }).label;
    if (typeof label === "string") return label;
  }
  return "";
}

/** 编辑器草稿的初始文本：字符串原样，其它形态走原始值投影（日期等存的是规范文本）。 */
export function formatDraftCell(value: unknown): string {
  return typeof value === "string" ? value : formatRawCell(value);
}

export function formatDateCell(value: string): string {
  if (value === "") return "";
  const parts = value.split("-");
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (!year || !month || !day) return value;
  return year + "/" + month + "/" + day;
}

export function formatSelectCell(value: string, field: CellViewField): string {
  if (value === "") return "";
  // 记录里存选项 ID、名称单独给；按 ID 显示名称的切换留给 m2-frontend-02，
  // 这里保持既有语义：值命中某个选项名称就原样展示，否则显式标记未知。
  const unknown = "未知选项：" + value;
  return field.options.some((option) => option.name === value) ? value : unknown;
}
