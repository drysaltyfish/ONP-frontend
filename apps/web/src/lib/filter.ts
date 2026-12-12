/**
 * 筛选 DSL 的构造与解析（票 m2-frontend-07）。
 *
 * 后端的事实来源：`docs/queries.md`「筛选 DSL」与 `internal/fieldtype/operators.go` 的
 * OperatorsByType；另按 docs/queries.md 的说明，创建人/更新人系统字段补 has_member。
 * 视图筛选存在服务端的 config.filter 里（docs/views.md「配置语义」：出现的小节整体替换），
 * 前端只做「配置 → 草稿 → DSL」的纯变换，算子与值的语义以后端为准。
 *
 * 白名单为什么放在这里：注册表（grid/fields/registry）里的 filterOperators 在本票基线里
 * 只填了 text / single_select / date 三类，票 03 正在改同一批注册字面量；并行改动会冲突，
 * 所以本票先按后端矩阵在这里补齐，收口票再把镜像合并回注册表（界面的唯一消费者是本模块）。
 *
 * 草稿（FilterDraft）是编辑器的形状：顶层一层 and/or 加最多一层子组，条件带稳定 id 供删除与
 * React key 使用（id 不参与提交）。后端允许的 not 与更深的嵌套不在这里假装能编辑，
 * parseFilter 会以 editable=false 明确拒绝（见 parseFilter 注释）。
 */
import type { FieldFilterOperator } from "@/grid/fields/registry";
import type { Filter, FilterGroup, FilterLeaf } from "@/lib/contract";

/** 筛选算子词汇表：与后端 FilterLeaf.op 一致，声明仍留在字段注册表。 */
export type FilterOperator = FieldFilterOperator;

/** 编辑器需要的字段信息：只依赖 id 与类型，不搬契约 DTO。 */
export interface FilterFieldRef {
  id: string;
  type: string;
}

export type FilterLogic = "and" | "or";

/** 一条筛选条件：值是输入草稿，提交前按字段类型收敛（见 conditionLeaf）。 */
export interface FilterCondition {
  /** 稳定 id：删除与 React key 用，不参与提交。 */
  id: string;
  field: string;
  /** 空串表示还没选算子：这时不构造 DSL，界面据此禁用「应用」。 */
  op: FilterOperator | "";
  value: string;
  /** between 的上界；其它算子忽略。 */
  valueTo: string;
}

/** 一层子组：只装叶子条件，深度固定为两层（后端上限 5，本票不铺满）。 */
export interface FilterSubgroup {
  id: string;
  logic: FilterLogic;
  conditions: FilterCondition[];
}

export interface FilterDraft {
  logic: FilterLogic;
  conditions: FilterCondition[];
  groups: FilterSubgroup[];
}

/**
 * 字段类型 → 可用筛选算子。顺序即界面选项顺序：比较/文本算子在前面，判空在最后。
 * 表的键只包含后端 M1 注册过的类型；未列出的类型（lookup、关联、未注册的新类型）
 * 不给筛选入口，避免界面先让用户选、再吃 422 validation.operator_not_supported。
 */
const OPERATORS_BY_TYPE: Readonly<Record<string, readonly FilterOperator[]>> = {
  text: ["eq", "neq", "contains", "starts_with", "ends_with", "is_empty", "is_not_empty"],
  number: ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"],
  single_select: ["eq", "neq", "is_empty", "is_not_empty"],
  multi_select: ["has_member", "has_any", "has_all", "is_empty", "is_not_empty"],
  date: ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"],
  checkbox: ["eq", "neq", "is_empty", "is_not_empty"],
  user: ["has_member", "has_any", "is_empty", "is_not_empty"],
  phone: ["eq", "neq", "contains", "starts_with", "ends_with", "is_empty", "is_not_empty"],
  url: ["eq", "neq", "contains", "starts_with", "ends_with", "is_empty", "is_not_empty"],
  auto_number: ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"],
  created_time: ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"],
  created_by: ["eq", "neq", "is_empty", "is_not_empty", "has_member"],
  updated_time: ["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"],
  updated_by: ["eq", "neq", "is_empty", "is_not_empty", "has_member"],
};

/** 类型可用的筛选算子；没有筛选能力的类型返回空表。 */
export function filterOperatorsFor(type: string): readonly FilterOperator[] {
  return OPERATORS_BY_TYPE[type] ?? [];
}

/** 草稿 id 只需要在本次会话内唯一；不用随机源，测试与 StrictMode 重放都不受影响。 */
let idSeq = 0;
function nextId(): string {
  idSeq += 1;
  return "cond-" + String(idSeq);
}

function firstOperator(type: string): FilterOperator | "" {
  return filterOperatorsFor(type)[0] ?? "";
}

/** 界面文案：算子的中文说法（约定第 5 条，界面文案中文）。 */
export const FILTER_OPERATOR_LABELS: Readonly<Record<FilterOperator, string>> = {
  eq: "等于",
  neq: "不等于",
  contains: "包含",
  starts_with: "开头是",
  ends_with: "结尾是",
  gt: "大于",
  gte: "大于等于",
  lt: "小于",
  lte: "小于等于",
  between: "介于",
  is_empty: "为空",
  is_not_empty: "不为空",
  has_member: "包含成员",
  has_any: "包含任一项",
  has_all: "包含全部",
};

/** 算子里判空不取值；其余要一个值（区间要两个）。 */
export function operatorNeedsValue(op: FilterOperator | ""): boolean {
  return op !== "" && op !== "is_empty" && op !== "is_not_empty";
}

/** 区间算子：值形态是 {from, to}，界面上要两个输入。 */
export function operatorIsRange(op: FilterOperator | ""): boolean {
  return op === "between";
}

function needsValue(op: FilterOperator | ""): boolean {
  return operatorNeedsValue(op);
}

function isListOperator(op: FilterOperator | ""): boolean {
  return op === "has_any" || op === "has_all";
}

export function emptyFilterDraft(): FilterDraft {
  return { logic: "and", conditions: [], groups: [] };
}

/** 新条件：字段类型决定默认算子，值留空等用户填。 */
export function newCondition(field: FilterFieldRef): FilterCondition {
  return { id: nextId(), field: field.id, op: firstOperator(field.type), value: "", valueTo: "" };
}

export function addCondition(
  draft: FilterDraft,
  field: FilterFieldRef,
  patch: { op?: FilterOperator | ""; value?: string; valueTo?: string } = {},
): FilterDraft {
  return { ...draft, conditions: [...draft.conditions, { ...newCondition(field), ...patch }] };
}

export function addConditionToGroup(
  draft: FilterDraft,
  groupId: string,
  field: FilterFieldRef,
  patch: { op?: FilterOperator | ""; value?: string; valueTo?: string } = {},
): FilterDraft {
  return {
    ...draft,
    groups: draft.groups.map((group) =>
      group.id === groupId
        ? { ...group, conditions: [...group.conditions, { ...newCondition(field), ...patch }] }
        : group,
    ),
  };
}

/**
 * 子组默认用与顶层相反的连接词：用户加一个组通常是想「在这些条件之外再放宽一组」，
 * 与顶层同词只是把条件搬到更深一层，语义没变化。
 */
export function addSubgroup(draft: FilterDraft): FilterDraft {
  const logic: FilterLogic = draft.logic === "and" ? "or" : "and";
  return { ...draft, groups: [...draft.groups, { id: nextId(), logic, conditions: [] }] };
}

/**
 * 改一条条件。换字段时算子回到新类型白名单的第一个并把值清空：
 * 旧值与旧算子在新的类型上未必合法，留着会构造出服务端 422 的 DSL。
 */
export function withCondition(
  draft: FilterDraft,
  conditionId: string,
  patch: { field?: FilterFieldRef; op?: FilterOperator | ""; value?: string; valueTo?: string },
): FilterDraft {
  const update = (condition: FilterCondition): FilterCondition => {
    if (patch.field !== undefined && patch.field.id !== condition.field) {
      return {
        ...condition,
        field: patch.field.id,
        op: patch.op ?? firstOperator(patch.field.type),
        value: patch.value ?? "",
        valueTo: patch.valueTo ?? "",
      };
    }
    const { field: _field, ...rest } = patch;
    return { ...condition, ...rest };
  };
  return {
    ...draft,
    conditions: draft.conditions.map((condition) =>
      condition.id === conditionId ? update(condition) : condition,
    ),
    groups: draft.groups.map((group) => ({
      ...group,
      conditions: group.conditions.map((condition) =>
        condition.id === conditionId ? update(condition) : condition,
      ),
    })),
  };
}

export function withFilterLogic(draft: FilterDraft, logic: FilterLogic): FilterDraft {
  return { ...draft, logic };
}

export function withSubgroupLogic(
  draft: FilterDraft,
  groupId: string,
  logic: FilterLogic,
): FilterDraft {
  return {
    ...draft,
    groups: draft.groups.map((group) => (group.id === groupId ? { ...group, logic } : group)),
  };
}

export function withoutCondition(draft: FilterDraft, conditionId: string): FilterDraft {
  return {
    ...draft,
    conditions: draft.conditions.filter((condition) => condition.id !== conditionId),
    groups: draft.groups.map((group) => ({
      ...group,
      conditions: group.conditions.filter((condition) => condition.id !== conditionId),
    })),
  };
}

export function withoutSubgroup(draft: FilterDraft, groupId: string): FilterDraft {
  return { ...draft, groups: draft.groups.filter((group) => group.id !== groupId) };
}

function allConditions(draft: FilterDraft): FilterCondition[] {
  return [...draft.conditions, ...draft.groups.flatMap((group) => group.conditions)];
}

/** 一条条件为什么不能提交；能提交时返回 null。 */
function conditionIssue(
  condition: FilterCondition,
  field: FilterFieldRef | undefined,
): string | null {
  if (field === undefined) return "筛选条件引用的字段已不存在";
  if (condition.op === "") return "筛选条件还没有选择算子";
  if (!filterOperatorsFor(field.type).includes(condition.op)) {
    return "筛选算子不适用于该字段类型";
  }
  if (condition.op === "between") {
    return condition.value.trim() === "" || condition.valueTo.trim() === ""
      ? "筛选条件缺少区间端点"
      : null;
  }
  if (!needsValue(condition.op)) return null;
  if (isListOperator(condition.op)) {
    return condition.value
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item !== "").length === 0
      ? "筛选条件缺少值"
      : null;
  }
  return condition.value.trim() === "" ? "筛选条件缺少值" : null;
}

/** 草稿为什么还不能应用；空数组表示可以写回。 */
export function filterIssues(draft: FilterDraft, fields: readonly FilterFieldRef[]): string[] {
  const issues: string[] = [];
  for (const condition of allConditions(draft)) {
    const field = fields.find((candidate) => candidate.id === condition.field);
    const issue = conditionIssue(condition, field);
    if (issue !== null) issues.push(issue);
  }
  return issues;
}

/**
 * 草稿 → 后端 DSL。没有条件或还有不完整条件时返回 null：
 * 前者由调用方写成 {}（清空整节），后者由界面禁用「应用」，都不会静默丢掉一半条件。
 */
export function buildFilter(
  draft: FilterDraft,
  fields: readonly FilterFieldRef[],
): FilterGroup | null {
  if (allConditions(draft).length === 0) return null;
  if (filterIssues(draft, fields).length > 0) return null;

  const fieldsById = new Map(fields.map((field) => [field.id, field]));
  const toLeaf = (condition: FilterCondition): FilterLeaf => {
    const field = fieldsById.get(condition.field);
    const op = condition.op as FilterOperator;
    const leaf: FilterLeaf = { field: condition.field, op };
    if (needsValue(op) && field !== undefined) {
      leaf.value = leafValue(field, condition, op);
    }
    return leaf;
  };

  const children: Filter[] = [
    ...draft.conditions.map(toLeaf),
    ...draft.groups
      .filter((group) => group.conditions.length > 0)
      .map((group): FilterGroup =>
        group.logic === "or"
          ? { or: group.conditions.map(toLeaf) }
          : { and: group.conditions.map(toLeaf) },
      ),
  ];
  if (children.length === 0) return null;
  return draft.logic === "or" ? { or: children } : { and: children };
}

/**
 * 写回用的 filter 小节：没有条件时写 {}，后端把它当成「清空本节」（internal/views/config.go
 * 的 applySections 对小节整体替换，isEmptySection 认 {} / [] / null）。
 */
export function filterPatch(draft: FilterDraft, fields: readonly FilterFieldRef[]): Filter {
  return buildFilter(draft, fields) ?? {};
}

/** 草稿里的字符串 → 提交值：数字保持十进制文本（后端用 json.Number 精确比较）。 */
function leafValue(field: FilterFieldRef, condition: FilterCondition, op: FilterOperator): unknown {
  const value = condition.value.trim();
  if (op === "between") return { from: value, to: condition.valueTo.trim() };
  if (isListOperator(op)) {
    return condition.value
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item !== "");
  }
  if (field.type === "checkbox") return value === "true";
  return value;
}

export interface ParsedFilter {
  draft: FilterDraft;
  /** 读得懂但编辑不了（not、超过两层的嵌套、无法识别的值形态）：界面只给「清除全部」。 */
  editable: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const LOGIC_KEYS = ["and", "or", "not"] as const;

function isLeafNode(node: Record<string, unknown>): node is FilterLeaf {
  return (
    typeof node.field === "string" &&
    typeof node.op === "string" &&
    !LOGIC_KEYS.some((key) => key in node)
  );
}

/** 叶子值 → 草稿字符串；无法识别（例如 between 的值不是 {from,to}）时返回 null。 */
function draftValue(op: FilterOperator, raw: unknown): { value: string; valueTo: string } | null {
  if (op === "between") {
    if (!isRecord(raw) || !("from" in raw) || !("to" in raw)) return null;
    return { value: String(raw.from), valueTo: String(raw.to) };
  }
  if (!needsValue(op)) return { value: "", valueTo: "" };
  if (raw === undefined || raw === null) return { value: "", valueTo: "" };
  if (Array.isArray(raw)) {
    if (!isListOperator(op)) return null;
    return { value: raw.map((item) => String(item)).join(","), valueTo: "" };
  }
  return { value: String(raw), valueTo: "" };
}

function conditionFromLeaf(leaf: FilterLeaf): FilterCondition | null {
  const values = draftValue(leaf.op, leaf.value);
  if (values === null) return null;
  return { id: nextId(), field: leaf.field, op: leaf.op, ...values };
}

function uneditable(): ParsedFilter {
  return { draft: emptyFilterDraft(), editable: false };
}

/**
 * 后端 DSL → 草稿。只认本模块能原样写回的形状：顶层叶子、一层 and/or 组及其子组。
 * not 与更深嵌套读得懂但编辑不了，返回 editable=false，界面据此不提供「应用」，
 * 避免一次保存把用户原来的筛选语义悄悄改写。
 */
export function parseFilter(
  filter: Filter | null | undefined,
  _fields: readonly FilterFieldRef[],
): ParsedFilter {
  if (filter === null || filter === undefined) return { draft: emptyFilterDraft(), editable: true };
  if (!isRecord(filter)) return uneditable();
  if (Object.keys(filter).length === 0) return { draft: emptyFilterDraft(), editable: true };
  if (isLeafNode(filter)) {
    const condition = conditionFromLeaf(filter);
    if (condition === null) return uneditable();
    return { draft: { ...emptyFilterDraft(), conditions: [condition] }, editable: true };
  }
  const keys = LOGIC_KEYS.filter((key) => key in filter);
  if (keys.length !== 1 || keys[0] === "not" || keys[0] === undefined) return uneditable();
  const logic = keys[0];
  const children = filter[logic];
  if (!Array.isArray(children)) return uneditable();

  const draft: FilterDraft = { logic, conditions: [], groups: [] };
  for (const child of children) {
    if (!isRecord(child)) return uneditable();
    if (isLeafNode(child)) {
      const condition = conditionFromLeaf(child);
      if (condition === null) return uneditable();
      draft.conditions.push(condition);
      continue;
    }
    const childKeys = LOGIC_KEYS.filter((key) => key in child);
    if (childKeys.length !== 1 || childKeys[0] === "not" || childKeys[0] === undefined) {
      return uneditable();
    }
    const grandChildren = child[childKeys[0]];
    if (!Array.isArray(grandChildren)) return uneditable();
    const subgroup: FilterSubgroup = { id: nextId(), logic: childKeys[0], conditions: [] };
    for (const grandChild of grandChildren) {
      // 只铺到第二层：再深的组合交给「清除全部」或后端原文，不在这里假装能编辑。
      if (!isRecord(grandChild) || !isLeafNode(grandChild)) return uneditable();
      const condition = conditionFromLeaf(grandChild);
      if (condition === null) return uneditable();
      subgroup.conditions.push(condition);
    }
    draft.groups.push(subgroup);
  }
  return { draft, editable: true };
}
