import { describe, expect, it } from "vitest";

import {
  draftOf,
  editingCell,
  IDLE_EDIT_SESSION,
  isEditingSession,
  reduceEditSession,
  rejectionOf,
} from "@/grid/session";
import type { CellViewField, CellViewRecord } from "@/grid/types";

const titleField: CellViewField = { id: "title", name: "标题", type: "text", options: [] };
const noteField: CellViewField = {
  id: "note",
  name: "备注",
  type: "text",
  options: [],
  readOnlyReason: "字段只读：无写权限",
};
const record: CellViewRecord = { id: "rec-1", values: { title: "旧标题", note: "旧备注" } };

function editing(recordToEdit: CellViewRecord, field: CellViewField, value: string) {
  const focused = reduceEditSession(IDLE_EDIT_SESSION, {
    type: "focus",
    record: recordToEdit,
    field,
  });
  const begun = reduceEditSession(focused.state, { type: "begin" });
  return reduceEditSession(begun.state, { type: "input", value });
}

describe("编辑会话", () => {
  it("提交被拒后回到可编辑态并带原因", () => {
    const submitted = reduceEditSession(editing(record, titleField, "新标题").state, {
      type: "submit",
    });
    expect(submitted.intent).toEqual({ recordId: "rec-1", fieldId: "title", value: "新标题" });

    const rejected = reduceEditSession(submitted.state, {
      type: "reject",
      reason: "行写谓词不匹配：仅创建人可写",
    });
    expect(rejected.intent).toBeNull();
    expect(isEditingSession(rejected.state)).toBe(true);
    expect(rejectionOf(rejected.state)).toBe("行写谓词不匹配：仅创建人可写");
    expect(editingCell(rejected.state)).toEqual({ recordId: "rec-1", fieldId: "title" });
    expect(draftOf(rejected.state)).toBe("新标题");

    const retried = reduceEditSession(rejected.state, { type: "submit" });
    expect(retried.intent).toEqual({ recordId: "rec-1", fieldId: "title", value: "新标题" });
  });

  it("一次会话只产生一个提交意图", () => {
    const first = reduceEditSession(editing(record, titleField, "新标题").state, {
      type: "submit",
    });
    expect(first.intent).not.toBeNull();

    const second = reduceEditSession(first.state, { type: "submit" });
    expect(second.intent).toBeNull();
    const third = reduceEditSession(second.state, { type: "submit" });
    expect(third.intent).toBeNull();
  });

  it("取消回到空闲，丢弃草稿且不产生意图", () => {
    const cancelled = reduceEditSession(editing(record, titleField, "不该留下").state, {
      type: "cancel",
    });
    expect(cancelled.intent).toBeNull();
    expect(isEditingSession(cancelled.state)).toBe(false);
    expect(editingCell(cancelled.state)).toBeNull();
    expect(draftOf(cancelled.state)).toBe("");
  });

  it("提交成功后被接受，会话关闭", () => {
    const submitted = reduceEditSession(editing(record, titleField, "新标题").state, {
      type: "submit",
    });
    const accepted = reduceEditSession(submitted.state, { type: "accept" });
    expect(accepted.intent).toBeNull();
    expect(isEditingSession(accepted.state)).toBe(false);
    expect(draftOf(accepted.state)).toBe("");
  });

  it("只读字段不进入编辑", () => {
    const focused = reduceEditSession(IDLE_EDIT_SESSION, {
      type: "focus",
      record,
      field: noteField,
    });
    const begun = reduceEditSession(focused.state, { type: "begin" });
    expect(begun.intent).toBeNull();
    expect(isEditingSession(begun.state)).toBe(false);
  });

  it("未聚焦或目标缺失时按只读处理，不进入编辑", () => {
    const begun = reduceEditSession(IDLE_EDIT_SESSION, { type: "begin" });
    expect(isEditingSession(begun.state)).toBe(false);

    const missing = reduceEditSession(IDLE_EDIT_SESSION, {
      type: "focus",
      record: undefined,
      field: titleField,
    });
    expect(isEditingSession(missing.state)).toBe(false);
  });
});
