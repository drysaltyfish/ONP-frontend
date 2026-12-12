import { render, screen } from "@testing-library/react";
import { assert, describe, expect, it } from "vitest";

import {
  createFieldRegistry,
  FALLBACK_FIELD_REGISTRATION,
  fieldRegistry,
  typeReadOnlyReason,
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
const numberField: CellViewField = {
  id: "amount",
  name: "金额",
  type: "number",
  options: [],
  property: { precision: 2 },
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
const checkboxField: CellViewField = { id: "done", name: "完成", type: "checkbox", options: [] };
const userField: CellViewField = { id: "owner", name: "负责人", type: "user", options: [] };
const createdByField: CellViewField = { id: "by", name: "创建人", type: "created_by", options: [] };
const createdTimeField: CellViewField = {
  id: "at",
  name: "创建时间",
  type: "created_time",
  options: [],
};
const phoneField: CellViewField = { id: "tel", name: "电话", type: "phone", options: [] };
const urlField: CellViewField = { id: "site", name: "网址", type: "url", options: [] };
const autoNumberField: CellViewField = {
  id: "no",
  name: "编号",
  type: "auto_number",
  options: [],
};
const linkField: CellViewField = { id: "customer", name: "客户", type: "link", options: [] };
const duplexLinkField: CellViewField = {
  id: "related",
  name: "关联",
  type: "duplex_link",
  options: [],
};
const lookupField: CellViewField = { id: "region", name: "区域", type: "lookup", options: [] };
const formulaField: CellViewField = { id: "total", name: "公式", type: "formula", options: [] };
const futureField: CellViewField = { id: "ai", name: "未来类型", type: "future_ai", options: [] };

/** 最小注册：只关心注册表本身的行为，渲染文案用纯文本占位。 */
function registration(type: string, overrides: Partial<FieldRegistration> = {}): FieldRegistration {
  return {
    type,
    render: (value) => String(value ?? ""),
    toText: (value) => String(value ?? ""),
    normalize: (input) => input,
    editor: "inline",
    editControl: "text",
    editable: true,
    form: {
      creatable: false,
      required: false,
      unique: false,
      primary: false,
      options: false,
      properties: [],
    },
    sortable: false,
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
    expect(fieldRegistry.has("future_ai")).toBe(false);
    expect(fieldRegistry.get("future_ai")).toBe(FALLBACK_FIELD_REGISTRATION);
    expect(FALLBACK_FIELD_REGISTRATION.editable).toBe(false);
    expect(FALLBACK_FIELD_REGISTRATION.editor).toBe("none");
    expect(FALLBACK_FIELD_REGISTRATION.readOnlyReason).toBe("字段类型暂不支持编辑：只读");
    expect(FALLBACK_FIELD_REGISTRATION.toText({ label: "目标" }, textField)).toBe("目标");
  });
});

/** 表单能力表的一行：类型名与它声明的建表 / 字段表单能力。 */
type FormCapabilityRow = {
  creatable: boolean;
  required: boolean;
  unique: boolean;
  primary: boolean;
  options: boolean;
  properties: string[];
};

describe("内置字段类型", () => {
  // 期望值来自 ONP-backend internal/fieldtype 的 RequiredAllowed / UniqueAllowed / PrimaryAllowed，
  // 以及建表入口的范围（票 m2-frontend-09/10）。字段表单、建表表单与本地校验都查这张声明。
  it.each<[string, FormCapabilityRow]>([
    [
      "text",
      {
        creatable: true,
        required: true,
        unique: true,
        primary: true,
        options: false,
        properties: [],
      },
    ],
    [
      "number",
      {
        creatable: true,
        required: true,
        unique: true,
        primary: true,
        options: false,
        properties: ["precision"],
      },
    ],
    [
      "single_select",
      {
        creatable: true,
        required: true,
        unique: true,
        primary: false,
        options: true,
        properties: [],
      },
    ],
    [
      "multi_select",
      {
        creatable: true,
        required: true,
        unique: false,
        primary: false,
        options: true,
        properties: [],
      },
    ],
    [
      "date",
      {
        creatable: true,
        required: true,
        unique: true,
        primary: true,
        options: false,
        properties: ["date_format"],
      },
    ],
    [
      "checkbox",
      {
        creatable: true,
        required: true,
        unique: false,
        primary: false,
        options: false,
        properties: [],
      },
    ],
    [
      "user",
      {
        creatable: true,
        required: true,
        unique: false,
        primary: false,
        options: false,
        properties: [],
      },
    ],
    [
      "phone",
      {
        creatable: true,
        required: true,
        unique: true,
        primary: true,
        options: false,
        properties: [],
      },
    ],
    [
      "url",
      {
        creatable: true,
        required: true,
        unique: true,
        primary: true,
        options: false,
        properties: [],
      },
    ],
    [
      "auto_number",
      {
        creatable: true,
        required: false,
        unique: false,
        primary: false,
        options: false,
        properties: [],
      },
    ],
    ...[
      "created_time",
      "created_by",
      "updated_time",
      "updated_by",
      "link",
      "duplex_link",
      "lookup",
      "formula",
      "attachment",
      "location",
      "stage",
      "button",
    ].map((type): [string, FormCapabilityRow] => [
      type,
      {
        creatable: false,
        required: false,
        unique: false,
        primary: false,
        options: false,
        properties: [],
      },
    ]),
  ])("%s 的表单能力声明在注册表里", (type, expected) => {
    expect(fieldRegistry.get(type).form).toEqual(expected);
  });

  it("文本与日期用行内入口，单选与多选留给浮层入口", () => {
    for (const field of [textField, dateField]) {
      const found = fieldRegistry.get(field.type);
      expect(found.editor).toBe("inline");
      expect(found.editable).toBe(true);
      expect(found.readOnlyReason).toBeUndefined();
    }
    // 票 m2-frontend-03：选项类字段的编辑形态是浮层（窄屏弹层给选项清单）。
    for (const field of [selectField, multiSelectField]) {
      const found = fieldRegistry.get(field.type);
      expect(found.editor).toBe("sheet");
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

  it("单选按选项 ID 显示名称，提交换算保留选项值", () => {
    const found = fieldRegistry.get("single_select");
    render(<>{found.render("o1", selectField)}</>);
    expect(screen.getByText("待开始")).toBeInTheDocument();
    expect(found.normalize("o1", selectField)).toBe("o1");
  });

  it("兜底渲染把数组与对象收敛成文本，不静默丢值", () => {
    const fallback = fieldRegistry.get("future_ai");
    render(<>{fallback.render(["a", "b"], textField)}</>);
    expect(screen.getByText("a、b")).toBeInTheDocument();
    expect(fallback.toText(null, textField)).toBe("");
    expect(fallback.toText(3, textField)).toBe("3");
    expect(fallback.toText(true, textField)).toBe("true");
  });

  // 期望值来自后端 internal/fieldtype/operators.go 的 OperatorsByType，
  // 以及 docs/queries.md「算子矩阵」对创建人/更新人系统字段补 has_member 的说明。
  // 表驱动：新增字段类型或后端矩阵变化时，这里先红。lib/filter 只查这张表，不另存矩阵。
  it.each<[string, string[]]>([
    ["text", ["eq", "neq", "contains", "starts_with", "ends_with", "is_empty", "is_not_empty"]],
    ["number", ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"]],
    ["single_select", ["eq", "neq", "is_empty", "is_not_empty"]],
    ["multi_select", ["has_member", "has_any", "has_all", "is_empty", "is_not_empty"]],
    ["date", ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"]],
    ["checkbox", ["eq", "neq", "is_empty", "is_not_empty"]],
    ["user", ["has_member", "has_any", "is_empty", "is_not_empty"]],
    ["phone", ["eq", "neq", "contains", "starts_with", "ends_with", "is_empty", "is_not_empty"]],
    ["url", ["eq", "neq", "contains", "starts_with", "ends_with", "is_empty", "is_not_empty"]],
    ["auto_number", ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"]],
    [
      "created_time",
      ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"],
    ],
    ["created_by", ["eq", "neq", "is_empty", "is_not_empty", "has_member"]],
    [
      "updated_time",
      ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"],
    ],
    ["updated_by", ["eq", "neq", "is_empty", "is_not_empty", "has_member"]],
    ["link", []],
    ["duplex_link", []],
    ["lookup", []],
    ["formula", []],
    ["attachment", []],
    ["location", []],
    ["stage", []],
    ["button", []],
  ])("%s 的筛选算子与后端矩阵一致", (type, operators) => {
    expect(fieldRegistry.get(type).filterOperators).toEqual(operators);
  });

  it("22 类字段都有算子声明，未注册类型拿空表", () => {
    expect(fieldRegistry.types).toHaveLength(22);
    for (const type of fieldRegistry.types) {
      expect(Array.isArray(fieldRegistry.get(type).filterOperators)).toBe(true);
    }
    expect(FALLBACK_FIELD_REGISTRATION.filterOperators).toEqual([]);
  });

  it("可转换目标来自后端的类型转换白名单", () => {
    expect(fieldRegistry.get("text").convertibleTo).toEqual(["single_select", "multi_select"]);
    expect(fieldRegistry.get("single_select").convertibleTo).toEqual(["text"]);
    expect(fieldRegistry.get("date").convertibleTo).toEqual(["text"]);
    // 后端 fieldtype.Conversions：数字、多选、复选框只回文本；人员 / 电话 / 网址 / 自动编号没有转换方向。
    expect(fieldRegistry.get("number").convertibleTo).toEqual(["text"]);
    expect(fieldRegistry.get("multi_select").convertibleTo).toEqual(["text"]);
    expect(fieldRegistry.get("checkbox").convertibleTo).toEqual(["text"]);
    expect(fieldRegistry.get("user").convertibleTo).toEqual([]);
  });

  // 期望值来自后端 internal/query/sort.go 的 sortableField：多选、复选框与关联/查找引用不在允许集里。
  it.each<[string, boolean]>([
    ["text", true],
    ["number", true],
    ["single_select", true],
    ["multi_select", false],
    ["date", true],
    ["checkbox", false],
    ["user", true],
    ["phone", true],
    ["url", true],
    ["auto_number", true],
    ["created_time", true],
    ["created_by", true],
    ["updated_time", true],
    ["updated_by", true],
    ["link", false],
    ["duplex_link", false],
    ["lookup", false],
    ["formula", false],
    ["attachment", false],
    ["location", false],
    ["stage", false],
    ["button", false],
  ])("%s 的排序能力声明在注册表里", (type, sortable) => {
    expect(fieldRegistry.get(type).sortable).toBe(sortable);
  });
});
const FIELD_TYPES = [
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
  "created_time",
  "created_by",
  "updated_time",
  "updated_by",
  "link",
  "duplex_link",
  "lookup",
  "formula",
  "attachment",
  "location",
  "stage",
  "button",
];

describe("字段只读渲染", () => {
  it("数字按字段精度补零并加千分位", () => {
    const found = fieldRegistry.get("number");
    render(<>{found.render("1234.5", numberField)}</>);
    expect(screen.getByText("1,234.50")).toBeInTheDocument();
    expect(found.toText("1234.5", numberField)).toBe("1,234.50");
  });

  it("多选把选项 ID 数组翻成名称列表", () => {
    const found = fieldRegistry.get("multi_select");
    render(<>{found.render(["o1", "o2"], multiSelectField)}</>);
    expect(screen.getByText("前端、后端")).toBeInTheDocument();
    expect(found.toText(["o1"], multiSelectField)).toBe("前端");
  });

  it("多选里的未知选项 ID 逐项标记", () => {
    const found = fieldRegistry.get("multi_select");
    render(<>{found.render(["o1", "o9"], multiSelectField)}</>);
    expect(screen.getByText("前端、未知选项：o9")).toBeInTheDocument();
  });

  it("复选框显示是/否，而不是 true/false", () => {
    const found = fieldRegistry.get("checkbox");
    const yes = render(<>{found.render(true, checkboxField)}</>);
    expect(yes.container).toHaveTextContent("是");
    const no = render(<>{found.render(false, checkboxField)}</>);
    expect(no.container).toHaveTextContent("否");
  });

  it("人员字段显示用户 ID 尾段，title 说明是用户 ID", () => {
    const found = fieldRegistry.get("user");
    const id = "3f2a9c1e-8b7d-4a5f-9e6d-1c2b3a4d5e6f";
    render(<>{found.render(id, userField)}</>);
    expect(screen.getByText("…3a4d5e6f")).toHaveAttribute("title", "用户 ID：" + id);
  });

  it("人员多选按尾段列表显示", () => {
    const found = fieldRegistry.get("user");
    render(<>{found.render(["aaaa1111", "bbbb2222"], userField)}</>);
    expect(screen.getByText("aaaa1111、bbbb2222")).toBeInTheDocument();
  });

  it("创建人字段按人员字段同样显示", () => {
    const found = fieldRegistry.get("created_by");
    render(<>{found.render("3f2a9c1e-8b7d-4a5f-9e6d-1c2b3a4d5e6f", createdByField)}</>);
    expect(screen.getByText("…3a4d5e6f")).toBeInTheDocument();
  });

  it("日期带时间的值显示日期与时间，不丢掉时间", () => {
    const found = fieldRegistry.get("date");
    render(<>{found.render("2026-03-05T08:30:00Z", dateField)}</>);
    expect(screen.getByText("2026/03/05 08:30")).toBeInTheDocument();
  });

  it("系统时间字段按 UTC 显示到分钟", () => {
    const found = fieldRegistry.get("created_time");
    render(<>{found.render("2026-03-05T08:30:00Z", createdTimeField)}</>);
    expect(screen.getByText("2026/03/05 08:30")).toBeInTheDocument();
  });

  it("电话、网址与自动编号按可读文本显示", () => {
    const phone = render(<>{fieldRegistry.get("phone").render("13800138000", phoneField)}</>);
    expect(phone.container).toHaveTextContent("13800138000");
    const url = render(<>{fieldRegistry.get("url").render("https://example.com", urlField)}</>);
    expect(url.container).toHaveTextContent("https://example.com");
    const autoNumber = render(<>{fieldRegistry.get("auto_number").render(42, autoNumberField)}</>);
    expect(autoNumber.container).toHaveTextContent("42");
  });

  it("单向关联显示目标记录摘要 label", () => {
    const found = fieldRegistry.get("link");
    render(<>{found.render({ id: "rec-9", label: "客户甲", dangling: false }, linkField)}</>);
    expect(screen.getByText("客户甲")).toBeInTheDocument();
  });

  it("悬空关联显示为悬空", () => {
    const found = fieldRegistry.get("link");
    render(<>{found.render({ id: "rec-9", label: null, dangling: true }, linkField)}</>);
    expect(screen.getByText("悬空")).toBeInTheDocument();
  });

  it("双向关联把多个目标摘要拼成列表", () => {
    const found = fieldRegistry.get("duplex_link");
    render(
      <>
        {found.render(
          [
            { id: "r1", label: "甲", dangling: false },
            { id: "r2", label: "乙", dangling: false },
          ],
          duplexLinkField,
        )}
      </>,
    );
    expect(screen.getByText("甲、乙")).toBeInTheDocument();
  });

  it("查找引用显示对端字段值", () => {
    const found = fieldRegistry.get("lookup");
    render(<>{found.render({ id: "rec-9", value: "华东", dangling: false }, lookupField)}</>);
    expect(screen.getByText("华东")).toBeInTheDocument();
  });

  it("查找引用悬空时显示悬空", () => {
    const found = fieldRegistry.get("lookup");
    render(<>{found.render({ id: "rec-9", value: null, dangling: true }, lookupField)}</>);
    expect(screen.getByText("悬空")).toBeInTheDocument();
  });

  it("公式字段仍显示原值，不静默丢值", () => {
    const found = fieldRegistry.get("formula");
    render(<>{found.render("=1+2", formulaField)}</>);
    expect(screen.getByText("=1+2")).toBeInTheDocument();
    expect(typeReadOnlyReason("formula")).toBeDefined();
  });

  it("未知类型兜底显示文本投影，并带只读原因", () => {
    const fallback = fieldRegistry.get("future_ai");
    render(<>{fallback.render({ label: "目标" }, futureField)}</>);
    expect(screen.getByText("目标")).toBeInTheDocument();
    expect(typeReadOnlyReason("future_ai")).toBe("字段类型暂不支持编辑：只读");
  });

  it("22 种字段类型的空值统一显示为 -", () => {
    for (const type of FIELD_TYPES) {
      const field: CellViewField = { id: "f", name: "字段", type, options: [] };
      const view = render(<>{fieldRegistry.get(type).render(null, field)}</>);
      assert.equal(view.container.textContent, "-", type + " 的空值应当是统一占位");
      view.unmount();
    }
  });

  it("没有编辑形态的类型都给出可读的只读原因", () => {
    for (const type of [
      "user",
      "auto_number",
      "created_time",
      "created_by",
      "updated_time",
      "updated_by",
      "link",
      "duplex_link",
      "lookup",
      "formula",
      "attachment",
      "location",
      "stage",
      "button",
    ]) {
      assert.ok(typeReadOnlyReason(type), type + " 应当有只读原因");
    }
  });
});
