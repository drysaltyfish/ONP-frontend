import { describe, expect, it } from "vitest";

import { toViewModel, UNKNOWN_WRITABILITY_REASON } from "@/grid/adapters/dto";

describe("字段映射", () => {
  it("字段类型映射到三种渲染形态，并按 position 排序", () => {
    const model = toViewModel(
      [
        {
          id: "status",
          name: "状态",
          type: "single_select",
          position: 2,
          options: [
            { id: "o1", name: "待开始" },
            { id: "o2", name: "已完成" },
          ],
        },
        { id: "title", name: "标题", type: "text", position: 1 },
        { id: "due", name: "截止日期", type: "date", position: 3 },
      ],
      [],
      { writeEnabled: true },
    );

    expect(model.fields).toEqual([
      { id: "title", name: "标题", kind: "text", options: [], readOnlyReason: undefined },
      {
        id: "status",
        name: "状态",
        kind: "select",
        options: ["待开始", "已完成"],
        readOnlyReason: undefined,
      },
      { id: "due", name: "截止日期", kind: "date", options: [], readOnlyReason: undefined },
    ]);
  });

  it("没有编辑形态的字段类型单独只读，可写字段不带原因", () => {
    const model = toViewModel(
      [
        { id: "title", name: "标题", type: "text" },
        { id: "total", name: "公式", type: "formula" },
      ],
      [],
      { writeEnabled: true },
    );

    expect(model.fields[0]?.readOnlyReason).toBeUndefined();
    expect(model.fields[1]?.readOnlyReason).toBe("字段类型暂不支持编辑：只读");
  });

  it("被权限裁剪的字段不出现在列里", () => {
    const model = toViewModel(
      [
        { id: "title", name: "标题", type: "text", position: 1 },
        { id: "salary", name: "薪资", type: "number", position: 2 },
      ],
      [{ id: "rec-1", data: { title: "第一条" }, fields_omitted: ["salary"], version: 3 }],
      { writeEnabled: true },
    );

    expect(model.fields.map((field) => field.id)).toEqual(["title"]);
    expect(model.records[0]?.values).toEqual({ title: "第一条" });
  });
});

describe("记录映射", () => {
  it("记录值收敛成文本，行级只读原因不进单元格值", () => {
    const model = toViewModel(
      [
        { id: "title", name: "标题", type: "text" },
        { id: "count", name: "数量", type: "number" },
        { id: "tags", name: "多选", type: "multi_select" },
        { id: "link", name: "关联", type: "lookup" },
      ],
      [
        {
          id: "rec-1",
          version: 7,
          data: {
            title: "需求评审",
            count: 3,
            tags: ["a", "b"],
            link: { id: "r2", label: "目标" },
          },
        },
      ],
      { writeEnabled: false },
    );

    expect(model.records).toEqual([
      {
        id: "rec-1",
        values: { title: "需求评审", count: "3", tags: "a、b", link: "目标" },
        rowReadOnlyReason: UNKNOWN_WRITABILITY_REASON,
      },
    ]);
  });

  it("版本号按记录 id 收在 versions 里", () => {
    const model = toViewModel(
      [{ id: "title", name: "标题", type: "text" }],
      [
        { id: "rec-1", version: 3, data: { title: "第一条" } },
        { id: "rec-2", data: { title: "第二条" } },
      ],
      { writeEnabled: true },
    );

    expect(model.versions.get("rec-1")).toBe(3);
    expect(model.versions.get("rec-2")).toBeUndefined();
  });
});

describe("只读原因", () => {
  it("可写性未下发时整表只读，字段与行都带同一条原因", () => {
    const model = toViewModel(
      [{ id: "title", name: "标题", type: "text" }],
      [{ id: "rec-1", data: { title: "第一条" } }],
      { writeEnabled: false },
    );

    expect(model.fields[0]?.readOnlyReason).toBe(UNKNOWN_WRITABILITY_REASON);
    expect(model.records[0]?.rowReadOnlyReason).toBe(UNKNOWN_WRITABILITY_REASON);
  });

  it("服务端拒绝写的原因压过默认只读文案", () => {
    const model = toViewModel(
      [{ id: "title", name: "标题", type: "text" }],
      [{ id: "rec-1", data: { title: "第一条" } }],
      { writeEnabled: false, readOnlyReason: "字段不可写" },
    );

    expect(model.fields[0]?.readOnlyReason).toBe("字段不可写");
    expect(model.records[0]?.rowReadOnlyReason).toBe("字段不可写");
  });
});
