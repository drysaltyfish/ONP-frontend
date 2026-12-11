import { describe, expect, it } from "vitest";

import { toViewFields, toViewRecords } from "@/grid/adapters/dto";

describe("toViewFields", () => {
  it("保留字段标识、名称、类型与选项", () => {
    const fields = toViewFields([
      { id: "status", name: "状态", kind: "select", options: ["待开始", "已完成"] },
      { id: "due", name: "截止日期", kind: "date", options: [] },
    ]);

    expect(fields).toEqual([
      { id: "status", name: "状态", kind: "select", options: ["待开始", "已完成"] },
      { id: "due", name: "截止日期", kind: "date", options: [] },
    ]);
  });

  it("字段级只读原因只落在字段上", () => {
    const fields = toViewFields([
      {
        id: "note",
        name: "备注",
        kind: "text",
        options: [],
        read_only_reason: "字段只读：无写权限",
      },
    ]);

    expect(fields[0]?.readOnlyReason).toBe("字段只读：无写权限");
  });
});

describe("toViewRecords", () => {
  it("保留记录标识、值与行级只读原因", () => {
    const records = toViewRecords([
      { id: "rec-00001", values: { title: "需求评审 1", status: "待开始" } },
      {
        id: "rec-00002",
        values: { title: "接口联调 2", status: "进行中" },
        row_read_only_reason: "行写谓词不匹配：仅创建人可写",
      },
    ]);

    expect(records).toEqual([
      { id: "rec-00001", values: { title: "需求评审 1", status: "待开始" } },
      {
        id: "rec-00002",
        values: { title: "接口联调 2", status: "进行中" },
        rowReadOnlyReason: "行写谓词不匹配：仅创建人可写",
      },
    ]);
  });

  it("行级只读原因不会混进记录的单元格值", () => {
    const records = toViewRecords([
      { id: "rec-00001", values: { title: "任务" }, row_read_only_reason: "整行只读" },
    ]);

    expect(records[0]?.values).toEqual({ title: "任务" });
    expect(records[0]?.rowReadOnlyReason).toBe("整行只读");
  });
});
