import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CreateViewDialog, type CreateViewDialogProps } from "@/features/records/CreateViewDialog";
import { creatableViewTypes, viewTypes } from "@/features/records/viewTypes";
import { ApiError } from "@/lib/api";
import type { Field } from "@/lib/contract";

/** 表级字段列表：分组要单选，日历与甘特要日期，文本与多选不能当这两类配置。 */
const FIELDS: Field[] = [
  { id: "f-name", name: "名称", type: "text" },
  { id: "f-status", name: "状态", type: "single_select" },
  { id: "f-tags", name: "标签", type: "multi_select" },
  { id: "f-due", name: "截止", type: "date" },
  { id: "f-start", name: "开始", type: "date" },
  { id: "f-end", name: "结束", type: "date" },
];

function renderDialog(overrides: Partial<CreateViewDialogProps> = {}) {
  const onSubmit = vi.fn<CreateViewDialogProps["onSubmit"]>(
    overrides.onSubmit ?? (async () => null),
  );
  const onClose = vi.fn<() => void>(overrides.onClose ?? (() => {}));
  render(
    <CreateViewDialog
      types={viewTypes}
      defaultName="视图"
      fields={FIELDS}
      {...overrides}
      onClose={onClose}
      onSubmit={onSubmit}
    />,
  );
  return { onSubmit, onClose };
}

function typeSelect(): HTMLElement {
  return screen.getByRole("combobox", { name: "类型" });
}

function chooseType(type: string) {
  fireEvent.change(typeSelect(), { target: { value: type } });
}

function selectField(label: string, value: string) {
  fireEvent.change(screen.getByRole("combobox", { name: label }), { target: { value } });
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "创建" }));
}

describe("创建视图的类型与配置", () => {
  it("类型下拉只列传进来的类型；表格默认没有额外配置", () => {
    renderDialog({ types: creatableViewTypes() });

    expect(
      within(typeSelect())
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["表格", "看板", "日历", "甘特"]);
    expect(screen.queryByRole("combobox", { name: "分组字段" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "日期字段" })).toBeNull();
  });

  it("看板：分组字段列单选与多选字段，选好后才允许创建，请求体带 group", async () => {
    const { onSubmit, onClose } = renderDialog();

    chooseType("kanban");
    const group = screen.getByRole("combobox", { name: "分组字段" });
    expect(
      within(group)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["未选择", "状态", "标签"]);
    expect(screen.getByRole("button", { name: "创建" })).toBeDisabled();

    fireEvent.change(screen.getByRole("textbox", { name: "名称" }), { target: { value: "看板" } });
    selectField("分组字段", "f-status");
    submit();

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        name: "看板",
        type: "kanban",
        config: { group: ["f-status"] },
      });
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("看板：多选字段也能当分组，请求体仍是单元素数组", async () => {
    const { onSubmit } = renderDialog();

    chooseType("kanban");
    fireEvent.change(screen.getByRole("textbox", { name: "名称" }), {
      target: { value: "标签看板" },
    });
    selectField("分组字段", "f-tags");
    submit();

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        name: "标签看板",
        type: "kanban",
        config: { group: ["f-tags"] },
      });
    });
  });

  it("日历：日期字段只列日期类型，请求体带 date_field", async () => {
    const { onSubmit } = renderDialog();

    chooseType("calendar");
    const date = screen.getByRole("combobox", { name: "日期字段" });
    expect(
      within(date)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["未选择", "截止", "开始", "结束"]);

    fireEvent.change(screen.getByRole("textbox", { name: "名称" }), { target: { value: "日历" } });
    selectField("日期字段", "f-due");
    submit();

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        name: "日历",
        type: "calendar",
        config: { date_field: "f-due" },
      });
    });
  });

  it("甘特：起止是两个不同的日期字段，结束字段的候选不含已选的开始字段", async () => {
    const { onSubmit } = renderDialog();

    chooseType("gantt");
    const start = screen.getByRole("combobox", { name: "开始日期" });
    expect(
      within(start)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["未选择", "截止", "开始", "结束"]);

    selectField("开始日期", "f-start");
    const end = screen.getByRole("combobox", { name: "结束日期" });
    expect(
      within(end)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["未选择", "截止", "结束"]);

    fireEvent.change(screen.getByRole("textbox", { name: "名称" }), { target: { value: "甘特" } });
    selectField("结束日期", "f-end");
    submit();

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        name: "甘特",
        type: "gantt",
        config: { start_field: "f-start", end_field: "f-end" },
      });
    });
  });
});

describe("创建失败的处理", () => {
  it("422 的 config.group 落到分组字段下面，弹层留在原地且不另弹通用原因", async () => {
    const failure = new ApiError(422, "validation.invalid", "参数校验失败", "req-1", {
      fields: [{ field: "config.group", reason: "分组字段必须是单选" }],
    });
    const { onSubmit } = renderDialog({ onSubmit: async () => failure });

    chooseType("kanban");
    fireEvent.change(screen.getByRole("textbox", { name: "名称" }), { target: { value: "看板" } });
    selectField("分组字段", "f-status");
    submit();

    await waitFor(() => {
      expect(screen.getByText("分组字段必须是单选")).toBeInTheDocument();
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText("参数校验失败")).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("认不出字段的失败（如名称冲突）显示整条原因，弹层不关闭", async () => {
    const failure = new ApiError(409, "view.name_conflict", "视图名称已存在");
    const { onSubmit } = renderDialog({ onSubmit: async () => failure });

    fireEvent.change(screen.getByRole("textbox", { name: "名称" }), { target: { value: "表格" } });
    submit();

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("视图名称已存在");
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("取消关闭弹层，不发请求", () => {
    const { onSubmit, onClose } = renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "取消" }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
