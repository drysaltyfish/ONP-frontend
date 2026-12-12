/**
 * 建应用与建表的表单规则（票 m2-frontend-09）：纯函数，页面与弹层只消费这里的结果。
 * 校验口径对齐后端：名称去空白后必填、上限 100 字符、同表内字段不重名（ONP-backend docs/data-model.md）。
 */
import {
  CREATABLE_FIELD_TYPE_NAMES,
  FIELD_TYPE_LABELS,
  type CreatableFieldTypeName,
} from "@/features/workspace/fieldRules";
import type { ApiError } from "@/lib/api";

/** 名称上限与后端 data.MaxNameLength 一致；超长在后端是 422，本地先拦下来省一次往返。 */
export const MAX_NAME_LENGTH = 100;

/**
 * 建表时能直接建出来的字段类型。
 *
 * 来源是后端 M1 的字段类型注册表（ONP-backend docs/data-model.md「字段类型注册表」）。
 * 被排除的都不在这里列，因为它们「选了也建不出来」：
 * - created_time / created_by / updated_time / updated_by：随建表自动生成，客户端再建是 422 field.readonly；
 * - link / duplex_link / lookup 与未排期类型：link 需要 target_table_id，本票不做；
 * - formula / attachment / location / stage / button：还没有创建与编辑形态。
 * 单选 / 多选从票 m2-frontend-10 起可用：表单带选项编辑器，选项按名称提交，后端生成 id。
 */
export type CreatableFieldType = CreatableFieldTypeName;

export interface CreatableFieldTypeOption {
  value: CreatableFieldType;
  label: string;
}

export const CREATABLE_FIELD_TYPES: readonly CreatableFieldTypeOption[] =
  CREATABLE_FIELD_TYPE_NAMES.map((value) => ({ value, label: FIELD_TYPE_LABELS[value] }));

export type CreateKind = "app" | "table";

/** 失败时给用户看的两段：标题说为什么，detail 只在服务端给了具体字段原因时才有。 */
export interface CreateErrorCopy {
  title: string;
  detail: string | null;
}

const APP_NAME_CONFLICT = "已有同名应用，换个名称再试";
const TABLE_NAME_CONFLICT = "该应用下已有同名数据表，换个名称再试";
const FIELD_NAME_CONFLICT = "初始字段重名，换个名称再试";
const APP_LIMIT = "应用数量已达当前套餐上限";
const TABLE_LIMIT = "数据表数量已达当前套餐上限";

function blankName(): string {
  return "名称不能为空";
}

/** 名称必填校验：先去掉首尾空白，再按后端上限检查。 */
export function validateName(raw: string): string | null {
  const name = raw.trim();
  if (name === "") return blankName();
  if (name.length > MAX_NAME_LENGTH) return "名称最多 " + MAX_NAME_LENGTH + " 个字符";
  return null;
}

/** 建表表单里的一行初始字段：名称、类型与选项名称（单选 / 多选才要选项）。 */
export interface InitialFieldDraft {
  name: string;
  type?: CreatableFieldType;
  options?: readonly string[];
}

/** 选项文本的分隔符：顿号、逗号、分号与换行都算，手输与粘贴都会出现。 */
const OPTION_SEPARATORS = /[、，,;；\n]+/;

/** 「待开始、已完成」→ 选项名数组；空项丢掉，不生成空选项。 */
export function parseOptionNames(text: string): string[] {
  return text
    .split(OPTION_SEPARATORS)
    .map((name) => name.trim())
    .filter((name) => name !== "");
}

/**
 * 初始字段逐行校验：空名称与超长按行号指出，重名指出它和前面哪一个冲突。
 * 单选 / 多选还要有选项且选项不重名：后端建表时就要求至少一个选项（fieldtype.ValidateOptions）。
 * 后端把重名判成 409 field.name_conflict，本地先说清第几行，用户不用猜。
 */
export function validateInitialFields(fields: readonly InitialFieldDraft[]): string | null {
  const seen = new Map<string, number>();
  for (const [index, field] of fields.entries()) {
    const position = index + 1;
    const name = field.name.trim();
    if (name === "") return "初始字段 " + position + " 的名称不能为空";
    if (name.length > MAX_NAME_LENGTH) {
      return "初始字段 " + position + " 的名称最多 " + MAX_NAME_LENGTH + " 个字符";
    }
    const key = name.toLocaleLowerCase();
    const first = seen.get(key);
    if (first !== undefined) {
      return "初始字段 " + position + " 的名称与第 " + (first + 1) + " 个重复";
    }
    seen.set(key, index);

    if (field.type === "single_select" || field.type === "multi_select") {
      const options = (field.options ?? [])
        .map((option) => option.trim())
        .filter((option) => option !== "");
      if (options.length === 0) {
        return "初始字段 " + position + " 是单选或多选，至少需要一个选项";
      }
      const optionNames = new Set<string>();
      for (const option of options) {
        const optionKey = option.toLocaleLowerCase();
        if (optionNames.has(optionKey)) return "初始字段 " + position + " 的选项重名";
        optionNames.add(optionKey);
      }
    }
  }
  return null;
}

/**
 * 把创建失败翻译成用户能读的原因。
 * 409 冲突与限额按错误码给中文（服务端文案是英文）；422 保留服务端的字段原因，
 * 其余失败退回服务端文案——不编造原因，也不吞掉它。
 */
export function describeCreateError(error: ApiError, kind: CreateKind): CreateErrorCopy {
  switch (error.code) {
    case "app.name_conflict":
      return { title: APP_NAME_CONFLICT, detail: null };
    case "table.name_conflict":
      return { title: TABLE_NAME_CONFLICT, detail: null };
    case "field.name_conflict":
      return { title: FIELD_NAME_CONFLICT, detail: null };
    case "limit.app_count_exceeded":
      return { title: APP_LIMIT, detail: null };
    case "limit.table_count_exceeded":
      return { title: TABLE_LIMIT, detail: null };
    case "validation.invalid":
      return { title: "提交内容未通过校验", detail: error.message };
    default:
      if (error.status === 403) {
        return {
          title: kind === "app" ? "没有创建应用的权限" : "没有创建数据表的权限",
          detail: null,
        };
      }
      return { title: error.message, detail: null };
  }
}
