import { describe, expect, it } from "vitest";

import {
  addCondition,
  addConditionToGroup,
  addSubgroup,
  buildFilter,
  emptyFilterDraft,
  type FilterDraft,
  type FilterFieldRef,
  type FilterOperator,
  FILTER_OPERATOR_LABELS,
  filterIssues,
  filterOperatorsFor,
  filterPatch,
  operatorIsRange,
  operatorNeedsValue,
  parseFilter,
  withCondition,
  withoutCondition,
  withoutSubgroup,
} from "@/lib/filter";

// 期望值来自后端 `internal/fieldtype/operators.go` 的 OperatorsByType，
// 以及 docs/queries.md「算子矩阵」对创建人/更新人系统字段补 has_member 的说明。
// 表驱动：新增字段类型或后端矩阵变化时，这里先红。
const MATRIX: [string, string[]][] = [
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
  ["created_time", ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"]],
  ["created_by", ["eq", "neq", "is_empty", "is_not_empty", "has_member"]],
  ["updated_time", ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"]],
  ["updated_by", ["eq", "neq", "is_empty", "is_not_empty", "has_member"]],
];

describe("筛选算子白名单", () => {
  it.each(MATRIX)("%s 只开放后端矩阵里的算子", (type, operators) => {
    expect(filterOperatorsFor(type)).toEqual(operators);
  });

  it("没有筛选能力的类型返回空表，界面据此不提供字段", () => {
    for (const type of ["link", "duplex_link", "lookup", "formula", "attachment", "unknown"]) {
      expect(filterOperatorsFor(type)).toEqual([]);
    }
  });
});

const TEXT: FilterFieldRef = { id: "f-text", type: "text" };
const NUMBER: FilterFieldRef = { id: "f-number", type: "number" };
const DATE: FilterFieldRef = { id: "f-date", type: "date" };
const CHECK: FilterFieldRef = { id: "f-check", type: "checkbox" };
const MULTI: FilterFieldRef = { id: "f-multi", type: "multi_select" };
const FIELDS: FilterFieldRef[] = [TEXT, NUMBER, DATE, CHECK, MULTI];

/** 用草稿 API 拼一条顶层条件并覆盖算子与值，避免测试依赖内部 id 生成。 */
function draftWith(
  field: FilterFieldRef,
  patch: { op?: FilterOperator; value?: string; valueTo?: string } = {},
): FilterDraft {
  const draft = addCondition(emptyFilterDraft(), field);
  const first = draft.conditions[0];
  if (first === undefined) return draft;
  return withCondition(draft, first.id, patch);
}

describe("筛选 DSL 构造", () => {
  it("文本条件构造出一个 and 组，叶子只带 field / op / value", () => {
    const draft = draftWith(TEXT, { op: "contains", value: " 张 " });

    expect(buildFilter(draft, FIELDS)).toEqual({
      and: [{ field: "f-text", op: "contains", value: "张" }],
    });
  });

  it("数字区间条件是 {from, to}，两端保留原始十进制文本", () => {
    const draft = draftWith(NUMBER, { op: "between", value: "10.50", valueTo: "20" });

    expect(buildFilter(draft, FIELDS)).toEqual({
      and: [{ field: "f-number", op: "between", value: { from: "10.50", to: "20" } }],
    });
  });

  it("判空算子不带 value 键", () => {
    const draft = draftWith(TEXT, { op: "is_empty" });
    const leaf = buildFilter(draft, FIELDS)?.and?.[0];

    expect(leaf).toEqual({ field: "f-text", op: "is_empty" });
    expect(leaf).not.toHaveProperty("value");
  });

  it("复选框的 eq 提交布尔值，选项类型按逗号拆成数组", () => {
    expect(buildFilter(draftWith(CHECK, { op: "eq", value: "true" }), FIELDS)?.and?.[0]).toEqual({
      field: "f-check",
      op: "eq",
      value: true,
    });

    expect(
      buildFilter(draftWith(MULTI, { op: "has_any", value: "opt-1, opt-2" }), FIELDS)?.and?.[0],
    ).toEqual({ field: "f-multi", op: "has_any", value: ["opt-1", "opt-2"] });
  });

  it("一层嵌套：子组用相反的逻辑，作为顶层组的一个成员", () => {
    let draft = draftWith(TEXT, { op: "contains", value: "张" });
    draft = addSubgroup(draft);
    draft = addConditionToGroup(draft, draft.groups[0]?.id ?? "", NUMBER);
    draft = withCondition(draft, draft.groups[0]?.conditions[0]?.id ?? "", {
      op: "gt",
      value: "100",
    });

    expect(buildFilter(draft, FIELDS)).toEqual({
      and: [
        { field: "f-text", op: "contains", value: "张" },
        { or: [{ field: "f-number", op: "gt", value: "100" }] },
      ],
    });
  });

  it("没有条件时构造结果是 null，写回用 {} 表示清空整节", () => {
    const draft = emptyFilterDraft();
    expect(buildFilter(draft, FIELDS)).toBeNull();
    expect(filterPatch(draft, FIELDS)).toEqual({});
  });

  it("条件不完整时给出原因且不构造 DSL", () => {
    const missingOp = addCondition(emptyFilterDraft(), { id: "f-text", type: "text" }, { op: "" });
    expect(filterIssues(missingOp, FIELDS).length).toBeGreaterThan(0);
    expect(buildFilter(missingOp, FIELDS)).toBeNull();

    const missingValue = draftWith(NUMBER, { op: "between", value: "1" });
    expect(filterIssues(missingValue, FIELDS).length).toBeGreaterThan(0);
    expect(buildFilter(missingValue, FIELDS)).toBeNull();
  });

  it("换字段时算子回到新类型白名单的第一个，旧值不残留", () => {
    const draft = draftWith(TEXT, { op: "contains", value: "张" });
    const changed = withCondition(draft, draft.conditions[0]?.id ?? "", { field: NUMBER });

    expect(changed.conditions[0]).toMatchObject({ field: "f-number", op: "eq", value: "" });
  });

  it("可以删掉单个条件、整组条件与全部条件", () => {
    let draft = addCondition(emptyFilterDraft(), TEXT);
    draft = addCondition(draft, NUMBER);
    draft = addSubgroup(draft);
    expect(draft.conditions).toHaveLength(2);
    expect(draft.groups).toHaveLength(1);

    const removedOne = withoutCondition(draft, draft.conditions[0]?.id ?? "");
    expect(removedOne.conditions).toHaveLength(1);

    const removedGroup = withoutSubgroup(removedOne, draft.groups[0]?.id ?? "");
    expect(removedGroup.groups).toHaveLength(0);

    expect(emptyFilterDraft()).toEqual({ logic: "and", conditions: [], groups: [] });
  });
});

describe("筛选配置的读取", () => {
  it("顶层叶子还原成一条条件", () => {
    const parsed = parseFilter({ field: "f-text", op: "eq", value: "张" }, FIELDS);

    expect(parsed.editable).toBe(true);
    expect(parsed.draft.conditions[0]).toMatchObject({
      field: "f-text",
      op: "eq",
      value: "张",
    });
  });

  it("自己写回的 DSL 能原样读回（含子组与区间）", () => {
    let draft = draftWith(DATE, { op: "between", value: "2026-01-01", valueTo: "2026-01-31" });
    draft = addSubgroup(draft);
    draft = addConditionToGroup(draft, draft.groups[0]?.id ?? "", TEXT);
    draft = withCondition(draft, draft.groups[0]?.conditions[0]?.id ?? "", {
      op: "starts_with",
      value: "A",
    });

    const filter = buildFilter(draft, FIELDS);
    expect(filter).not.toBeNull();
    const parsed = parseFilter(filter ?? {}, FIELDS);

    expect(parsed.editable).toBe(true);
    expect(buildFilter(parsed.draft, FIELDS)).toEqual(filter);
  });

  it("否定与更深的嵌套不假装能编辑：editable 为 false", () => {
    const negated = parseFilter({ not: { field: "f-text", op: "eq", value: "张" } }, FIELDS);
    expect(negated.editable).toBe(false);

    const deep = parseFilter(
      { and: [{ or: [{ and: [{ field: "f-text", op: "eq", value: "张" }] }] }] },
      FIELDS,
    );
    expect(deep.editable).toBe(false);
  });
});
describe("算子到界面文案", () => {
  it("矩阵里出现的每个算子都有中文文案，判空不需要值、区间需要两个端点", () => {
    const seen = new Set<string>();
    for (const [, operators] of MATRIX) for (const op of operators) seen.add(op);
    for (const type of ["created_by", "updated_by"])
      for (const op of filterOperatorsFor(type)) seen.add(op);

    for (const op of seen) {
      expect(FILTER_OPERATOR_LABELS[op as FilterOperator]).toBeTruthy();
    }
    expect(operatorNeedsValue("is_empty")).toBe(false);
    expect(operatorNeedsValue("is_not_empty")).toBe(false);
    expect(operatorNeedsValue("contains")).toBe(true);
    expect(operatorIsRange("between")).toBe(true);
    expect(operatorIsRange("gt")).toBe(false);
  });
});
