/**
 * 网格模块的接缝：单元格视图模型。
 * 模块只声明渲染与交互需要什么，不声明数据从哪来；mock 与未来的生成 DTO 在 adapter 里映射到这里。
 */
export type FieldKind = "text" | "select" | "date";

export interface CellViewField {
  id: string;
  name: string;
  kind: FieldKind;
  options: string[];
  /** 字段级只读原因；来源是服务端下发的可写性（docs/backend-gaps.md G1）。 */
  readOnlyReason?: string;
}

export interface CellViewRecord {
  id: string;
  /** 以字段 id 为键的原始值，渲染层不做业务解释。 */
  values: Record<string, string>;
  /** 行级只读原因；它与字段级原因各自独立，合并规则属于判定函数。 */
  rowReadOnlyReason?: string;
}
