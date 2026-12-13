import { describe, expect, it } from "vitest";

import {
  columnPatch,
  hideColumn,
  moveColumn,
  showAllColumns,
  withColumnWidth,
} from "@/features/records/columnConfig";
import type { CellViewField } from "@/grid/types";
import { columnConfigEntries } from "@/grid/adapters/view-model";

// 列配置模型（票 m2-frontend-08）：config.fields 是显隐、顺序与宽度的唯一权威，
// 页面只在这份模型上做「读 → 改 → 写回」，不另存一套列状态。
function field(id: string, name = id): CellViewField {
  return { id, name, type: "text", options: [] };
}

const FIELDS: CellViewField[] = [field("f1", "名称"), field("f2", "预算"), field("f3", "负责人")];

describe("列配置模型", () => {
  it("没有配置时按表序给出全部可见列，宽度留给网格缺省", () => {
    expect(columnConfigEntries(FIELDS, null)).toEqual([
      { field: "f1", hidden: false },
      { field: "f2", hidden: false },
      { field: "f3", hidden: false },
    ]);
  });

  it("按 config.fields 排序列，未列出的字段按表序追加在后面（新增字段不会在所有视图里消失）", () => {
    const entries = columnConfigEntries(FIELDS, {
      fields: [
        { field: "f3", width: 150 },
        { field: "f1", hidden: true },
      ],
    });

    expect(entries).toEqual([
      { field: "f3", hidden: false, width: 150 },
      { field: "f1", hidden: true },
      { field: "f2", hidden: false },
    ]);
  });

  it("忽略指向已删除字段的配置条目，不造空列", () => {
    const entries = columnConfigEntries(FIELDS, {
      fields: [{ field: "gone" }, { field: "f2", width: 180 }],
    });

    expect(entries.map((entry) => entry.field)).toEqual(["f2", "f1", "f3"]);
  });

  it("重复出现的字段只认第一条", () => {
    const entries = columnConfigEntries(FIELDS, {
      fields: [
        { field: "f1", width: 120 },
        { field: "f1", width: 400 },
      ],
    });

    expect(entries[0]).toEqual({ field: "f1", hidden: false, width: 120 });
    expect(entries.filter((entry) => entry.field === "f1")).toHaveLength(1);
  });

  it("改列宽只动那一条，并夹在网格的可拖范围内", () => {
    const entries = columnConfigEntries(FIELDS, null);
    expect(withColumnWidth(entries, "f2", 321)).toEqual([
      { field: "f1", hidden: false },
      { field: "f2", hidden: false, width: 321 },
      { field: "f3", hidden: false },
    ]);

    // 拖拽越界时写回的是网格自己的上下限，PATCH body 不会带出界值。
    expect(withColumnWidth(entries, "f2", 5)[1]).toEqual({
      field: "f2",
      hidden: false,
      width: 40,
    });
    expect(withColumnWidth(entries, "f2", 9999)[1]).toEqual({
      field: "f2",
      hidden: false,
      width: 1000,
    });
  });

  it("服务端配置里的宽度原样保留，拖动只夹在服务端的 40–1000 上", () => {
    const entries = columnConfigEntries(FIELDS, { fields: [{ field: "f1", width: 900 }] });
    expect(entries[0]).toEqual({ field: "f1", hidden: false, width: 900 });
    // 从 900 拖到 910：写回的是用户拖出来的值，不是网格的旧上限。
    expect(withColumnWidth(entries, "f1", 910)[0]).toEqual({
      field: "f1",
      hidden: false,
      width: 910,
    });
  });

  it("改不存在的字段时原样返回同一份数组（调用方据此跳过请求）", () => {
    const entries = columnConfigEntries(FIELDS, null);
    expect(withColumnWidth(entries, "gone", 300)).toBe(entries);
  });

  it("隐藏一列；只剩一列可见时拒绝，至少保留一列", () => {
    const three = columnConfigEntries(FIELDS, null);
    const hidden = hideColumn(three, "f2");
    expect(hidden[1]).toEqual({ field: "f2", hidden: true });

    const single = columnConfigEntries([field("f1")], null);
    expect(hideColumn(single, "f1")).toBe(single);
  });

  it("隐藏已经隐藏的列时原样返回", () => {
    const entries = columnConfigEntries(FIELDS, { fields: [{ field: "f2", hidden: true }] });
    expect(hideColumn(entries, "f2")).toBe(entries);
  });

  it("显示全部清掉 hidden，保留顺序与宽度", () => {
    const entries = columnConfigEntries(FIELDS, {
      fields: [
        { field: "f2", hidden: true },
        { field: "f1", width: 260 },
        { field: "f3", hidden: true },
      ],
    });

    expect(showAllColumns(entries)).toEqual([
      { field: "f2", hidden: false },
      { field: "f1", hidden: false, width: 260 },
      { field: "f3", hidden: false },
    ]);
  });

  it("没有隐藏列时「显示全部」原样返回", () => {
    const entries = columnConfigEntries(FIELDS, null);
    expect(showAllColumns(entries)).toBe(entries);
  });

  it("左移 / 右移与相邻的可见列交换位次", () => {
    const entries = columnConfigEntries(FIELDS, null);
    expect(moveColumn(entries, "f2", -1).map((entry) => entry.field)).toEqual(["f2", "f1", "f3"]);
    expect(moveColumn(entries, "f2", 1).map((entry) => entry.field)).toEqual(["f1", "f3", "f2"]);
  });

  it("隐藏列不参与位次：移动可见列不会把它顺手带到别处", () => {
    const entries = columnConfigEntries(FIELDS, { fields: [{ field: "f2", hidden: true }] });
    // 配置顺序是 [f2(隐藏), f1, f3]：f3 左移与上一个可见列 f1 换位，f2 仍占下标 0。
    expect(moveColumn(entries, "f3", -1)).toEqual([
      { field: "f2", hidden: true },
      { field: "f3", hidden: false },
      { field: "f1", hidden: false },
    ]);
  });

  it("已在首列左移、已在末列右移时原样返回", () => {
    const entries = columnConfigEntries(FIELDS, null);
    expect(moveColumn(entries, "f1", -1)).toBe(entries);
    expect(moveColumn(entries, "f3", 1)).toBe(entries);
  });

  it("序列化成 PATCH body 的字段节：hidden 只在隐藏时出现，没有宽度就不带 width", () => {
    const entries = columnConfigEntries(FIELDS, {
      fields: [
        { field: "f2", hidden: true },
        { field: "f1", width: 321 },
      ],
    });

    expect(columnPatch(entries)).toEqual([
      { field: "f2", hidden: true },
      { field: "f1", width: 321 },
      { field: "f3" },
    ]);
  });
});
