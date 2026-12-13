import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { type CalendarConfig } from "@/features/records/calendar";
import { CalendarView, type CalendarViewProps } from "@/features/records/CalendarView";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/**
 * 日历视图的展示接缝（票 m2-frontend-14）：只断言月网格、展开、未排期与页脚这些外部行为。
 * 日期用固定值注入（today + 记录里的 YYYY-MM-DD），不读真实时钟。
 */
const NAME: CellViewField = { id: "name", name: "名称", type: "text", options: [] };
const DUE: CellViewField = { id: "due", name: "截止", type: "date", options: [] };
const OWNER: CellViewField = { id: "owner", name: "负责人", type: "text", options: [] };
const BUDGET: CellViewField = { id: "budget", name: "预算", type: "number", options: [] };
const EXTRA: CellViewField = { id: "extra", name: "备注", type: "text", options: [] };
const NOTE: CellViewField = { id: "note", name: "隐藏备注", type: "text", options: [] };

const FIELDS = [NAME, DUE, OWNER, BUDGET, EXTRA, NOTE];

const CONFIG: CalendarConfig = {
  date_field: "due",
  fields: [
    { field: "name" },
    { field: "due" },
    { field: "owner" },
    { field: "budget" },
    { field: "extra" },
    { field: "note", hidden: true },
  ],
};

function record(id: string, values: Record<string, unknown>): CellViewRecord {
  return { id, values };
}

/**
 * 4 条已加载记录 + 1 条没有日期：2026-02-03 两条、2026-02-05 一条、未排期一条。
 * 页脚因此是「仅显示已加载 4 条」，与记录总数无关（只统计已加载页）。
 */
const RECORDS: CellViewRecord[] = [
  record("r1", {
    name: "项目一",
    due: "2026-02-03",
    owner: "张三",
    budget: "100",
    extra: "备注一",
  }),
  record("r2", {
    name: "项目二",
    due: "2026-02-03",
    owner: "李四",
    budget: "200",
    extra: "备注二",
  }),
  record("r3", {
    name: "项目三",
    due: "2026-02-05",
    owner: "王五",
    budget: "300",
    extra: "备注三",
  }),
  record("r4", { name: "未排期项目", due: null }),
];

function props(overrides: Partial<CalendarViewProps> = {}): CalendarViewProps {
  return {
    fields: FIELDS,
    records: RECORDS,
    primaryFieldId: "name",
    config: CONFIG,
    loading: false,
    error: null,
    hasNext: false,
    pending: false,
    onNextPage: () => {},
    onRetry: () => {},
    today: "2026-02-03",
    ...overrides,
  };
}

/** 某一天的格子按钮：无障碍名称带日期与当天条数，测试按它定位。 */
function dayCell(date: string, count: number): HTMLElement {
  return screen.getByRole("button", { name: date + "，" + count + " 条记录" });
}

describe("日历月网格", () => {
  it("渲染 6 行 × 7 列：每格是日期 + 当天条数 + 前 2 条记录的主字段标题，空天显示占位", () => {
    render(<CalendarView {...props()} />);

    expect(screen.getByRole("heading", { name: "2026年2月" })).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(7); // 表头 1 行 + 6 周
    expect(screen.getAllByRole("cell")).toHaveLength(42);

    const twoRecords = dayCell("2026-02-03", 2);
    expect(within(twoRecords).getByText("2")).toBeInTheDocument();
    expect(within(twoRecords).getByText("项目一")).toBeInTheDocument();
    expect(within(twoRecords).getByText("项目二")).toBeInTheDocument();

    const oneRecord = dayCell("2026-02-05", 1);
    expect(within(oneRecord).getByText("项目三")).toBeInTheDocument();

    const emptyDay = dayCell("2026-02-04", 0);
    expect(within(emptyDay).getByText("-")).toBeInTheDocument();
  });

  it("今天高亮：aria-current 只落在今天那一格", () => {
    render(<CalendarView {...props()} />);

    expect(dayCell("2026-02-03", 2)).toHaveAttribute("aria-current", "date");
    expect(dayCell("2026-02-04", 0)).not.toHaveAttribute("aria-current");
  });

  it("相邻月份的补位格仍显示记录，但用更弱的样式区分归属", () => {
    render(<CalendarView {...props()} />);

    // 2026-02 的网格从 1 月 26 日开始：补位格在网格里，但不算本月的格子。
    const leading = dayCell("2026-01-26", 0);
    expect(leading).toHaveAttribute("data-outside-month", "true");
    expect(dayCell("2026-02-01", 0)).not.toHaveAttribute("data-outside-month");
  });
});

describe("点某天展开当天记录", () => {
  it("展开后列出当天全部记录：主字段标题 + 可见字段前 3 个；再点一次收起", () => {
    render(<CalendarView {...props()} />);

    expect(screen.queryByRole("region", { name: "2026-02-03 的记录" })).toBeNull();
    fireEvent.click(dayCell("2026-02-03", 2));

    const panel = screen.getByRole("region", { name: "2026-02-03 的记录" });
    expect(within(panel).getAllByRole("listitem")).toHaveLength(2);
    expect(within(panel).getByText("项目一")).toBeInTheDocument();
    expect(within(panel).getByText("项目二")).toBeInTheDocument();
    // 主字段之外的前 3 个可见字段；隐藏的备注不进正文。
    expect(within(panel).getAllByText("负责人")).toHaveLength(2);
    expect(within(panel).getAllByText("预算")).toHaveLength(2);
    expect(within(panel).getAllByText("备注")).toHaveLength(2);
    expect(within(panel).queryByText("隐藏备注")).toBeNull();
    expect(within(panel).queryByText("截止")).toBeNull();

    fireEvent.click(dayCell("2026-02-03", 2));
    expect(screen.queryByRole("region", { name: "2026-02-03 的记录" })).toBeNull();
  });

  it("展开另一天会切换面板内容，不叠加两个面板", () => {
    render(<CalendarView {...props()} />);

    fireEvent.click(dayCell("2026-02-03", 2));
    fireEvent.click(dayCell("2026-02-05", 1));

    expect(screen.queryByRole("region", { name: "2026-02-03 的记录" })).toBeNull();
    const panel = screen.getByRole("region", { name: "2026-02-05 的记录" });
    expect(within(panel).getAllByRole("listitem")).toHaveLength(1);
    expect(within(panel).getByText("项目三")).toBeInTheDocument();
  });
});

describe("未排期", () => {
  it("日期缺失的记录列在月网格下方的未排期区，不塞进任何一天", () => {
    render(<CalendarView {...props()} />);

    const unscheduled = screen.getByRole("region", { name: "未排期" });
    expect(within(unscheduled).getAllByRole("listitem")).toHaveLength(1);
    expect(within(unscheduled).getByText("未排期项目")).toBeInTheDocument();
    // 未排期的记录不出现在任何日期格里：日期格只有 2 + 1 两条已排期记录。
    for (const cell of screen.getAllByRole("button", { name: /条记录$/ })) {
      expect(cell.textContent).not.toContain("未排期项目");
    }
    expect(screen.queryAllByText("未排期项目")).toHaveLength(1);
  });

  it("没有未排期记录时不显示未排期区", () => {
    render(<CalendarView {...props({ records: RECORDS.slice(0, 3) })} />);

    expect(screen.queryByRole("region", { name: "未排期" })).toBeNull();
  });
});

describe("页脚与加载更多", () => {
  it("页脚注明只统计已加载的条数，并提供加载更多", () => {
    const onNextPage = vi.fn<() => void>();
    render(<CalendarView {...props({ hasNext: true, onNextPage })} />);

    expect(screen.getByText("仅显示已加载 4 条")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "加载更多" }));
    expect(onNextPage).toHaveBeenCalledTimes(1);
  });

  it("没有下一页时不提供加载更多；在飞时禁用", () => {
    const { rerender } = render(<CalendarView {...props({ hasNext: false })} />);
    expect(screen.queryByRole("button", { name: "加载更多" })).toBeNull();

    rerender(<CalendarView {...props({ hasNext: true, pending: true })} />);
    expect(screen.getByRole("button", { name: "加载更多" })).toBeDisabled();
  });
});

describe("切换月份不重新取数", () => {
  it("点下个月只在已加载记录上重排：不触发翻页与重试，记录原样保留", () => {
    const onNextPage = vi.fn<() => void>();
    const onRetry = vi.fn<() => void>();
    const records = [...RECORDS, record("r5", { name: "三月项目", due: "2026-03-10" })];
    render(<CalendarView {...props({ records, onNextPage, onRetry })} />);

    fireEvent.click(screen.getByRole("button", { name: "下个月" }));

    expect(screen.getByRole("heading", { name: "2026年3月" })).toBeInTheDocument();
    expect(dayCell("2026-03-10", 1)).toBeInTheDocument();
    expect(screen.getByText("仅显示已加载 5 条")).toBeInTheDocument();
    expect(onNextPage).not.toHaveBeenCalled();
    expect(onRetry).not.toHaveBeenCalled();
  });

  it("上个月与今天按当前月份切换；跨年时标题进到下一年", () => {
    render(<CalendarView {...props({ today: "2026-01-15" })} />);

    expect(screen.getByRole("heading", { name: "2026年1月" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "上个月" }));
    expect(screen.getByRole("heading", { name: "2025年12月" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "下个月" }));
    fireEvent.click(screen.getByRole("button", { name: "下个月" }));
    expect(screen.getByRole("heading", { name: "2026年2月" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "今天" }));
    expect(screen.getByRole("heading", { name: "2026年1月" })).toBeInTheDocument();
  });

  it("切月收起已展开的当天面板：面板里的日期已经不在这一屏", () => {
    render(<CalendarView {...props()} />);

    fireEvent.click(dayCell("2026-02-03", 2));
    fireEvent.click(screen.getByRole("button", { name: "下个月" }));

    expect(screen.queryByRole("region", { name: "2026-02-03 的记录" })).toBeNull();
  });
});

describe("日历的空态与三态", () => {
  it("没有配置日期字段时给空态，不渲染月网格", () => {
    render(<CalendarView {...props({ config: { date_field: undefined } })} />);

    expect(screen.getByRole("heading", { name: "日历视图未配置日期字段" })).toBeInTheDocument();
    expect(screen.queryByRole("cell")).toBeNull();
    expect(screen.queryByText(/仅显示已加载/)).toBeNull();
  });

  it("加载中与出错各有自己的状态，不出网格也不出空态", () => {
    const { rerender } = render(<CalendarView {...props({ loading: true })} />);
    expect(screen.getByText("加载中")).toBeInTheDocument();
    expect(screen.queryByRole("gridcell")).toBeNull();

    const onRetry = vi.fn<() => void>();
    rerender(<CalendarView {...props({ loading: false, error: "网络错误", onRetry })} />);
    expect(screen.getByText("网络错误")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("没有记录时仍渲染当月网格，页脚是 0 条", () => {
    render(<CalendarView {...props({ records: [] })} />);

    expect(screen.getByRole("heading", { name: "2026年2月" })).toBeInTheDocument();
    expect(screen.getByText("仅显示已加载 0 条")).toBeInTheDocument();
  });
});
