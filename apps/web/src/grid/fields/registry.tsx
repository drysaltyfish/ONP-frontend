import type { ReactNode } from "react";

import {
  EMPTY_CELL_TEXT,
  formatCheckboxCell,
  formatDateValue,
  formatLookupCell,
  formatMultiSelectCell,
  formatNumberCell,
  formatRawCell,
  formatRelationCell,
  formatSelectCell,
  formatTimestampCell,
  formatUserCell,
  formatUserCellTitle,
  numberPrecision,
} from "../format";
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

/** 空值的统一占位：注册表的每条渲染都经过这里，不让 undefined 漏到界面。 */
function textOrPlaceholder(text: string): string {
  return text === "" ? EMPTY_CELL_TEXT : text;
}

/** 单元格文本节点：空值统一成占位，不出现 undefined 或空白。 */
function textNode(text: string, className?: string) {
  return <span className={className}>{textOrPlaceholder(text)}</span>;
}

/**
 * 人员字段的节点：显示用户 ID 尾段，title 说明这是用户 ID 并保留完整值。
 * 不请求用户目录——/users 是租户管理接口，普通成员可能 403（spec「风险与待确认」）。
 */
function userNode(value: unknown) {
  const title = formatUserCellTitle(value);
  return (
    <span className="truncate" title={title === "" ? undefined : title}>
      {textOrPlaceholder(formatUserCell(value))}
    </span>
  );
}

/**
 * 暂不支持编辑的类型的节点：仍然显示值的文本投影，空值用统一占位；
 * 只读原因挂在 title 上，可读描述另由网格的 aria-describedby 给出。
 */
function readOnlyValueNode(value: unknown, field: CellViewField) {
  return (
    <span className="truncate" title={field.readOnlyReason}>
      {textOrPlaceholder(formatRawCell(value))}
    </span>
  );
}

/**
 * 没有编辑形态的字段类型的统一原因：未知类型与还没补编辑器的类型共用一条，
 * 避免同一句话在兜底注册与各类型注册里各写一份、改一处忘一处。
 */
const UNSUPPORTED_TYPE_REASON = "字段类型暂不支持编辑：只读";

/**
 * 兜底注册：未知类型（未来的新字段）仍然显示原值文本，并带上明确的只读原因。
 * 用户故事 23：遇到不认识的字段类型时看到原值，而不是报错或空白。
 */
export const FALLBACK_FIELD_REGISTRATION: FieldRegistration = {
  type: "*",
  render: (value) => textNode(formatRawCell(value), "truncate"),
  toText: (value) => formatRawCell(value),
  normalize: (input) => input,
  editor: "none",
  editable: false,
  filterOperators: [],
  convertibleTo: [],
  readOnlyReason: UNSUPPORTED_TYPE_REASON,
};

/** 还没有编辑入口的类型（票 m2-frontend-03 补编辑器）。 */
const PENDING_EDITOR_REASON = UNSUPPORTED_TYPE_REASON;
/** 服务端维护的系统字段不需要客户端编辑。 */
const SYSTEM_FIELD_REASON = "系统字段由服务端维护：只读";
/** 自动编号由服务端分配，客户端只读。 */
const AUTO_NUMBER_REASON = "自动编号由服务端分配：只读";
/** 查找引用只经关联字段取值，单元格本身不可写（后端 lookup 是服务端赋值类型）。 */
const LOOKUP_REASON = "查找引用字段由关联字段取值：只读";

/**
 * 只读注册的公共形状：没有编辑入口、不可编辑，带一条用户能看到的原因。
 * 筛选算子白名单留到票 m2-frontend-07 按后端的类型矩阵补齐，这些类型当前没有筛选入口。
 */
function readOnlyRegistration(
  type: FieldType,
  render: FieldRegistration["render"],
  toText: FieldRegistration["toText"],
  readOnlyReason: string,
): FieldRegistration {
  return {
    type,
    render,
    toText,
    normalize: (input) => input,
    editor: "none",
    editable: false,
    filterOperators: [],
    convertibleTo: [],
    readOnlyReason,
  };
}

/** 系统时间字段：存储值是 UTC RFC3339，显示到分钟。 */
function timestampRegistration(type: FieldType, readOnlyReason: string): FieldRegistration {
  return readOnlyRegistration(
    type,
    (value) => textNode(formatTimestampCell(value), "tabular-nums"),
    (value) => formatTimestampCell(value),
    readOnlyReason,
  );
}

/** 人员系字段：显示用户 ID 尾段，原因区分「系统字段」与「待编辑器」。 */
function userRegistration(type: FieldType, readOnlyReason: string): FieldRegistration {
  return readOnlyRegistration(
    type,
    (value) => userNode(value),
    (value) => formatUserCell(value),
    readOnlyReason,
  );
}

/** 关联字段：读响应是目标记录摘要 {id,label,dangling}，悬空时明确显示。 */
function relationRegistration(type: FieldType): FieldRegistration {
  return readOnlyRegistration(
    type,
    (value) => textNode(formatRelationCell(value), "truncate"),
    (value) => formatRelationCell(value),
    PENDING_EDITOR_REASON,
  );
}

/**
 * 结果暂不由前端解释的类型：显示原值文本投影 + 统一占位，原因写在注册上。
 * 公式在 M3 才上线、附件/位置/阶段/按钮未排期，先把只读呈现做对，避免新类型弄坏旧表。
 */
function placeholderRegistration(type: FieldType): FieldRegistration {
  return readOnlyRegistration(
    type,
    (value, field) => readOnlyValueNode(value, field),
    (value) => formatRawCell(value),
    PENDING_EDITOR_REASON,
  );
}

/** 单选值：存的是选项 ID，名称在字段声明里；按 ID 找名称（票 m2-frontend-02 修掉混用）。 */
function selectText(value: unknown, field: CellViewField): string {
  return typeof value === "string" ? formatSelectCell(value, field) : formatRawCell(value);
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
  render: (value) => textNode(formatRawCell(value), "truncate"),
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

/** 数字值是去尾零的十进制字符串；显示按字段精度与千分位，值本身不在这里改写。 */
const NUMBER_FIELD = readOnlyRegistration(
  "number",
  (value, field) => textNode(formatNumberCell(value, numberPrecision(field)), "tabular-nums"),
  (value, field) => formatNumberCell(value, numberPrecision(field)),
  PENDING_EDITOR_REASON,
);

const SINGLE_SELECT_FIELD: FieldRegistration = {
  type: "single_select",
  render: (value, field) => textNode(selectText(value, field)),
  toText: (value, field) => selectText(value, field),
  // 单选提交的是选项 ID：草稿是字符串，原样提交；把名称翻回 ID 属于选项编辑器的职责。
  normalize: (input) => input,
  editor: "inline",
  editable: true,
  filterOperators: ["eq", "neq", "is_empty", "is_not_empty"],
  convertibleTo: ["text"],
};

/** 多选值是选项 ID 数组；显示成名称列表，未知 ID 逐项标记。 */
const MULTI_SELECT_FIELD = readOnlyRegistration(
  "multi_select",
  (value, field) => textNode(formatMultiSelectCell(value, field), "truncate"),
  (value, field) => formatMultiSelectCell(value, field),
  PENDING_EDITOR_REASON,
);

/**
 * 日期值一律是规范文本（YYYY-MM-DD 或 UTC YYYY-MM-DDTHH:MM:SSZ）。
 * 带时间的值显示时间，字段声明了 datetime 或时区时按声明显示，不静默丢掉时间。
 */
const DATE_FIELD: FieldRegistration = {
  type: "date",
  render: (value, field) => textNode(formatDateValue(value, field), "tabular-nums"),
  toText: (value, field) => formatDateValue(value, field),
  normalize: (input) => normalizeDateInput(input),
  editor: "inline",
  editable: true,
  filterOperators: ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"],
  convertibleTo: ["text"],
};

const CHECKBOX_FIELD = readOnlyRegistration(
  "checkbox",
  (value) => textNode(formatCheckboxCell(value)),
  (value) => formatCheckboxCell(value),
  PENDING_EDITOR_REASON,
);

const USER_FIELD = userRegistration("user", PENDING_EDITOR_REASON);
const PHONE_FIELD = readOnlyRegistration(
  "phone",
  (value) => textNode(formatRawCell(value), "truncate"),
  (value) => formatRawCell(value),
  PENDING_EDITOR_REASON,
);
const URL_FIELD = readOnlyRegistration(
  "url",
  (value) => textNode(formatRawCell(value), "truncate"),
  (value) => formatRawCell(value),
  PENDING_EDITOR_REASON,
);

/** 自动编号是服务端分配的整数，显示成不带小数的数字。 */
const AUTO_NUMBER_FIELD = readOnlyRegistration(
  "auto_number",
  (value) => textNode(formatNumberCell(value, 0), "tabular-nums"),
  (value) => formatNumberCell(value, 0),
  AUTO_NUMBER_REASON,
);

const CREATED_TIME_FIELD = timestampRegistration("created_time", SYSTEM_FIELD_REASON);
const CREATED_BY_FIELD = userRegistration("created_by", SYSTEM_FIELD_REASON);
const UPDATED_TIME_FIELD = timestampRegistration("updated_time", SYSTEM_FIELD_REASON);
const UPDATED_BY_FIELD = userRegistration("updated_by", SYSTEM_FIELD_REASON);

const LINK_FIELD = relationRegistration("link");
const DUPLEX_LINK_FIELD = relationRegistration("duplex_link");

const LOOKUP_FIELD = readOnlyRegistration(
  "lookup",
  (value) => textNode(formatLookupCell(value), "truncate"),
  (value) => formatLookupCell(value),
  LOOKUP_REASON,
);

const FORMULA_FIELD = placeholderRegistration("formula");
const ATTACHMENT_FIELD = placeholderRegistration("attachment");
const LOCATION_FIELD = placeholderRegistration("location");
const STAGE_FIELD = placeholderRegistration("stage");
const BUTTON_FIELD = placeholderRegistration("button");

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

/**
 * 默认注册表：契约里 22 种字段类型各有一条只读渲染。
 * 目前只有 text / single_select / date 有编辑入口，其余是只读并带原因（编辑入口由票 m2-frontend-03 补）；
 * 未知类型仍走兜底注册，新类型上线不会弄坏旧表。
 */
export const fieldRegistry: FieldRegistry = createFieldRegistry([
  TEXT_FIELD,
  NUMBER_FIELD,
  SINGLE_SELECT_FIELD,
  MULTI_SELECT_FIELD,
  DATE_FIELD,
  CHECKBOX_FIELD,
  USER_FIELD,
  PHONE_FIELD,
  URL_FIELD,
  AUTO_NUMBER_FIELD,
  CREATED_TIME_FIELD,
  CREATED_BY_FIELD,
  UPDATED_TIME_FIELD,
  UPDATED_BY_FIELD,
  LINK_FIELD,
  DUPLEX_LINK_FIELD,
  LOOKUP_FIELD,
  FORMULA_FIELD,
  ATTACHMENT_FIELD,
  LOCATION_FIELD,
  STAGE_FIELD,
  BUTTON_FIELD,
]);

/** 不可编辑类型的只读原因；可编辑类型返回 undefined。DTO adapter 用它填字段级原因。 */
export function typeReadOnlyReason(type: FieldType): string | undefined {
  const registration = fieldRegistry.get(type);
  return registration.editable ? undefined : registration.readOnlyReason;
}
