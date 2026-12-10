/** PoC 的领域类型：只覆盖文本 / 单选 / 日期三种字段，够验证渲染与编辑接缝。 */
export type FieldKind = "text" | "select" | "date";

export interface GridField {
  id: string;
  name: string;
  kind: FieldKind;
  options: string[];
  readOnlyReason?: string;
}

export interface GridRecord {
  id: string;
  cells: Record<string, string>;
  rowReadOnlyReason?: string;
}
