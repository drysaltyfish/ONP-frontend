import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PasteResultDialog } from "@/features/records/PasteResultDialog";
import type { PasteReport } from "@/hooks/usePasteWrite";

const EMPTY: PasteReport = {
  updated: 0,
  created: 0,
  skipped: [],
  failures: [],
  error: null,
};

function report(overrides: Partial<PasteReport>): PasteReport {
  return { ...EMPTY, ...overrides };
}

/**
 * 粘贴结果面板（票 m2-frontend-05）：成功数、跳过列与失败清单，
 * 并且 batchUpdate（逐条独立）与 batchCreate（单事务全或无）的后果必须分开说。
 */
describe("粘贴结果面板", () => {
  it("给出成功数与被跳过的列", () => {
    render(
      <PasteResultDialog
        report={report({
          updated: 3,
          created: 2,
          skipped: [{ fieldId: "seq", fieldName: "编号", reason: "自动编号由服务端分配：只读" }],
        })}
        onOpenChange={() => {}}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "粘贴结果" });
    expect(within(dialog).getByText("已更新 3 行；已新建 2 行")).toBeInTheDocument();
    expect(
      within(dialog).getByText("跳过 1 列：编号（自动编号由服务端分配：只读）"),
    ).toBeInTheDocument();
  });

  it("更新失败与新建失败分区呈现：逐条独立 vs 整批全或无", () => {
    render(
      <PasteResultDialog
        report={report({
          updated: 1,
          failures: [
            {
              source: "update",
              row: 2,
              fieldId: "amount",
              fieldName: "金额",
              reason: "必须是数字",
            },
            {
              source: "update",
              row: 3,
              fieldId: null,
              fieldName: null,
              reason: "当前主体不能更新这一行",
            },
            {
              source: "create",
              row: 6,
              rowTo: 8,
              fieldId: null,
              fieldName: null,
              reason: "请求校验失败",
            },
            {
              source: "create",
              row: 9,
              fieldId: "status",
              fieldName: "状态",
              reason: "「坏选项」不是「状态」的选项",
            },
          ],
        })}
        onOpenChange={() => {}}
      />,
    );

    const updateSection = screen.getByRole("region", { name: "更新失败" });
    expect(within(updateSection).getByText(/逐条独立/)).toBeInTheDocument();
    expect(within(updateSection).getByText("第 2 行「金额」：必须是数字")).toBeInTheDocument();
    expect(within(updateSection).getByText("第 3 行：当前主体不能更新这一行")).toBeInTheDocument();

    const createSection = screen.getByRole("region", { name: "新建失败" });
    expect(within(createSection).getByText(/全或无/)).toBeInTheDocument();
    expect(within(createSection).getByText("第 6–8 行：请求校验失败")).toBeInTheDocument();
    expect(
      within(createSection).getByText("第 9 行「状态」：「坏选项」不是「状态」的选项"),
    ).toBeInTheDocument();
  });

  it("没有失败时不出现两个失败分区", () => {
    render(<PasteResultDialog report={report({ updated: 1 })} onOpenChange={() => {}} />);

    expect(screen.queryByRole("region", { name: "更新失败" })).toBeNull();
    expect(screen.queryByRole("region", { name: "新建失败" })).toBeNull();
  });

  it("整体失败写清原因与后果", () => {
    render(
      <PasteResultDialog
        report={report({ error: { kind: "forbidden", reason: "没有更新记录的权限" } })}
        onOpenChange={() => {}}
      />,
    );

    expect(screen.getByText("粘贴被拒绝：没有更新记录的权限，本表已转为只读")).toBeInTheDocument();
  });
});
