import { describe, expect, it } from "vitest";

import {
  describeFieldError,
  draftFromField,
  emptyFieldDraft,
  fieldCreateBody,
  fieldPatchBody,
  FIELD_TYPE_LABELS,
  moveFieldIds,
  validateFieldDraft,
} from "@/features/workspace/fieldRules";
import type { Field } from "@/lib/contract";
import { ApiError } from "@/lib/api";

/** 一个带 id 的字段：纯函数只读 id / is_primary / 类型这些声明，其余不影响规则。 */
function field(overrides: Partial<Field> & { id: string }): Field {
  return { name: overrides.id, type: "text", is_primary: false, ...overrides };
}

const PRIMARY = field({ id: "f-primary", name: "名称", type: "text", is_primary: true });
const STATUS = field({ id: "f-status", name: "状态", type: "single_select" });
const NOTE = field({ id: "f-note", name: "备注", type: "text" });

describe("字段表单规则", () => {
  it("类型标签覆盖契约里的字段类型，未知类型不会拿到空标签", () => {
    expect(FIELD_TYPE_LABELS.text).toBe("文本");
    expect(FIELD_TYPE_LABELS.single_select).toBe("单选");
    expect(FIELD_TYPE_LABELS.multi_select).toBe("多选");
    for (const label of Object.values(FIELD_TYPE_LABELS)) {
      expect(label.length).toBeGreaterThan(0);
    }
  });

  it("名称必填且不超过后端上限", () => {
    const draft = { ...emptyFieldDraft(), name: "  " };
    expect(validateFieldDraft(draft, null)).toBe("名称不能为空");
    expect(validateFieldDraft({ ...draft, name: "名".repeat(101) }, null)).toBe(
      "名称最多 100 个字符",
    );
    expect(validateFieldDraft({ ...draft, name: "金额" }, null)).toBeNull();
  });

  it("单选与多选至少需要一个选项，选项名逐行校验", () => {
    const single = { ...emptyFieldDraft("single_select"), name: "状态" };
    expect(validateFieldDraft(single, null)).toBe("单选、多选字段至少需要一个选项");

    const blank = {
      ...single,
      options: [
        { id: null, name: "待开始" },
        { id: null, name: "  " },
      ],
    };
    expect(validateFieldDraft(blank, null)).toBe("选项 2 的名称不能为空");

    const duplicated = {
      ...single,
      options: [
        { id: null, name: "待开始" },
        { id: null, name: " 待开始 " },
      ],
    };
    expect(validateFieldDraft(duplicated, null)).toBe("选项 2 与第 1 个选项重名");

    const filled = { ...single, options: [{ id: null, name: "待开始" }] };
    expect(validateFieldDraft(filled, null)).toBeNull();
  });

  it("数字精度只能提高，日期时间不能改回仅日期", () => {
    const current = field({
      id: "f-amount",
      name: "金额",
      type: "number",
      property: { precision: 2 },
    });
    const lower = { ...draftFromField(current), precision: 1 };
    expect(validateFieldDraft(lower, current)).toBe("数字精度只能提高");
    const same = { ...draftFromField(current), precision: 3 };
    expect(validateFieldDraft(same, current)).toBeNull();
    expect(validateFieldDraft({ ...draftFromField(current), precision: 7 }, current)).toBe(
      "数字精度只能是 0 到 6 的整数",
    );

    const when = field({
      id: "f-when",
      name: "开始",
      type: "date",
      property: { format: "datetime" },
    });
    const dateOnly = { ...draftFromField(when), dateFormat: "date" as const };
    expect(validateFieldDraft(dateOnly, when)).toBe("日期时间字段不能改回仅日期");
  });

  it("建字段请求体只带该类型认识的属性：数字带精度、日期带格式、选项只给单选多选", () => {
    const amount = { ...emptyFieldDraft("number"), name: "金额", precision: 2 };
    expect(fieldCreateBody(amount)).toEqual({
      name: "金额",
      type: "number",
      required: false,
      unique: false,
      property: { precision: 2 },
    });

    const status = {
      ...emptyFieldDraft("single_select"),
      name: "状态",
      options: [
        { id: null, name: "待开始" },
        { id: "o-2", name: "已完成" },
      ],
    };
    expect(fieldCreateBody(status)).toEqual({
      name: "状态",
      type: "single_select",
      required: false,
      unique: false,
      options: [{ name: "待开始" }, { id: "o-2", name: "已完成" }],
    });

    expect(fieldCreateBody({ ...emptyFieldDraft("text"), name: "备注" })).toEqual({
      name: "备注",
      type: "text",
      required: false,
      unique: false,
    });
  });

  it("改字段只在类型变化时提交 type，属性随类型一起提交", () => {
    const patch = fieldPatchBody({ ...draftFromField(NOTE), name: "说明" }, NOTE);
    expect(patch).toEqual({ name: "说明", required: false, unique: false });

    const converted = fieldPatchBody(
      { ...draftFromField(NOTE), type: "multi_select", options: [{ id: null, name: "甲" }] },
      NOTE,
    );
    expect(converted).toEqual({
      name: "备注",
      required: false,
      unique: false,
      type: "multi_select",
      options: [{ name: "甲" }],
    });
  });

  it("改属性只提交该类型认识的 property 小节", () => {
    const amount = field({
      id: "f-amount",
      name: "金额",
      type: "number",
      property: { precision: 2 },
    });
    expect(fieldPatchBody({ ...draftFromField(amount), precision: 3 }, amount)).toEqual({
      name: "金额",
      required: false,
      unique: false,
      property: { precision: 3 },
    });
  });

  it("属性里本票没编辑的键原样保留，不静默丢掉时区与取值范围", () => {
    // 后端 PATCH 的 property 是整节替换：只带 format 会把 datetime 的 timezone 抹掉。
    const when = field({
      id: "f-when",
      name: "开始",
      type: "date",
      property: { format: "datetime", timezone: "Asia/Shanghai" },
    });
    expect(fieldPatchBody({ ...draftFromField(when), name: "开始时间" }, when)).toEqual({
      name: "开始时间",
      required: false,
      unique: false,
      property: { format: "datetime", timezone: "Asia/Shanghai" },
    });

    const amount = field({
      id: "f-amount",
      name: "金额",
      type: "number",
      property: { precision: 2, min: "0", max: "100" },
    });
    expect(fieldPatchBody({ ...draftFromField(amount), precision: 3 }, amount)).toEqual({
      name: "金额",
      required: false,
      unique: false,
      property: { precision: 3, min: "0", max: "100" },
    });
  });

  it("主字段固定首位：任何字段都不会被移到它前面", () => {
    const fields = [PRIMARY, STATUS, NOTE];
    expect(moveFieldIds(fields, 2, -1)).toEqual([PRIMARY.id, NOTE.id, STATUS.id]);
    expect(moveFieldIds(fields, 1, -1)).toBeNull();
    expect(moveFieldIds(fields, 0, 1)).toBeNull();
    expect(moveFieldIds(fields, 2, 1)).toBeNull();
    expect(moveFieldIds(fields, 9, -1)).toBeNull();
  });

  it("排序提交的是全部活跃字段的完整排列", () => {
    const fields = [PRIMARY, STATUS, NOTE];
    expect(moveFieldIds(fields, 1, 1)).toEqual([PRIMARY.id, NOTE.id, STATUS.id]);
  });

  it("field.type_mismatch 展示冲突记录的前 10 条", () => {
    const ids = Array.from({ length: 12 }, (_, index) => "rec-" + (index + 1));
    const error = new ApiError(
      409,
      "field.type_mismatch",
      "existing values cannot be converted",
      "req-1",
      {
        field: "f-status",
        from_type: "text",
        to_type: "number",
        record_ids: ids,
      },
    );
    const copy = describeFieldError(error);
    expect(copy.title).toBe("字段类型变更失败");
    expect(copy.detail).toContain("共 12 条记录的值无法转换");
    for (const id of ids.slice(0, 10)) expect(copy.detail).toContain(id);
    expect(copy.detail).not.toContain("rec-11");
    expect(copy.detail).not.toContain("rec-12");
  });

  it("少于 10 条冲突记录时全部列出", () => {
    const error = new ApiError(409, "validation.duplicate_value", "duplicate values", "req-2", {
      field: "f-code",
      record_ids: ["rec-1", "rec-2"],
    });
    expect(describeFieldError(error)).toEqual({
      title: "字段已有重复值，不能设为唯一",
      detail: "以下 2 条记录的值无法使用：rec-1、rec-2",
    });
  });

  it("删除与移动主字段、系统字段、重名与限额各有可读原因", () => {
    expect(describeFieldError(new ApiError(409, "field.index_locked", "locked")).title).toBe(
      "主字段不能删除或移动",
    );
    expect(describeFieldError(new ApiError(422, "field.readonly", "readonly")).title).toBe(
      "系统字段不可修改",
    );
    expect(describeFieldError(new ApiError(409, "field.name_conflict", "conflict")).title).toBe(
      "该表已有同名字段",
    );
    expect(describeFieldError(new ApiError(409, "limit.field_count_exceeded", "limit")).title).toBe(
      "字段数量已达当前套餐上限",
    );
    expect(
      describeFieldError(new ApiError(422, "limit.option_count_exceeded", "limit")).title,
    ).toBe("选项数量已达当前套餐上限");
  });

  it("422 的逐项原因带上字段名", () => {
    const error = new ApiError(422, "validation.invalid", "invalid field property", "req-3", {
      fields: [{ field: "property.precision", reason: "must be an integer between 0 and 6" }],
    });
    const copy = describeFieldError(error);
    expect(copy.title).toBe("提交内容未通过校验");
    expect(copy.detail).toContain("精度");
  });
});
