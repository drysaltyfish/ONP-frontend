import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CellOptionMenu } from "@/features/records/CellOptionMenu";
import { createEditSession, type EditEffect, type EditSessionOptions } from "@/grid/editSession";
import type { CellCommitResult, CellViewField, CellViewRecord } from "@/grid/types";

const ANCHOR = { left: 8, top: 8, right: 108, bottom: 40, width: 100, height: 32 } as DOMRect;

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

function open(
  field: CellViewField,
  value: unknown,
  commit: EditSessionOptions["commit"] = () => ({ ok: true }),
) {
  const record: CellViewRecord = { id: "rec-1", values: { [field.id]: value } };
  const session = createEditSession({ commit });
  const effects: EditEffect[] = [];
  session.onEffect((effect) => effects.push(effect));
  session.dispatch({ type: "open", seed: { record, field }, surface: "menu" });
  render(<CellOptionMenu field={field} anchor={ANCHOR} session={session} />);
  return { session, effects, record };
}

describe("桌面选项下拉", () => {
  it("单选标出当前值，点另一项立即写回并关闭、回到原格", () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: true }));
    const { session, effects } = open(statusField, "o1", commit);

    const group = screen.getByRole("group", { name: "状态" });
    expect(within(group).getByRole("button", { name: "待开始" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(within(group).getByRole("button", { name: "进行中" }));

    expect(commit).toHaveBeenCalledWith({ recordId: "rec-1", fieldId: "status", value: "o2" });
    expect(session.getSnapshot()).toEqual({ phase: "idle" });
    expect(effects).toEqual([
      { kind: "accepted", target: { recordId: "rec-1", fieldId: "status" } },
      { kind: "focus", target: { recordId: "rec-1", fieldId: "status" }, mode: "grid" },
    ]);
    expect(screen.queryByRole("group", { name: "状态" })).toBeNull();
  });

  it("多选逐项切换，每次写回完整数组且菜单不关", () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: true }));
    const { session } = open(tagsField, ["o1"], commit);

    const group = screen.getByRole("group", { name: "标签" });
    expect(within(group).getByRole("button", { name: "前端" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(within(group).getByRole("button", { name: "后端" }));

    expect(commit).toHaveBeenCalledWith({
      recordId: "rec-1",
      fieldId: "tags",
      value: ["o1", "o2"],
    });
    expect(session.getSnapshot()).toMatchObject({
      phase: "editing",
      draft: ["o1", "o2"],
    });
    expect(screen.getByRole("group", { name: "标签" })).toBeInTheDocument();
  });

  it("清除提交空值：单选给 null，多选给空数组", () => {
    const single = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: true }));
    open(statusField, "o1", single);
    fireEvent.click(screen.getByRole("button", { name: "清除" }));
    expect(single).toHaveBeenCalledWith({ recordId: "rec-1", fieldId: "status", value: null });

    const multi = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: true }));
    open(tagsField, ["o1"], multi);
    fireEvent.click(screen.getByRole("button", { name: "清除" }));
    expect(multi).toHaveBeenCalledWith({ recordId: "rec-1", fieldId: "tags", value: [] });
  });

  it("失败回滚到已确认值并显示原因；下一次点击不携带未保存的选项", async () => {
    const commit = vi
      .fn<EditSessionOptions["commit"]>()
      .mockResolvedValueOnce({ ok: false, reason: "禁止修改" })
      .mockResolvedValueOnce({ ok: true });
    const { session } = open(tagsField, ["o1"], commit);

    fireEvent.click(screen.getByRole("button", { name: "后端" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("禁止修改");
    const group = screen.getByRole("group", { name: "标签" });
    expect(within(group).getByRole("button", { name: "后端" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(session.getSnapshot()).toMatchObject({
      phase: "rejected",
      draft: ["o1"],
      error: "禁止修改",
    });

    // 回滚后点「前端」是取消 o1；若未回滚会基于 [o1, o2] 得到 [o2]。
    fireEvent.click(within(group).getByRole("button", { name: "前端" }));
    expect(commit).toHaveBeenLastCalledWith({ recordId: "rec-1", fieldId: "tags", value: [] });
  });

  it("提交在飞时禁用选项，不会重复提交", async () => {
    let resolveCommit: (result: CellCommitResult) => void = () => {};
    const commit = vi.fn<EditSessionOptions["commit"]>(
      () =>
        new Promise<CellCommitResult>((resolve) => {
          resolveCommit = resolve;
        }),
    );
    open(tagsField, ["o1"], commit);
    const group = screen.getByRole("group", { name: "标签" });
    fireEvent.click(within(group).getByRole("button", { name: "后端" }));
    expect(within(group).getByRole("button", { name: "后端" })).toBeDisabled();
    expect(within(group).getByRole("button", { name: "前端" })).toBeDisabled();
    fireEvent.click(within(group).getByRole("button", { name: "前端" }));
    expect(commit).toHaveBeenCalledTimes(1);
    resolveCommit({ ok: true });
    await waitFor(() => expect(within(group).getByRole("button", { name: "后端" })).toBeEnabled());
  });

  it("服务端判定字段只读后改为只读说明，不再保留可提交选项", async () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({
      ok: false,
      reason: "server-assigned fields are read-only",
      readOnlyFields: ["status"],
    }));
    const { session } = open(statusField, "o1", commit);
    fireEvent.click(screen.getByRole("button", { name: "进行中" }));

    expect(await screen.findByText("服务端维护的字段不能改：只读")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "进行中" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(session.getSnapshot()).toMatchObject({ phase: "readonly" });
  });

  it("Esc 取消下拉：不提交，请求关闭并回到原格", async () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: true }));
    const { session, effects } = open(statusField, "o1", commit);

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(session.getSnapshot()).toEqual({ phase: "idle" }));
    expect(commit).not.toHaveBeenCalled();
    expect(effects).toEqual([
      { kind: "focus", target: { recordId: "rec-1", fieldId: "status" }, mode: "grid" },
    ]);
  });

  it("已读字段直接显示只读原因，没有可提交控件", () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: true }));
    open({ ...tagsField, readOnlyReason: "字段只读：无写权限" }, ["o1"], commit);

    expect(screen.getByText("字段只读：无写权限")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "后端" })).toBeNull();
    expect(screen.queryByRole("button", { name: "清除" })).toBeNull();
    expect(commit).not.toHaveBeenCalled();
  });
});
