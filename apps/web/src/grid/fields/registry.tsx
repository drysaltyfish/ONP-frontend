import type { ReactNode } from "react";

import {
  EMPTY_CELL_TEXT,
  declaredNumberPrecision,
  formatDraftCell,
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
 * 网格、表单与筛选都只问它「这个类型怎么渲染、用什么控件编辑、怎么提交、能用哪些算子」，
 * 不在调用方 switch(type)。新增字段类型 = 新增一条注册，不改内核。
 * 纯函数模块：注册是数据 + 纯函数，没有副作用；默认注册表在模块加载时构建一次。
 */

/** 编辑入口：行内输入、浮层（窄屏弹层、记录详情）、没有编辑形态。 */
export type FieldEditorEntry = "inline" | "sheet" | "none";

/** 行内输入控件：文本类、电话、网址与复选框。 */
export type FieldInlineControl = "text" | "number" | "tel" | "url" | "checkbox";
/** 浮层控件：单选给选项清单、多选给选项勾选。 */
export type FieldOptionControl = "single_option" | "multi_option";
/**
 * 编辑器控件：控件形状属于网格与弹层，注册表只声明用哪一种。
 * 行内控件与浮层控件分开成两组，避免把选项清单塞进一行文本输入。
 */
export type FieldEditControl = FieldInlineControl | FieldOptionControl;

/** 字段表单里的属性编辑块：表单按注册声明渲染，不按类型硬分支。 */
export type FieldFormProperty = "precision" | "date_format";

/**
 * 一种字段类型的表单能力（票 m2-frontend-10）：建表初始字段、建字段与改字段共用。
 * 本地校验与表单都查这一份声明，不再各自维护一张按类型的 rules 表。
 */
export interface FieldFormCapability {
  /** 建字段与建表初始字段的类型下拉是否列出该类型。 */
  readonly creatable: boolean;
  /** 允许打必填标记。 */
  readonly required: boolean;
  /** 允许打唯一标记。 */
  readonly unique: boolean;
  /** 能作为表的主字段。 */
  readonly primary: boolean;
  /** 表单给选项增删改（单选、多选）。 */
  readonly options: boolean;
  /** 表单要显示的属性块，按声明顺序。 */
  readonly properties: readonly FieldFormProperty[];
}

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
  /**
   * 输入 → 提交值归一化：草稿可能是文本（行内输入）或数组（浮层里的多选清单），
   * 归一化把它收敛成后端接受的原始形态。收敛不了就抛 FieldValueRejected，调用方把原因显示给用户，
   * 不静默提交服务端一定会拒的值。
   */
  readonly normalize: (input: unknown, field: CellViewField) => unknown;
  /** 值 → 编辑器草稿的初始文本；缺省用原始值投影（文本、数字、日期都是原值）。 */
  readonly toDraft?: (value: unknown, field: CellViewField) => string;
  /** 用哪种编辑入口；none 表示没有编辑形态。 */
  readonly editor: FieldEditorEntry;
  /** 行内编辑器用哪种控件；可编辑类型必须声明。 */
  readonly editControl?: FieldEditControl;
  /** 是否可编辑；与 editor 矛盾（none 却可编辑）的注册会被拒绝。 */
  readonly editable: boolean;
  /** 表单能力：建表、建字段与改字段的入口都查这里。 */
  readonly form: FieldFormCapability;
  /** 后端是否接受按该类型排序（internal/query/sort.go 的 sortableField）。 */
  readonly sortable: boolean;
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
 * 归一化拒绝：草稿收敛不成后端接受的形态（例如单选里填了一个不存在的选项名称）。
 * 这是用户输入错误：消息直接作为可读原因展示，草稿留在编辑器里等用户改。
 */
export class FieldValueRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FieldValueRejected";
  }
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
 * 用户故事 23：遇到不认识的字段类型时看到原值。
 */
export const FALLBACK_FIELD_REGISTRATION: FieldRegistration = {
  type: "*",
  render: (value) => textNode(formatRawCell(value), "truncate"),
  toText: (value) => formatRawCell(value),
  normalize: (input) => input,
  editor: "none",
  editable: false,
  form: {
    creatable: false,
    required: false,
    unique: false,
    primary: false,
    options: false,
    properties: [],
  },
  sortable: false,
  filterOperators: [],
  convertibleTo: [],
  readOnlyReason: UNSUPPORTED_TYPE_REASON,
};
/** 还没有编辑入口的类型（人员与关联选择器留给后续票）。 */
const PENDING_EDITOR_REASON = UNSUPPORTED_TYPE_REASON;
/** 服务端维护的系统字段不需要客户端编辑。 */
const SYSTEM_FIELD_REASON = "系统字段由服务端维护：只读";
/** 自动编号由服务端分配，客户端只读。 */
const AUTO_NUMBER_REASON = "自动编号由服务端分配：只读";
/** 查找引用只经关联字段取值，单元格本身不可写（后端 lookup 是服务端赋值类型）。 */
const LOOKUP_REASON = "查找引用字段由关联字段取值：只读";

/**
 * 筛选算子矩阵（票 m2-frontend-07）：来源是后端 internal/fieldtype/operators.go 的
 * OperatorsByType，并按 docs/queries.md 给创建人/更新人系统字段补 has_member。
 * 顺序即界面选项顺序（比较/文本类在前、判空在后）；空数组表示没有筛选入口——
 * 关联、查找引用与公式/附件/位置/阶段/按钮不在后端矩阵里。
 * 这是算子的唯一声明处：lib/filter 只按字段类型查这里，不自带第二份矩阵。
 */
const NO_OPERATORS: readonly FieldFilterOperator[] = [];
const TEXT_OPERATORS: readonly FieldFilterOperator[] = [
  "eq",
  "neq",
  "contains",
  "starts_with",
  "ends_with",
  "is_empty",
  "is_not_empty",
];
const NUMBER_OPERATORS: readonly FieldFilterOperator[] = [
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "between",
  "is_empty",
  "is_not_empty",
];
const DATE_OPERATORS: readonly FieldFilterOperator[] = [
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "between",
  "is_empty",
  "is_not_empty",
];
/** 选项类（单选、复选框）：只按等值判断。 */
const OPTION_OPERATORS: readonly FieldFilterOperator[] = ["eq", "neq", "is_empty", "is_not_empty"];
/** 多值选项（多选）：成员与集合判断。 */
const MULTI_SELECT_OPERATORS: readonly FieldFilterOperator[] = [
  "has_member",
  "has_any",
  "has_all",
  "is_empty",
  "is_not_empty",
];
/** 人员（可多值）：成员判断。 */
const USER_OPERATORS: readonly FieldFilterOperator[] = [
  "has_member",
  "has_any",
  "is_empty",
  "is_not_empty",
];
/** 创建人/更新人是单值用户 ID：等值比较之外补 has_member（docs/queries.md）。 */
const CREATOR_OPERATORS: readonly FieldFilterOperator[] = [
  "eq",
  "neq",
  "is_empty",
  "is_not_empty",
  "has_member",
];

/** 只读类型的表单能力：不建、不打标记、无选项、无属性块。 */
const NO_FORM_CAPABILITY: FieldFormCapability = {
  creatable: false,
  required: false,
  unique: false,
  primary: false,
  options: false,
  properties: [],
};

/** 可建类型的表单能力：默认可建、可必填；唯一 / 主字段 / 选项 / 属性块按类型覆盖。 */
function formCapability(overrides: Partial<FieldFormCapability> = {}): FieldFormCapability {
  return { ...NO_FORM_CAPABILITY, creatable: true, required: true, ...overrides };
}

/**
 * 只读注册的公共形状：没有编辑入口、不可编辑，带一条用户能看到的原因。
 * 筛选算子与排序能力按后端矩阵传入；不传即该类型没有筛选入口、不可排序。
 */
interface ReadOnlyRegistrationOptions {
  filterOperators?: readonly FieldFilterOperator[];
  sortable?: boolean;
  form?: Partial<FieldFormCapability>;
}

function readOnlyRegistration(
  type: FieldType,
  render: FieldRegistration["render"],
  toText: FieldRegistration["toText"],
  readOnlyReason: string,
  options: ReadOnlyRegistrationOptions = {},
): FieldRegistration {
  return {
    type,
    render,
    toText,
    normalize: (input) => input,
    editor: "none",
    editable: false,
    form: { ...NO_FORM_CAPABILITY, ...options.form },
    sortable: options.sortable ?? false,
    filterOperators: options.filterOperators ?? NO_OPERATORS,
    convertibleTo: [],
    readOnlyReason,
  };
}

/** 系统时间字段：存储值是 UTC RFC3339，显示到分钟。 */
function timestampRegistration(
  type: FieldType,
  readOnlyReason: string,
  filterOperators: readonly FieldFilterOperator[] = NO_OPERATORS,
): FieldRegistration {
  return readOnlyRegistration(
    type,
    (value) => textNode(formatTimestampCell(value), "tabular-nums"),
    (value) => formatTimestampCell(value),
    readOnlyReason,
    { filterOperators, sortable: true },
  );
}

/** 人员系字段：显示用户 ID 尾段，原因区分「系统字段」与「待编辑器」。 */
function userRegistration(
  type: FieldType,
  readOnlyReason: string,
  filterOperators: readonly FieldFilterOperator[] = NO_OPERATORS,
  form: Partial<FieldFormCapability> = {},
): FieldRegistration {
  return readOnlyRegistration(
    type,
    (value) => userNode(value),
    (value) => formatUserCell(value),
    readOnlyReason,
    { filterOperators, sortable: true, form },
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
 * 公式在 M3 才上线、附件/位置/阶段/按钮未排期，先把只读呈现做对，避免新类型弄坏已有表。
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
 * 认不出的输入原样提交，由服务端校验给出具体原因。
 */
function normalizeDateInput(input: unknown): unknown {
  if (typeof input !== "string") return input;
  const matched = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(input.trim());
  if (matched === null) return input;
  const year = matched[1];
  const month = matched[2];
  const day = matched[3];
  if (year === undefined || month === undefined || day === undefined) return input;
  return year + "-" + month.padStart(2, "0") + "-" + day.padStart(2, "0");
}

/** 十进制字面量：只认这种形态，其余原样提交，让服务端给出具体原因。 */
const DECIMAL_LITERAL = /^-?\d+(?:\.\d+)?$/;

/** 去掉小数部分的尾零；没有小数就原样返回。 */
function trimTrailingZeros(text: string): string {
  if (!text.includes(".")) return text;
  return text.replace(/0+$/, "").replace(/\.$/, "");
}

/**
 * 数字归一化（票 m2-frontend-03）：
 * 空输入归一成 null——数字没有空串形态，null 才是「清空这一格」；
 * 去尾零（12.50 → 12.5）；字段声明了精度就按精度舍入（12.567 → 12.57），但不补尾零；
 * 认不出的输入原样提交，服务端会给出具体原因，不在本地静默丢用户输入。
 */
function normalizeNumberInput(input: unknown, field: CellViewField): unknown {
  const text =
    typeof input === "number" ? String(input) : typeof input === "string" ? input.trim() : "";
  if (text === "") return null;
  if (!DECIMAL_LITERAL.test(text)) return text;
  const precision = declaredNumberPrecision(field);
  if (precision === undefined) return trimTrailingZeros(text);
  const parsed = Number(text);
  return trimTrailingZeros(Number.isFinite(parsed) ? parsed.toFixed(precision) : text);
}

/** 草稿里的选项文本：ID 与名称都认，名称按大小写不敏感匹配（用户手输的是名称）。 */
function optionIdOf(input: string, field: CellViewField): string | null {
  const text = input.trim();
  if (text === "") return null;
  const byId = field.options.find((option) => option.id === text);
  if (byId !== undefined) return byId.id;
  const lowered = text.toLowerCase();
  const byName = field.options.find((option) => option.name.trim().toLowerCase() === lowered);
  return byName === undefined ? null : byName.id;
}

function unmatchedOption(text: string, field: CellViewField): FieldValueRejected {
  return new FieldValueRejected("「" + text + "」不是「" + field.name + "」的选项");
}

/** 单选提交的是选项 ID：空值表示清空，匹配不到就拒绝，不把未知值静默提交给服务端。 */
function normalizeSelectInput(input: unknown, field: CellViewField): unknown {
  if (typeof input !== "string") return input ?? null;
  if (input.trim() === "") return null;
  const optionId = optionIdOf(input, field);
  if (optionId === null) throw unmatchedOption(input.trim(), field);
  return optionId;
}

/** 多选的草稿分隔符：顿号、逗号、分号、换行都算分隔（手输与粘贴都会出现）。 */
const OPTION_SEPARATORS = /[、，,;；\n]+/;

/** 多选提交去重后的选项 ID 数组；任意一项匹配不到就整条拒绝，并指出是哪一项。 */
function normalizeMultiSelectInput(input: unknown, field: CellViewField): unknown {
  const entries = Array.isArray(input)
    ? input
    : typeof input === "string"
      ? input.split(OPTION_SEPARATORS)
      : [];
  const ids: string[] = [];
  for (const entry of entries) {
    if (typeof entry !== "string") continue;
    const text = entry.trim();
    if (text === "") continue;
    const optionId = optionIdOf(text, field);
    if (optionId === null) throw unmatchedOption(text, field);
    if (!ids.includes(optionId)) ids.push(optionId);
  }
  return ids;
}

/** 复选框提交布尔；编辑器只会产出 "true"/"false" 或原生布尔。 */
function normalizeCheckboxInput(input: unknown): boolean {
  return input === true || input === "true";
}

/** 电话与网址原样提交，只修剪首尾空白。 */
function normalizeTrimmedText(input: unknown): unknown {
  if (typeof input !== "string") return input ?? null;
  return input.trim();
}

/** 单选草稿回填选项名称：草稿里看到「待开始」。 */
function selectDraft(value: unknown, field: CellViewField): string {
  if (typeof value !== "string" || value === "") return "";
  const option = field.options.find((candidate) => candidate.id === value);
  return option === undefined ? value : option.name;
}

/** 多选草稿回填名称列表（顿号分隔），与 normalize 的分隔符互相认得。 */
function multiSelectDraft(value: unknown, field: CellViewField): string {
  if (!Array.isArray(value)) return formatRawCell(value);
  return value
    .map((item) => (typeof item === "string" ? selectDraft(item, field) : formatRawCell(item)))
    .join("、");
}

/** 复选框草稿是 "true"/"false" 文本：行内控件用同一套字符串草稿，归一化再转回布尔。 */
function checkboxDraft(value: unknown): string {
  return value === true ? "true" : "false";
}
const TEXT_FIELD: FieldRegistration = {
  type: "text",
  render: (value) => textNode(formatRawCell(value), "truncate"),
  toText: (value) => formatRawCell(value),
  normalize: (input) => input,
  editor: "inline",
  editControl: "text",
  editable: true,
  form: formCapability({ unique: true, primary: true }),
  sortable: true,
  filterOperators: TEXT_OPERATORS,
  convertibleTo: ["single_select", "multi_select"],
};

/** 数字值是去尾零的十进制字符串；显示按字段精度与千分位，值本身不在这里改写。 */
const NUMBER_FIELD: FieldRegistration = {
  type: "number",
  render: (value, field) =>
    textNode(formatNumberCell(value, numberPrecision(field)), "tabular-nums"),
  toText: (value, field) => formatNumberCell(value, numberPrecision(field)),
  normalize: normalizeNumberInput,
  editor: "inline",
  editControl: "number",
  editable: true,
  form: formCapability({ unique: true, primary: true, properties: ["precision"] }),
  sortable: true,
  filterOperators: NUMBER_OPERATORS,
  convertibleTo: ["text"],
};

/**
 * 单选：存的是选项 ID，草稿可以是名称或 ID（用户手输名称），归一化换回 ID。
 * 浮层入口——窄屏由 CellSheet 给出选项清单；桌面暂复用行内输入，见票 m2-frontend-03 的报告。
 */
const SINGLE_SELECT_FIELD: FieldRegistration = {
  type: "single_select",
  render: (value, field) => textNode(selectText(value, field)),
  toText: (value, field) => selectText(value, field),
  normalize: normalizeSelectInput,
  toDraft: selectDraft,
  editor: "sheet",
  editControl: "single_option",
  editable: true,
  form: formCapability({ unique: true, options: true }),
  sortable: true,
  filterOperators: OPTION_OPERATORS,
  convertibleTo: ["text"],
};

/**
 * 多选值是选项 ID 数组；显示成名称列表，未知 ID 逐项标记。
 * 浮层入口与单选相同；草稿既可以是数组（浮层清单），也可以是分隔文本（行内输入）。
 */
const MULTI_SELECT_FIELD: FieldRegistration = {
  type: "multi_select",
  render: (value, field) => textNode(formatMultiSelectCell(value, field), "truncate"),
  toText: (value, field) => formatMultiSelectCell(value, field),
  normalize: normalizeMultiSelectInput,
  toDraft: multiSelectDraft,
  editor: "sheet",
  editControl: "multi_option",
  editable: true,
  form: formCapability({ options: true }),
  sortable: false,
  filterOperators: MULTI_SELECT_OPERATORS,
  convertibleTo: ["text"],
};

/**
 * 日期值一律是规范文本（YYYY-MM-DD 或 UTC YYYY-MM-DDTHH:MM:SSZ）。
 * 带时间的值显示时间，字段声明了 datetime 或时区时按声明显示，不静默丢掉时间。
 * 行内仍是文本控件：原生日期控件会吞掉 datetime 字段的时间部分。
 */
const DATE_FIELD: FieldRegistration = {
  type: "date",
  render: (value, field) => textNode(formatDateValue(value, field), "tabular-nums"),
  toText: (value, field) => formatDateValue(value, field),
  normalize: normalizeDateInput,
  editor: "inline",
  editControl: "text",
  editable: true,
  form: formCapability({ unique: true, primary: true, properties: ["date_format"] }),
  sortable: true,
  filterOperators: DATE_OPERATORS,
  convertibleTo: ["text"],
};

/** 复选框：行内是原生复选框控件，单击即切换并提交布尔值。 */
const CHECKBOX_FIELD: FieldRegistration = {
  type: "checkbox",
  render: (value) => textNode(formatCheckboxCell(value)),
  toText: (value) => formatCheckboxCell(value),
  normalize: normalizeCheckboxInput,
  toDraft: checkboxDraft,
  editor: "inline",
  editControl: "checkbox",
  editable: true,
  form: formCapability(),
  sortable: false,
  filterOperators: OPTION_OPERATORS,
  convertibleTo: ["text"],
};

const USER_FIELD = userRegistration(
  "user",
  PENDING_EDITOR_REASON,
  USER_OPERATORS,
  formCapability(),
);

const PHONE_FIELD: FieldRegistration = {
  type: "phone",
  render: (value) => textNode(formatRawCell(value), "truncate"),
  toText: (value) => formatRawCell(value),
  normalize: normalizeTrimmedText,
  editor: "inline",
  editControl: "tel",
  editable: true,
  form: formCapability({ unique: true, primary: true }),
  sortable: true,
  filterOperators: TEXT_OPERATORS,
  convertibleTo: [],
};

const URL_FIELD: FieldRegistration = {
  type: "url",
  render: (value) => textNode(formatRawCell(value), "truncate"),
  toText: (value) => formatRawCell(value),
  normalize: normalizeTrimmedText,
  editor: "inline",
  editControl: "url",
  editable: true,
  form: formCapability({ unique: true, primary: true }),
  sortable: true,
  filterOperators: TEXT_OPERATORS,
  convertibleTo: [],
};

/** 自动编号是服务端分配的整数，显示成不带小数的数字。 */
const AUTO_NUMBER_FIELD = readOnlyRegistration(
  "auto_number",
  (value) => textNode(formatNumberCell(value, 0), "tabular-nums"),
  (value) => formatNumberCell(value, 0),
  AUTO_NUMBER_REASON,
  {
    filterOperators: NUMBER_OPERATORS,
    sortable: true,
    form: { creatable: true, required: false },
  },
);

const CREATED_TIME_FIELD = timestampRegistration(
  "created_time",
  SYSTEM_FIELD_REASON,
  DATE_OPERATORS,
);
const CREATED_BY_FIELD = userRegistration("created_by", SYSTEM_FIELD_REASON, CREATOR_OPERATORS);
const UPDATED_TIME_FIELD = timestampRegistration(
  "updated_time",
  SYSTEM_FIELD_REASON,
  DATE_OPERATORS,
);
const UPDATED_BY_FIELD = userRegistration("updated_by", SYSTEM_FIELD_REASON, CREATOR_OPERATORS);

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
 * 从注册列表构建注册表：重复类型、矛盾声明与缺控件的注册直接报错，
 * 让「新类型只注册一处」这条约束在开发期就失效，避免运行时随机覆盖。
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
    // 可编辑却没有控件会退化成「双击后没有输入框」，在构建注册表时就拦下。
    if (registration.editable && registration.editControl === undefined) {
      throw new Error("字段类型缺少行内编辑控件：" + registration.type);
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
 * 默认注册表：契约里 22 种字段类型各有一条注册。
 * 八类可编辑（文本、数字、单选、多选、日期、复选框、电话、网址），其余只读并带原因；
 * 未知类型仍走兜底注册，新类型上线不会弄坏已有表。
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

/**
 * 编辑器草稿的初始文本：注册表声明了 toDraft 就用它（单选 / 多选回填选项名称），
 * 否则用原始值投影。网格行内输入与窄屏弹层共用这一条，草稿形状只有一份定义。
 */
export function draftTextOf(field: CellViewField, value: unknown): string {
  const registration = fieldRegistry.get(field.type);
  return registration.toDraft?.(value, field) ?? formatDraftCell(value);
}

/** 不可编辑类型的只读原因；可编辑类型返回 undefined。DTO adapter 用它填字段级原因。 */
export function typeReadOnlyReason(type: FieldType): string | undefined {
  const registration = fieldRegistry.get(type);
  return registration.editable ? undefined : registration.readOnlyReason;
}

/**
 * 取某类型的行内编辑控件：只有 editor 为 inline 的注册才有。
 * 浮层入口的选项控件不在这里降级成文本输入，桌面与窄屏都由调用方的弹层承接选项编辑。
 */
export function inlineControlFor(type: FieldType): FieldInlineControl | undefined {
  const registration = fieldRegistry.get(type);
  if (registration.editor !== "inline" || registration.editControl === undefined) return undefined;
  const control = registration.editControl;
  return control === "single_option" || control === "multi_option" ? undefined : control;
}
