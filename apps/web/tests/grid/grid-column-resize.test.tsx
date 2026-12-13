// 列宽拖拽的组件契约（票 ui-foundation-08）。
// 鼠标拖动是否跟手属于人工验收；这里钉住可访问属性、键盘可达与宽度上报（约定第 6 条）。
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { createMockRecords } from "@/grid/adapters/mock";
import { Grid } from "@/grid/Grid";
import type { CellViewField } from "@/grid/types";

const noop = () => {};

function fieldsWith(titleWidth: number): CellViewField[] {
  return [
    { id: "title", name: "标题", type: "text", options: [], width: titleWidth },
    { id: "status", name: "状态", type: "single_select", options: [], width: 140 },
  ];
}

/** 受控夹具：宽度状态在调用方手里，网格只发变更事件。 */
function ControlledWidthGrid({
  titleWidth = 200,
  onResize,
}: {
  titleWidth?: number;
  onResize?: (fieldId: string, width: number) => void;
}) {
  const [fields, setFields] = useState(() => fieldsWith(titleWidth));
  return (
    <Grid
      fields={fields}
      records={createMockRecords(3)}
      onCellCommit={noop}
      onColumnResize={(fieldId, width) => {
        onResize?.(fieldId, width);
        setFields((previous) =>
          previous.map((field) => (field.id === fieldId ? { ...field, width } : field)),
        );
      }}
    />
  );
}

function handlesOf(): HTMLElement[] {
  return screen.getAllByRole("separator");
}

describe("列宽拖拽", () => {
  it("每个列头右缘都有一个竖向分隔手柄，带当前值与上下限", () => {
    render(<ControlledWidthGrid />);
    const handles = handlesOf();
    expect(handles).toHaveLength(2);
    for (const handle of handles) {
      expect(handle).toHaveAttribute("aria-orientation", "vertical");
      expect(handle).toHaveAttribute("aria-valuemin", "40");
      expect(handle).toHaveAttribute("aria-valuemax", "1000");
    }
    expect(handles[0]).toHaveAttribute("aria-valuenow", "200");
    expect(handles[1]).toHaveAttribute("aria-valuenow", "140");
    expect(handles[0]).toHaveAccessibleName("调整标题列宽");
  });

  it("手柄可聚焦，右方向键加宽并上报，列宽随之变化", () => {
    const onResize = vi.fn<(fieldId: string, width: number) => void>();
    render(<ControlledWidthGrid onResize={onResize} />);
    const handle = handlesOf()[0]!;
    handle.focus();
    expect(handle).toHaveFocus();

    fireEvent.keyDown(handle, { key: "ArrowRight" });

    expect(onResize).toHaveBeenCalledWith("title", 216);
    expect(handle).toHaveAttribute("aria-valuenow", "216");
    expect(screen.getAllByRole("columnheader")[0]).toHaveStyle({ width: "216px" });
    // 手柄占着方向键：网格的单元格移动不该跟着动
    expect(screen.getAllByRole("gridcell")[0]).toHaveAttribute("aria-selected", "true");
  });

  it("左方向键收窄，且不会窄过下限", () => {
    render(<ControlledWidthGrid titleWidth={100} />);
    const handle = handlesOf()[0]!;
    handle.focus();
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(handle).toHaveAttribute("aria-valuenow", "84");

    for (let press = 0; press < 5; press += 1) fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(handle).toHaveAttribute("aria-valuenow", "40");
  });

  it("到上限后不再增加", () => {
    render(<ControlledWidthGrid titleWidth={990} />);
    const handle = handlesOf()[0]!;
    handle.focus();
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "1000");
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "1000");
    expect(screen.getAllByRole("columnheader")[0]).toHaveStyle({ width: "1000px" });
  });

  // 服务端 config.width 的合法范围是 40–1000：旧刻度把 900 夹成 480，第一次拖动又写回 480，
  // 于是「刷新后变窄、再拖也回不去」。宽度必须以服务端值为准，拖拽只在同一刻度上加减。
  it("服务端给的 900 原样渲染，第一次拖动不会缩回旧上限", () => {
    const onResize = vi.fn<(fieldId: string, width: number) => void>();
    render(<ControlledWidthGrid titleWidth={900} onResize={onResize} />);
    const handle = handlesOf()[0]!;
    expect(handle).toHaveAttribute("aria-valuenow", "900");
    expect(screen.getAllByRole("columnheader")[0]).toHaveStyle({ width: "900px" });

    handle.focus();
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 900 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 910 });

    expect(onResize).toHaveBeenLastCalledWith("title", 910);
    expect(handle).toHaveAttribute("aria-valuenow", "910");
  });

  it("手柄上的 Enter 不会顺手打开单元格编辑", () => {
    render(<ControlledWidthGrid />);
    const handle = handlesOf()[0]!;
    handle.focus();
    fireEvent.keyDown(handle, { key: "Enter" });
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("调用方不写回时以传入的 fields[].width 为准，本地覆盖不遮蔽受控值", () => {
    const onResize = vi.fn<(fieldId: string, width: number) => void>();
    render(
      <Grid
        fields={fieldsWith(200)}
        records={createMockRecords(3)}
        onCellCommit={noop}
        onColumnResize={onResize}
      />,
    );
    const handle = handlesOf()[0]!;
    handle.focus();
    fireEvent.keyDown(handle, { key: "ArrowRight" });

    expect(onResize).toHaveBeenCalledWith("title", 216);
    // 调用方没回写：受控值仍是 200，网格不能先自己改。
    expect(handle).toHaveAttribute("aria-valuenow", "200");
    expect(screen.getAllByRole("columnheader")[0]).toHaveStyle({ width: "200px" });
  });

  it("没有宽度也没接线的页面仍可拖动（本地覆盖兜底）", () => {
    const fields: CellViewField[] = [{ id: "title", name: "标题", type: "text", options: [] }];
    render(<Grid fields={fields} records={createMockRecords(1)} onCellCommit={noop} />);
    const handle = handlesOf()[0]!;
    handle.focus();
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "216");
  });

  it("pointercancel 之后拖动停止：指针再移动也不改宽度", () => {
    const onResize = vi.fn<(fieldId: string, width: number) => void>();
    render(<ControlledWidthGrid onResize={onResize} />);
    const handle = handlesOf()[0]!;

    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 200 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 240 });
    expect(onResize).toHaveBeenLastCalledWith("title", 240);

    // 系统手势打断（触屏滚动、指针被浏览器收回）：这次拖拽到此为止。
    fireEvent.pointerCancel(handle, { pointerId: 1 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 320 });

    expect(onResize).toHaveBeenCalledTimes(1);
  });

  it("拖拽结束后手柄仍然可聚焦，键盘可以接着调宽", () => {
    render(<ControlledWidthGrid />);
    const handle = handlesOf()[0]!;

    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 200 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 240 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 240 });

    expect(handle).toHaveFocus();
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "256");
  });

  it("拖拽中卸载后不再响应指针移动（监听不留在 window 上）", () => {
    const onResize = vi.fn<(fieldId: string, width: number) => void>();
    const { unmount } = render(<ControlledWidthGrid onResize={onResize} />);
    const handle = handlesOf()[0]!;

    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 200 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 220 });
    expect(onResize).toHaveBeenCalledTimes(1);

    unmount();
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 400 });

    expect(onResize).toHaveBeenCalledTimes(1);
  });

  it("双击复位默认宽度", () => {
    render(<ControlledWidthGrid />);
    const handle = handlesOf()[0]!;
    handle.focus();
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "216");

    fireEvent.doubleClick(handle);
    expect(handle).toHaveAttribute("aria-valuenow", "200");
    expect(screen.getAllByRole("columnheader")[0]).toHaveStyle({ width: "200px" });
  });
});
