import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  createFieldRegistry,
  FALLBACK_FIELD_REGISTRATION,
  fieldRegistry,
  type FieldRegistration,
} from "@/grid/fields/registry";
import type { CellViewField } from "@/grid/types";

const textField: CellViewField = { id: "title", name: "标题", type: "text", options: [] };
const selectField: CellViewField = {
  id: "status",
  name: "状态",
  type: "single_select",
  options: [{ id: "o1", name: "待开始" }],
};
const dateField: CellViewField = { id: "due", name: "截止日期", type: "date", options: [] };

/** 最小注册：只关心注册表本身的行为，渲染文案用纯文本占位。 */
function registration(type: string, overrides: Partial<FieldRegistration> = {}): FieldRegistration {
  return {
    type,
    render: (value) => String(value ?? ""),
    toText: (value) => String(value ?? ""),
    normalize: (input) => input,
    editor: "inline",
    editable: true,
    filterOperators: ["eq"],
    convertibleTo: [],
    ...overrides,
  };
}

describe("字段注册表", () => {
  it("按字段类型取到该类型的注册", () => {
    expect(fieldRegistry.get("text").type).toBe("text");
    expect(fieldRegistry.get("single_select").type).toBe("single_select");
    expect(fieldRegistry.get("date").type).toBe("date");
    expect(fieldRegistry.has("text")).toBe(true);
  });

  it("重复注册同一类型直接报错", () => {
    expect(() => createFieldRegistry([registration("text"), registration("text")])).toThrowError(
      "字段类型重复注册：text",
    );
  });

  it("编辑入口为 none 却声明可编辑是矛盾注册", () => {
    expect(() =>
      createFieldRegistry([registration("text", { editor: "none", editable: true })]),
    ).toThrowError("字段类型声明矛盾：text");
  });

  it("未知类型返回兜底注册：只读、无编辑入口、文本投影不丢值", () => {
    expect(fieldRegistry.has("formula")).toBe(false);
    expect(fieldRegistry.get("formula")).toBe(FALLBACK_FIELD_REGISTRATION);
    expect(FALLBACK_FIELD_REGISTRATION.editable).toBe(false);
    expect(FALLBACK_FIELD_REGISTRATION.editor).toBe("none");
    expect(FALLBACK_FIELD_REGISTRATION.readOnlyReason).toBe("字段类型暂不支持编辑：只读");
    expect(FALLBACK_FIELD_REGISTRATION.toText({ label: "目标" }, textField)).toBe("目标");
  });
});

describe("内置字段类型", () => {
  it("三类字段都可编辑且用行内入口，没有只读原因", () => {
    for (const field of [textField, selectField, dateField]) {
      const found = fieldRegistry.get(field.type);
      expect(found.editor).toBe("inline");
      expect(found.editable).toBe(true);
      expect(found.readOnlyReason).toBeUndefined();
    }
  });

  it("文本按原值渲染并原样提交", () => {
    const found = fieldRegistry.get("text");
    render(<>{found.render("需求评审", textField)}</>);
    expect(screen.getByText("需求评审")).toBeInTheDocument();
    expect(found.normalize("改后的标题", textField)).toBe("改后的标题");
  });

  it("日期渲染成斜杠形态，提交换算回 YYYY-MM-DD", () => {
    const found = fieldRegistry.get("date");
    render(<>{found.render("2026-03-05", dateField)}</>);
    expect(screen.getByText("2026/03/05")).toBeInTheDocument();
    expect(found.normalize("2026/03/05", dateField)).toBe("2026-03-05");
    expect(found.normalize("2026/3/5", dateField)).toBe("2026-03-05");
    expect(found.normalize("2026-03-05", dateField)).toBe("2026-03-05");
    expect(found.normalize("下周", dateField)).toBe("下周");
  });

  it("单选渲染保留现有文案语义，提交换算保留选项值", () => {
    const found = fieldRegistry.get("single_select");
    render(<>{found.render("待开始", selectField)}</>);
    expect(screen.getByText("待开始")).toBeInTheDocument();
    expect(found.normalize("o1", selectField)).toBe("o1");
  });

  it("兜底渲染把数组与对象收敛成文本，不静默丢值", () => {
    const fallback = fieldRegistry.get("formula");
    render(<>{fallback.render(["a", "b"], textField)}</>);
    expect(screen.getByText("a、b")).toBeInTheDocument();
    expect(fallback.toText(null, textField)).toBe("");
    expect(fallback.toText(3, textField)).toBe("3");
    expect(fallback.toText(true, textField)).toBe("true");
  });

  it("筛选算子按后端字段类型矩阵声明白名单", () => {
    expect(fieldRegistry.get("text").filterOperators).toEqual([
      "eq",
      "neq",
      "contains",
      "starts_with",
      "ends_with",
      "is_empty",
      "is_not_empty",
    ]);
    expect(fieldRegistry.get("single_select").filterOperators).toEqual([
      "eq",
      "neq",
      "is_empty",
      "is_not_empty",
    ]);
    expect(fieldRegistry.get("date").filterOperators).toEqual([
      "eq",
      "neq",
      "gt",
      "gte",
      "lt",
      "lte",
      "between",
      "is_empty",
      "is_not_empty",
    ]);
  });

  it("可转换目标来自后端的类型转换白名单", () => {
    expect(fieldRegistry.get("text").convertibleTo).toEqual(["single_select", "multi_select"]);
    expect(fieldRegistry.get("single_select").convertibleTo).toEqual(["text"]);
    expect(fieldRegistry.get("date").convertibleTo).toEqual(["text"]);
  });
});
