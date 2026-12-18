import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Grid } from "@/grid/Grid";
import type { CellCommitIntent } from "@/grid/types";
import type { CellCommitResult, CellViewField, CellViewRecord } from "@/grid/types";

const noop = () => {};

/**
 * 票 m2-frontend-03：行内编辑按字段注册表分派控件与归一化，网格内核不 switch 字段类型。
 * 断言在网格接缝上：双击进入编辑、控件形态、提交意图（已归一化的原始值）。
 */

function renderGrid(
  fields: CellViewField[],
  records: CellViewRecord[],
  onCellCommit: (intent: CellCommitIntent) => void,
) {
  return render(<Grid fields={fields} records={records} onCellCommit={onCellCommit} />);
}

/** 行内编辑器打开后，取它所在的那一格（断言拒绝原因等挂在格子上的可读描述）。 */
function cellOf(element: HTMLElement) {
  return element.closest("[data-row][data-col]");
}

describe("行内编辑器按注册表分派", () => {
  it("数字格用数字控件，提交去尾零后的字符串", () => {
    const fields: CellViewField[] = [{ id: "amount", name: "金额", type: "number", options: [] }];
    const records: CellViewRecord[] = [{ id: "r1", values: { amount: "12.50" } }];
    const onCellCommit = vi.fn<(intent: CellCommitIntent) => void>();
    renderGrid(fields, records, onCellCommit);

    fireEvent.doubleClick(screen.getByText("12.50"));
    const input = screen.getByRole("spinbutton", { name: "金额 编辑" });
    expect(input).toHaveValue(12.5);
    fireEvent.change(input, { target: { value: "12.50" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onCellCommit).toHaveBeenCalledWith({ recordId: "r1", fieldId: "amount", value: "12.5" });
  });

  it("数字格声明了精度就按精度舍入", () => {
    const fields: CellViewField[] = [
      { id: "price", name: "单价", type: "number", options: [], property: { precision: 2 } },
    ];
    const records: CellViewRecord[] = [{ id: "r1", values: { price: "9.8" } }];
    const onCellCommit = vi.fn<(intent: CellCommitIntent) => void>();
    renderGrid(fields, records, onCellCommit);

    fireEvent.doubleClick(screen.getByText("9.80"));
    const input = screen.getByRole("spinbutton", { name: "单价 编辑" });
    fireEvent.change(input, { target: { value: "9.876" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onCellCommit).toHaveBeenCalledWith({ recordId: "r1", fieldId: "price", value: "9.88" });
  });

  it("复选框格用复选框控件，切换即提交布尔值", () => {
    const fields: CellViewField[] = [{ id: "done", name: "完成", type: "checkbox", options: [] }];
    const records: CellViewRecord[] = [{ id: "r1", values: { done: false } }];
    const onCellCommit = vi.fn<(intent: CellCommitIntent) => void>();
    renderGrid(fields, records, onCellCommit);

    fireEvent.doubleClick(screen.getByText("否"));
    const checkbox = screen.getByRole("checkbox", { name: "完成 编辑" });
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);

    expect(onCellCommit).toHaveBeenCalledWith({ recordId: "r1", fieldId: "done", value: true });
    expect(screen.queryByRole("checkbox", { name: "完成 编辑" })).toBeNull();
  });

  it("电话格用电话控件，提交修剪首尾空白", () => {
    const fields: CellViewField[] = [{ id: "tel", name: "电话", type: "phone", options: [] }];
    const records: CellViewRecord[] = [{ id: "r1", values: { tel: "13800138000" } }];
    const onCellCommit = vi.fn<(intent: CellCommitIntent) => void>();
    renderGrid(fields, records, onCellCommit);

    fireEvent.doubleClick(screen.getByText("13800138000"));
    const input = screen.getByRole("textbox", { name: "电话 编辑" });
    expect(input).toHaveAttribute("type", "tel");
    fireEvent.change(input, { target: { value: " 13900139000 " } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onCellCommit).toHaveBeenCalledWith({
      recordId: "r1",
      fieldId: "tel",
      value: "13900139000",
    });
  });

  it("单选（浮层入口）在桌面打开调用方的选项弹层，不起行内输入", () => {
    const fields: CellViewField[] = [
      {
        id: "status",
        name: "状态",
        type: "single_select",
        options: [
          { id: "o1", name: "待开始" },
          { id: "o2", name: "进行中" },
        ],
      },
    ];
    const records: CellViewRecord[] = [{ id: "r1", values: { status: "o1" } }];
    const onCellCommit = vi.fn<(intent: CellCommitIntent) => void>();
    const onCellActivate = vi.fn<(cell: { fieldId: string }) => void>();
    render(
      <Grid
        fields={fields}
        records={records}
        onCellCommit={onCellCommit}
        onCellActivate={onCellActivate}
        activateOnClick={false}
      />,
    );

    fireEvent.doubleClick(screen.getByText("待开始"));

    expect(onCellActivate).toHaveBeenCalledWith({
      row: 0,
      col: 0,
      recordId: "r1",
      fieldId: "status",
    });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onCellCommit).not.toHaveBeenCalled();
  });

  it("多选（浮层入口）在桌面同样交给弹层，不把选项清单塞进行内输入", () => {
    const fields: CellViewField[] = [
      {
        id: "tags",
        name: "标签",
        type: "multi_select",
        options: [
          { id: "o1", name: "前端" },
          { id: "o2", name: "后端" },
        ],
      },
    ];
    const records: CellViewRecord[] = [{ id: "r1", values: { tags: ["o1"] } }];
    const onCellCommit = vi.fn<(intent: CellCommitIntent) => void>();
    const onCellActivate = vi.fn<(cell: { fieldId: string }) => void>();
    render(
      <Grid
        fields={fields}
        records={records}
        onCellCommit={onCellCommit}
        onCellActivate={onCellActivate}
        activateOnClick={false}
      />,
    );

    fireEvent.doubleClick(screen.getByText("前端"));

    expect(onCellActivate).toHaveBeenCalledWith({
      row: 0,
      col: 0,
      recordId: "r1",
      fieldId: "tags",
    });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onCellCommit).not.toHaveBeenCalled();
  });

  it("没接弹层出口时，浮层入口的字段不降级成行内文本输入", () => {
    const fields: CellViewField[] = [
      {
        id: "status",
        name: "状态",
        type: "single_select",
        options: [{ id: "o1", name: "待开始" }],
      },
    ];
    const records: CellViewRecord[] = [{ id: "r1", values: { status: "o1" } }];
    const onCellCommit = vi.fn<(intent: CellCommitIntent) => void>();
    renderGrid(fields, records, onCellCommit);

    fireEvent.doubleClick(screen.getByText("待开始"));

    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onCellCommit).not.toHaveBeenCalled();
  });

  it("桌面上点按文本格只选中，行内编辑仍从双击进入", () => {
    const fields: CellViewField[] = [{ id: "title", name: "标题", type: "text", options: [] }];
    const records: CellViewRecord[] = [{ id: "r1", values: { title: "第一条" } }];
    const onCellActivate = vi.fn<(cell: { fieldId: string }) => void>();
    render(
      <Grid
        fields={fields}
        records={records}
        onCellCommit={noop}
        onCellActivate={onCellActivate}
        activateOnClick={false}
      />,
    );

    fireEvent.click(screen.getByText("第一条"));
    expect(onCellActivate).not.toHaveBeenCalled();

    fireEvent.doubleClick(screen.getByText("第一条"));
    expect(screen.getByRole("textbox", { name: "标题 编辑" })).toBeInTheDocument();
  });

  it("服务端 422 的逐字段原因落到那一格，草稿不丢", () => {
    const fields: CellViewField[] = [{ id: "tel", name: "电话", type: "phone", options: [] }];
    const records: CellViewRecord[] = [{ id: "r1", values: { tel: "13800138000" } }];
    const onCellCommit = vi.fn<(intent: CellCommitIntent) => CellCommitResult>(() => ({
      ok: false,
      reason: "请求校验失败",
      fieldErrors: [{ fieldId: "tel", message: "号码格式不正确" }],
    }));
    renderGrid(fields, records, onCellCommit);

    fireEvent.doubleClick(screen.getByText("13800138000"));
    const input = screen.getByRole("textbox", { name: "电话 编辑" });
    fireEvent.change(input, { target: { value: "138-abc" } });
    fireEvent.keyDown(input, { key: "Enter" });

    const retry = screen.getByRole("textbox", { name: "电话 编辑" });
    expect(retry).toHaveValue("138-abc");
    const describedBy = cellOf(retry)?.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(describedBy)).toHaveTextContent("号码格式不正确");
  });

  it("field.readonly 后再次 Enter 或双击不能重新进入编辑", () => {
    const fields: CellViewField[] = [{ id: "title", name: "标题", type: "text", options: [] }];
    const records: CellViewRecord[] = [{ id: "r1", values: { title: "旧标题" } }];
    const onCellCommit = vi.fn<(intent: CellCommitIntent) => CellCommitResult>(() => ({
      ok: false,
      reason: "server-assigned fields are read-only",
      readOnlyFields: ["title"],
    }));
    renderGrid(fields, records, onCellCommit);
    const grid = screen.getByRole("grid");
    fireEvent.keyDown(grid, { key: "Enter" });
    const input = screen.getByRole("textbox", { name: "标题 编辑" });
    fireEvent.change(input, { target: { value: "新标题" } });
    fireEvent.keyDown(input, { key: "Enter" });

    const cell = screen.getByText("旧标题").closest("[data-row][data-col]");
    expect(cell).toHaveAttribute("aria-readonly", "true");
    expect(screen.queryByRole("textbox")).toBeNull();

    fireEvent.keyDown(grid, { key: "Enter" });
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.doubleClick(screen.getByText("旧标题"));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onCellCommit).toHaveBeenCalledTimes(1);
  });

  it("field.readonly 把那一格归入只读原因，不再可编辑", () => {
    const fields: CellViewField[] = [{ id: "done", name: "完成", type: "checkbox", options: [] }];
    const records: CellViewRecord[] = [{ id: "r1", values: { done: false } }];
    const onCellCommit = vi.fn<(intent: CellCommitIntent) => CellCommitResult>(() => ({
      ok: false,
      reason: "server-assigned fields are read-only",
      readOnlyFields: ["done"],
    }));
    renderGrid(fields, records, onCellCommit);

    fireEvent.doubleClick(screen.getByText("否"));
    fireEvent.click(screen.getByRole("checkbox", { name: "完成 编辑" }));

    const cell = screen.getByText("否").closest("[data-row][data-col]");
    expect(cell).toHaveAttribute("aria-readonly", "true");
    const describedBy = cell?.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(describedBy)).toHaveTextContent("服务端维护的字段不能改：只读");
  });
});
