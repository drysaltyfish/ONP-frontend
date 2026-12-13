import { describe, expect, it } from "vitest";

import { toViewModel } from "@/grid/adapters/dto";

describe("字段映射", () => {
  it("字段类型与选项原样透传，并按 position 排序", () => {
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
        { id: "due", name: "截止日期", type: "date", position: 3, property: { format: "date" } },
      ],
      [],
      { readOnlyReason: null },
    );

    expect(model.fields).toEqual([
      { id: "title", name: "标题", type: "text", options: [], readOnlyReason: undefined },
      {
        id: "status",
        name: "状态",
        type: "single_select",
        options: [
          { id: "o1", name: "待开始" },
          { id: "o2", name: "已完成" },
        ],
        readOnlyReason: undefined,
      },
      {
        id: "due",
        name: "截止日期",
        type: "date",
        options: [],
        property: { format: "date" },
        readOnlyReason: undefined,
      },
    ]);
  });

  it("类型属性（数字精度、日期格式）随字段透传，不折叠进渲染形态", () => {
    const model = toViewModel(
      [
        { id: "amount", name: "金额", type: "number", property: { precision: 2 } },
        { id: "due", name: "截止日期", type: "date", property: { format: "datetime" } },
      ],
      [],
      { readOnlyReason: null },
    );

    expect(model.fields[0]?.type).toBe("number");
    expect(model.fields[0]?.property).toEqual({ precision: 2 });
    expect(model.fields[1]?.type).toBe("date");
    expect(model.fields[1]?.property).toEqual({ format: "datetime" });
  });

  it("没有编辑形态的字段类型单独只读，可写字段不带原因", () => {
    const model = toViewModel(
      [
        { id: "title", name: "标题", type: "text" },
        { id: "total", name: "公式", type: "formula" },
      ],
      [],
      { readOnlyReason: null },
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
      { readOnlyReason: null },
    );

    expect(model.fields.map((field) => field.id)).toEqual(["title"]);
    expect(model.records[0]?.values).toEqual({ title: "第一条" });
  });
});

describe("记录映射", () => {
  it("记录值保留原始 JSON 形态，不再收敛成字符串", () => {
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
      { readOnlyReason: null },
    );

    expect(model.records).toEqual([
      {
        id: "rec-1",
        values: {
          title: "需求评审",
          count: 3,
          tags: ["a", "b"],
          link: { id: "r2", label: "目标" },
        },
      },
    ]);
    expect(model.records[0]?.rowReadOnlyReason).toBeUndefined();
  });

  it("缺失值落成 null，不伪造空串", () => {
    const model = toViewModel(
      [
        { id: "title", name: "标题", type: "text" },
        { id: "note", name: "备注", type: "text" },
      ],
      [{ id: "rec-1", data: { title: "第一条" } }],
      { readOnlyReason: null },
    );

    expect(model.records[0]?.values).toEqual({ title: "第一条", note: null });
  });

  it("版本号按记录 id 收在 versions 里", () => {
    const model = toViewModel(
      [{ id: "title", name: "标题", type: "text" }],
      [
        { id: "rec-1", version: 3, data: { title: "第一条" } },
        { id: "rec-2", data: { title: "第二条" } },
      ],
      { readOnlyReason: null },
    );

    expect(model.versions.get("rec-1")).toBe(3);
    expect(model.versions.get("rec-2")).toBeUndefined();
  });
});

describe("只读原因", () => {
  it("可写性未下发时不再产生只读原因：未知按可写处理", () => {
    const model = toViewModel(
      [{ id: "title", name: "标题", type: "text" }],
      [{ id: "rec-1", data: { title: "第一条" } }],
      { readOnlyReason: null },
    );

    expect(model.fields[0]?.readOnlyReason).toBeUndefined();
    expect(model.records[0]?.rowReadOnlyReason).toBeUndefined();
  });

  it("服务端拒绝写（403）的原因作为整表只读落在每条记录上，字段类型原因仍在列上", () => {
    const model = toViewModel(
      [
        { id: "title", name: "标题", type: "text" },
        { id: "total", name: "公式", type: "formula" },
      ],
      [{ id: "rec-1", data: { title: "第一条" } }],
      { readOnlyReason: "字段不可写" },
    );

    expect(model.records[0]?.rowReadOnlyReason).toBe("字段不可写");
    expect(model.fields[1]?.readOnlyReason).toBe("字段类型暂不支持编辑：只读");
  });

  it("readOnlyReason 为 null 时不产生原因", () => {
    const model = toViewModel(
      [{ id: "title", name: "标题", type: "text" }],
      [{ id: "rec-1", data: { title: "第一条" } }],
      { readOnlyReason: null },
    );

    expect(model.records[0]?.rowReadOnlyReason).toBeUndefined();
  });
});

describe("可写性映射", () => {
  it("can_write 与 fields_writable 原样落到视图模型，并转成集合", () => {
    const model = toViewModel(
      [{ id: "title", name: "标题", type: "text" }],
      [
        {
          id: "rec-1",
          version: 1,
          data: { title: "甲" },
          can_write: true,
          fields_writable: ["title"],
        },
        { id: "rec-2", version: 2, data: { title: "乙" }, can_write: false, fields_writable: [] },
      ],
      { readOnlyReason: null },
    );

    expect(model.records[0]?.canWrite).toBe(true);
    expect(model.records[0]?.writableFields?.has("title")).toBe(true);
    expect(model.records[1]?.canWrite).toBe(false);
    expect(model.records[1]?.writableFields?.size).toBe(0);
  });

  it("服务端没给时留空：缺省不是 false，也不是空集合", () => {
    const model = toViewModel(
      [{ id: "title", name: "标题", type: "text" }],
      [{ id: "rec-1", version: 1, data: { title: "甲" } }],
      { readOnlyReason: null },
    );

    expect(model.records[0]?.canWrite).toBeUndefined();
    expect(model.records[0]?.writableFields).toBeUndefined();
  });
});
