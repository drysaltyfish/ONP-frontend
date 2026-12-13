import { describe, expect, it } from "vitest";

import { rowWriteAccess, writeAccess } from "@/grid/access";
import type { CellViewField, CellViewRecord } from "@/grid/types";

const writableField: CellViewField = { id: "title", name: "标题", type: "text", options: [] };
const readOnlyField: CellViewField = {
  id: "note",
  name: "备注",
  type: "text",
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

  it("记录或字段缺失时按可写处理：判定依据缺失不拦编辑", () => {
    expect(writeAccess(undefined, writableField)).toEqual({ writable: true });
    expect(writeAccess(record, undefined)).toEqual({ writable: true });
  });

  it("空原因视同未知，按可写处理", () => {
    const blank: CellViewRecord = { ...record, rowReadOnlyReason: "  " };
    expect(writeAccess(blank, writableField)).toEqual({ writable: true });
  });
});

describe("writeAccess：服务端下发的可写性", () => {
  it("can_write=false 时整行只读，压过字段可写集合", () => {
    const row: CellViewRecord = { ...record, canWrite: false, writableFields: new Set(["title"]) };
    expect(writeAccess(row, writableField)).toEqual({
      writable: false,
      reason: "当前主体不能更新这一行",
    });
  });

  it("字段不在 fields_writable 里时只读", () => {
    const row: CellViewRecord = { ...record, canWrite: true, writableFields: new Set(["other"]) };
    expect(writeAccess(row, writableField)).toEqual({
      writable: false,
      reason: "当前主体不能更新这个字段",
    });
  });

  it("行可写且字段在集合里时可写", () => {
    const row: CellViewRecord = { ...record, canWrite: true, writableFields: new Set(["title"]) };
    expect(writeAccess(row, writableField)).toEqual({ writable: true });
  });

  it("服务端没给（字段缺省）时仍按可写处理：缺省不等于 false", () => {
    expect(writeAccess(record, writableField)).toEqual({ writable: true });
    expect(writeAccess({ ...record, canWrite: true }, writableField)).toEqual({ writable: true });
  });

  it("403 降级原因压过服务端的可写集合", () => {
    const row: CellViewRecord = {
      ...record,
      rowReadOnlyReason: "写入被拒绝：字段不可写",
      canWrite: true,
      writableFields: new Set(["title"]),
    };
    expect(writeAccess(row, writableField)).toEqual({
      writable: false,
      reason: "写入被拒绝：字段不可写",
    });
  });
});

describe("rowWriteAccess", () => {
  it("只看行：can_write=false 时不可写，原因与单元格判定一致", () => {
    expect(rowWriteAccess({ ...record, canWrite: false })).toEqual({
      writable: false,
      reason: "当前主体不能更新这一行",
    });
  });

  it("字段可写集合为空不影响行级判定：删除是整行动作", () => {
    expect(rowWriteAccess({ ...record, canWrite: true, writableFields: new Set() })).toEqual({
      writable: true,
    });
  });

  it("行级只读原因（403 降级）压过 can_write=true", () => {
    expect(
      rowWriteAccess({ ...record, canWrite: true, rowReadOnlyReason: "写入被拒绝：字段不可写" }),
    ).toEqual({ writable: false, reason: "写入被拒绝：字段不可写" });
  });

  it("空白原因视同未知：可写性未知按可写处理（docs/adr/0010）", () => {
    expect(rowWriteAccess({ ...record, rowReadOnlyReason: "  " })).toEqual({ writable: true });
  });
});
