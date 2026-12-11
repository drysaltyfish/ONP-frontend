import type { CellViewField, CellViewRecord } from "./types";

/**
 * 写权限判定：只读是数据，不是样式（docs/agents/frontend-conventions.md 第 13 条）。
 * 后端下发的可写性（docs/backend-gaps.md G1）以「只读原因」的形态进入视图模型；
 * 行级原因压过字段级原因，判定结果只在这里产生。
 */
export type CellWriteAccess = { writable: true } | { writable: false; reason: string };

/** 判定依据缺失或含糊时的统一说明：未知一律按只读处理。 */
export const UNKNOWN_WRITE_ACCESS_REASON = "无法判定写权限：按只读处理";

export function writeAccess(
  record: CellViewRecord | undefined,
  field: CellViewField | undefined,
): CellWriteAccess {
  if (record === undefined || field === undefined) {
    return { writable: false, reason: UNKNOWN_WRITE_ACCESS_REASON };
  }
  const reason = record.rowReadOnlyReason ?? field.readOnlyReason;
  if (reason === undefined) return { writable: true };
  if (reason.trim() === "") return { writable: false, reason: UNKNOWN_WRITE_ACCESS_REASON };
  return { writable: false, reason };
}
