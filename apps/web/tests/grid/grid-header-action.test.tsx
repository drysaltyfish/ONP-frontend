// 列头操作位（票 m2-frontend-08）：网格只给「列头有一个操作位」，业务菜单由调用方给。
// 内核不认识「隐藏列 / 左移」这类概念（docs/adr/0003 的边界，约定第 10 条）。
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { createMockRecords } from "@/grid/adapters/mock";
import { Grid } from "@/grid/Grid";
import type { CellViewField } from "@/grid/types";

const FIELDS: CellViewField[] = [
  { id: "title", name: "标题", type: "text", options: [], width: 200 },
  { id: "status", name: "状态", type: "single_select", options: [], width: 140 },
];

describe("列头操作位", () => {
  it("每个数据列头都渲染调用方给的操作节点，行号与行尾操作列没有", () => {
    render(
      <Grid
        fields={FIELDS}
        records={createMockRecords(2)}
        onCellCommit={() => {}}
        rowActions={() => <button type="button">行操作</button>}
        columnHeaderAction={(field) => (
          <button type="button" aria-label={"列操作：" + field.name}>
            菜单
          </button>
        )}
      />,
    );

    const headers = screen.getAllByRole("columnheader");
    // 两个数据列 + 行尾操作列；行号列是 aria-hidden 的占位，不参与。
    expect(headers).toHaveLength(3);
    expect(headers[0]).toContainElement(screen.getByRole("button", { name: "列操作：标题" }));
    expect(headers[1]).toContainElement(screen.getByRole("button", { name: "列操作：状态" }));
    expect(headers[2]).not.toContainElement(screen.getByRole("button", { name: "列操作：标题" }));
  });

  it("操作按钮不拼进列头的可访问名称", () => {
    render(
      <Grid
        fields={FIELDS}
        records={createMockRecords(1)}
        onCellCommit={() => {}}
        columnHeaderAction={(field) => (
          <button type="button" aria-label={"列操作：" + field.name}>
            菜单
          </button>
        )}
      />,
    );

    expect(screen.getByRole("columnheader", { name: "标题" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "状态" })).toBeInTheDocument();
  });

  it("操作按钮按列给出字段与位次，点它不会选中或编辑单元格", () => {
    const onCommit = vi.fn<(intent: unknown) => void>();
    const seen: string[] = [];
    render(
      <Grid
        fields={FIELDS}
        records={createMockRecords(2)}
        onCellCommit={onCommit}
        columnHeaderAction={(field, index) => {
          seen.push(field.id + ":" + String(index));
          return (
            <button type="button" aria-label={"列操作：" + field.name}>
              菜单
            </button>
          );
        }}
      />,
    );

    // 每次渲染都会重新问一次操作节点，去重后应当正好是两列、且位次与字段对齐。
    expect([...new Set(seen)]).toEqual(["title:0", "status:1"]);
    fireEvent.click(screen.getByRole("button", { name: "列操作：标题" }));
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("不接操作位时不渲染任何多余控件（内核保持通用）", () => {
    render(<Grid fields={FIELDS} records={createMockRecords(1)} onCellCommit={() => {}} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});
