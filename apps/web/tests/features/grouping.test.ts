import { describe, expect, it } from "vitest";

import {
  buildGroups,
  EMPTY_GROUP_LABEL,
  groupCountLabel,
  sumsByGroupKey,
} from "@/features/records/grouping";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/**
 * 分组结构（票 m2-frontend-16）：组序取 items 的先后、组名走字段注册表的文本投影、
 * 条数取服务端 groups 摘要（同一谓词下的全量计数），摘要缺失时才退回本页记录数。
 * 期望值来自后端 docs/views.md「视图取数」的 groups 形状，不按实现复算。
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
const DAY: CellViewField = { id: "day", name: "日期", type: "date", options: [] };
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
const FIELDS = [NAME, STATUS, AMOUNT, DAY, STAGE, QUARTER];

function row(id: string, values: Record<string, unknown>): CellViewRecord {
  return { id, values };
}

/** 五条记录、三个组：顺序按后端返回的 items（分组键升序、空值最后）。 */
const RECORDS: CellViewRecord[] = [
  row("r1", { name: "一", status: "todo", amount: "10" }),
  row("r2", { name: "二", status: "todo", amount: "20" }),
  row("r3", { name: "三", status: "done", amount: "5" }),
  row("r4", { name: "四", status: "done", amount: null }),
  row("r5", { name: "五", status: null, amount: "7" }),
];

const RECORDS_2D: CellViewRecord[] = [
  row("t1", { stage: "a", quarter: "q1" }),
  row("t2", { stage: "a", quarter: "q1" }),
  row("t3", { stage: "a", quarter: "q2" }),
  row("t4", { stage: "b", quarter: "q1" }),
];

describe("一维分组", () => {
  it("组序与组内记录都来自 items，组名走注册表，条数取服务端摘要", () => {
    const groups = buildGroups(FIELDS, ["status"], RECORDS, [
      { field_id: "status", value: "todo", count: 2 },
      { field_id: "status", value: "done", count: 2 },
      { field_id: "status", value: null, count: 1 },
    ]);

    expect(groups.map((group) => group.label)).toEqual(["待开始", "已完成", EMPTY_GROUP_LABEL]);
    expect(groups.map((group) => group.count)).toEqual([2, 2, 1]);
    expect(groups.map((group) => group.records.map((record) => record.id))).toEqual([
      ["r1", "r2"],
      ["r3", "r4"],
      ["r5"],
    ]);
    expect(groups.map((group) => group.children)).toEqual([[], [], []]);
  });

  it("摘要缺失时条数退回本页记录数，组仍按 items 出现", () => {
    const groups = buildGroups(FIELDS, ["status"], RECORDS, []);

    expect(groups.map((group) => group.count)).toEqual([2, 2, 1]);
  });

  it("日期组按字段格式显示，空值组用统一占位名", () => {
    const groups = buildGroups(
      FIELDS,
      ["day"],
      [row("d1", { day: "2026-02-03" }), row("d2", { day: null })],
      [
        { field_id: "day", value: "2026-02-03", count: 1 },
        { field_id: "day", value: null, count: 1 },
      ],
    );

    expect(groups.map((group) => group.label)).toEqual(["2026/02/03", EMPTY_GROUP_LABEL]);
  });
});

describe("二维分组", () => {
  const SUMMARIES_2D = [
    { field_id: "stage", value: "a", key: { stage: "a", quarter: "q1" }, count: 2 },
    { field_id: "stage", value: "a", key: { stage: "a", quarter: "q2" }, count: 1 },
    { field_id: "stage", value: "b", key: { stage: "b", quarter: "q1" }, count: 1 },
  ];

  it("外层组按 items 顺序嵌套内层组，外层条数是内层之和", () => {
    const groups = buildGroups(FIELDS, ["stage", "quarter"], RECORDS_2D, SUMMARIES_2D);

    expect(groups.map((group) => group.label)).toEqual(["甲", "乙"]);
    expect(groups.map((group) => group.count)).toEqual([3, 1]);
    expect(groups[0]?.children.map((child) => [child.label, child.count])).toEqual([
      ["一季度", 2],
      ["二季度", 1],
    ]);
    expect(groups[0]?.children.map((child) => child.records.length)).toEqual([2, 1]);
    expect(groups[0]?.records).toEqual([]);
  });
});

describe("组头条数口径", () => {
  it("摘要给了全量总数且与本页不同：总量在前、本页条数注明在后", () => {
    expect(groupCountLabel({ count: 10, totalKnown: true, pageCount: 2 })).toBe(
      "10 条 · 本页 2 条",
    );
  });

  it("摘要是全量且本页已含全部记录：只写总量，不重复", () => {
    expect(groupCountLabel({ count: 2, totalKnown: true, pageCount: 2 })).toBe("2 条");
  });

  it("没有摘要时只写本页条数，不假装知道总数", () => {
    expect(groupCountLabel({ count: 2, totalKnown: false, pageCount: 2 })).toBe("本页 2 条");
  });
});

describe("求和桶映射到组头", () => {
  it("一维：桶按存储值对上组的键，空值桶也是有效值", () => {
    const groups = buildGroups(FIELDS, ["status"], RECORDS, [
      { field_id: "status", value: "todo", count: 2 },
      { field_id: "status", value: "done", count: 2 },
      { field_id: "status", value: null, count: 1 },
    ]);
    const sums = sumsByGroupKey(
      ["status"],
      [
        { key: { status: "todo" }, metrics: { "sum:amount": 30 } },
        { key: { status: "done" }, metrics: { "sum:amount": null } },
        { key: { status: null }, metrics: { "sum:amount": 7 } },
      ],
      "amount",
    );

    expect(sums.get(groups[0]?.key ?? "")).toBe(30);
    expect(sums.get(groups[1]?.key ?? "")).toBeNull();
    expect(sums.get(groups[2]?.key ?? "")).toBe(7);
  });

  it("二维：桶键带两个维度，落到叶子组", () => {
    const groups = buildGroups(FIELDS, ["stage", "quarter"], RECORDS_2D, [
      { field_id: "stage", value: "a", key: { stage: "a", quarter: "q1" }, count: 2 },
      { field_id: "stage", value: "a", key: { stage: "a", quarter: "q2" }, count: 1 },
      { field_id: "stage", value: "b", key: { stage: "b", quarter: "q1" }, count: 1 },
    ]);
    const sums = sumsByGroupKey(
      ["stage", "quarter"],
      [{ key: { stage: "a", quarter: "q1" }, metrics: { "sum:amount": 12.5 } }],
      "amount",
    );

    expect(sums.get(groups[0]?.children[0]?.key ?? "")).toBe(12.5);
    expect(sums.has(groups[0]?.children[1]?.key ?? "")).toBe(false);
  });
});
