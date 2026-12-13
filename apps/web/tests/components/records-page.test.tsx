import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { RecordsPage } from "@/features/records/RecordsPage";

// 记录页只做编排：字段/记录/写入都来自 hooks，这里换成替身，断言的是列宽接线的行为（票 ui-foundation-08）。
// 契约字段本身不带宽度（后端没有字段宽度），宽度只存在于页面的会话内状态。
vi.mock("@/hooks/useFields", () => ({
  useFields: () => ({
    fields: [{ id: "title", name: "标题", type: "text" }],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

vi.mock("@/hooks/useRecords", () => ({
  useRecords: () => ({
    records: [{ id: "rec-1", values: { title: "第一条" } }],
    total: 1,
    hasNext: false,
    loading: false,
    error: null,
    reload: () => {},
    nextPage: () => {},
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

// 本票（m2-frontend-04）的记录写入：这批用例只验证列宽与视口高度接线，写入给空实现。
vi.mock("@/hooks/useRecordMutations", () => ({
  useRecordMutations: () => ({
    createRecord: async () => ({ ok: true, recordId: "rec-new" }),
    deleteRecord: async () => ({ ok: true }),
    readOnlyReason: null,
    pending: false,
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
    mutating: false,
    mutationError: null,
  }),
}));

function renderAt(path: string) {
  const router = createMemoryRouter(
    [{ path: "/apps/:appId/tables/:tableId", element: <RecordsPage /> }],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

/** 行号列不带手柄，因此第一个 separator 就是首列。 */
function firstHandle(): HTMLElement {
  return screen.getAllByRole("separator")[0]!;
}

// 批量粘贴（票 m2-frontend-05）的 hook：这批用例不覆盖粘贴，给一个不写任何行的替身。
vi.mock("@/hooks/usePasteWrite", () => ({
  usePasteWrite: () => ({
    paste: async () => ({ updated: 0, created: 0, skipped: [], failures: [], error: null }),
    pending: false,
    readOnlyReason: null,
  }),
}));

describe("记录页的列宽接线", () => {
  it("换表时同名字段回到默认刻度，不串上一张表的宽度", async () => {
    const router = renderAt("/apps/app-1/tables/tbl-1");
    const handle = firstHandle();
    handle.focus();
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "216");

    await act(async () => {
      await router.navigate("/apps/app-2/tables/tbl-2");
    });

    expect(firstHandle()).toHaveAttribute("aria-valuenow", "200");
    expect(screen.getAllByRole("columnheader")[0]).toHaveStyle({ width: "200px" });
  });

  it("视口高度由页面传入，网格按它定高", () => {
    renderAt("/apps/app-1/tables/tbl-1");
    // jsdom 量不到布局，页面用 480 的兜底值；浏览器里换成量到的内容区高度。
    expect(screen.getByRole("grid")).toHaveStyle({ height: "480px" });
  });
});
