import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { GroupedView, type GroupedViewProps } from "@/features/records/GroupedView";
import { buildGroups } from "@/features/records/grouping";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/**
 * 分组表格的展示接缝（票 m2-frontend-16）：共享表头、组头（组名 + 条数 + 小计）、折叠与只读说明。
 * 断言的是行/组头这些外部可见的形状，不断言内部 state 或 class。
 */
const NAME: CellViewField = { id: "name", name: "名称", type: "text", options: [] };
const STATUS: CellViewField = {
  id: "status",
  name: "状态",
  type: "single_select",
  options: [
    { id: "todo", name: "待开始" },
    { id: "done", name: "已完成" },
  ],
};
const AMOUNT: CellViewField = {
  id: "amount",
  name: "金额",
  type: "number",
  options: [],
  property: { precision: 2 },
};
const STAGE: CellViewField = {
  id: "stage",
  name: "阶段",
  type: "single_select",
  options: [
    { id: "a", name: "甲" },
    { id: "b", name: "乙" },
  ],
};
const QUARTER: CellViewField = {
  id: "quarter",
  name: "季度",
  type: "single_select",
  options: [
    { id: "q1", name: "一季度" },
    { id: "q2", name: "二季度" },
  ],
};
const FIELDS = [NAME, STATUS, AMOUNT, STAGE, QUARTER];
const COLUMNS = [NAME, STATUS, AMOUNT];

function row(id: string, values: Record<string, unknown>): CellViewRecord {
  return { id, values };
}

const RECORDS: CellViewRecord[] = [
  row("r1", { name: "一", status: "todo", amount: "10" }),
  row("r2", { name: "二", status: "todo", amount: "20" }),
  row("r3", { name: "三", status: "done", amount: "5" }),
  row("r4", { name: "四", status: "done", amount: null }),
  row("r5", { name: "五", status: null, amount: "7" }),
];

const GROUPS = buildGroups(FIELDS, ["status"], RECORDS, [
  { field_id: "status", value: "todo", count: 2 },
  { field_id: "status", value: "done", count: 2 },
  { field_id: "status", value: null, count: 1 },
]);

const RECORDS_2D: CellViewRecord[] = [
  row("t1", { stage: "a", quarter: "q1" }),
  row("t2", { stage: "a", quarter: "q1" }),
  row("t3", { stage: "a", quarter: "q2" }),
  row("t4", { stage: "b", quarter: "q1" }),
];

const TWO_LEVEL = buildGroups(FIELDS, ["stage", "quarter"], RECORDS_2D, [
  { field_id: "stage", value: "a", key: { stage: "a", quarter: "q1" }, count: 2 },
  { field_id: "stage", value: "a", key: { stage: "a", quarter: "q2" }, count: 1 },
  { field_id: "stage", value: "b", key: { stage: "b", quarter: "q1" }, count: 1 },
]);

/** 记录行：带数据单元格的行；组头行只有一个行头单元格。 */
function recordRows(): HTMLElement[] {
  return screen
    .getAllByRole("row")
    .filter((candidate) => within(candidate).queryAllByRole("cell").length > 0);
}

function props(overrides: Partial<GroupedViewProps> = {}): GroupedViewProps {
  return {
    columns: COLUMNS,
    groups: GROUPS,
    records: RECORDS,
    viewId: "v-group",
    summaryField: null,
    summarySums: new Map(),
    summaryLoading: false,
    summaryError: null,
    groupsTruncated: false,
    warnings: [],
    loading: false,
    error: null,
    empty: false,
    density: "compact",
    onRetry: () => {},
    ...overrides,
  };
}

describe("分组表格", () => {
  it("2 个组头 + 5 条记录行，组头条数正确，共享表头只有一份", () => {
    render(<GroupedView {...props()} />);

    expect(
      screen.getAllByRole("rowheader").map((header) => header.getAttribute("aria-label")),
    ).toEqual(["待开始，2 条", "已完成，2 条", "空值，1 条"]);
    expect(recordRows()).toHaveLength(5);
    expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "名称",
      "状态",
      "金额",
    ]);
    expect(screen.getByText("一")).toBeInTheDocument();
  });

  it("二维分组按外层 → 内层的顺序输出组头", () => {
    render(<GroupedView {...props({ groups: TWO_LEVEL, records: RECORDS_2D })} />);

    expect(
      screen.getAllByRole("rowheader").map((header) => header.getAttribute("aria-label")),
    ).toEqual(["甲，3 条", "一季度，2 条", "二季度，1 条", "乙，1 条", "一季度，1 条"]);
    expect(recordRows()).toHaveLength(4);
  });

  it("折叠后该组记录行消失、组头仍在；再展开恢复", () => {
    render(<GroupedView {...props()} />);

    fireEvent.click(screen.getByRole("button", { name: "折叠「待开始」" }));
    expect(recordRows()).toHaveLength(3);
    expect(screen.getAllByRole("rowheader")).toHaveLength(3);
    expect(screen.queryByText("一")).toBeNull();
    expect(screen.getByRole("button", { name: "展开「待开始」" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    fireEvent.click(screen.getByRole("button", { name: "展开「待开始」" }));
    expect(recordRows()).toHaveLength(5);
  });

  it("只读说明常驻：分组视图不给编辑入口", () => {
    render(<GroupedView {...props()} />);

    expect(screen.getByText("分组视图只读，编辑请切回未分组视图")).toBeInTheDocument();
  });
});

describe("组头小计与降级", () => {
  it("选中的汇总字段把桶值显示在对应组头", () => {
    const sums = new Map([
      [GROUPS[0]?.key ?? "", 30],
      [GROUPS[1]?.key ?? "", null],
    ]);
    render(<GroupedView {...props({ summaryField: AMOUNT, summarySums: sums })} />);

    expect(
      within(screen.getByRole("rowheader", { name: "待开始，2 条" })).getByText("小计 30.00"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("rowheader", { name: "已完成，2 条" })).getByText("小计 -"),
    ).toBeInTheDocument();
  });

  it("汇总加载中与失败在组头给可读状态，记录照常渲染", () => {
    const { rerender } = render(
      <GroupedView {...props({ summaryField: AMOUNT, summaryLoading: true })} />,
    );
    expect(screen.getAllByText("汇总加载中")).toHaveLength(3);
    expect(recordRows()).toHaveLength(5);

    rerender(<GroupedView {...props({ summaryField: AMOUNT, summaryError: "请求失败" })} />);
    expect(screen.getAllByText("汇总失败")).toHaveLength(3);
    expect(recordRows()).toHaveLength(5);
  });

  it("groups_truncated 在表头下给降级提示", () => {
    render(<GroupedView {...props({ groupsTruncated: true })} />);

    expect(screen.getByText("分组摘要已截断，仅展示前 1000 组")).toBeInTheDocument();
  });

  it("服务端 warnings 至少给一条提示", () => {
    render(<GroupedView {...props({ warnings: ["视图引用的字段已删除，相关配置已忽略"] })} />);

    expect(screen.getByText("视图配置已降级")).toBeInTheDocument();
    expect(screen.getByText("视图引用的字段已删除，相关配置已忽略")).toBeInTheDocument();
  });
});

describe("组头条数与表体口径", () => {
  it("组头显示摘要总数并注明本页条数；没有摘要时只写本页", () => {
    const withTotals = buildGroups(FIELDS, ["status"], RECORDS, [
      { field_id: "status", value: "todo", count: 10 },
      { field_id: "status", value: "done", count: 2 },
      { field_id: "status", value: null, count: 1 },
    ]);
    const { rerender } = render(<GroupedView {...props({ groups: withTotals })} />);
    expect(
      screen.getAllByRole("rowheader").map((header) => header.getAttribute("aria-label")),
    ).toEqual(["待开始，10 条 · 本页 2 条", "已完成，2 条", "空值，1 条"]);

    // 摘要缺失（groups 为空）时组头只写本页，不把本页当总数。
    const pageOnly = buildGroups(FIELDS, ["status"], RECORDS, []);
    rerender(<GroupedView {...props({ groups: pageOnly })} />);
    expect(screen.getAllByRole("rowheader")[0]).toHaveAttribute("aria-label", "待开始，本页 2 条");
  });
});
