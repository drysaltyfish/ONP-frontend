import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { Grid } from "@/grid/Grid";
import { createMockRecords, MOCK_FIELDS } from "@/grid/adapters/mock";
import type { CellCommitIntent } from "@/grid/types";
import type { CellViewField, CellViewRecord } from "@/grid/types";

const noop = () => {};

function applyIntent(records: CellViewRecord[], intent: CellCommitIntent): CellViewRecord[] {
  return records.map((record) =>
    record.id === intent.recordId
      ? { ...record, values: { ...record.values, [intent.fieldId]: intent.value } }
      : record,
  );
}

/** 受控夹具：提交意图写回 records，等价于 PoC 页的本地 store。 */
function ControlledGrid({
  initialRecords,
  onIntent,
}: {
  initialRecords: CellViewRecord[];
  onIntent?: (intent: CellCommitIntent) => void;
}) {
  const [records, setRecords] = useState(initialRecords);
  return (
    <Grid
      fields={MOCK_FIELDS}
      records={records}
      onCellCommit={(intent) => {
        onIntent?.(intent);
        setRecords((previous) => applyIntent(previous, intent));
      }}
    />
  );
}

describe("Grid", () => {
  it("渲染表头与虚拟化行，而不是全量行", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(50)} onCellCommit={noop} />);
    const grid = screen.getByRole("grid");
    expect(grid).toHaveAttribute("aria-rowcount", "51");
    expect(grid).toHaveAttribute("aria-colcount", "4");
    expect(screen.getAllByRole("columnheader")).toHaveLength(4);
    expect(screen.getByRole("columnheader", { name: "标题" })).toBeTruthy();
    const rows = screen.getAllByRole("row");
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.length).toBeLessThan(51);
  });

  it("字段级只读格带 aria-readonly，可写格不带", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(3)} onCellCommit={noop} />);
    const cells = screen.getAllByRole("gridcell");
    expect(cells[0]).toHaveAttribute("aria-readonly", "false");
    expect(cells[3]).toHaveAttribute("aria-readonly", "true");
  });

  it("已知只读格只用弱化文字，不再整块灰底", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(3)} onCellCommit={noop} />);
    const cells = screen.getAllByRole("gridcell");
    const writable = cells[0]!;
    const readOnly = cells[3]!;

    expect(readOnly.className).toContain("text-muted-foreground");
    expect(readOnly.className).not.toContain("bg-surface-muted");
    expect(writable.className).not.toContain("text-muted-foreground");
    expect(writable.className).toContain("bg-surface");
  });

  it("网格容器的 aria-describedby 由调用方给（工具栏的只读状态）", () => {
    render(
      <Grid
        fields={MOCK_FIELDS}
        records={createMockRecords(1)}
        onCellCommit={noop}
        describedBy="readonly-status"
      />,
    );

    expect(screen.getByRole("grid")).toHaveAttribute("aria-describedby", "readonly-status");
  });

  it("Enter 提交成功后进入下一行同列编辑，调用方回写可见", () => {
    const initial = createMockRecords(3);
    const onIntent = vi.fn<(intent: CellCommitIntent) => void>();
    render(<ControlledGrid initialRecords={initial} onIntent={onIntent} />);
    const grid = screen.getByRole("grid");
    fireEvent.keyDown(grid, { key: "Enter" });
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "改过的标题" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onIntent).toHaveBeenCalledTimes(1);
    expect(onIntent).toHaveBeenCalledWith({
      recordId: "rec-00001",
      fieldId: "title",
      value: "改过的标题",
    });
    expect(screen.getByText("改过的标题")).toBeTruthy();
    // 编辑器落到下一行同列，草稿是下一行自己的值。
    const next = screen.getByRole("textbox");
    expect(next).toHaveValue(String(initial[1]?.values.title));
    expect(next.closest("[data-row][data-col]")).toHaveAttribute("data-row", "1");
    expect(next.closest("[data-row][data-col]")).toHaveAttribute("data-col", "0");
    expect(next).toHaveFocus();
  });

  it("最后一行 Enter 成功后退出编辑，焦点留在原格", () => {
    const onIntent = vi.fn<(intent: CellCommitIntent) => void>();
    render(<ControlledGrid initialRecords={createMockRecords(1)} onIntent={onIntent} />);
    const grid = screen.getByRole("grid");
    fireEvent.keyDown(grid, { key: "Enter" });
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "改过的标题" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onIntent).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("textbox")).toBeNull();
    const cell = screen.getByText("改过的标题").closest("[data-row][data-col]");
    expect(cell).toHaveFocus();
  });

  it("下一行不可写时 Enter 成功后退回原格，不进入只读行编辑", () => {
    const fields: CellViewField[] = [{ id: "title", name: "标题", type: "text", options: [] }];
    const records: CellViewRecord[] = [
      { id: "r1", values: { title: "第一条" } },
      { id: "r2", values: { title: "第二条" }, canWrite: false },
    ];
    render(<Grid fields={fields} records={records} onCellCommit={() => {}} />);
    fireEvent.keyDown(screen.getByRole("grid"), { key: "Enter" });
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "改过的标题" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.queryByRole("textbox")).toBeNull();
    const origin = screen.getByText("第一条").closest("[data-row][data-col]");
    expect(origin).toHaveFocus();
  });

  it("逐字段原因在重试成功后清除，不带进下一行", () => {
    let attempt = 0;
    const fields: CellViewField[] = [{ id: "title", name: "标题", type: "text", options: [] }];
    const records: CellViewRecord[] = [{ id: "r1", values: { title: "第一条" } }];
    render(
      <Grid
        fields={fields}
        records={records}
        onCellCommit={() => {
          attempt += 1;
          return attempt === 1
            ? {
                ok: false,
                reason: "请求校验失败",
                fieldErrors: [{ fieldId: "title", message: "标题已存在" }],
              }
            : { ok: true };
        }}
      />,
    );
    fireEvent.keyDown(screen.getByRole("grid"), { key: "Enter" });
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "重复标题" } });
    fireEvent.keyDown(input, { key: "Enter" });
    const retry = screen.getByRole("textbox");
    const cell = retry.closest("[data-row][data-col]");
    expect(document.getElementById(cell?.getAttribute("aria-describedby") ?? "")).toHaveTextContent(
      "标题已存在",
    );

    fireEvent.keyDown(retry, { key: "Enter" });
    expect(screen.queryByRole("textbox")).toBeNull();
    const describedBy = cell?.getAttribute("aria-describedby");
    expect(
      describedBy === null || describedBy === undefined
        ? ""
        : (document.getElementById(describedBy)?.textContent ?? ""),
    ).not.toContain("标题已存在");
  });

  it("输入法组合中的 Enter 不提交、不退出编辑", () => {
    const onIntent = vi.fn<(intent: CellCommitIntent) => void>();
    render(<ControlledGrid initialRecords={createMockRecords(1)} onIntent={onIntent} />);
    fireEvent.keyDown(screen.getByRole("grid"), { key: "Enter" });
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "zhong" } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(onIntent).not.toHaveBeenCalled();
    expect(input).toHaveValue("zhong");
    expect(screen.getByRole("textbox")).toBe(input);
  });

  it("Esc 取消编辑后焦点回到原格", () => {
    render(<ControlledGrid initialRecords={createMockRecords(1)} />);
    fireEvent.keyDown(screen.getByRole("grid"), { key: "Enter" });
    const input = screen.getByRole("textbox");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("需求评审 1").closest("[data-row][data-col]")).toHaveFocus();
  });

  it("Esc 取消编辑，不写入", () => {
    render(<ControlledGrid initialRecords={createMockRecords(1)} />);
    const grid = screen.getByRole("grid");
    fireEvent.keyDown(grid, { key: "Enter" });
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "不该留下" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByText("不该留下")).toBeNull();
  });

  it("只读格不进入编辑", () => {
    render(<ControlledGrid initialRecords={createMockRecords(1)} />);
    const grid = screen.getByRole("grid");
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "Enter" });
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("可写格双击进入编辑", () => {
    const onIntent = vi.fn<(intent: CellCommitIntent) => void>();
    render(<ControlledGrid initialRecords={createMockRecords(1)} onIntent={onIntent} />);
    const cell = screen.getByText("需求评审 1");
    expect(cell.closest("[data-row][data-col]")).not.toHaveAttribute("aria-readonly", "true");

    fireEvent.doubleClick(cell);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "双击改过的标题" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onIntent).toHaveBeenCalledWith({
      recordId: "rec-00001",
      fieldId: "title",
      value: "双击改过的标题",
    });
    expect(screen.getByText("双击改过的标题")).toBeTruthy();
  });

  it("只读原因进入 aria-describedby 指向的可读文本，不只靠 title", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(3)} onCellCommit={noop} />);
    const cells = screen.getAllByRole("gridcell");
    const noteCell = cells[3];
    expect(noteCell).toHaveAttribute("aria-readonly", "true");
    expect(noteCell).not.toHaveAttribute("title");

    const describedBy = noteCell?.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy ?? "")).toHaveTextContent("字段只读：无写权限");
  });

  it("可写格不指向只读说明", () => {
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(3)} onCellCommit={noop} />);
    const cells = screen.getAllByRole("gridcell");
    expect(cells[0]).not.toHaveAttribute("aria-describedby");
  });

  it("被拒的提交把原因放进该单元格的可读描述", () => {
    const reject = () => ({ ok: false, reason: "行写谓词不匹配：仅创建人可写" }) as const;
    render(<Grid fields={MOCK_FIELDS} records={createMockRecords(1)} onCellCommit={reject} />);
    const grid = screen.getByRole("grid");
    fireEvent.keyDown(grid, { key: "Enter" });
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "改不动" } });
    fireEvent.keyDown(input, { key: "Enter" });

    const cell = input.closest("[data-row][data-col]");
    const describedBy = cell?.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy ?? "")).toHaveTextContent(
      "行写谓词不匹配：仅创建人可写",
    );
  });

  it("列宽来自视图模型，没给宽度时用默认刻度", () => {
    const fields: CellViewField[] = [
      { id: "custom", name: "自定义列", type: "text", options: [], width: 300 },
      { id: "title", name: "标题", type: "text", options: [] },
    ];
    render(<Grid fields={fields} records={[{ id: "r1", values: {} }]} onCellCommit={noop} />);
    const headers = screen.getAllByRole("columnheader");
    expect(headers[0]).toHaveStyle({ width: "300px" });
    expect(headers[1]).toHaveStyle({ width: "200px" });
  });

  it("网格标签由调用方给，默认是中性文案", () => {
    const { unmount } = render(
      <Grid fields={MOCK_FIELDS} records={createMockRecords(1)} onCellCommit={noop} />,
    );
    expect(screen.getByRole("grid")).toHaveAccessibleName("维枢表格");
    unmount();

    render(
      <Grid
        label="记录表"
        fields={MOCK_FIELDS}
        records={createMockRecords(1)}
        onCellCommit={noop}
      />,
    );
    expect(screen.getByRole("grid")).toHaveAccessibleName("记录表");
  });

  it("只读格双击不进入编辑", () => {
    const onIntent = vi.fn<(intent: CellCommitIntent) => void>();
    render(<ControlledGrid initialRecords={createMockRecords(1)} onIntent={onIntent} />);
    const cell = screen.getByText("长文本格演示");
    expect(cell.closest("[data-row][data-col]")).toHaveAttribute("aria-readonly", "true");
    fireEvent.doubleClick(cell);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onIntent).not.toHaveBeenCalled();
  });

  it("提交被拒后保留草稿与原因，再按回车可原样重试", () => {
    const onIntent = vi.fn<(intent: CellCommitIntent) => void>();
    let attempt = 0;
    render(
      <Grid
        fields={MOCK_FIELDS}
        records={createMockRecords(1)}
        onCellCommit={(intent) => {
          onIntent(intent);
          attempt += 1;
          return attempt === 1
            ? { ok: false, reason: "行写谓词不匹配：仅创建人可写" }
            : { ok: true };
        }}
      />,
    );
    const grid = screen.getByRole("grid");
    fireEvent.keyDown(grid, { key: "Enter" });
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "改不动" } });
    fireEvent.keyDown(input, { key: "Enter" });

    // 被拒后回到编辑态：草稿留在编辑器里，拒绝原因挂在格子的可读描述上。
    const retryInput = screen.getByRole("textbox");
    expect(retryInput).toHaveValue("改不动");
    const cell = retryInput.closest("[data-row][data-col]");
    expect(document.getElementById(cell?.getAttribute("aria-describedby") ?? "")).toHaveTextContent(
      "行写谓词不匹配：仅创建人可写",
    );

    fireEvent.keyDown(retryInput, { key: "Enter" });
    expect(onIntent).toHaveBeenNthCalledWith(2, {
      recordId: "rec-00001",
      fieldId: "title",
      value: "改不动",
    });
  });

  it("日期草稿提交前归一化成 YYYY-MM-DD", () => {
    const fields: CellViewField[] = [{ id: "due", name: "截止日期", type: "date", options: [] }];
    const records: CellViewRecord[] = [{ id: "r1", values: { due: "2026-03-05" } }];
    const onIntent = vi.fn<(intent: CellCommitIntent) => void>();
    render(<Grid fields={fields} records={records} onCellCommit={onIntent} />);

    fireEvent.keyDown(screen.getByRole("grid"), { key: "Enter" });
    const input = screen.getByRole("textbox");
    expect(input).toHaveValue("2026-03-05");
    fireEvent.change(input, { target: { value: "2026/4/6" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onIntent).toHaveBeenCalledWith({ recordId: "r1", fieldId: "due", value: "2026-04-06" });
  });

  it("没有行内编辑入口的字段不进编辑，按兜底渲染显示原值", () => {
    const fields: CellViewField[] = [{ id: "total", name: "公式", type: "formula", options: [] }];
    render(
      <Grid
        fields={fields}
        records={[{ id: "r1", values: { total: "=1+2" } }]}
        onCellCommit={noop}
      />,
    );

    fireEvent.keyDown(screen.getByRole("grid"), { key: "Enter" });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("=1+2")).toBeTruthy();
  });
});
