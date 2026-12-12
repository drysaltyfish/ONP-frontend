import type { ReactNode } from "react";

import { formatDateCell, formatRawCell, formatSelectCell } from "../format";
import type { CellViewField, FieldType } from "../types";

/**
 * 字段类型注册表：字段类型的唯一分派点。
 *
 * 网格、表单与筛选都只问它「这个类型怎么渲染、怎么提交、能用哪些算子」，
 * 不在调用方 switch(type)。新增字段类型 = 新增一条注册，不改内核。
 * 纯函数模块：注册是数据 + 纯函数，没有副作用；默认注册表在模块加载时构建一次。
 */

/** 编辑入口：行内输入、浮层（窄屏弹层、记录详情）、没有编辑形态。 */
export type FieldEditorEntry = "inline" | "sheet" | "none";

/** 筛选算子：与后端 FilterLeaf.op 的词汇表一致，白名单按字段类型给。 */
export type FieldFilterOperator =
  | "eq"
  | "neq"
  | "contains"
  | "starts_with"
  | "ends_with"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "between"
  | "is_empty"
  | "is_not_empty"
  | "has_member"
  | "has_any"
  | "has_all";

export interface FieldRegistration {
  readonly type: FieldType;
  /** 只读渲染：接收原始值，自己决定怎么显示（网格与卡片视图共用）。 */
  readonly render: (value: unknown, field: CellViewField) => ReactNode;
  /** 值 → 文本投影：复制、无障碍名称与搜索摘要用它。 */
  readonly toText: (value: unknown, field: CellViewField) => string;
  /** 输入 → 提交值归一化：编辑器草稿是字符串，提交前收敛成后端接受的原始形态。 */
  readonly normalize: (input: string, field: CellViewField) => unknown;
  /** 用哪种编辑入口；none 表示没有编辑形态。 */
  readonly editor: FieldEditorEntry;
  /** 是否可编辑；与 editor 矛盾（none 却可编辑）的注册会被拒绝。 */
  readonly editable: boolean;
  /** 筛选算子白名单；服务端仍按自己的矩阵做最终校验（422 兜底）。 */
  readonly filterOperators: readonly FieldFilterOperator[];
  /** 可转换目标类型：来自后端的字段类型转换白名单。 */
  readonly convertibleTo: readonly FieldType[];
  /** 不可编辑时的可读原因；可编辑类型不需要。 */
  readonly readOnlyReason?: string;
}

export interface FieldRegistry {
  /** 取类型对应的注册；未知类型返回兜底注册，不抛错、不静默丢值。 */
  get(type: FieldType): FieldRegistration;
  has(type: FieldType): boolean;
  /** 已注册的类型，顺序与注册顺序一致。 */
  readonly types: readonly FieldType[];
}

/**
 * 兜底注册：未知类型（未来的公式等）仍然显示原值文本，并带上明确的只读原因。
 * 用户故事 23：遇到不认识的字段类型时看到原值，而不是报错或空白。
 */
export const FALLBACK_FIELD_REGISTRATION: FieldRegistration = {
  type: "*",
  render: (value) => <span className="truncate">{formatRawCell(value)}</span>,
  toText: (value) => formatRawCell(value),
  normalize: (input) => input,
  editor: "none",
  editable: false,
  filterOperators: [],
  convertibleTo: [],
  readOnlyReason: "字段类型暂不支持编辑：只读",
};

/** 单选值：存的是选项 ID，名称在字段声明里；按名称显示的语义保持一致（票 m2-frontend-02 再收敛）。 */
function selectText(value: unknown, field: CellViewField): string {
  return typeof value === "string" ? formatSelectCell(value, field) : formatRawCell(value);
}

/** 日期值一律是规范文本（YYYY-MM-DD）；非字符串形态不猜测，按原值文本兜底。 */
function dateText(value: unknown): string {
  return typeof value === "string" ? formatDateCell(value) : formatRawCell(value);
}

/**
 * 日期输入归一化：接受 YYYY-MM-DD 与 YYYY/M/D，补零成后端接受的规范文本；
 * 认不出的输入原样提交，让服务端校验给出具体原因，而不是本地静默丢弃。
 */
function normalizeDateInput(input: string): string {
  const matched = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(input.trim());
  if (matched === null) return input;
  const year = matched[1];
  const month = matched[2];
  const day = matched[3];
  if (year === undefined || month === undefined || day === undefined) return input;
  return year + "-" + month.padStart(2, "0") + "-" + day.padStart(2, "0");
}

const TEXT_FIELD: FieldRegistration = {
  type: "text",
  render: (value) => <span className="truncate">{formatRawCell(value)}</span>,
  toText: (value) => formatRawCell(value),
  normalize: (input) => input,
  editor: "inline",
  editable: true,
  filterOperators: [
    "eq",
    "neq",
    "contains",
    "starts_with",
    "ends_with",
    "is_empty",
    "is_not_empty",
  ],
  convertibleTo: ["single_select", "multi_select"],
};

const SINGLE_SELECT_FIELD: FieldRegistration = {
  type: "single_select",
  render: (value, field) => <span>{selectText(value, field)}</span>,
  toText: (value, field) => selectText(value, field),
  // 单选提交的是选项 ID：草稿是字符串，原样提交；把名称翻回 ID 属于选项编辑器的职责。
  normalize: (input) => input,
  editor: "inline",
  editable: true,
  filterOperators: ["eq", "neq", "is_empty", "is_not_empty"],
  convertibleTo: ["text"],
};

const DATE_FIELD: FieldRegistration = {
  type: "date",
  render: (value) => <span className="tabular-nums">{dateText(value)}</span>,
  toText: (value) => dateText(value),
  normalize: (input) => normalizeDateInput(input),
  editor: "inline",
  editable: true,
  filterOperators: ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"],
  convertibleTo: ["text"],
};

/**
 * 从注册列表构建注册表：重复类型与矛盾声明直接报错，
 * 让「新类型只注册一处」这条约束在开发期就失效，而不是等到运行时随机覆盖。
 */
export function createFieldRegistry(registrations: readonly FieldRegistration[]): FieldRegistry {
  const byType = new Map<FieldType, FieldRegistration>();
  for (const registration of registrations) {
    if (registration.type === "") throw new Error("字段类型注册缺少类型名");
    if (byType.has(registration.type)) {
      throw new Error("字段类型重复注册：" + registration.type);
    }
    if (registration.editor === "none" && registration.editable) {
      throw new Error("字段类型声明矛盾：" + registration.type);
    }
    byType.set(registration.type, registration);
  }
  return {
    get: (type) => byType.get(type) ?? FALLBACK_FIELD_REGISTRATION,
    has: (type) => byType.has(type),
    types: Object.freeze([...byType.keys()]),
  };
}

/** 默认注册表：W1 只注册现有三类字段，其余类型走兜底（票 m2-frontend-02/03 按类型补齐）。 */
export const fieldRegistry: FieldRegistry = createFieldRegistry([
  TEXT_FIELD,
  SINGLE_SELECT_FIELD,
  DATE_FIELD,
]);

/** 不可编辑类型的只读原因；可编辑类型返回 undefined。DTO adapter 用它填字段级原因。 */
export function typeReadOnlyReason(type: FieldType): string | undefined {
  const registration = fieldRegistry.get(type);
  return registration.editable ? undefined : registration.readOnlyReason;
}
