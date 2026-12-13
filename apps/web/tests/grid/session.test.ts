import { describe, expect, it } from "vitest";

import {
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

/** 聚焦 → 进入编辑；草稿归编辑器，会话只记「正在编辑哪一格」。 */
function editing(recordToEdit: CellViewRecord, field: CellViewField) {
  const focused = reduceEditSession(IDLE_EDIT_SESSION, {
    type: "focus",
    record: recordToEdit,
    field,
  });
  return reduceEditSession(focused.state, { type: "begin" }).state;
}

describe("编辑会话", () => {
  it("提交被拒后回到可编辑态并带原因", () => {
    const submitted = reduceEditSession(editing(record, titleField), {
      type: "submit",
      value: "新标题",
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

    const retried = reduceEditSession(rejected.state, { type: "submit", value: "新标题" });
    expect(retried.intent).toEqual({ recordId: "rec-1", fieldId: "title", value: "新标题" });
  });

  it("一次会话只产生一个提交意图", () => {
    const first = reduceEditSession(editing(record, titleField), {
      type: "submit",
      value: "新标题",
    });
    expect(first.intent).not.toBeNull();

    const second = reduceEditSession(first.state, { type: "submit", value: "新标题" });
    expect(second.intent).toBeNull();
    const third = reduceEditSession(second.state, { type: "submit", value: "新标题" });
    expect(third.intent).toBeNull();
  });

  it("取消回到空闲且不产生意图", () => {
    const cancelled = reduceEditSession(editing(record, titleField), { type: "cancel" });
    expect(cancelled.intent).toBeNull();
    expect(isEditingSession(cancelled.state)).toBe(false);
    expect(editingCell(cancelled.state)).toBeNull();
  });

  it("提交成功后被接受，会话关闭", () => {
    const submitted = reduceEditSession(editing(record, titleField), {
      type: "submit",
      value: "新标题",
    });
    const accepted = reduceEditSession(submitted.state, { type: "accept" });
    expect(accepted.intent).toBeNull();
    expect(isEditingSession(accepted.state)).toBe(false);
    expect(editingCell(accepted.state)).toBeNull();
  });

  it("提交意图原样携带原始值，会话不保存草稿", () => {
    const numberIntent = reduceEditSession(editing(record, titleField), {
      type: "submit",
      value: 3.5,
    });
    expect(numberIntent.intent?.value).toBe(3.5);

    const arrayIntent = reduceEditSession(editing(record, titleField), {
      type: "submit",
      value: ["o1", "o2"],
    });
    expect(arrayIntent.intent?.value).toEqual(["o1", "o2"]);
  });

  it("输入只清掉上一次的拒绝原因，不改变编辑目标", () => {
    const submitted = reduceEditSession(editing(record, titleField), {
      type: "submit",
      value: "新标题",
    });
    const rejected = reduceEditSession(submitted.state, { type: "reject", reason: "写失败" });

    const inputted = reduceEditSession(rejected.state, { type: "input" });
    expect(rejectionOf(inputted.state)).toBeNull();
    expect(isEditingSession(inputted.state)).toBe(true);
    expect(editingCell(inputted.state)).toEqual({ recordId: "rec-1", fieldId: "title" });
  });

  it("提交在飞时被服务端判读，可以立刻结束会话", () => {
    const submitted = reduceEditSession(editing(record, titleField), {
      type: "submit",
      value: "新标题",
    });
    const cancelled = reduceEditSession(submitted.state, { type: "cancel" });
    expect(cancelled.intent).toBeNull();
    expect(isEditingSession(cancelled.state)).toBe(false);
    expect(editingCell(cancelled.state)).toBeNull();
  });

  it("归一化在提交前就被拒时，停在编辑态并带原因（不产出意图）", () => {
    const rejected = reduceEditSession(editing(record, titleField), {
      type: "reject",
      reason: "「旧选项」不是「状态」的选项",
    });
    expect(rejected.intent).toBeNull();
    expect(isEditingSession(rejected.state)).toBe(true);
    expect(rejectionOf(rejected.state)).toBe("「旧选项」不是「状态」的选项");
    // 改一下草稿，旧原因就消失，用户不会盯着已经改过的错误。
    const inputted = reduceEditSession(rejected.state, { type: "input" });
    expect(rejectionOf(inputted.state)).toBeNull();
    expect(isEditingSession(inputted.state)).toBe(true);
  });

  it("只读字段不进入编辑", () => {
    const begun = reduceEditSession(editing(record, noteField), { type: "begin" });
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
