import type { CellViewField } from "./types";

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
  const unknown = "未知选项：" + value;
  return field.options.includes(value) ? value : unknown;
}
