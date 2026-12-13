import { describe, expect, it } from "vitest";

import {
  draftTextOf,
  FieldValueRejected,
  fieldRegistry,
  inlineControlFor,
} from "@/grid/fields/registry";
import type { CellViewField } from "@/grid/types";

/**
 * 票 m2-frontend-03 的接缝：字段注册表向网格声明「用哪种编辑入口、哪种控件、提交前怎么归一化」。
 * 只断言注册表的输入输出；Grid 的编辑交互在 grid-field-editing.test.tsx，窄屏弹层在 cell-sheet.test.tsx。
 */

const textField: CellViewField = { id: "title", name: "标题", type: "text", options: [] };
const numberField: CellViewField = { id: "amount", name: "金额", type: "number", options: [] };
const preciseNumberField: CellViewField = {
  id: "price",
  name: "单价",
  type: "number",
  options: [],
  property: { precision: 2 },
};
const selectField: CellViewField = {
  id: "status",
  name: "状态",
  type: "single_select",
  options: [
    { id: "o1", name: "待开始" },
    { id: "o2", name: "进行中" },
  ],
};
const multiSelectField: CellViewField = {
  id: "tags",
  name: "标签",
  type: "multi_select",
  options: [
    { id: "o1", name: "前端" },
    { id: "o2", name: "后端" },
  ],
};
const dateField: CellViewField = { id: "due", name: "截止日期", type: "date", options: [] };
const checkboxField: CellViewField = { id: "done", name: "完成", type: "checkbox", options: [] };
const phoneField: CellViewField = { id: "tel", name: "电话", type: "phone", options: [] };
const urlField: CellViewField = { id: "site", name: "网址", type: "url", options: [] };

describe("可编辑字段的编辑入口", () => {
  it("八类字段都能编辑，行内与浮层各按票面分派", () => {
    const expected: [CellViewField, string, string][] = [
      [textField, "inline", "text"],
      [numberField, "inline", "number"],
      [dateField, "inline", "text"],
      [checkboxField, "inline", "checkbox"],
      [phoneField, "inline", "tel"],
      [urlField, "inline", "url"],
      [selectField, "sheet", "single_option"],
      [multiSelectField, "sheet", "multi_option"],
    ];
    for (const [field, editor, editControl] of expected) {
      const registration = fieldRegistry.get(field.type);
      expect({ type: field.type, editor: registration.editor }).toEqual({
        type: field.type,
        editor,
      });
      expect({ type: field.type, control: registration.editControl }).toEqual({
        type: field.type,
        control: editControl,
      });
      expect(registration.editable).toBe(true);
      expect(registration.readOnlyReason).toBeUndefined();
    }
  });

  it("浮层入口的字段没有行内控件：选项清单只在弹层里出现", () => {
    expect(inlineControlFor("single_select")).toBeUndefined();
    expect(inlineControlFor("multi_select")).toBeUndefined();
    expect(inlineControlFor("number")).toBe("number");
    expect(inlineControlFor("checkbox")).toBe("checkbox");
    expect(inlineControlFor("text")).toBe("text");
  });

  it("人员与关联等类型仍没有编辑入口，各带原因", () => {
    for (const type of [
      "user",
      "link",
      "duplex_link",
      "lookup",
      "formula",
      "attachment",
      "location",
      "stage",
      "button",
      "auto_number",
      "created_time",
      "created_by",
      "updated_time",
      "updated_by",
    ]) {
      const registration = fieldRegistry.get(type);
      expect({ type, editor: registration.editor }).toEqual({ type, editor: "none" });
      expect(registration.editable).toBe(false);
      expect(registration.readOnlyReason).toBeTruthy();
    }
  });
});

describe("提交值归一化", () => {
  it("数字去尾零；没声明精度时不多舍一位", () => {
    const registration = fieldRegistry.get("number");
    expect(registration.normalize("12.50", numberField)).toBe("12.5");
    expect(registration.normalize(" 12.500 ", numberField)).toBe("12.5");
    expect(registration.normalize("-3.140", numberField)).toBe("-3.14");
    expect(registration.normalize("120", numberField)).toBe("120");
    expect(registration.normalize("0.10", numberField)).toBe("0.1");
  });

  it("数字声明了精度就按精度舍入，不补尾零", () => {
    const registration = fieldRegistry.get("number");
    expect(registration.normalize("12.567", preciseNumberField)).toBe("12.57");
    expect(registration.normalize("12.5", preciseNumberField)).toBe("12.5");
    expect(registration.normalize("12.500", preciseNumberField)).toBe("12.5");
  });

  it("数字空输入归一成 null（清空），认不出的原样提交交给服务端报原因", () => {
    const registration = fieldRegistry.get("number");
    expect(registration.normalize("", numberField)).toBeNull();
    expect(registration.normalize("   ", numberField)).toBeNull();
    expect(registration.normalize("12a", numberField)).toBe("12a");
  });

  it("多选提交去重后的选项 ID 数组，数组与分隔文本两种草稿都收", () => {
    const registration = fieldRegistry.get("multi_select");
    expect(registration.normalize(["o1", "o1", "o2"], multiSelectField)).toEqual(["o1", "o2"]);
    expect(registration.normalize("o1、o2", multiSelectField)).toEqual(["o1", "o2"]);
    expect(registration.normalize("o1, o2", multiSelectField)).toEqual(["o1", "o2"]);
    expect(registration.normalize("o1；o2", multiSelectField)).toEqual(["o1", "o2"]);
    expect(registration.normalize("前端, 后端", multiSelectField)).toEqual(["o1", "o2"]);
    expect(registration.normalize("", multiSelectField)).toEqual([]);
    expect(registration.normalize(null, multiSelectField)).toEqual([]);
    expect(registration.normalize(["o2", 3, " o1 "], multiSelectField)).toEqual(["o2", "o1"]);
  });

  it("多选里有一项匹配不到就整条拒绝，并指出是哪一项", () => {
    const registration = fieldRegistry.get("multi_select");
    expect(() => registration.normalize("o1、o9", multiSelectField)).toThrowError(
      new FieldValueRejected("「o9」不是「标签」的选项"),
    );
  });

  it("单选把选项名称换回 ID（名称大小写不敏感），空值归一成 null", () => {
    const registration = fieldRegistry.get("single_select");
    expect(registration.normalize("待开始", selectField)).toBe("o1");
    expect(registration.normalize(" o2 ", selectField)).toBe("o2");
    expect(registration.normalize("", selectField)).toBeNull();
    expect(registration.normalize("  ", selectField)).toBeNull();
  });

  it("单选匹配不到选项就拒绝，指出是哪一个值", () => {
    const registration = fieldRegistry.get("single_select");
    expect(() => registration.normalize("旧选项", selectField)).toThrowError(
      new FieldValueRejected("「旧选项」不是「状态」的选项"),
    );
  });

  it("复选框提交布尔", () => {
    const registration = fieldRegistry.get("checkbox");
    expect(registration.normalize("true", checkboxField)).toBe(true);
    expect(registration.normalize(true, checkboxField)).toBe(true);
    expect(registration.normalize("false", checkboxField)).toBe(false);
    expect(registration.normalize(false, checkboxField)).toBe(false);
  });

  it("电话与网址修剪空白", () => {
    expect(fieldRegistry.get("phone").normalize(" 13800138000 ", phoneField)).toBe("13800138000");
    expect(fieldRegistry.get("url").normalize("  https://example.com  ", urlField)).toBe(
      "https://example.com",
    );
  });

  it("文本与日期保持票 02 的归一化行为", () => {
    expect(fieldRegistry.get("text").normalize(" 需求评审 ", textField)).toBe(" 需求评审 ");
    expect(fieldRegistry.get("date").normalize("2026/4/6", dateField)).toBe("2026-04-06");
  });
});

describe("草稿回填", () => {
  it("单选与多选的行内草稿用选项名称，而不是 ID", () => {
    expect(fieldRegistry.get("single_select").toDraft?.("o1", selectField)).toBe("待开始");
    expect(fieldRegistry.get("multi_select").toDraft?.(["o1", "o2"], multiSelectField)).toBe(
      "前端、后端",
    );
  });

  it("复选框的草稿是 true/false 文本，没有 toDraft 的类型回填原始值", () => {
    expect(draftTextOf(checkboxField, true)).toBe("true");
    expect(draftTextOf(checkboxField, false)).toBe("false");
    expect(draftTextOf(numberField, "12.5")).toBe("12.5");
    expect(draftTextOf(textField, "需求评审")).toBe("需求评审");
  });
});
