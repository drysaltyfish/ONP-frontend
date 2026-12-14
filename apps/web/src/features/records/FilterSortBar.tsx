import { ArrowUpDownIcon, ListFilterIcon } from "lucide-react";
import { useId, useState } from "react";

import { AppDialogContent } from "@/components/common/AppDialogContent";
import { COMPACT_CONTROL_CLASS } from "@/components/common/controlClass";
import { AppButton } from "@/components/common/AppButton";
import { Dialog, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { CellViewFieldOption } from "@/grid/types";
import type { SortKey } from "@/lib/contract";
import {
  addCondition,
  addConditionToGroup,
  addSubgroup,
  emptyFilterDraft,
  FILTER_OPERATOR_LABELS,
  type FilterCondition,
  type FilterDraft,
  type FilterFieldRef,
  filterIssues,
  filterOperatorsFor,
  type FilterLogic,
  type FilterOperator,
  operatorIsRange,
  operatorNeedsValue,
  withCondition,
  withFilterLogic,
  withSubgroupLogic,
  withoutCondition,
  withoutSubgroup,
} from "@/lib/filter";
import { addSortKey, canAddSortKey, clearSort, withSortDirection } from "@/lib/sort";

/** 可筛选字段：id 与类型给 DSL，name 与 options 给值输入。 */
export interface FilterChoiceField extends FilterFieldRef {
  name: string;
  options: CellViewFieldOption[];
}

export interface FilterSortBarProps {
  /** 有筛选能力的字段（类型白名单已由页面按 filterOperatorsFor 过滤）。 */
  fields: FilterChoiceField[];
  /** 有排序能力的字段（isSortableField 已由页面过滤）。 */
  sortFields: FilterChoiceField[];
  /** 当前视图的筛选草稿：由页面从 config.filter 解析后传入。 */
  filter: FilterDraft;
  /** false 表示现有筛选超出能编辑的形状（not 或更深嵌套），面板只给清除入口。 */
  filterEditable: boolean;
  sort: SortKey[];
  /** 配置写回在飞：入口与应用按钮禁用，避免重复提交。 */
  busy: boolean;
  /** 最近一次配置写回失败的原因；null 表示没有要说明的。 */
  error: string | null;
  /** 窄屏：编辑区直接铺在「视图配置」抽屉里，不再开二级弹层（约定第 4 条）。 */
  narrow: boolean;
  /** 应用筛选：空草稿表示清除本节，由页面写成 {}（后端整节替换）。 */
  onApplyFilter: (draft: FilterDraft) => void;
  /** 应用排序：空数组表示清除本节。 */
  onApplySort: (sort: SortKey[]) => void;
}

/** 日期系字段的值输入用浏览器日期控件：提交形态仍是规范文本 YYYY-MM-DD。 */
const DATE_INPUT_TYPES = new Set(["date", "created_time", "updated_time"]);

export function FilterSortBar({
  fields,
  sortFields,
  filter,
  filterEditable,
  sort,
  busy,
  error,
  narrow,
  onApplyFilter,
  onApplySort,
}: FilterSortBarProps) {
  // 两段入口：快捷下拉（panel）与「高级」弹层（dialog）。两者互斥，避免两层浮层抢焦点。
  const [panel, setPanel] = useState<"filter" | "sort" | null>(null);
  const [dialog, setDialog] = useState<"filter" | "sort" | null>(null);
  const closeDialog = () => setDialog(null);
  const openDialog = (next: "filter" | "sort") => {
    setPanel(null);
    setDialog(next);
  };
  // 已有配置的入口带激活态：用户一眼能看出当前视图开着筛选还是排序。
  const filterActive = filter.conditions.length > 0 || filter.groups.length > 0;
  const sortActive = sort.length > 0;
  const feedback =
    error === null ? null : (
      <p role="alert" className="text-xs text-destructive">
        {error}
      </p>
    );

  if (narrow) {
    return (
      <div className="flex flex-col gap-4">
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">筛选</h3>
          <FilterEditor
            fields={fields}
            initial={filter}
            editable={filterEditable}
            busy={busy}
            onApply={onApplyFilter}
            onCancel={null}
          />
        </section>
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">排序</h3>
          <SortEditor
            fields={sortFields}
            initial={sort}
            busy={busy}
            onApply={onApplySort}
            onCancel={null}
          />
        </section>
        {feedback}
      </div>
    );
  }

  const firstField = fields[0];
  const nameOfField = (fieldId: string) =>
    fields.find((field) => field.id === fieldId)?.name ?? fieldId;
  const nameOfSortField = (fieldId: string) =>
    sortFields.find((field) => field.id === fieldId)?.name ?? fieldId;
  const nextSortField = sortFields.find((field) => !sort.some((key) => key.field === field.id));

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Popover open={panel === "filter"} onOpenChange={(next) => setPanel(next ? "filter" : null)}>
        <PopoverTrigger asChild>
          <AppButton variant={filterActive ? "secondary" : "ghost"} size="sm" disabled={busy}>
            <ListFilterIcon aria-hidden="true" />
            筛选
          </AppButton>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 gap-1 p-1">
          <p className="px-2 py-1 text-xs text-tertiary-foreground">筛选</p>
          {filter.conditions.length === 0 && filter.groups.length === 0 ? (
            <p className="px-2 py-1 text-xs text-muted-foreground">没有筛选条件</p>
          ) : null}
          {filter.conditions.map((condition) => (
            <div
              key={condition.id}
              className="flex items-center gap-2 rounded-sm px-2 py-1 text-sm"
            >
              <span className="min-w-0 flex-1 truncate">
                {nameOfField(condition.field)}
                {condition.op === "" ? "" : " " + FILTER_OPERATOR_LABELS[condition.op]}
              </span>
              <button
                type="button"
                aria-label={"删除条件：" + nameOfField(condition.field)}
                disabled={busy}
                onClick={() => onApplyFilter(withoutCondition(filter, condition.id))}
                className="text-xs text-tertiary-foreground transition-colors duration-fast hover:text-foreground disabled:opacity-50"
              >
                删除
              </button>
            </div>
          ))}
          {filter.groups.length > 0 ? (
            <p className="px-2 py-1 text-xs text-muted-foreground">
              另有 {filter.groups.length} 个条件组，用高级筛选编辑
            </p>
          ) : null}
          <div className="my-1 border-t border-border-subtle" />
          <button
            type="button"
            disabled={busy || firstField === undefined}
            onClick={() => {
              if (firstField === undefined) return;
              onApplyFilter(addCondition(filter, firstField));
              setPanel(null);
            }}
            className="rounded-sm px-2 py-1 text-left text-sm text-foreground transition-colors duration-fast hover:bg-accent disabled:opacity-50"
          >
            添加条件
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => openDialog("filter")}
            className="rounded-sm px-2 py-1 text-left text-sm text-foreground transition-colors duration-fast hover:bg-accent disabled:opacity-50"
          >
            高级筛选…
          </button>
          {filterActive ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onApplyFilter(emptyFilterDraft());
                setPanel(null);
              }}
              className="rounded-sm px-2 py-1 text-left text-sm text-destructive transition-colors duration-fast hover:bg-accent disabled:opacity-50"
            >
              清除筛选
            </button>
          ) : null}
        </PopoverContent>
      </Popover>

      <Popover open={panel === "sort"} onOpenChange={(next) => setPanel(next ? "sort" : null)}>
        <PopoverTrigger asChild>
          <AppButton variant={sortActive ? "secondary" : "ghost"} size="sm" disabled={busy}>
            <ArrowUpDownIcon aria-hidden="true" />
            排序
          </AppButton>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 gap-1 p-1">
          <p className="px-2 py-1 text-xs text-tertiary-foreground">排序</p>
          {sort.length === 0 ? (
            <p className="px-2 py-1 text-xs text-muted-foreground">没有排序</p>
          ) : null}
          {sort.map((key) => (
            <div key={key.field} className="flex items-center gap-1 rounded-sm px-2 py-1 text-sm">
              <span className="min-w-0 flex-1 truncate">{nameOfSortField(key.field)}</span>
              <button
                type="button"
                aria-label={"切换「" + nameOfSortField(key.field) + "」排序方向"}
                disabled={busy}
                onClick={() =>
                  onApplySort(
                    withSortDirection(sort, key.field, key.direction === "asc" ? "desc" : "asc"),
                  )
                }
                className="text-xs text-tertiary-foreground transition-colors duration-fast hover:text-foreground disabled:opacity-50"
              >
                {key.direction === "asc" ? "升序" : "降序"}
              </button>
              <button
                type="button"
                aria-label={"删除排序：" + nameOfSortField(key.field)}
                disabled={busy}
                onClick={() => onApplySort(sort.filter((item) => item.field !== key.field))}
                className="text-xs text-tertiary-foreground transition-colors duration-fast hover:text-foreground disabled:opacity-50"
              >
                删除
              </button>
            </div>
          ))}
          <div className="my-1 border-t border-border-subtle" />
          <button
            type="button"
            disabled={busy || !canAddSortKey(sort) || nextSortField === undefined}
            onClick={() => {
              if (nextSortField === undefined) return;
              onApplySort(addSortKey(sort, nextSortField.id));
              setPanel(null);
            }}
            className="rounded-sm px-2 py-1 text-left text-sm text-foreground transition-colors duration-fast hover:bg-accent disabled:opacity-50"
          >
            添加排序
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => openDialog("sort")}
            className="rounded-sm px-2 py-1 text-left text-sm text-foreground transition-colors duration-fast hover:bg-accent disabled:opacity-50"
          >
            高级排序…
          </button>
          {sortActive ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onApplySort(clearSort());
                setPanel(null);
              }}
              className="rounded-sm px-2 py-1 text-left text-sm text-destructive transition-colors duration-fast hover:bg-accent disabled:opacity-50"
            >
              清除排序
            </button>
          ) : null}
        </PopoverContent>
      </Popover>
      {feedback}

      <Dialog
        open={dialog === "filter"}
        onOpenChange={(next) => {
          if (!next) closeDialog();
        }}
      >
        <AppDialogContent aria-describedby={undefined} className="sm:max-w-xl">
          <DialogTitle>筛选</DialogTitle>
          <FilterEditor
            fields={fields}
            initial={filter}
            editable={filterEditable}
            busy={busy}
            onApply={(draft) => {
              closeDialog();
              onApplyFilter(draft);
            }}
            onCancel={closeDialog}
          />
        </AppDialogContent>
      </Dialog>

      <Dialog
        open={dialog === "sort"}
        onOpenChange={(next) => {
          if (!next) closeDialog();
        }}
      >
        <AppDialogContent aria-describedby={undefined}>
          <DialogTitle>排序</DialogTitle>
          <SortEditor
            fields={sortFields}
            initial={sort}
            busy={busy}
            onApply={(keys) => {
              closeDialog();
              onApplySort(keys);
            }}
            onCancel={closeDialog}
          />
        </AppDialogContent>
      </Dialog>
    </div>
  );
}

interface FilterEditorProps {
  fields: FilterChoiceField[];
  initial: FilterDraft;
  editable: boolean;
  busy: boolean;
  onApply: (draft: FilterDraft) => void;
  /** null 表示没有可取消的弹层（窄屏直接铺开）。 */
  onCancel: (() => void) | null;
}

/**
 * 筛选编辑区：顶层一层 and/or + 最多一层子组。草稿是组件本地状态，
 * 只有「应用」才把整份草稿交给页面写回，中途改动不产生请求（避免每敲一个字都 PATCH）。
 */
function FilterEditor({ fields, initial, editable, busy, onApply, onCancel }: FilterEditorProps) {
  const [draft, setDraft] = useState<FilterDraft>(initial);
  const logicId = useId();
  const issues = filterIssues(draft, fields);
  const firstField = fields[0];

  if (!editable) {
    // 读得懂但编辑不了的筛选（not、更深嵌套）：不提供「应用」，避免一次保存改写用户原意。
    return (
      <div className="flex flex-col gap-3">
        <output className="text-sm text-muted-foreground">
          当前视图的筛选包含暂不支持在界面上编辑的条件，只能清除。
        </output>
        <div className="flex justify-end">
          <AppButton size="sm" disabled={busy} onClick={() => onApply(emptyFilterDraft())}>
            清除筛选
          </AppButton>
        </div>
      </div>
    );
  }

  const conditionRow = (condition: FilterCondition, index: number) => (
    <ConditionRow
      key={condition.id}
      index={index}
      fields={fields}
      condition={condition}
      busy={busy}
      onChange={(patch) => setDraft((current) => withCondition(current, condition.id, patch))}
      onRemove={() => setDraft((current) => withoutCondition(current, condition.id))}
    />
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <label htmlFor={logicId} className="text-sm">
          条件之间
        </label>
        <select
          id={logicId}
          className={COMPACT_CONTROL_CLASS + " max-w-32"}
          value={draft.logic}
          disabled={busy}
          onChange={(event) =>
            setDraft((current) => withFilterLogic(current, event.target.value as FilterLogic))
          }
        >
          <option value="and">满足全部</option>
          <option value="or">满足任一</option>
        </select>
      </div>

      {draft.conditions.map((condition, index) => conditionRow(condition, index))}

      {draft.groups.map((group, groupIndex) => (
        <fieldset
          key={group.id}
          aria-label={"条件组 " + String(groupIndex + 1)}
          className="flex flex-col gap-2 rounded-md border border-border p-2"
        >
          <div className="flex items-center gap-2">
            <select
              aria-label="条件组逻辑"
              className={COMPACT_CONTROL_CLASS + " max-w-32"}
              value={group.logic}
              disabled={busy}
              onChange={(event) =>
                setDraft((current) =>
                  withSubgroupLogic(current, group.id, event.target.value as FilterLogic),
                )
              }
            >
              <option value="and">满足全部</option>
              <option value="or">满足任一</option>
            </select>
            <AppButton
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => setDraft((current) => withoutSubgroup(current, group.id))}
            >
              删除条件组
            </AppButton>
          </div>
          {group.conditions.map((condition, index) => conditionRow(condition, index))}
          <AppButton
            variant="outline"
            size="sm"
            disabled={busy || firstField === undefined}
            onClick={() => {
              if (firstField === undefined) return;
              setDraft((current) => addConditionToGroup(current, group.id, firstField));
            }}
          >
            添加条件
          </AppButton>
        </fieldset>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        <AppButton
          variant="outline"
          size="sm"
          disabled={busy || firstField === undefined}
          onClick={() => {
            if (firstField === undefined) return;
            setDraft((current) => addCondition(current, firstField));
          }}
        >
          添加条件
        </AppButton>
        <AppButton
          variant="outline"
          size="sm"
          disabled={busy || firstField === undefined || draft.groups.length > 0}
          onClick={() => setDraft((current) => addSubgroup(current))}
        >
          添加条件组
        </AppButton>
      </div>

      {issues[0] === undefined ? null : (
        <p role="alert" className="text-xs text-destructive">
          {issues[0]}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <AppButton
          variant="outline"
          size="sm"
          disabled={busy || (draft.conditions.length === 0 && draft.groups.length === 0)}
          onClick={() => setDraft(emptyFilterDraft())}
        >
          清除全部条件
        </AppButton>
        {onCancel === null ? null : (
          <AppButton variant="outline" size="sm" disabled={busy} onClick={onCancel}>
            取消
          </AppButton>
        )}
        <AppButton size="sm" disabled={busy || issues.length > 0} onClick={() => onApply(draft)}>
          应用
        </AppButton>
      </div>
    </div>
  );
}

interface ConditionRowProps {
  index: number;
  fields: FilterChoiceField[];
  condition: FilterCondition;
  busy: boolean;
  onChange: (patch: {
    field?: FilterFieldRef;
    op?: FilterOperator | "";
    value?: string;
    valueTo?: string;
  }) => void;
  onRemove: () => void;
}

/** 一条条件：字段 → 算子（按类型白名单）→ 值（按类型与算子换控件）。 */
function ConditionRow({ index, fields, condition, busy, onChange, onRemove }: ConditionRowProps) {
  const selected = fields.find((field) => field.id === condition.field);
  const operators = selected === undefined ? [] : filterOperatorsFor(selected.type);

  return (
    <fieldset
      aria-label={"条件 " + String(index + 1)}
      className="flex flex-wrap items-center gap-2"
    >
      <select
        aria-label="字段"
        className={COMPACT_CONTROL_CLASS + " max-w-40"}
        value={condition.field}
        disabled={busy}
        onChange={(event) => {
          const field = fields.find((candidate) => candidate.id === event.target.value);
          if (field !== undefined) onChange({ field });
        }}
      >
        {fields.map((field) => (
          <option key={field.id} value={field.id}>
            {field.name}
          </option>
        ))}
      </select>

      <select
        aria-label="算子"
        className={COMPACT_CONTROL_CLASS + " max-w-36"}
        value={condition.op}
        disabled={busy || operators.length === 0}
        onChange={(event) => onChange({ op: event.target.value as FilterOperator })}
      >
        {operators.map((op) => (
          <option key={op} value={op}>
            {FILTER_OPERATOR_LABELS[op]}
          </option>
        ))}
      </select>

      {selected === undefined ? null : (
        <ValueControl field={selected} condition={condition} busy={busy} onChange={onChange} />
      )}

      <AppButton variant="ghost" size="sm" aria-label="删除条件" disabled={busy} onClick={onRemove}>
        删除
      </AppButton>
    </fieldset>
  );
}

/** 值控件：判空没有输入；区间两个端点；选项/复选框从声明里取；其余按类型给原生输入。 */
function ValueControl({
  field,
  condition,
  busy,
  onChange,
}: {
  field: FilterChoiceField;
  condition: FilterCondition;
  busy: boolean;
  onChange: (patch: { value?: string; valueTo?: string }) => void;
}) {
  if (!operatorNeedsValue(condition.op)) return null;

  if (operatorIsRange(condition.op)) {
    return (
      <>
        <ValueInput
          field={field}
          op={condition.op}
          label="值"
          value={condition.value}
          busy={busy}
          onChange={(value) => onChange({ value })}
        />
        <ValueInput
          field={field}
          op={condition.op}
          label="至"
          value={condition.valueTo}
          busy={busy}
          onChange={(value) => onChange({ valueTo: value })}
        />
      </>
    );
  }

  return (
    <ValueInput
      field={field}
      op={condition.op}
      label="值"
      value={condition.value}
      busy={busy}
      onChange={(value) => onChange({ value })}
    />
  );
}

function ValueInput({
  field,
  op,
  label,
  value,
  busy,
  onChange,
}: {
  field: FilterChoiceField;
  op: FilterOperator | "";
  label: string;
  value: string;
  busy: boolean;
  onChange: (value: string) => void;
}) {
  const options = field.options;
  const isListValue = op === "has_any" || op === "has_all";

  if (options.length > 0 && field.type === "multi_select" && isListValue) {
    // 多值算子要数组：原生多选，提交前由 lib/filter 拆成数组。
    const selected = value
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item !== "");
    return (
      <select
        multiple
        aria-label={label}
        size={Math.min(options.length, 3)}
        className={COMPACT_CONTROL_CLASS + " max-w-40"}
        value={selected}
        disabled={busy}
        onChange={(event) =>
          onChange(
            Array.from(event.target.selectedOptions)
              .map((option) => option.value)
              .join(","),
          )
        }
      >
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    );
  }

  if (options.length > 0 && (field.type === "single_select" || field.type === "multi_select")) {
    return (
      <select
        aria-label={label}
        className={COMPACT_CONTROL_CLASS + " max-w-40"}
        value={value}
        disabled={busy}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">未选择</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    );
  }

  if (field.type === "checkbox") {
    return (
      <select
        aria-label={label}
        className={COMPACT_CONTROL_CLASS + " max-w-28"}
        value={value}
        disabled={busy}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">未选择</option>
        <option value="true">是</option>
        <option value="false">否</option>
      </select>
    );
  }

  const type = DATE_INPUT_TYPES.has(field.type) ? "date" : "text";
  return (
    <input
      type={type}
      aria-label={label}
      className={COMPACT_CONTROL_CLASS + " max-w-40"}
      inputMode={field.type === "number" || field.type === "auto_number" ? "decimal" : undefined}
      value={value}
      disabled={busy}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

interface SortEditorProps {
  fields: FilterChoiceField[];
  initial: SortKey[];
  busy: boolean;
  onApply: (sort: SortKey[]) => void;
  onCancel: (() => void) | null;
}

/** 排序编辑区：最多 3 键、方向切换、清除；同样是「应用」才写回。 */
function SortEditor({ fields, initial, busy, onApply, onCancel }: SortEditorProps) {
  const [sort, setSort] = useState<SortKey[]>(initial);
  const used = new Set(sort.map((key) => key.field));
  const nextFree = fields.find((field) => !used.has(field.id));

  return (
    <div className="flex flex-col gap-3">
      {sort.map((key, index) => {
        const rowFields = fields.filter((field) => field.id === key.field || !used.has(field.id));
        return (
          <fieldset
            key={key.field}
            aria-label={"排序 " + String(index + 1)}
            className="flex flex-wrap items-center gap-2"
          >
            <select
              aria-label="字段"
              className={COMPACT_CONTROL_CLASS + " max-w-40"}
              value={key.field}
              disabled={busy}
              onChange={(event) =>
                setSort((current) =>
                  current.map((item, position) =>
                    position === index ? { ...item, field: event.target.value } : item,
                  ),
                )
              }
            >
              {rowFields.map((field) => (
                <option key={field.id} value={field.id}>
                  {field.name}
                </option>
              ))}
            </select>
            <select
              aria-label="方向"
              className={COMPACT_CONTROL_CLASS + " max-w-28"}
              value={key.direction}
              disabled={busy}
              onChange={(event) =>
                setSort((current) =>
                  withSortDirection(
                    current,
                    key.field,
                    event.target.value === "desc" ? "desc" : "asc",
                  ),
                )
              }
            >
              <option value="asc">升序</option>
              <option value="desc">降序</option>
            </select>
            <AppButton
              variant="ghost"
              size="sm"
              aria-label="删除排序"
              disabled={busy}
              onClick={() =>
                setSort((current) => current.filter((item) => item.field !== key.field))
              }
            >
              删除
            </AppButton>
          </fieldset>
        );
      })}

      <div className="flex flex-wrap items-center gap-2">
        <AppButton
          variant="outline"
          size="sm"
          disabled={busy || !canAddSortKey(sort) || nextFree === undefined}
          onClick={() => {
            if (nextFree === undefined) return;
            setSort((current) => addSortKey(current, nextFree.id));
          }}
        >
          添加排序
        </AppButton>
      </div>

      <div className="flex justify-end gap-2">
        <AppButton
          variant="outline"
          size="sm"
          disabled={busy || sort.length === 0}
          onClick={() => setSort(clearSort())}
        >
          清除全部
        </AppButton>
        {onCancel === null ? null : (
          <AppButton variant="outline" size="sm" disabled={busy} onClick={onCancel}>
            取消
          </AppButton>
        )}
        <AppButton size="sm" disabled={busy} onClick={() => onApply(sort)}>
          应用
        </AppButton>
      </div>
    </div>
  );
}
