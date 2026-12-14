import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  FilterSortBar,
  type FilterChoiceField,
  type FilterSortBarProps,
} from "@/features/records/FilterSortBar";
import { buildFilter, emptyFilterDraft, type FilterDraft, type FilterFieldRef } from "@/lib/filter";
import { isSortableField } from "@/lib/sort";

const FIELDS: FilterChoiceField[] = [
  { id: "f-text", type: "text", name: "名称", options: [] },
  { id: "f-number", type: "number", name: "金额", options: [] },
  { id: "f-date", type: "date", name: "日期", options: [] },
  {
    id: "f-select",
    type: "single_select",
    name: "状态",
    options: [
      { id: "opt-1", name: "进行中" },
      { id: "opt-2", name: "完成" },
    ],
  },
  {
    id: "f-multi",
    type: "multi_select",
    name: "标签",
    options: [
      { id: "opt-1", name: "甲" },
      { id: "opt-2", name: "乙" },
    ],
  },
  { id: "f-check", type: "checkbox", name: "已归档", options: [] },
];

const SORT_FIELDS = FIELDS.filter((field) => isSortableField(field.type));
const REFS: FilterFieldRef[] = FIELDS.map((field) => ({ id: field.id, type: field.type }));

function props(overrides: Partial<FilterSortBarProps> = {}): FilterSortBarProps {
  return {
    fields: FIELDS,
    sortFields: SORT_FIELDS,
    filter: emptyFilterDraft(),
    filterEditable: true,
    sort: [],
    busy: false,
    error: null,
    narrow: false,
    onApplyFilter: () => {},
    onApplySort: () => {},
    ...overrides,
  };
}

/** 应用后拿到的草稿 → 后端 DSL，断言落在对外契约上而不是内部组件状态。 */
function dslOf(draft: FilterDraft) {
  return buildFilter(draft, REFS);
}

function open(trigger: "筛选" | "排序") {
  fireEvent.click(screen.getByRole("button", { name: trigger }));
  // 快捷下拉先出现，「高级」才开编辑弹层。
  fireEvent.click(
    screen.getByRole("button", { name: trigger === "筛选" ? "高级筛选…" : "高级排序…" }),
  );
  return screen.getByRole("dialog");
}

describe("筛选面板", () => {
  it("快捷下拉：添加条件直接写回一条默认条件，不进弹层", () => {
    const onApplyFilter = vi.fn<(draft: FilterDraft) => void>();
    render(<FilterSortBar {...props({ onApplyFilter })} />);

    fireEvent.click(screen.getByRole("button", { name: "筛选" }));
    fireEvent.click(screen.getByRole("button", { name: "添加条件" }));

    expect(onApplyFilter).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("工具栏按钮点开弹层，条件行按字段类型的算子白名单出选项", () => {
    render(<FilterSortBar {...props()} />);
    expect(screen.queryByRole("dialog")).toBeNull();

    const dialog = open("筛选");
    fireEvent.click(within(dialog).getByRole("button", { name: "添加条件" }));
    const row = within(dialog).getByRole("group", { name: "条件 1" });

    const fieldSelect = within(row).getByRole("combobox", { name: "字段" });
    expect(
      within(fieldSelect)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(FIELDS.map((field) => field.name));

    fireEvent.change(fieldSelect, { target: { value: "f-number" } });
    const opSelect = within(row).getByRole("combobox", { name: "算子" });
    expect(
      within(opSelect)
        .getAllByRole("option")
        .map((option) => option.getAttribute("value")),
    ).toEqual(["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"]);
  });

  it("文本条件：选算子填值后应用，写出的 DSL 只含这一条", () => {
    const onApplyFilter = vi.fn<(draft: FilterDraft) => void>();
    render(<FilterSortBar {...props({ onApplyFilter })} />);

    const dialog = open("筛选");
    fireEvent.click(within(dialog).getByRole("button", { name: "添加条件" }));
    const row = within(dialog).getByRole("group", { name: "条件 1" });
    fireEvent.change(within(row).getByRole("combobox", { name: "算子" }), {
      target: { value: "contains" },
    });
    fireEvent.change(within(row).getByRole("textbox", { name: "值" }), {
      target: { value: "张" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "应用" }));

    expect(onApplyFilter).toHaveBeenCalledTimes(1);
    expect(dslOf(onApplyFilter.mock.calls[0]?.[0] ?? emptyFilterDraft())).toEqual({
      and: [{ field: "f-text", op: "contains", value: "张" }],
    });
  });

  it("区间算子给两个端点输入，应用后是 {from, to}", () => {
    const onApplyFilter = vi.fn<(draft: FilterDraft) => void>();
    render(<FilterSortBar {...props({ onApplyFilter })} />);

    const dialog = open("筛选");
    fireEvent.click(within(dialog).getByRole("button", { name: "添加条件" }));
    const row = within(dialog).getByRole("group", { name: "条件 1" });
    fireEvent.change(within(row).getByRole("combobox", { name: "字段" }), {
      target: { value: "f-date" },
    });
    fireEvent.change(within(row).getByRole("combobox", { name: "算子" }), {
      target: { value: "between" },
    });
    fireEvent.change(within(row).getByLabelText("值"), { target: { value: "2026-01-01" } });
    fireEvent.change(within(row).getByLabelText("至"), { target: { value: "2026-01-31" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "应用" }));

    expect(dslOf(onApplyFilter.mock.calls[0]?.[0] ?? emptyFilterDraft())).toEqual({
      and: [{ field: "f-date", op: "between", value: { from: "2026-01-01", to: "2026-01-31" } }],
    });
  });

  it("单选条件从选项里取值，提交选项 ID", () => {
    const onApplyFilter = vi.fn<(draft: FilterDraft) => void>();
    render(<FilterSortBar {...props({ onApplyFilter })} />);

    const dialog = open("筛选");
    fireEvent.click(within(dialog).getByRole("button", { name: "添加条件" }));
    const row = within(dialog).getByRole("group", { name: "条件 1" });
    fireEvent.change(within(row).getByRole("combobox", { name: "字段" }), {
      target: { value: "f-select" },
    });
    fireEvent.change(within(row).getByRole("combobox", { name: "值" }), {
      target: { value: "opt-2" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "应用" }));

    expect(dslOf(onApplyFilter.mock.calls[0]?.[0] ?? emptyFilterDraft())).toEqual({
      and: [{ field: "f-select", op: "eq", value: "opt-2" }],
    });
  });

  it("条件不完整时禁用应用并给出原因", () => {
    render(<FilterSortBar {...props()} />);

    const dialog = open("筛选");
    fireEvent.click(within(dialog).getByRole("button", { name: "添加条件" }));

    expect(within(dialog).getByRole("button", { name: "应用" })).toBeDisabled();
    expect(within(dialog).getByRole("alert")).toHaveTextContent("缺少值");
  });

  it("可以删掉单个条件、清除全部条件，也可以加一层条件组", () => {
    const onApplyFilter = vi.fn<(draft: FilterDraft) => void>();
    render(<FilterSortBar {...props({ onApplyFilter })} />);

    const dialog = open("筛选");
    fireEvent.click(within(dialog).getByRole("button", { name: "添加条件" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "添加条件" }));
    const second = within(dialog).getByRole("group", { name: "条件 2" });
    fireEvent.change(within(second).getByRole("combobox", { name: "字段" }), {
      target: { value: "f-number" },
    });
    fireEvent.change(within(second).getByRole("combobox", { name: "算子" }), {
      target: { value: "gt" },
    });
    fireEvent.change(within(second).getByRole("textbox", { name: "值" }), {
      target: { value: "100" },
    });
    fireEvent.click(
      within(within(dialog).getByRole("group", { name: "条件 1" })).getByRole("button", {
        name: "删除条件",
      }),
    );
    expect(within(dialog).queryByRole("group", { name: "条件 2" })).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "添加条件组" }));
    const group = within(dialog).getByRole("group", { name: "条件组 1" });
    fireEvent.click(within(group).getByRole("button", { name: "添加条件" }));
    const nested = within(group).getByRole("group", { name: "条件 1" });
    fireEvent.change(within(nested).getByRole("combobox", { name: "字段" }), {
      target: { value: "f-select" },
    });
    fireEvent.change(within(nested).getByRole("combobox", { name: "值" }), {
      target: { value: "opt-1" },
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "应用" }));
    expect(dslOf(onApplyFilter.mock.calls[0]?.[0] ?? emptyFilterDraft())).toEqual({
      and: [
        { field: "f-number", op: "gt", value: "100" },
        { or: [{ field: "f-select", op: "eq", value: "opt-1" }] },
      ],
    });
  });

  it("清除全部条件后应用，写回的是空草稿（后端收 {} 清空本节）", () => {
    const onApplyFilter = vi.fn<(draft: FilterDraft) => void>();
    render(<FilterSortBar {...props({ onApplyFilter })} />);

    const dialog = open("筛选");
    fireEvent.click(within(dialog).getByRole("button", { name: "添加条件" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "清除全部条件" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "应用" }));

    const draft = onApplyFilter.mock.calls[0]?.[0] ?? emptyFilterDraft();
    expect(draft.conditions).toHaveLength(0);
    expect(dslOf(draft)).toBeNull();
  });

  it("现有筛选超出可编辑形状时只给清除入口", () => {
    const onApplyFilter = vi.fn<(draft: FilterDraft) => void>();
    render(<FilterSortBar {...props({ filterEditable: false, onApplyFilter })} />);

    const dialog = open("筛选");
    expect(within(dialog).getByRole("status")).toHaveTextContent("只能清除");
    expect(within(dialog).queryByRole("button", { name: "添加条件" })).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "清除筛选" }));
    expect(dslOf(onApplyFilter.mock.calls[0]?.[0] ?? emptyFilterDraft())).toBeNull();
  });
});

describe("排序面板", () => {
  it("最多 3 键，方向可切换，删除后可继续添加", () => {
    const onApplySort = vi.fn<(sort: unknown) => void>();
    render(<FilterSortBar {...props({ onApplySort })} />);

    const dialog = open("排序");
    const add = within(dialog).getByRole("button", { name: "添加排序" });
    fireEvent.click(add);
    fireEvent.click(add);
    fireEvent.click(add);
    expect(within(dialog).getAllByRole("group", { name: /排序 \d/ })).toHaveLength(3);
    expect(add).toBeDisabled();

    const first = within(dialog).getByRole("group", { name: "排序 1" });
    fireEvent.change(within(first).getByRole("combobox", { name: "方向" }), {
      target: { value: "desc" },
    });
    fireEvent.click(within(first).getByRole("button", { name: "删除排序" }));
    expect(within(dialog).getAllByRole("group", { name: /排序 \d/ })).toHaveLength(2);

    fireEvent.click(within(dialog).getByRole("button", { name: "应用" }));
    expect(onApplySort).toHaveBeenCalledWith([
      { field: "f-number", direction: "asc" },
      { field: "f-date", direction: "asc" },
    ]);
  });

  it("清除全部后应用，写回空数组", () => {
    const onApplySort = vi.fn<(sort: unknown) => void>();
    render(
      <FilterSortBar {...props({ onApplySort, sort: [{ field: "f-text", direction: "desc" }] })} />,
    );

    const dialog = open("排序");
    fireEvent.click(within(dialog).getByRole("button", { name: "清除全部" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "应用" }));

    expect(onApplySort).toHaveBeenCalledWith([]);
  });
});

describe("窄屏与状态", () => {
  it("窄屏把编辑区直接铺开，不再开二级弹层", () => {
    const onApplyFilter = vi.fn<(draft: FilterDraft) => void>();
    render(<FilterSortBar {...props({ narrow: true, onApplyFilter })} />);

    expect(screen.queryByRole("button", { name: "筛选" })).toBeNull();
    expect(screen.getByRole("heading", { name: "筛选" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "排序" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "添加条件" }));
    fireEvent.click(screen.getByRole("button", { name: "清除全部条件" }));
    fireEvent.click(screen.getAllByRole("button", { name: "应用" })[0] as HTMLElement);
    expect(onApplyFilter).toHaveBeenCalledTimes(1);
  });

  it("配置写回在飞时入口禁用；失败原因留在面板上", () => {
    render(<FilterSortBar {...props({ busy: true, error: "视图已被他人修改" })} />);

    expect(screen.getByRole("button", { name: "筛选" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "排序" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("视图已被他人修改");
  });
});
