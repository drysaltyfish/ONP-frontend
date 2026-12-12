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
  /** 列宽（像素）；由视图模型给，内核不按字段名猜宽度。缺省时用内核的默认刻度。 */
  width?: number;
  /** 字段级只读原因；来源是服务端下发的可写性（docs/backend-gaps.md G1）。 */
  readOnlyReason?: string;
}

export interface CellViewRecord {
  id: string;
  /** 以字段 id 为键的原始值，渲染层不做业务解释。 */
  values: Record<string, string>;
  /** 行级只读原因；它与字段级原因各自独立，合并规则属于判定函数。 */
  rowReadOnlyReason?: string;
  /**
   * 服务端下发的行级可写性（can_write，docs/adr/0017-backend）。
   * 缺省表示服务端没给，按可写处理（乐观编辑，docs/adr/0010）；false 才是明确的行只读。
   */
  canWrite?: boolean;
  /**
   * 服务端下发的字段级可写集合（fields_writable）。缺省表示没给；给了就以此为准，
   * 集合外的字段只读——它已经排除了服务端维护字段，与写路径的接受集合相同。
   */
  writableFields?: ReadonlySet<string>;
}

/**
 * 一次提交的结果：写成功不带原因，被拒时带回可显示的原因（13 条约定第 2 款的回滚路径）。
 * 网格与数据访问层共用这一个形状——两边各写一份会漂成两种「被拒」语义。
 */
export type CellCommitResult = { ok: true } | { ok: false; reason: string };
