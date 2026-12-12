/**
 * 字段与选项的创建维护规则（票 m2-frontend-10）：纯函数，弹层只消费这里的结果。
 *
 * 类型能力与请求体形状对齐后端字段类型注册表（ONP-backend internal/fieldtype）：
 * 可建类型、必填 / 唯一 / 主字段的限制、类型转换白名单、precision 与 format 的合法区间。
 * 规则在本地先算一遍只是省一次往返；后端仍是边界，422 / 409 原因原样展示（见 describeFieldError）。
 */
import { fieldRegistry } from "@/grid/fields/registry";
import type { ApiError } from "@/lib/api";
import type { Field } from "@/lib/contract";

export type FieldTypeName = NonNullable<Field["type"]>;

/** 字段类型的中文标签：表单、列表与提示共用一份，不在各处内联。 */
export const FIELD_TYPE_LABELS: Record<FieldTypeName, string> = {
  text: "文本",
  number: "数字",
  single_select: "单选",
  multi_select: "多选",
  date: "日期",
  checkbox: "复选框",
  user: "人员",
  phone: "电话",
  url: "链接",
  auto_number: "自动编号",
  created_time: "创建时间",
  created_by: "创建人",
  updated_time: "更新时间",
  updated_by: "更新人",
  link: "关联",
  duplex_link: "双向关联",
  lookup: "查找引用",
  formula: "公式",
  attachment: "附件",
  location: "位置",
  stage: "阶段",
  button: "按钮",
};

/**
 * 一种字段类型在本票里的能力：能不能建、能不能打必填 / 唯一标记、能不能当主字段。
 * 转换白名单不在这里——它是字段注册表的一列（唯一的类型分派点），由 conversionTargets 取。
 */
export interface FieldTypeRule {
  /** 本票的建字段入口是否列出该类型；系统字段随建表生成，link 需要目标表，都不在这里。 */
  creatable: boolean;
  required: boolean;
  unique: boolean;
  /** 主字段可用的类型：后端只允许 text / number / date / phone / url。 */
  primary: boolean;
}

/**
 * 22 种契约类型的能力表，对齐后端 fieldtype 注册表的 RequiredAllowed / UniqueAllowed / PrimaryAllowed。
 * 转换方向与筛选算子留在网格注册表里：同一份类型知识不在这里再维护一遍。
 */
export const FIELD_TYPE_RULES: Record<FieldTypeName, FieldTypeRule> = {
  text: { creatable: true, required: true, unique: true, primary: true },
  number: { creatable: true, required: true, unique: true, primary: true },
  single_select: { creatable: true, required: true, unique: true, primary: false },
  multi_select: { creatable: true, required: true, unique: false, primary: false },
  date: { creatable: true, required: true, unique: true, primary: true },
  checkbox: { creatable: true, required: true, unique: false, primary: false },
  user: { creatable: true, required: true, unique: false, primary: false },
  phone: { creatable: true, required: true, unique: true, primary: true },
  url: { creatable: true, required: true, unique: true, primary: true },
  auto_number: { creatable: true, required: false, unique: false, primary: false },
  created_time: { creatable: false, required: false, unique: false, primary: false },
  created_by: { creatable: false, required: false, unique: false, primary: false },
  updated_time: { creatable: false, required: false, unique: false, primary: false },
  updated_by: { creatable: false, required: false, unique: false, primary: false },
  link: { creatable: false, required: false, unique: false, primary: false },
  duplex_link: { creatable: false, required: false, unique: false, primary: false },
  lookup: { creatable: false, required: false, unique: false, primary: false },
  formula: { creatable: false, required: false, unique: false, primary: false },
  attachment: { creatable: false, required: false, unique: false, primary: false },
  location: { creatable: false, required: false, unique: false, primary: false },
  stage: { creatable: false, required: false, unique: false, primary: false },
  button: { creatable: false, required: false, unique: false, primary: false },
};

/**
 * 类型变更白名单：从字段注册表取（后端 fieldtype.Conversions 的镜像，不在表里的转换会被 409 拒绝）。
 * 例如 text → 单选 / 多选，其余类型回 text；主字段另受主字段白名单约束，调用方再过滤。
 */
export function conversionTargets(type: FieldTypeName): readonly FieldTypeName[] {
  // 注册表把类型开放成 string（新类型只注册、不改内核）；表单只认契约里的类型，
  // 认不出的目标丢掉，不让未知类型进入类型下拉。
  return fieldRegistry.get(type).convertibleTo.filter(isFieldTypeName);
}

function isFieldTypeName(value: string): value is FieldTypeName {
  return value in FIELD_TYPE_LABELS;
}

/** 随建表自动生成的系统字段：客户端不建、不改（重命名也留在后续票），也不删。 */
const SYSTEM_FIELD_TYPES: ReadonlySet<string> = new Set([
  "created_time",
  "created_by",
  "updated_time",
  "updated_by",
]);

export function isSystemField(field: Field): boolean {
  return field.type !== undefined && SYSTEM_FIELD_TYPES.has(field.type);
}

/**
 * 建字段 / 建表初始字段的类型下拉顺序：与后端的展示顺序一致，单选多选排在一起。
 * 用 as const 固定成字面量元组，建表表单的 CreatableFieldType 由它推导，避免两处各写一份。
 */
export const CREATABLE_FIELD_TYPE_NAMES = [
  "text",
  "number",
  "single_select",
  "multi_select",
  "date",
  "checkbox",
  "user",
  "phone",
  "url",
  "auto_number",
] as const satisfies readonly FieldTypeName[];

/** 建表与建字段能直接建出来的类型（系统字段、关联与未排期类型不在内）。 */
export type CreatableFieldTypeName = (typeof CREATABLE_FIELD_TYPE_NAMES)[number];

/** 数字精度的合法区间：后端 fieldtype.numberProperty 是 0–6 的整数。 */
const MIN_PRECISION = 0;
const MAX_PRECISION = 6;
/** 选项名上限：后端 fieldtype.MaxOptionNameLength。 */
const MAX_OPTION_NAME_LENGTH = 100;
/** 名称上限与后端 data.MaxNameLength 一致。 */
const MAX_NAME_LENGTH = 100;

export interface FieldOptionDraft {
  /** 已有选项带 id；新建的选项留空，后端按名称对齐或生成。 */
  id: string | null;
  name: string;
}

/** 表单里的字段草稿：一次编辑需要的全部可写属性。 */
export interface FieldDraft {
  name: string;
  type: FieldTypeName;
  required: boolean;
  unique: boolean;
  options: FieldOptionDraft[];
  /** number 的精度；其它类型忽略。 */
  precision: number;
  /** date 的格式；其它类型忽略。 */
  dateFormat: "date" | "datetime";
}

/** 空草稿：新建字段与建表里的初始字段共用。 */
export function emptyFieldDraft(type: FieldTypeName = "text"): FieldDraft {
  return {
    name: "",
    type,
    required: false,
    unique: false,
    options: [],
    precision: 0,
    dateFormat: "date",
  };
}

/** 把服务端字段读成草稿：选项、精度与日期格式从声明里取，缺省值对齐后端默认。 */
export function draftFromField(field: Field): FieldDraft {
  const precision = field.property?.["precision"];
  return {
    name: field.name ?? "",
    type: field.type ?? "text",
    required: field.required === true,
    unique: field.unique === true,
    options: (field.options ?? []).map((option) => ({
      id: option.id ?? null,
      name: option.name ?? "",
    })),
    precision: typeof precision === "number" && Number.isFinite(precision) ? precision : 0,
    dateFormat: field.property?.["format"] === "datetime" ? "datetime" : "date",
  };
}

function isSelect(type: FieldTypeName): boolean {
  return type === "single_select" || type === "multi_select";
}

/**
 * 表单校验：返回第一处可读原因，null 表示可以提交。
 * 顺序是先本地能断定的（必填、选项、精度方向），再交给服务端；本地拦下不省服务端的校验。
 */
export function validateFieldDraft(draft: FieldDraft, current: Field | null): string | null {
  const name = draft.name.trim();
  if (name === "") return "名称不能为空";
  if (name.length > MAX_NAME_LENGTH) return "名称最多 " + MAX_NAME_LENGTH + " 个字符";
  const rule = FIELD_TYPE_RULES[draft.type];
  if (draft.required && !rule.required) return "该类型不支持必填";
  if (draft.unique && !rule.unique) return "该类型不支持唯一";

  if (draft.type === "number") {
    if (
      !Number.isInteger(draft.precision) ||
      draft.precision < MIN_PRECISION ||
      draft.precision > MAX_PRECISION
    ) {
      return "数字精度只能是 " + MIN_PRECISION + " 到 " + MAX_PRECISION + " 的整数";
    }
    if (current !== null && current.type === "number") {
      const before = current.property?.["precision"];
      const from = typeof before === "number" && Number.isFinite(before) ? before : 0;
      // 精度提高才能扩展现有值；降低会让后端在转换时截断旧值，直接拒绝。
      if (draft.precision < from) return "数字精度只能提高";
    }
  }

  if (draft.type === "date" && current !== null && current.type === "date") {
    // 日期时间字段存的是 UTC 时刻，改回 date 会丢掉时间部分。
    if (current.property?.["format"] === "datetime" && draft.dateFormat === "date") {
      return "日期时间字段不能改回仅日期";
    }
  }

  if (isSelect(draft.type)) {
    const names = draft.options.map((option) => option.name.trim());
    if (names.length === 0) return "单选、多选字段至少需要一个选项";
    const seen = new Map<string, number>();
    for (const [index, optionName] of names.entries()) {
      const position = index + 1;
      if (optionName === "") return "选项 " + position + " 的名称不能为空";
      if (optionName.length > MAX_OPTION_NAME_LENGTH) {
        return "选项 " + position + " 的名称最多 " + MAX_OPTION_NAME_LENGTH + " 个字符";
      }
      const key = optionName.toLocaleLowerCase();
      const first = seen.get(key);
      if (first !== undefined) return "选项 " + position + " 与第 " + (first + 1) + " 个选项重名";
      seen.set(key, index);
    }
  }
  return null;
}

export interface FieldCreateBody {
  name: string;
  type: FieldTypeName;
  required: boolean;
  unique: boolean;
  options?: { id?: string; name: string }[];
  property?: Record<string, unknown>;
}

export type FieldPatchBody = Partial<FieldCreateBody>;

/** 只有单选 / 多选接受 options；其它类型带上会被后端 422。 */
function optionsBody(draft: FieldDraft): { id?: string; name: string }[] {
  return draft.options.map((option) => {
    const name = option.name.trim();
    return option.id === null ? { name } : { id: option.id, name };
  });
}

/**
 * 属性小节按类型给：数字带精度、日期带格式，其余类型由后端补默认值。
 * 同类型编辑时以现有属性为底——后端 PATCH 的 property 是整节替换，
 * 只带本票编辑的那几个键会把 min / max / timezone 这类没在表单里的声明抹掉。
 * 换类型时不带旧属性：旧类型的键对新类型是未知属性，会被 422 拒绝。
 */
function propertyBody(draft: FieldDraft, current: Field | null): Record<string, unknown> | null {
  const base = current !== null && current.type === draft.type ? { ...current.property } : {};
  if (draft.type === "number") return { ...base, precision: draft.precision };
  if (draft.type === "date") return { ...base, format: draft.dateFormat };
  return null;
}

/** 建字段请求体：POST /tables/{table_id}/fields。 */
export function fieldCreateBody(draft: FieldDraft): FieldCreateBody {
  const body: FieldCreateBody = {
    name: draft.name.trim(),
    type: draft.type,
    required: draft.required,
    unique: draft.unique,
  };
  if (isSelect(draft.type)) body.options = optionsBody(draft);
  const property = propertyBody(draft, null);
  if (property !== null) body.property = property;
  return body;
}

/**
 * 改字段请求体：PATCH /tables/{table_id}/fields/{field_id}。
 * 类型只在真的变了才提交——同类型 PATCH 带上 type 也会走后端的类型校验分支。
 */
export function fieldPatchBody(draft: FieldDraft, current: Field): FieldPatchBody {
  const body: FieldPatchBody = {
    name: draft.name.trim(),
    required: draft.required,
    unique: draft.unique,
  };
  if (draft.type !== current.type) body.type = draft.type;
  if (isSelect(draft.type)) body.options = optionsBody(draft);
  const property = propertyBody(draft, current);
  if (property !== null) body.property = property;
  return body;
}

/** 全量排列：按字段当前顺序给出 id 列表。 */
export function orderedFieldIds(fields: readonly Field[]): string[] {
  return fields.map((field) => field.id).filter((id): id is string => id !== undefined);
}

/**
 * 上移 / 下移一个字段，返回新的全量顺序（提交给 fields/reorder）。
 * 主字段固定首位：它本身不移动，别的字段也不会被放到它前面；越界返回 null。
 */
export function moveFieldIds(
  fields: readonly Field[],
  index: number,
  delta: number,
): string[] | null {
  const ids = orderedFieldIds(fields);
  // 缺 id 的字段无法表达排列：宁可不动，也不提交一份会丢字段的排列。
  if (ids.length !== fields.length) return null;
  const moving = fields[index];
  if (moving === undefined || moving.is_primary === true) return null;
  const target = index + delta;
  if (index <= 0 || target <= 0 || target >= ids.length) return null;
  const next = [...ids];
  const current = next[index];
  const swapped = next[target];
  if (current === undefined || swapped === undefined) return null;
  next[index] = swapped;
  next[target] = current;
  return next;
}

/** 删除 / 改类型后的后果说明：标题说为什么，detail 只在有具体记录时给。 */
export interface FieldErrorCopy {
  title: string;
  detail: string | null;
}

/** 冲突记录最多展示前 10 条：更多记录在列表页看，弹层里给到能定位的程度。 */
const MAX_LISTED_RECORDS = 10;

/** details.record_ids：后端在类型转换失败与唯一冲突里给的前若干条记录。 */
export function conflictingRecordIds(details: unknown): string[] {
  if (typeof details !== "object" || details === null) return [];
  const raw = (details as { record_ids?: unknown }).record_ids;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string" && item !== "");
}

function recordIdDetail(ids: readonly string[], verb: string): string {
  const head = ids.slice(0, MAX_LISTED_RECORDS);
  if (ids.length > head.length) {
    return (
      "共 " +
      ids.length +
      " 条记录的值" +
      verb +
      "，前 " +
      MAX_LISTED_RECORDS +
      " 条：" +
      head.join("、")
    );
  }
  return "以下 " + ids.length + " 条记录的值" + verb + "：" + head.join("、");
}

/** 422 details.fields[] 的字段名翻译：认不出的属性保留服务端原名。 */
const VALIDATION_LABELS: Record<string, string> = {
  name: "名称",
  type: "类型",
  options: "选项",
  required: "必填",
  unique: "唯一",
  property: "属性",
  "property.precision": "精度",
  "property.format": "日期格式",
  "property.timezone": "时区",
  "property.max_length": "长度上限",
  "property.max_digits": "位数上限",
  field_ids: "字段顺序",
};

function validationDetail(details: unknown): string | null {
  if (typeof details !== "object" || details === null) return null;
  const fields = (details as { fields?: unknown }).fields;
  if (!Array.isArray(fields)) return null;
  const parts: string[] = [];
  for (const entry of fields) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as { field?: unknown; reason?: unknown };
    if (typeof record.field !== "string") continue;
    const label = VALIDATION_LABELS[record.field] ?? record.field;
    const reason = typeof record.reason === "string" ? record.reason : "";
    parts.push(reason === "" ? label : label + "：" + reason);
  }
  return parts.length === 0 ? null : parts.join("；");
}

/**
 * 把字段维护失败翻译成用户能读的两段。
 * 409 / 422 的错误码按后果给中文（服务端文案是英文）；带上 record_ids 的两种失败列出冲突记录。
 * 其余失败退回服务端文案——不编造原因，也不吞掉它。
 */
export function describeFieldError(error: ApiError): FieldErrorCopy {
  switch (error.code) {
    case "field.type_mismatch": {
      const ids = conflictingRecordIds(error.details);
      return {
        title: "字段类型变更失败",
        detail: ids.length === 0 ? null : recordIdDetail(ids, "无法转换"),
      };
    }
    case "validation.duplicate_value": {
      const ids = conflictingRecordIds(error.details);
      return {
        title: "字段已有重复值，不能设为唯一",
        detail: ids.length === 0 ? null : recordIdDetail(ids, "无法使用"),
      };
    }
    case "field.index_locked":
      return { title: "主字段不能删除或移动", detail: null };
    case "field.readonly":
      return { title: "系统字段不可修改", detail: null };
    case "field.name_conflict":
      return { title: "该表已有同名字段", detail: null };
    case "limit.field_count_exceeded":
      return { title: "字段数量已达当前套餐上限", detail: null };
    case "limit.option_count_exceeded":
      return { title: "选项数量已达当前套餐上限", detail: null };
    case "validation.invalid":
      return { title: "提交内容未通过校验", detail: validationDetail(error.details) };
    default:
      if (error.status === 403) return { title: "没有维护该表的权限", detail: null };
      return { title: error.message, detail: null };
  }
}
