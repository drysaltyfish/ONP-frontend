import type { CellViewField, CellViewRecord } from "./types";

/**
 * 写权限判定：只读是数据，不是样式（docs/agents/frontend-conventions.md 第 13 条）。
 *
 * 可写性后端没有下发（docs/backend-gaps.md G1），因此未知按可写处理——只有带具体原因的
 * 「已知只读」才拦编辑：字段类型没有编辑形态、或服务端 403 之后整表降级
 * （docs/adr/0010）。行级原因压过字段级原因，判定结果只在这里产生。
 */
export type CellWriteAccess = { writable: true } | { writable: false; reason: string };

export function writeAccess(
  record: CellViewRecord | undefined,
  field: CellViewField | undefined,
): CellWriteAccess {
  // 判定依据缺失（还没有记录/字段）不是只读的证据：按可写处理，把失败留给服务端。
  if (record === undefined || field === undefined) return { writable: true };
  const reason = record.rowReadOnlyReason ?? field.readOnlyReason;
  if (reason === undefined) return { writable: true };
  // 空字符串不是原因，视同未知。
  if (reason.trim() === "") return { writable: true };
  return { writable: false, reason };
}
