import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CellSheet } from "@/features/records/CellSheet";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/**
 * 票 m2-frontend-03：窄屏弹层复用同一套注册表——选项类字段给清单，其余给对应控件，
 * 提交前统一走 normalize；被服务端拒绝时弹层不关、草稿不丢、原因留在弹层里。
 */

function open(field: CellViewField, value: unknown, onSubmit: (next: unknown) => unknown) {
  const record: CellViewRecord = { id: "rec-1", values: { [field.id]: value } };
  const onClose = vi.fn<() => void>();
  const view = render(
    <CellSheet field={field} record={record} onClose={onClose} onSubmit={onSubmit as never} />,
  );
  return { onClose, view };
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
  it("单选给选项清单，提交的是选项 ID", async () => {
    const onSubmit = vi.fn<(next: unknown) => void>();
    const { onClose } = open(statusField, "o1", onSubmit);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("radio", { name: "待开始" })).toBeChecked();
    fireEvent.click(within(dialog).getByRole("radio", { name: "进行中" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));

    expect(onSubmit).toHaveBeenCalledWith("o2");
    // 关闭发生在提交结果落地之后（异步），等一拍再断言。
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("多选给选项勾选清单，提交去重后的选项 ID 数组", () => {
    const onSubmit = vi.fn<(next: unknown) => void>();
    open(tagsField, ["o1"], onSubmit);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("checkbox", { name: "前端" })).toBeChecked();
    expect(within(dialog).getByRole("checkbox", { name: "后端" })).not.toBeChecked();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "后端" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));

    expect(onSubmit).toHaveBeenCalledWith(["o1", "o2"]);
  });

  it("数字用数字控件，提交去尾零后的字符串", () => {
    const onSubmit = vi.fn<(next: unknown) => void>();
    open({ id: "amount", name: "金额", type: "number", options: [] }, "12.50", onSubmit);

    const input = screen.getByRole("spinbutton", { name: "金额 值" });
    fireEvent.change(input, { target: { value: "12.50" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(onSubmit).toHaveBeenCalledWith("12.5");
  });

  it("复选框切换后提交布尔值", () => {
    const onSubmit = vi.fn<(next: unknown) => void>();
    open({ id: "done", name: "完成", type: "checkbox", options: [] }, false, onSubmit);

    const checkbox = screen.getByRole("checkbox", { name: "完成 值" });
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(onSubmit).toHaveBeenCalledWith(true);
  });

  it("提交被拒时不关弹层、保留草稿并显示原因", async () => {
    const onSubmit = vi.fn<(next: unknown) => Promise<{ ok: false; reason: string }>>(async () => ({
      ok: false,
      reason: "字段校验失败：文本超长",
    }));
    const { onClose } = open(
      { id: "title", name: "标题", type: "text", options: [] },
      "旧标题",
      onSubmit,
    );

    const input = screen.getByRole("textbox", { name: "标题 值" });
    fireEvent.change(input, { target: { value: "改过的标题" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("字段校验失败：文本超长");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "标题 值" })).toHaveValue("改过的标题");
  });

  it("被拒时优先显示这一格的字段原因（422 details.fields[]）", async () => {
    const onSubmit = vi.fn<
      (next: unknown) => Promise<{
        ok: false;
        reason: string;
        fieldErrors: { fieldId: string; message: string }[];
      }>
    >(async () => ({
      ok: false,
      reason: "请求校验失败",
      fieldErrors: [{ fieldId: "tel", message: "号码格式不正确" }],
    }));
    open({ id: "tel", name: "电话", type: "phone", options: [] }, "13800138000", onSubmit);

    const input = screen.getByRole("textbox", { name: "电话 值" });
    fireEvent.change(input, { target: { value: "138-abc" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("号码格式不正确");
    expect(screen.getByRole("textbox", { name: "电话 值" })).toHaveValue("138-abc");
  });
});
