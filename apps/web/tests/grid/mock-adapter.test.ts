import { describe, expect, it } from "vitest";

import { createMockRecords, MOCK_FIELDS, mulberry32 } from "@/grid/adapters/mock";

describe("createMockRecords", () => {
  it("生成指定行数且 id 连续", () => {
    const records = createMockRecords(10000);
    expect(records).toHaveLength(10000);
    expect(records[0]?.id).toBe("rec-00001");
    expect(records[9999]?.id).toBe("rec-10000");
  });

  it("同一种子产生同一份数据", () => {
    const first = createMockRecords(50, 7);
    const second = createMockRecords(50, 7);
    expect(first).toEqual(second);
  });

  it("每第 50 行带行级只读原因", () => {
    const records = createMockRecords(100);
    expect(records[48]?.rowReadOnlyReason).toBeUndefined();
    expect(records[49]?.rowReadOnlyReason).toBeDefined();
  });

  it("字段声明覆盖三种类型，备注列只读", () => {
    const types = MOCK_FIELDS.map((field) => field.type);
    expect(types).toEqual(["text", "single_select", "date", "text"]);
    expect(MOCK_FIELDS[3]?.readOnlyReason).toBeDefined();
  });

  it("PoC 的列宽由夹具声明，内核不按字段名定宽", () => {
    expect(MOCK_FIELDS.map((field) => field.width)).toEqual([280, 140, 160, 260]);
  });
});

describe("mulberry32", () => {
  it("输出落在 0 到 1 之间", () => {
    const random = mulberry32(1);
    for (let index = 0; index < 100; index += 1) {
      const value = random();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
