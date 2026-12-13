import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { FieldDialog } from "@/features/workspace/FieldDialog";
import type { FieldDraft, FieldErrorCopy } from "@/features/workspace/fieldRules";
import type { Field } from "@/lib/contract";

function field(overrides: Partial<Field> & { id: string }): Field {
  return { name: overrides.id, type: "text", is_primary: false, ...overrides };
}

function renderDialog(props: Partial<Parameters<typeof FieldDialog>[0]> = {}) {
  const onSubmit = vi.fn<(draft: FieldDraft) => Promise<null>>(async () => null);
  render(<FieldDialog open onOpenChange={() => {}} field={null} onSubmit={onSubmit} {...props} />);
  return { onSubmit };
}

function chooseType(label: string) {
  fireEvent.change(screen.getByLabelText("类型"), { target: { value: label } });
}

describe("字段表单", () => {
  it("新建单选字段：可增删选项，提交的草稿带选项", async () => {
    const { onSubmit } = renderDialog();
    fireEvent.change(screen.getByLabelText("名称"), { target: { value: "状态" } });
    chooseType("single_select");

    fireEvent.click(screen.getByRole("button", { name: "添加选项" }));
    fireEvent.change(
      within(screen.getByRole("group", { name: "选项 1" })).getByLabelText("选项名"),
      {
        target: { value: "待开始" },
      },
    );
    fireEvent.click(screen.getByRole("button", { name: "添加选项" }));
    fireEvent.change(
      within(screen.getByRole("group", { name: "选项 2" })).getByLabelText("选项名"),
      {
        target: { value: "已完成" },
      },
    );

    // 第三个选项加上再删掉：增删都要真的改到草稿。
    fireEvent.click(screen.getByRole("button", { name: "添加选项" }));
    fireEvent.click(screen.getByRole("button", { name: "删除选项 3" }));

    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
      name: "状态",
      type: "single_select",
      options: [
        { id: null, name: "待开始" },
        { id: null, name: "已完成" },
      ],
    });
  });

  it("单选没有选项时本地拦下，不提交", async () => {
    const { onSubmit } = renderDialog();
    fireEvent.change(screen.getByLabelText("名称"), { target: { value: "状态" } });
    chooseType("multi_select");
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("单选、多选字段至少需要一个选项");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("编辑时类型下拉只列可转换目标，主字段只列主字段可用类型", () => {
    renderDialog({ field: field({ id: "f-1", name: "状态", type: "single_select" }) });
    const options = within(screen.getByLabelText("类型"))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(options).toEqual(["单选", "文本"]);
  });

  it("主字段的类型只能停在主字段允许的范围内", () => {
    renderDialog({ field: field({ id: "f-0", name: "名称", type: "text", is_primary: true }) });
    const values = within(screen.getByLabelText("类型"))
      .getAllByRole("option")
      .map((option) => (option as HTMLOptionElement).value);
    // 主字段不能转到单选 / 多选（后端只允许 text / number / date / phone / url）。
    expect(values).toEqual(["text", "number", "date", "phone", "url"]);
  });

  it("数字字段带精度，编辑时精度只能提高", async () => {
    const onSubmit = vi.fn<(draft: FieldDraft) => Promise<null>>(async () => null);
    renderDialog({
      field: field({ id: "f-2", name: "金额", type: "number", property: { precision: 2 } }),
      onSubmit,
    });

    expect(screen.getByLabelText("精度")).toHaveValue("2");
    const lower = within(screen.getByLabelText("精度"))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(lower).toEqual(["2", "3", "4", "5", "6"]);

    fireEvent.change(screen.getByLabelText("精度"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ precision: 3 });
  });

  it("日期时间字段不能改回仅日期", () => {
    renderDialog({
      field: field({ id: "f-3", name: "开始", type: "date", property: { format: "datetime" } }),
    });
    const formats = within(screen.getByLabelText("日期格式"))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(formats).toEqual(["日期时间"]);
  });

  it("提交失败时留在弹层里显示原因", async () => {
    const onSubmit = vi.fn<(draft: FieldDraft) => Promise<FieldErrorCopy | null>>(async () => ({
      title: "字段类型变更失败",
      detail: "以下 1 条记录的值无法转换：rec-1",
    }));
    renderDialog({ field: field({ id: "f-4", name: "备注" }), onSubmit });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("rec-1");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
