/**
 * 新建记录表单的规则（票 m2-frontend-04）：纯函数，弹层只消费这里的结果。
 *
 * 表单只列可写字段。新建行没有服务端下发的 can_write / fields_writable（那是逐行的），
 * 判据取注册表的 editable：服务端维护字段（自动编号、创建/更新时间与人员）、查找引用、
 * 关联与还没有编辑形态的类型本就没有编辑入口，与后端写路径的接受集合一致。
 * 主字段必填在前端先拦一次；其余字段的空输入不提交，把默认值留给服务端。
 */
import { FieldValueRejected, fieldRegistry } from "@/grid/fields/registry";
import type { CellViewField, CellViewFieldOption } from "@/grid/types";
import type { Field } from "@/lib/contract";

/** 表单里的一格：网格的字段视图模型 + 建行才需要的契约标记。 */
export interface CreateRecordField extends CellViewField {
  /** 主字段：建行时必填，前端先校验（服务端仍是边界）。 */
  primary: boolean;
}

export type CreateFieldDraft = Readonly<Record<string, unknown>>;

export type BuildCreateValuesResult =
  | { ok: true; values: Record<string, unknown> }
  | { ok: false; fieldId: string; message: string };

/**
 * 契约字段 → 表单字段：按声明顺序（position）排，没有 id 的字段跳过（提交时拼不出键）。
 * 只保留注册表声明可编辑的类型；选项与类型属性原样带过去，归一化仍走注册表。
 */
export function createFieldsOf(fields: readonly Field[]): CreateRecordField[] {
  return fields
    .filter((field): field is Field & { id: string } => field.id !== undefined)
    .filter((field) => fieldRegistry.get(field.type ?? "text").editable)
    .sort((left, right) => (left.position ?? 0) - (right.position ?? 0))
    .map((field) => ({
      id: field.id,
      name: field.name ?? field.id,
      type: field.type ?? "text",
      options: (field.options ?? []).map((option): CellViewFieldOption => ({
        id: option.id ?? "",
        name: option.name ?? "",
      })),
      property: field.property,
      primary: field.is_primary === true,
    }));
}

/** 草稿是否算「没填」：复选框的 false 是有效值，其余空串 / 空数组 / 空值都算没填。 */
function blankDraft(control: string, draft: unknown): boolean {
  if (control === "checkbox") return false;
  if (Array.isArray(draft)) return draft.length === 0;
  if (draft === null || draft === undefined) return true;
  return typeof draft === "string" && draft.trim() === "";
}

/**
 * 草稿 → 提交体。逐字段经注册表归一化（数字去尾零、日期补零、选项落成 ID），
 * 归一化拒绝直接指到那一格；没填的字段不出现，新建行的默认值由服务端给。
 * 主字段必须在提交体里：它空了就是一条没有标识的记录。
 */
export function buildCreateRecordValues(
  fields: readonly CreateRecordField[],
  drafts: CreateFieldDraft,
): BuildCreateValuesResult {
  const values: Record<string, unknown> = {};
  for (const field of fields) {
    const registration = fieldRegistry.get(field.type);
    const control = registration.editControl ?? "text";
    const draft = drafts[field.id] ?? null;
    if (blankDraft(control, draft)) continue;
    let value: unknown;
    try {
      value = registration.normalize(draft, field);
    } catch (rejection) {
      if (rejection instanceof FieldValueRejected) {
        return { ok: false, fieldId: field.id, message: rejection.message };
      }
      throw rejection;
    }
    if (blankDraft(control, value)) continue;
    values[field.id] = value;
  }

  const primary = fields.find((field) => field.primary);
  if (primary !== undefined && !(primary.id in values)) {
    return { ok: false, fieldId: primary.id, message: "「" + primary.name + "」不能为空" };
  }
  return { ok: true, values };
}
