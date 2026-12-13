import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RecordsPage } from "@/features/records/RecordsPage";
import type { PasteReport } from "@/hooks/usePasteWrite";
import type { PastePlan } from "@/lib/paste";

/**
 * 记录页的粘贴接线（票 m2-frontend-05）：页面把网格交出来的文本解析成写入计划，
 * 交给批量写入 hook，再把结果显示在结果面板里。
 * 这里用替身顶住 hook，判据是「计划对不对」与「结果面板出现没有」。
 */
const pasteState = vi.hoisted(() => ({
  plans: [] as unknown[],
  report: null as unknown,
}));

const rows = vi.hoisted(() => ({
  items: [
    { id: "rec-1", table_id: "tbl-1", version: 1, data: { title: "第一条", amount: "1" } },
    { id: "rec-2", table_id: "tbl-1", version: 2, data: { title: "第二条", amount: "2" } },
  ],
}));

vi.mock("@/hooks/useFields", () => ({
  useFields: () => ({
    fields: [
      { id: "title", name: "标题", type: "text", is_primary: true, position: 0 },
      { id: "amount", name: "金额", type: "number", position: 1 },
      { id: "seq", name: "编号", type: "auto_number", position: 2 },
    ],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

vi.mock("@/hooks/useRecords", () => ({
  useRecords: () => ({
    records: rows.items,
    total: rows.items.length,
    nextCursor: undefined,
    hasNext: false,
    position: { kind: "offset", offset: 0 },
    loading: false,
    error: null,
    reload: () => {},
    nextPage: () => {},
  }),
}));

vi.mock("@/hooks/usePasteWrite", () => ({
  usePasteWrite: () => ({
    paste: async (plan: PastePlan) => {
      pasteState.plans.push(plan);
      return pasteState.report;
    },
    pending: false,
    readOnlyReason: null,
  }),
}));

vi.mock("@/hooks/useRecordMutations", () => ({
  useRecordMutations: () => ({
    createRecord: async () => ({ ok: true, recordId: "rec-new" }),
    deleteRecord: async () => ({ ok: true }),
    readOnlyReason: null,
    pending: false,
  }),
}));

vi.mock("@/hooks/useCollabCellWrite", () => ({
  useCollabCellWrite: () => ({
    writeCell: async () => ({ ok: true }),
    conflict: null,
    readOnlyReason: null,
    error: null,
    feedbackSeq: 0,
    pending: false,
    mode: "rest",
    collabStatus: "offline",
  }),
}));

vi.mock("@/hooks/useViews", () => ({
  useViews: () => ({
    views: [],
    gridViews: [],
    current: null,
    loading: false,
    error: null,
    reload: () => {},
    select: () => {},
    createView: async () => ({ ok: true }),
    duplicateView: async () => false,
    renameView: async () => false,
    deleteView: async () => false,
    updateViewConfig: async () => false,
    mutating: false,
    mutationError: null,
    configConflict: null,
    configError: null,
    configFeedbackSeq: 0,
  }),
}));

function renderPage() {
  const router = createMemoryRouter(
    [{ path: "/apps/:appId/tables/:tableId", element: <RecordsPage /> }],
    { initialEntries: ["/apps/app-1/tables/tbl-1"] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

function clipboard(text: string) {
  return { clipboardData: { getData: () => text } };
}

function cellAt(row: number, col: number): HTMLElement {
  const cell = document.querySelector<HTMLElement>(
    '[data-row="' + row + '"][data-col="' + col + '"]',
  );
  if (cell === null) throw new Error("找不到单元格 " + row + "," + col);
  return cell;
}

function successReport(): PasteReport {
  return { updated: 2, created: 0, skipped: [], failures: [], error: null };
}

beforeEach(() => {
  pasteState.plans.length = 0;
  pasteState.report = successReport();
});

describe("记录页粘贴", () => {
  it("粘贴的文本解析成更新计划（跳过只读列），结果进结果面板", async () => {
    renderPage();

    fireEvent.paste(screen.getByRole("grid"), clipboard("新标题\t42\t99\r\n第二行\t7\t100"));

    await waitFor(() => {
      expect(pasteState.plans).toHaveLength(1);
    });
    const plan = pasteState.plans[0] as PastePlan;
    expect(plan.updates).toEqual([
      { row: 1, recordId: "rec-1", version: 1, values: { title: "新标题", amount: "42" } },
      { row: 2, recordId: "rec-2", version: 2, values: { title: "第二行", amount: "7" } },
    ]);
    expect(plan.creates).toEqual([]);
    expect(plan.skipped.map((column) => column.fieldId)).toEqual(["seq"]);

    const dialog = await screen.findByRole("dialog", { name: "粘贴结果" });
    expect(within(dialog).getByText("已更新 2 行；已新建 0 行")).toBeInTheDocument();
  });

  it("从点中的单元格起落：第二行之后的越界行走新建", async () => {
    renderPage();

    fireEvent.click(cellAt(1, 0));
    fireEvent.paste(cellAt(1, 0), clipboard("改过的第二条\t20\r\n新增第三条\t30"));

    await waitFor(() => {
      expect(pasteState.plans).toHaveLength(1);
    });
    const plan = pasteState.plans[0] as PastePlan;
    expect(plan.updates).toEqual([
      { row: 2, recordId: "rec-2", version: 2, values: { title: "改过的第二条", amount: "20" } },
    ]);
    expect(plan.creates).toEqual([{ row: 3, values: { title: "新增第三条", amount: "30" } }]);
  });
});
