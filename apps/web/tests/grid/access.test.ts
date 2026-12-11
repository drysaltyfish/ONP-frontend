import { describe, expect, it } from "vitest";

import { UNKNOWN_WRITE_ACCESS_REASON, writeAccess } from "@/grid/access";
import type { CellViewField, CellViewRecord } from "@/grid/types";

const writableField: CellViewField = { id: "title", name: "标题", kind: "text", options: [] };
const readOnlyField: CellViewField = {
  id: "note",
  name: "备注",
  kind: "text",
  options: [],
  readOnlyReason: "字段只读：无写权限",
};
const record: CellViewRecord = { id: "rec-1", values: { title: "标题" } };

describe("writeAccess", () => {
  it("没有只读原因时可写", () => {
    expect(writeAccess(record, writableField)).toEqual({ writable: true });
  });

  it("字段级只读原因原样带出", () => {
    expect(writeAccess(record, readOnlyField)).toEqual({
      writable: false,
      reason: "字段只读：无写权限",
    });
  });

  it("行级原因优先于字段级原因", () => {
    const lockedRow: CellViewRecord = {
      ...record,
      rowReadOnlyReason: "行写谓词不匹配：仅创建人可写",
    };
    expect(writeAccess(lockedRow, readOnlyField)).toEqual({
      writable: false,
      reason: "行写谓词不匹配：仅创建人可写",
    });
  });

  it("记录或字段缺失时按只读处理并说明原因", () => {
    expect(writeAccess(undefined, writableField)).toEqual({
      writable: false,
      reason: UNKNOWN_WRITE_ACCESS_REASON,
    });
    expect(writeAccess(record, undefined)).toEqual({
      writable: false,
      reason: UNKNOWN_WRITE_ACCESS_REASON,
    });
  });

  it("空原因按未知处理，不给出空说明", () => {
    const blank: CellViewRecord = { ...record, rowReadOnlyReason: "  " };
    expect(writeAccess(blank, writableField)).toEqual({
      writable: false,
      reason: UNKNOWN_WRITE_ACCESS_REASON,
    });
  });
});
