/**
 * 网格模块的接缝：单元格视图模型。
 * 模块只声明渲染与交互需要什么，不声明数据从哪来；mock 与未来的生成 DTO 在 adapter 里映射到这里。
 */
/**
 * 字段类型：取值来自契约的 FieldType，以字符串开放——新增类型只注册、不改内核。
 * 具体类型的渲染与编辑入口由 grid/fields/registry 分派，网格内核不 switch 类型。
 */
export type FieldType = string;

/** 选项的存储值与显示名分开：记录里存 ID，名称来自字段声明，渲染时按 ID 匹配（grid/format.ts）。 */
export interface CellViewFieldOption {
  id: string;
  name: string;
}

export interface CellViewField {
  id: string;
  name: string;
  /** 契约字段类型原值；不再折叠成渲染 kind。 */
  type: FieldType;
  /** 字段声明的选项集合；值的选项 ID 与名称分开携带，渲染时按注册表的规则投影。 */
  options: CellViewFieldOption[];
  /**
   * 类型相关属性的原始集合（契约 Field.property）：number 的 precision、date 的 format 等。
   * 网格不解释它，需要具体属性的注册与编辑器自行读取。
   */
  property?: Readonly<Record<string, unknown>>;
  /** 列宽（像素）；由视图模型给，内核不按字段名猜宽度。缺省时用内核的默认刻度。 */
  width?: number;
  /** 字段级只读原因；来源是服务端下发的可写性与字段类型是否有编辑形态（docs/backend-gaps.md G1）。 */
  readOnlyReason?: string;
}

export interface CellViewRecord {
  id: string;
  /** 以字段 id 为键的原始 JSON 值；渲染与提交形态由字段注册表负责，网格不做字符串化。 */
  values: Record<string, unknown>;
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

/** 某个字段上的写失败原因：422 `validation.invalid` 的 details.fields[] 映射后的形态。 */
export interface CellFieldError {
  fieldId: string;
  message: string;
}

/** 一次提交意图：编辑会话产出的原始值，由数据层决定写回通道。 */
export interface CellCommitIntent {
  recordId: string;
  fieldId: string;
  value: unknown;
}

/**
 * 一次提交的结果：写成功不带原因，被拒时带回可显示的原因（13 条约定第 2 款的回滚路径）。
 * 网格与数据访问层共用这一个形状——两边各写一份会漂成两种「被拒」语义。
 * 逐字段原因与字段级只读是可选的：只有后端明确给了才出现，缺省时沿用整条原因。
 */
export type CellCommitResult =
  | { ok: true }
  | {
      ok: false;
      reason: string;
      /** 逐字段原因：落到具体单元格与弹层，草稿留给用户改。 */
      fieldErrors?: readonly CellFieldError[];
      /** 服务端判定不可写的字段（422 field.readonly）：归入这些格的只读原因。 */
      readOnlyFields?: readonly string[];
    };
