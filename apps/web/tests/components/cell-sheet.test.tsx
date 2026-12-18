import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CellSheet } from "@/features/records/CellSheet";
import { createEditSession, type EditEffect, type EditSessionOptions } from "@/grid/editSession";
import type { CellViewField, CellViewRecord } from "@/grid/types";

function open(
  field: CellViewField,
  value: unknown,
  commit: EditSessionOptions["commit"] = () => ({ ok: true }),
) {
  const record: CellViewRecord = { id: "rec-1", values: { [field.id]: value } };
  const session = createEditSession({ commit });
  const effects: EditEffect[] = [];
  session.onEffect((effect) => effects.push(effect));
  session.dispatch({ type: "open", seed: { record, field }, surface: "sheet" });
  render(<CellSheet field={field} record={record} session={session} />);
  return { session, effects, commit };
}

const statusField: CellViewField = {
  id: "status",
  name: "状态",
  type: "single_select",
  options: [
    { id: "o1", name: "待开始" },
    { id: "o2", name: "进行中" },
  ],
};
const tagsField: CellViewField = {
  id: "tags",
  name: "标签",
  type: "multi_select",
  options: [
    { id: "o1", name: "前端" },
    { id: "o2", name: "后端" },
  ],
};

describe("窄屏弹层按字段类型编辑", () => {
  it("单选给选项清单，保存后提交选项 ID 并关闭回到原格", async () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: true }));
    const { session, effects } = open(statusField, "o1", commit);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("radio", { name: "待开始" })).toBeChecked();
    fireEvent.click(within(dialog).getByRole("radio", { name: "进行中" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));

    expect(commit).toHaveBeenCalledWith({ recordId: "rec-1", fieldId: "status", value: "o2" });
    await waitFor(() => expect(session.getSnapshot()).toEqual({ phase: "idle" }));
    expect(effects).toEqual([
      { kind: "accepted", target: { recordId: "rec-1", fieldId: "status" } },
      { kind: "focus", target: { recordId: "rec-1", fieldId: "status" }, mode: "grid" },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("多选给选项勾选清单，提交去重后的选项 ID 数组", () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: true }));
    open(tagsField, ["o1"], commit);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("checkbox", { name: "前端" })).toBeChecked();
    expect(within(dialog).getByRole("checkbox", { name: "后端" })).not.toBeChecked();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "后端" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));

    expect(commit).toHaveBeenCalledWith({
      recordId: "rec-1",
      fieldId: "tags",
      value: ["o1", "o2"],
    });
  });

  it("数字用数字控件，提交去尾零后的字符串", () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: true }));
    open({ id: "amount", name: "金额", type: "number", options: [] }, "12.50", commit);

    const input = screen.getByRole("spinbutton", { name: "金额 值" });
    fireEvent.change(input, { target: { value: "12.50" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(commit).toHaveBeenCalledWith({ recordId: "rec-1", fieldId: "amount", value: "12.5" });
  });

  it("复选框切换只改草稿，保存时提交布尔值", () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: true }));
    open({ id: "done", name: "完成", type: "checkbox", options: [] }, false, commit);

    const checkbox = screen.getByRole("checkbox", { name: "完成 值" });
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);
    expect(commit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(commit).toHaveBeenCalledWith({ recordId: "rec-1", fieldId: "done", value: true });
  });

  it("提交被拒时不关弹层、保留草稿并显示原因；重试成功后关闭", async () => {
    const commit = vi
      .fn<EditSessionOptions["commit"]>()
      .mockResolvedValueOnce({ ok: false, reason: "字段校验失败：文本超长" })
      .mockResolvedValueOnce({ ok: true });
    const { session } = open(
      { id: "title", name: "标题", type: "text", options: [] },
      "旧标题",
      commit,
    );

    const input = screen.getByRole("textbox", { name: "标题 值" });
    fireEvent.change(input, { target: { value: "改过的标题" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("字段校验失败：文本超长");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "标题 值" })).toHaveValue("改过的标题");
    expect(session.getSnapshot()).toMatchObject({ phase: "rejected", draft: "改过的标题" });

    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(session.getSnapshot()).toEqual({ phase: "idle" }));
  });

  it("被拒时优先显示这一格的字段原因（422 details.fields[]）", async () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(async () => ({
      ok: false,
      reason: "请求校验失败",
      fieldErrors: [{ fieldId: "tel", message: "号码格式不正确" }],
    }));
    open({ id: "tel", name: "电话", type: "phone", options: [] }, "13800138000", commit);

    const input = screen.getByRole("textbox", { name: "电话 值" });
    fireEvent.change(input, { target: { value: "138-abc" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("号码格式不正确");
    expect(screen.getByRole("textbox", { name: "电话 值" })).toHaveValue("138-abc");
  });

  it("提交异常时留在弹层并显示原因", async () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(async () => {
      throw new Error("网络中断");
    });
    open({ id: "title", name: "标题", type: "text", options: [] }, "旧标题", commit);

    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("网络中断");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("服务端判定字段只读后改为只读说明，不再保留保存按钮", async () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(async () => ({
      ok: false,
      reason: "server-assigned fields are read-only",
      readOnlyFields: ["title"],
    }));
    open({ id: "title", name: "标题", type: "text", options: [] }, "旧标题", commit);

    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("服务端维护的字段不能改：只读")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "保存" })).toBeNull();
  });

  it("关闭按钮取消会话并请求回到原格，不提交", async () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: true }));
    const { session, effects } = open(tagsField, ["o1"], commit);

    fireEvent.click(screen.getByRole("button", { name: "关闭" }));
    await waitFor(() => expect(session.getSnapshot()).toEqual({ phase: "idle" }));
    expect(commit).not.toHaveBeenCalled();
    expect(effects).toEqual([
      { kind: "focus", target: { recordId: "rec-1", fieldId: "tags" }, mode: "grid" },
    ]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("只读字段直接显示当前值与原因，没有保存入口", () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: true }));
    open(
      {
        id: "title",
        name: "标题",
        type: "text",
        options: [],
        readOnlyReason: "字段只读：无写权限",
      },
      "旧标题",
      commit,
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("旧标题")).toBeInTheDocument();
    expect(within(dialog).getByText("字段只读：无写权限")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "保存" })).toBeNull();
  });
});
