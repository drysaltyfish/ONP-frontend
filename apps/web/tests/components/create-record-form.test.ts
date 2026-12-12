import { describe, expect, it } from "vitest";

import {
  buildCreateRecordValues,
  createFieldsOf,
  type CreateRecordField,
} from "@/features/records/createRecordForm";
import type { Field } from "@/lib/contract";

function field(overrides: Partial<Field> & { id: string }): Field {
  return { name: overrides.id, type: "text", ...overrides };
}

const TITLE = field({ id: "title", name: "标题", type: "text", is_primary: true, position: 0 });
const AMOUNT = field({ id: "amount", name: "金额", type: "number", position: 1 });
const STATUS = field({
  id: "status",
  name: "状态",
  type: "single_select",
  position: 2,
  options: [
    { id: "o1", name: "待开始" },
    { id: "o2", name: "进行中" },
  ],
});
const DONE = field({ id: "done", name: "完成", type: "checkbox", position: 3 });
const TAGS = field({
  id: "tags",
  name: "标签",
  type: "multi_select",
  position: 4,
  options: [
    { id: "t1", name: "重点" },
    { id: "t2", name: "跟进" },
  ],
});
const CREATE_TIME = field({
  id: "created_time",
  name: "创建时间",
  type: "created_time",
  position: 5,
});
const FORMULA = field({ id: "total", name: "合计", type: "formula", position: 6 });
const OWNER = field({ id: "owner", name: "负责人", type: "user", position: 7 });
const LOOKUP = field({ id: "lookup", name: "引用", type: "lookup", position: 8 });

function names(fields: readonly CreateRecordField[]): string[] {
  return fields.map((entry) => entry.name);
}

describe("新建记录表单的字段清单", () => {
  it("只列可写字段：服务端维护、查找引用与没有编辑形态的类型不出现，顺序随字段声明", () => {
    const fields = createFieldsOf([
      TITLE,
      AMOUNT,
      STATUS,
      DONE,
      TAGS,
      CREATE_TIME,
      FORMULA,
      OWNER,
      LOOKUP,
    ]);

    expect(names(fields)).toEqual(["标题", "金额", "状态", "完成", "标签"]);
    // 主字段标记来自契约 is_primary，前端据此做必填校验。
    expect(fields[0]?.primary).toBe(true);
    expect(fields.filter((entry) => entry.primary)).toHaveLength(1);
    // 选项随字段带过去，表单的下拉需要名称。
    expect(fields[2]?.options).toEqual([
      { id: "o1", name: "待开始" },
      { id: "o2", name: "进行中" },
    ]);
  });

  it("没有 id 的字段不进表单：提交时拼不出键", () => {
    const fields = createFieldsOf([{ name: "无 id", type: "text" }, TITLE]);
    expect(names(fields)).toEqual(["标题"]);
  });
});

describe("新建记录的值拼装", () => {
  const fields = createFieldsOf([TITLE, AMOUNT, STATUS, DONE, TAGS]);

  it("主字段为空时前端先拦下，并指到主字段", () => {
    const outcome = buildCreateRecordValues(fields, { title: "   ", amount: "12" });
    expect(outcome).toEqual({ ok: false, fieldId: "title", message: "「标题」不能为空" });
  });

  it("空输入不提交（交给服务端默认值），复选框的 false 是有效值", () => {
    const outcome = buildCreateRecordValues(fields, {
      title: "新记录",
      amount: "",
      status: "",
      done: false,
      tags: [],
    });
    expect(outcome).toEqual({ ok: true, values: { title: "新记录", done: false } });
  });

  it("提交的是注册表归一化后的原始值：数字去尾零、日期补零、选项落成 ID", () => {
    const withDate = createFieldsOf([
      TITLE,
      AMOUNT,
      STATUS,
      field({ id: "due", name: "截止", type: "date", position: 10 }),
      TAGS,
    ]);
    const outcome = buildCreateRecordValues(withDate, {
      title: " 新记录 ",
      amount: "12.50",
      status: "待开始",
      due: "2026/3/5",
      tags: ["重点", "t2"],
    });
    // 文本按原样提交（注册表不对文本做修剪），其它类型走各自的归一化。
    expect(outcome).toEqual({
      ok: true,
      values: {
        title: " 新记录 ",
        amount: "12.5",
        status: "o1",
        due: "2026-03-05",
        tags: ["t1", "t2"],
      },
    });
  });

  it("归一化拒绝（单选填了不存在的选项名称）指到那一格，不猜字段归属", () => {
    const outcome = buildCreateRecordValues(fields, { title: "新记录", status: "已取消" });
    expect(outcome).toEqual({
      ok: false,
      fieldId: "status",
      message: "「已取消」不是「状态」的选项",
    });
  });
});
