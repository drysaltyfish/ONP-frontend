import type { CellViewField, CellViewRecord } from "./types";

/**
 * 写权限判定：只读是数据，不是样式（docs/agents/frontend-conventions.md 第 13 条）。
 *
 * 可写性后端没有下发（docs/backend-gaps.md G1），因此未知按可写处理——只有带具体原因的
 * 「已知只读」才拦编辑：字段类型没有编辑形态、或服务端 403 之后整表降级
 * （docs/adr/0010）。行级原因压过字段级原因，判定结果只在这里产生。
 *
 * 「判定依据缺失也按可写」是刻意的取舍，不是遗漏：拿不到记录/字段时返回可写，
 * 把失败留给服务端 403，与 ADR-0010 的乐观编辑一致。改成显式的「未知」态会波及
 * 渲染层（aria-readonly、说明文本、弹层表单）并让「未知」与「可写」两套分支长期并存，
 * 本票不动；若将来服务端下发可写性，判定函数整体换成三态、由这里唯一的入口承担。
 *
 * 调用点只有三处，且都在这条链上：Grid 的单元格渲染（aria-readonly 与说明文本）、
 * CellSheet 的表单与只读说明、编辑会话 reducer 的 begin 守卫。页面级代码不得自行判权限。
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
