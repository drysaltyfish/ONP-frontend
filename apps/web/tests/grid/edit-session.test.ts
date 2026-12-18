import { describe, expect, it, vi } from "vitest";

import {
  createEditSession,
  type EditEffect,
  type EditSeed,
  type EditSessionOptions,
} from "@/grid/editSession";
import type { CellCommitResult, CellViewField, CellViewRecord } from "@/grid/types";

const titleField: CellViewField = { id: "title", name: "标题", type: "text", options: [] };
const doneField: CellViewField = { id: "done", name: "完成", type: "checkbox", options: [] };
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
const noteField: CellViewField = {
  id: "note",
  name: "备注",
  type: "text",
  options: [],
  readOnlyReason: "字段只读：无写权限",
};

function makeRecords(): CellViewRecord[] {
  return [
    { id: "r1", values: { title: "第一条", done: false, status: "o1", tags: ["o1"], note: "" } },
    { id: "r2", values: { title: "第二条", done: false, status: "o1", tags: [], note: "" } },
    { id: "r3", values: { title: "第三条", done: false, status: "o1", tags: [], note: "" } },
  ];
}

function setup(overrides: Partial<EditSessionOptions> = {}) {
  const records = makeRecords();
  const commit = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: true }));
  const nextRow = vi.fn<NonNullable<EditSessionOptions["nextRow"]>>((current) => {
    const index = records.findIndex((record) => record.id === current.record.id);
    const next = records[index + 1];
    if (next === undefined) return null;
    const field = [titleField, doneField, statusField, tagsField, noteField].find(
      (candidate) => candidate.id === current.field.id,
    );
    return field === undefined ? null : { record: next, field };
  });
  const session = createEditSession({ commit, nextRow, ...overrides });
  const effects: EditEffect[] = [];
  session.onEffect((effect) => effects.push(effect));
  const seedOf = (recordId: string, field: CellViewField): EditSeed => {
    const record = records.find((candidate) => candidate.id === recordId);
    if (record === undefined) throw new Error("missing fixture record");
    return { record, field };
  };
  const open = (recordId: string, field: CellViewField, surface: "inline" | "menu" | "sheet") =>
    session.dispatch({ type: "open", seed: seedOf(recordId, field), surface });
  return { session, commit, nextRow, effects, records, seedOf, open };
}

describe("编辑会话：行内草稿", () => {
  it("open 以注册表草稿投影开始编辑，输入改草稿并清除旧原因", () => {
    const { session, open } = setup();
    open("r1", titleField, "inline");
    expect(session.getSnapshot()).toMatchObject({
      phase: "editing",
      surface: "inline",
      target: { recordId: "r1", fieldId: "title" },
      draft: "第一条",
      error: null,
    });

    session.dispatch({ type: "input", raw: "改过的标题" });
    expect(session.getSnapshot()).toMatchObject({ draft: "改过的标题", phase: "editing" });
  });

  it("Enter 归一化后提交；成功进入下一行同列编辑并发出聚焦编辑器效果", () => {
    const { session, commit, nextRow, effects, open } = setup();
    open("r1", titleField, "inline");
    session.dispatch({ type: "input", raw: "改过的标题" });
    session.dispatch({ type: "submit", trigger: "enter" });

    expect(commit).toHaveBeenCalledWith({ recordId: "r1", fieldId: "title", value: "改过的标题" });
    expect(nextRow).toHaveBeenCalledWith(
      expect.objectContaining({ record: expect.objectContaining({ id: "r1" }) }),
    );
    expect(session.getSnapshot()).toMatchObject({
      phase: "editing",
      target: { recordId: "r2", fieldId: "title" },
      draft: "第二条",
      error: null,
    });
    expect(effects).toEqual([
      { kind: "accepted", target: { recordId: "r1", fieldId: "title" } },
      { kind: "focus", target: { recordId: "r2", fieldId: "title" }, mode: "editor" },
    ]);
  });

  it("已在最后一行时 Enter 成功后退出编辑并回到原格", () => {
    const { session, effects, open } = setup();
    open("r3", titleField, "inline");
    session.dispatch({ type: "input", raw: "改过的第三条" });
    session.dispatch({ type: "submit", trigger: "enter" });

    expect(session.getSnapshot()).toEqual({ phase: "idle" });
    expect(effects).toEqual([
      { kind: "accepted", target: { recordId: "r3", fieldId: "title" } },
      { kind: "focus", target: { recordId: "r3", fieldId: "title" }, mode: "grid" },
    ]);
  });

  it("下一行不可写时不跳过、不进入编辑，退出并停在原格", () => {
    const { session, effects, open } = setup({
      nextRow: (current) =>
        current.record.id === "r1"
          ? {
              record: { id: "r2", values: { title: "第二条" }, canWrite: false },
              field: titleField,
            }
          : null,
    });
    open("r1", titleField, "inline");
    session.dispatch({ type: "input", raw: "改过的标题" });
    session.dispatch({ type: "submit", trigger: "enter" });

    expect(session.getSnapshot()).toEqual({ phase: "idle" });
    expect(effects).toEqual([
      { kind: "accepted", target: { recordId: "r1", fieldId: "title" } },
      { kind: "focus", target: { recordId: "r1", fieldId: "title" }, mode: "grid" },
    ]);
  });

  it("失焦提交成功只结束会话，不抢回已离开的焦点", () => {
    const { session, commit, effects, open } = setup();
    open("r1", titleField, "inline");
    session.dispatch({ type: "input", raw: "改过的标题" });
    session.dispatch({ type: "submit", trigger: "blur" });

    expect(commit).toHaveBeenCalledTimes(1);
    expect(session.getSnapshot()).toEqual({ phase: "idle" });
    expect(effects).toEqual([{ kind: "accepted", target: { recordId: "r1", fieldId: "title" } }]);
  });

  it("输入法组合中的 Enter 不提交、不取消", () => {
    const { session, commit, open } = setup();
    open("r1", titleField, "inline");
    session.dispatch({ type: "input", raw: "zhong" });
    session.dispatch({ type: "submit", trigger: "enter", composing: true });

    expect(commit).not.toHaveBeenCalled();
    expect(session.getSnapshot()).toMatchObject({ phase: "editing", draft: "zhong" });
  });

  it("失焦时仍在提交中的重复提交不再发请求", () => {
    let resolveCommit: (result: CellCommitResult) => void = () => {};
    const commit = vi.fn<EditSessionOptions["commit"]>(
      () =>
        new Promise<CellCommitResult>((resolve) => {
          resolveCommit = resolve;
        }),
    );
    const { session, open } = setup({ commit });
    open("r1", titleField, "inline");
    session.dispatch({ type: "input", raw: "改过的标题" });
    session.dispatch({ type: "submit", trigger: "enter" });
    expect(session.getSnapshot().phase).toBe("submitting");

    session.dispatch({ type: "submit", trigger: "blur" });
    expect(commit).toHaveBeenCalledTimes(1);
    resolveCommit({ ok: true });
  });

  it("被拒后保留草稿与原因，可原样重试；字段错误优先于整条原因", () => {
    const commit = vi
      .fn<EditSessionOptions["commit"]>()
      .mockReturnValueOnce({
        ok: false,
        reason: "请求校验失败",
        fieldErrors: [{ fieldId: "title", message: "标题已存在" }],
      })
      .mockReturnValueOnce({ ok: true });
    const { session, effects, open } = setup({ commit });
    open("r1", titleField, "inline");
    session.dispatch({ type: "input", raw: "重复标题" });
    session.dispatch({ type: "submit", trigger: "enter" });

    expect(session.getSnapshot()).toMatchObject({
      phase: "rejected",
      draft: "重复标题",
      error: "标题已存在",
    });
    expect(effects).toEqual([
      { kind: "field-errors", errors: [{ fieldId: "title", message: "标题已存在" }] },
    ]);

    session.dispatch({ type: "input", raw: "重复标题" });
    session.dispatch({ type: "submit", trigger: "enter" });
    expect(commit).toHaveBeenLastCalledWith({
      recordId: "r1",
      fieldId: "title",
      value: "重复标题",
    });
    expect(session.getSnapshot()).toMatchObject({
      phase: "editing",
      target: { recordId: "r2", fieldId: "title" },
    });
  });

  it("本地归一化拒绝停在编辑态并保留草稿", () => {
    const { session, commit, open } = setup();
    open("r1", statusField, "sheet");
    session.dispatch({ type: "input", raw: "不存在的选项" });
    session.dispatch({ type: "submit", trigger: "save" });

    expect(commit).not.toHaveBeenCalled();
    expect(session.getSnapshot()).toMatchObject({
      phase: "rejected",
      draft: "不存在的选项",
      error: "「不存在的选项」不是「状态」的选项",
    });
  });

  it("取消丢弃草稿、结束会话并把焦点还给原格", () => {
    const { session, effects, open } = setup();
    open("r1", titleField, "inline");
    session.dispatch({ type: "input", raw: "不要了" });
    session.dispatch({ type: "cancel" });

    expect(session.getSnapshot()).toEqual({ phase: "idle" });
    expect(effects).toEqual([
      { kind: "focus", target: { recordId: "r1", fieldId: "title" }, mode: "grid" },
    ]);
  });

  it("提交 Promise 在取消之后才落地时被丢弃", async () => {
    let resolveCommit: (result: CellCommitResult) => void = () => {};
    const commit = vi.fn<EditSessionOptions["commit"]>(
      () =>
        new Promise<CellCommitResult>((resolve) => {
          resolveCommit = resolve;
        }),
    );
    const { session, effects, open } = setup({ commit });
    open("r1", titleField, "inline");
    session.dispatch({ type: "submit", trigger: "enter" });
    session.dispatch({ type: "cancel" });
    effects.length = 0;

    resolveCommit({ ok: true });
    await Promise.resolve();
    expect(session.getSnapshot()).toEqual({ phase: "idle" });
    expect(effects).toEqual([]);
  });
});

describe("编辑会话：即时控件", () => {
  it("行内复选框切换即提交，成功后退出编辑并回到原格", () => {
    const { session, commit, effects, open } = setup();
    open("r1", doneField, "inline");
    session.dispatch({ type: "input", raw: "true" });

    expect(commit).toHaveBeenCalledWith({ recordId: "r1", fieldId: "done", value: true });
    expect(session.getSnapshot()).toEqual({ phase: "idle" });
    expect(effects).toEqual([
      { kind: "accepted", target: { recordId: "r1", fieldId: "done" } },
      { kind: "focus", target: { recordId: "r1", fieldId: "done" }, mode: "grid" },
    ]);
  });

  it("单选下拉点击即提交，成功后关闭并回到原格", () => {
    const { session, commit, effects, open } = setup();
    open("r1", statusField, "menu");
    session.dispatch({ type: "input", raw: "o2" });

    expect(commit).toHaveBeenCalledWith({ recordId: "r1", fieldId: "status", value: "o2" });
    expect(session.getSnapshot()).toEqual({ phase: "idle" });
    expect(effects).toEqual([
      { kind: "accepted", target: { recordId: "r1", fieldId: "status" } },
      { kind: "focus", target: { recordId: "r1", fieldId: "status" }, mode: "grid" },
    ]);
  });

  it("多选逐项提交成功后留在菜单，草稿是服务端确认的数组", () => {
    const { session, commit, effects, open } = setup();
    open("r1", tagsField, "menu");
    session.dispatch({ type: "input", raw: ["o1", "o2"] });

    expect(commit).toHaveBeenCalledWith({
      recordId: "r1",
      fieldId: "tags",
      value: ["o1", "o2"],
    });
    expect(session.getSnapshot()).toMatchObject({
      phase: "editing",
      surface: "menu",
      draft: ["o1", "o2"],
      error: null,
    });
    expect(effects).toEqual([{ kind: "accepted", target: { recordId: "r1", fieldId: "tags" } }]);
  });

  it("即时控件失败回滚到已确认值并保留错误；下一次提交不携带未保存值", () => {
    const commit = vi
      .fn<EditSessionOptions["commit"]>()
      .mockReturnValueOnce({ ok: false, reason: "禁止写入" })
      .mockReturnValueOnce({ ok: true });
    const { session, open } = setup({ commit });
    open("r1", tagsField, "menu");
    session.dispatch({ type: "input", raw: ["o1", "o2"] });

    expect(session.getSnapshot()).toMatchObject({
      phase: "rejected",
      draft: ["o1"],
      error: "禁止写入",
    });

    // 下一次点击基于回滚后的 [o1] 加 o2，而不是把失败那次带进去。
    session.dispatch({ type: "input", raw: ["o1", "o2"] });
    expect(commit).toHaveBeenLastCalledWith({
      recordId: "r1",
      fieldId: "tags",
      value: ["o1", "o2"],
    });
  });

  it("即时控件失败后收到外部更新：草稿跟随新确认值，旧错误与拒绝相位清除", () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({ ok: false, reason: "禁止修改" }));
    const { session, open } = setup({ commit });
    open("r1", tagsField, "menu");
    session.dispatch({ type: "input", raw: ["o1", "o2"] });
    expect(session.getSnapshot()).toMatchObject({ phase: "rejected", error: "禁止修改" });

    session.dispatch({
      type: "refresh",
      seed: { record: { id: "r1", values: { tags: ["o1", "o2"] } }, field: tagsField },
    });
    expect(session.getSnapshot()).toMatchObject({
      phase: "editing",
      draft: ["o1", "o2"],
      error: null,
    });
  });

  it("即时控件提交异常时回滚并显示原因", async () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => Promise.reject(new Error("网络中断")));
    const { session, open } = setup({ commit });
    open("r1", statusField, "menu");
    session.dispatch({ type: "input", raw: "o2" });
    await Promise.resolve();

    expect(session.getSnapshot()).toMatchObject({
      phase: "rejected",
      draft: "o1",
      error: "网络中断",
    });
  });

  it("服务端判定字段只读：下拉进入只读终态且不再可提交", () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({
      ok: false,
      reason: "server-assigned fields are read-only",
      readOnlyFields: ["status"],
    }));
    const { session, effects, open } = setup({ commit });
    open("r1", statusField, "menu");
    session.dispatch({ type: "input", raw: "o2" });

    expect(session.getSnapshot()).toMatchObject({
      phase: "readonly",
      draft: "o1",
      error: "服务端维护的字段不能改：只读",
    });
    expect(effects).toContainEqual({
      kind: "readonly",
      fieldIds: ["status"],
      reason: "服务端维护的字段不能改：只读",
    });
    session.dispatch({ type: "input", raw: "o1" });
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("行内复选框被服务端判为只读：退出到网格并发出只读效果", () => {
    const commit = vi.fn<EditSessionOptions["commit"]>(() => ({
      ok: false,
      reason: "server-assigned fields are read-only",
      readOnlyFields: ["done"],
    }));
    const { session, effects, open } = setup({ commit });
    open("r1", doneField, "inline");
    session.dispatch({ type: "input", raw: "true" });

    expect(session.getSnapshot()).toEqual({ phase: "idle" });
    expect(effects).toEqual([
      {
        kind: "readonly",
        fieldIds: ["done"],
        reason: "服务端维护的字段不能改：只读",
      },
      { kind: "focus", target: { recordId: "r1", fieldId: "done" }, mode: "grid" },
    ]);
  });
});

describe("编辑会话：外部更新与目标失效", () => {
  it("提交在飞时外部把字段置为只读：成功也不继续编辑或导航", async () => {
    let resolveCommit: (result: CellCommitResult) => void = () => {};
    const commit = vi.fn<EditSessionOptions["commit"]>(
      () =>
        new Promise<CellCommitResult>((resolve) => {
          resolveCommit = resolve;
        }),
    );
    const { session, effects, open } = setup({ commit });
    open("r1", titleField, "inline");
    session.dispatch({ type: "input", raw: "改过的标题" });
    session.dispatch({ type: "submit", trigger: "enter" });
    session.dispatch({
      type: "refresh",
      seed: {
        record: { id: "r1", values: { title: "改过的标题" }, writableFields: new Set<string>() },
        field: titleField,
      },
    });
    resolveCommit({ ok: true });
    await Promise.resolve();

    expect(session.getSnapshot()).toEqual({ phase: "idle" });
    expect(effects).toEqual([
      { kind: "accepted", target: { recordId: "r1", fieldId: "title" } },
      { kind: "focus", target: { recordId: "r1", fieldId: "title" }, mode: "grid" },
    ]);
  });

  it("弹层提交在飞时目标变为只读：失败也进入只读终态而不是可重试", async () => {
    let resolveCommit: (result: CellCommitResult) => void = () => {};
    const commit = vi.fn<EditSessionOptions["commit"]>(
      () =>
        new Promise<CellCommitResult>((resolve) => {
          resolveCommit = resolve;
        }),
    );
    const { session, open } = setup({ commit });
    open("r1", statusField, "sheet");
    session.dispatch({ type: "input", raw: "o2" });
    session.dispatch({ type: "submit", trigger: "save" });
    session.dispatch({
      type: "refresh",
      seed: {
        record: { id: "r1", values: { status: "o1" }, writableFields: new Set<string>() },
        field: statusField,
      },
    });
    resolveCommit({ ok: false, reason: "写入被拒绝" });
    await Promise.resolve();

    expect(session.getSnapshot()).toMatchObject({
      phase: "readonly",
      error: "当前主体不能更新这个字段",
    });
    session.dispatch({ type: "input", raw: "o1" });
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("草稿型编辑保留用户草稿，外部服务端值只更新基线", () => {
    const { session, open } = setup();
    open("r1", titleField, "inline");
    session.dispatch({ type: "input", raw: "我的草稿" });

    session.dispatch({
      type: "refresh",
      seed: { record: { id: "r1", values: { title: "协作者改的值" } }, field: titleField },
    });
    expect(session.getSnapshot()).toMatchObject({ phase: "editing", draft: "我的草稿" });
  });

  it("即时控件收到外部更新后，草稿回到新的已确认值", () => {
    const { session, open } = setup();
    open("r1", tagsField, "menu");
    session.dispatch({
      type: "refresh",
      seed: { record: { id: "r1", values: { tags: ["o1", "o2"] } }, field: tagsField },
    });
    expect(session.getSnapshot()).toMatchObject({ phase: "editing", draft: ["o1", "o2"] });
  });

  it("外部更新显示字段不可写：行内退出到原格，浮层进入只读说明", () => {
    const readOnlyRecord: CellViewRecord = {
      id: "r1",
      values: { title: "第一条", status: "o1" },
      writableFields: new Set<string>(),
    };
    const inline = setup();
    inline.open("r1", titleField, "inline");
    inline.session.dispatch({
      type: "refresh",
      seed: { record: readOnlyRecord, field: titleField },
    });
    expect(inline.session.getSnapshot()).toEqual({ phase: "idle" });
    expect(inline.effects).toEqual([
      { kind: "focus", target: { recordId: "r1", fieldId: "title" }, mode: "grid" },
    ]);

    const menu = setup();
    menu.open("r1", statusField, "menu");
    menu.session.dispatch({
      type: "refresh",
      seed: { record: readOnlyRecord, field: statusField },
    });
    expect(menu.session.getSnapshot()).toMatchObject({
      phase: "readonly",
      error: "当前主体不能更新这个字段",
    });
  });

  it("目标消失时结束会话并回到网格；之后同 id 回来也不复活", () => {
    const { session, effects, open } = setup();
    open("r1", statusField, "menu");
    session.dispatch({ type: "refresh", seed: null });

    expect(session.getSnapshot()).toEqual({ phase: "idle" });
    expect(effects).toEqual([{ kind: "focus", target: "grid", mode: "grid" }]);
    session.dispatch({ type: "refresh", seed: null });
    expect(effects).toHaveLength(1);
  });

  it("只读字段打开浮层时直接给只读说明；行内不进入编辑", () => {
    const sheet = setup();
    sheet.open("r1", noteField, "sheet");
    expect(sheet.session.getSnapshot()).toMatchObject({
      phase: "readonly",
      error: "字段只读：无写权限",
    });

    const inline = setup();
    inline.open("r1", noteField, "inline");
    expect(inline.session.getSnapshot()).toEqual({ phase: "idle" });
  });
});
