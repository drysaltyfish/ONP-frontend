import type { GridField } from "@/features/grid/types";
import { formatDateCell, formatSelectCell } from "@/lib/grid/format";

// 渲染器只接收「字段 + 值」：它不知道自己在第几行第几列，
// 将来做卡片视图时可以原样复用（docs/adr/0008 的约束）。
export function CellContent({ field, value }: { field: GridField; value: string }) {
  if (field.kind === "date") return <span className="tabular-nums">{formatDateCell(value)}</span>;
  if (field.kind === "select") return <span>{formatSelectCell(value, field)}</span>;
  return <span className="truncate">{value}</span>;
}
