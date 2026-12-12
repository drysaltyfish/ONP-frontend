import { describe, expect, it } from "vitest";

import {
  addSortKey,
  canAddSortKey,
  clearSort,
  isSortableField,
  MAX_SORT_KEYS,
  removeSortKey,
  type SortFieldRef,
  sortFromConfig,
  toggleSortDirection,
  withSortDirection,
} from "@/lib/sort";

const FIELDS: SortFieldRef[] = [
  { id: "f-text", type: "text" },
  { id: "f-number", type: "number" },
  { id: "f-date", type: "date" },
  { id: "f-multi", type: "multi_select" },
  { id: "f-check", type: "checkbox" },
  { id: "f-link", type: "link" },
];

describe("可排序字段", () => {
  it("后端 sortableField 的 M1 允许集可以排序", () => {
    for (const type of [
      "text",
      "number",
      "single_select",
      "date",
      "user",
      "phone",
      "url",
      "auto_number",
      "created_time",
      "created_by",
      "updated_time",
      "updated_by",
    ]) {
      expect(isSortableField(type)).toBe(true);
    }
  });

  it("多选、复选框、关联、查找引用与未知类型不提供排序入口", () => {
    for (const type of [
      "multi_select",
      "checkbox",
      "link",
      "duplex_link",
      "lookup",
      "formula",
      "attachment",
      "unknown",
    ]) {
      expect(isSortableField(type)).toBe(false);
    }
  });
});

describe("排序键的增删改", () => {
  it("最多 3 键；同一字段不重复加入", () => {
    let sort = addSortKey([], "f-text");
    sort = addSortKey(sort, "f-text");
    expect(sort).toEqual([{ field: "f-text", direction: "asc" }]);

    sort = addSortKey(sort, "f-number");
    sort = addSortKey(sort, "f-date");
    expect(sort.map((key) => key.field)).toEqual(["f-text", "f-number", "f-date"]);
    expect(canAddSortKey(sort)).toBe(false);
    expect(addSortKey(sort, "f-multi")).toHaveLength(MAX_SORT_KEYS);
  });

  it("切换方向、指定方向与删除单个键", () => {
    const sort = addSortKey(addSortKey([], "f-text"), "f-number");

    expect(toggleSortDirection(sort, "f-text")[0]).toEqual({ field: "f-text", direction: "desc" });
    expect(toggleSortDirection(sort, "f-missing")).toEqual(sort);
    expect(withSortDirection(sort, "f-number", "desc")[1]).toEqual({
      field: "f-number",
      direction: "desc",
    });
    expect(removeSortKey(sort, "f-text")).toEqual([{ field: "f-number", direction: "asc" }]);
    expect(clearSort()).toEqual([]);
  });

  it("读回配置时丢掉不可排序字段与未知字段，并截到 3 键", () => {
    const parsed = sortFromConfig(
      [
        { field: "f-number", direction: "desc" },
        { field: "f-multi", direction: "asc" },
        { field: "f-missing", direction: "asc" },
        { field: "f-text", direction: "asc" },
        { field: "f-date", direction: "asc" },
        { field: "f-link", direction: "asc" },
      ],
      FIELDS,
    );

    expect(parsed).toEqual([
      { field: "f-number", direction: "desc" },
      { field: "f-text", direction: "asc" },
      { field: "f-date", direction: "asc" },
    ]);
  });

  it("没有配置时是空表，写回用 [] 表示清空整节", () => {
    expect(sortFromConfig(undefined, FIELDS)).toEqual([]);
    expect(sortFromConfig([], FIELDS)).toEqual([]);
  });
});
