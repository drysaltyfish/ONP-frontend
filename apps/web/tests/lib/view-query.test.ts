import { describe, expect, it } from "vitest";

import { isGroupedView, viewQueryRevision } from "@/lib/viewQuery";

/**
 * 查询形状（票 m2-frontend-16）：筛选、排序与分组都改变服务端取数结果，
 * 任何一个变了分页位置就得作废（分组视图只走 offset，旧偏移会接在别的分组顺序上）。
 * 列宽与行高只影响渲染，不进这个形状（票 m2-frontend-08 的同一条裁决）。
 */
describe("查询形状", () => {
  const base = {
    filter: { field: "status", op: "eq", value: "todo" } as const,
    sort: [{ field: "name", direction: "asc" } as const],
    group: ["status"],
  };

  it("改分组维度会改变形状：改分组回第一页", () => {
    expect(viewQueryRevision({ ...base, group: ["status", "day"] })).not.toBe(
      viewQueryRevision(base),
    );
  });

  it("清空分组也改变形状：切回未分组视图同样回第一页", () => {
    expect(viewQueryRevision({ ...base, group: [] })).not.toBe(viewQueryRevision(base));
  });

  it("列宽与行高不进查询形状", () => {
    expect(
      viewQueryRevision({ ...base, fields: [{ field: "name", width: 321 }], row_height: "tall" }),
    ).toBe(viewQueryRevision(base));
  });
});

describe("分组视图判定", () => {
  it("表格视图且 group 非空时才算分组视图", () => {
    expect(isGroupedView({ type: "grid", config: { group: ["status"] } })).toBe(true);
    expect(isGroupedView({ type: "grid", config: { group: [] } })).toBe(false);
    expect(isGroupedView({ type: "grid", config: {} })).toBe(false);
    expect(isGroupedView({ type: "grid" })).toBe(false);
    expect(isGroupedView(null)).toBe(false);
  });

  it("看板的分组字段不算表格分组：它有自己的渲染器", () => {
    expect(isGroupedView({ type: "kanban", config: { group: ["status"] } })).toBe(false);
  });
});
