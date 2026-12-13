import type { CellViewField, CellViewRecord } from "./types";

/**
 * 写权限判定：只读是数据，不是样式（docs/agents/frontend-conventions.md 第 13 条）。
 *
 * 判定顺序（先到先得）：
 * 1. 行级只读原因——服务端 403 之后的整表降级，压过其余（docs/adr/0010）；
 * 2. 服务端下发的行级可写性 can_write=false（后端 ADR-0017，docs/adr/0017-backend）；
 * 3. 服务端当场判定这个字段不可写（写响应 422 field.readonly，票 m2-frontend-03）；
 * 4. 字段类型没有编辑形态（公式、附件等，本地已知）；
 * 5. 服务端下发的字段可写集合 fields_writable 不含该字段。
 *
 * 两个服务端字段都缺省时按可写处理——缺省读作「服务端没给」，不读作「服务端说可写」，
 * 乐观编辑、把失败留给 403 的取舍见 docs/adr/0010。判定结果只在这里产生，调用点只有
 * Grid 的单元格渲染、CellSheet 与编辑会话 reducer 的 begin 守卫；页面级代码不得自行判权限。
 */
export type CellWriteAccess = { writable: true } | { writable: false; reason: string };

/** can_write=false 的可读说明：不替服务端解释原因，只说明这一行不能改。 */
export const ROW_NOT_WRITABLE_REASON = "当前主体不能更新这一行";

/** 字段不在 fields_writable 里的可读说明。 */
export const FIELD_NOT_WRITABLE_REASON = "当前主体不能更新这个字段";

function nonEmpty(reason: string | undefined): string | null {
  if (reason === undefined) return null;
  return reason.trim() === "" ? null : reason;
}

/**
 * 行级写入判定：只看这一行能不能更新，不看字段集合。
 * 记录页的新建/删除入口用它（删除是整行的动作，字段级可写集合不参与），
 * 单元格判定在它之上再叠字段原因——判定只有这一处，调用点不自行拼。
 */
export function rowWriteAccess(record: CellViewRecord): CellWriteAccess {
  const rowReason = nonEmpty(record.rowReadOnlyReason);
  if (rowReason !== null) return { writable: false, reason: rowReason };

  // 服务端明确说这一行不能更新；它比字段订阅更先决。
  if (record.canWrite === false) return { writable: false, reason: ROW_NOT_WRITABLE_REASON };
  return { writable: true };
}

/**
 * @param serverReason 服务端当场判定这个字段只读时给的原因（写响应里回来的）；
 *   它比本地登记的类型原因更新，因此排在字段自身原因之前。
 */
export function writeAccess(
  record: CellViewRecord | undefined,
  field: CellViewField | undefined,
  serverReason?: string,
): CellWriteAccess {
  // 判定依据缺失（还没有记录/字段）不是只读的证据：按可写处理，把失败留给服务端。
  if (record === undefined || field === undefined) return { writable: true };

  const row = rowWriteAccess(record);
  if (!row.writable) return row;

  const serverFieldReason = nonEmpty(serverReason);
  if (serverFieldReason !== null) return { writable: false, reason: serverFieldReason };

  const fieldReason = nonEmpty(field.readOnlyReason);
  if (fieldReason !== null) return { writable: false, reason: fieldReason };

  // 服务端下发了可写集合就以它为准：集合已排除服务端维护字段，与写路径接受集合相同。
  if (record.writableFields !== undefined && !record.writableFields.has(field.id)) {
    return { writable: false, reason: FIELD_NOT_WRITABLE_REASON };
  }

  return { writable: true };
}
