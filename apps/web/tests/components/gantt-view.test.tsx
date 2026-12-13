import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { GanttView, type GanttViewProps } from "@/features/records/GanttView";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/**
 * 甘特视图的展示接缝（票 m2-frontend-15）：只断言时间轴、条、异常/未排期与页脚这些外部行为。
 * 今天用固定值注入，不读真实时钟。
 */
const NAME: CellViewField = { id: "name", name: "名称", type: "text", options: [] };
const START: CellViewField = { id: "start", name: "开始", type: "date", options: [] };
const END: CellViewField = { id: "end", name: "结束", type: "date", options: [] };
const FIELDS = [NAME, START, END];
const CONFIG = { start_field: "start", end_field: "end" };

function record(id: string, name: string, start: unknown, end: unknown): CellViewRecord {
  return { id, values: { name, start, end } };
}

/** 两条可画、一条未排期、一条起点晚于终点：异常与未排期都不该出现在时间轴上。 */
const RECORDS: CellViewRecord[] = [
  record("r1", "项目一", "2026-02-03", "2026-02-10"),
  record("r2", "项目二", "2026-02-20", "2026-03-05"),
  record("r3", "未排期项目", null, "2026-02-01"),
  record("r4", "异常项目", "2026-02-10", "2026-02-05"),
];

function props(overrides: Partial<GanttViewProps> = {}): GanttViewProps {
  return {
    fields: FIELDS,
    records: RECORDS,
    primaryFieldId: "name",
    config: CONFIG,
    total: 12,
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

describe("时间轴与条", () => {
  it("每条可排期记录一个条：title 显示起止，左侧列表是主字段标题", () => {
    render(<GanttView {...props()} />);

    const first = screen.getByTitle("2026-02-03 → 2026-02-10");
    const second = screen.getByTitle("2026-02-20 → 2026-03-05");
    expect(first).toBeInTheDocument();
    expect(second).toBeInTheDocument();
    expect(screen.getByText("项目一")).toBeInTheDocument();
    expect(screen.getByText("项目二")).toBeInTheDocument();
  });

  it("月刻度是按窗口算出的像素位置：偏移 3 天、长 8 天的条落在 12px、宽 32px", () => {
    render(<GanttView {...props()} />);

    // 默认月刻度每天 4px：offsetDays 3 × 4 = 12，lengthDays 8 × 4 = 32。
    expect(screen.getByTitle("2026-02-03 → 2026-02-10")).toHaveStyle({
      left: "12px",
      width: "32px",
    });
  });

  it("顶部刻度按月铺开：窗口两端的残月也在轴上", () => {
    render(<GanttView {...props()} />);

    expect(screen.getByText("2026年1月")).toBeInTheDocument();
    expect(screen.getByText("2026年2月")).toBeInTheDocument();
    expect(screen.getByText("2026年3月")).toBeInTheDocument();
    expect(screen.getByText("2026年4月")).toBeInTheDocument();
  });

  it("条的 aria-label 用主字段的文本投影，不把渲染节点串成 [object Object]", () => {
    render(<GanttView {...props()} />);

    expect(screen.getByRole("img", { name: "项目一 2026-02-03 → 2026-02-10" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /\[object Object\]/ })).toBeNull();
  });
});

describe("月/周缩放", () => {
  it("默认月刻度；切到周刻度后刻度变密、条按每天 20px 重新定位", () => {
    render(<GanttView {...props()} />);

    expect(screen.getByRole("button", { name: "月" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "周" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: "周" }));

    expect(screen.getByRole("button", { name: "周" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("2026年2月")).toBeNull();
    expect(screen.getByText("2月2日")).toBeInTheDocument();
    expect(screen.getByTitle("2026-02-03 → 2026-02-10")).toHaveStyle({
      left: "60px",
      width: "160px",
    });
  });
});

describe("今天竖线", () => {
  it("今天在窗口内时画一条竖线，窗口外不画", () => {
    const { rerender } = render(<GanttView {...props()} />);
    expect(screen.getByRole("separator", { name: "今天" })).toBeInTheDocument();

    rerender(<GanttView {...props({ today: "2026-06-01" })} />);
    expect(screen.queryByRole("separator", { name: "今天" })).toBeNull();
  });
});

describe("异常与未排期", () => {
  it("起点晚于终点的记录不进时间轴，落异常区并给原因", () => {
    render(<GanttView {...props()} />);

    const anomalies = screen.getByRole("region", { name: "异常" });
    expect(within(anomalies).getByText("异常项目")).toBeInTheDocument();
    expect(within(anomalies).getByText("开始日期晚于结束日期")).toBeInTheDocument();
    expect(screen.queryByTitle("2026-02-10 → 2026-02-05")).toBeNull();
  });

  it("缺一端日期的记录落未排期区，并说明缺的是哪一端；两区都为空时不渲染", () => {
    const { rerender } = render(<GanttView {...props()} />);

    const unscheduled = screen.getByRole("region", { name: "未排期" });
    expect(within(unscheduled).getByText("未排期项目")).toBeInTheDocument();
    expect(within(unscheduled).getByText("开始日期无效")).toBeInTheDocument();

    rerender(<GanttView {...props({ records: RECORDS.slice(0, 2) })} />);
    expect(screen.queryByRole("region", { name: "未排期" })).toBeNull();
    expect(screen.queryByRole("region", { name: "异常" })).toBeNull();
  });

  it("没有可排期记录时不出时间轴，但未排期区仍然列出记录", () => {
    render(<GanttView {...props({ records: [RECORDS[2]!], total: 1 })} />);

    expect(screen.queryByText("2026年2月")).toBeNull();
    expect(screen.queryByRole("separator", { name: "今天" })).toBeNull();
    expect(screen.getByRole("region", { name: "未排期" })).toBeInTheDocument();
    expect(screen.getByText("仅显示已加载 1 条，共 1 条")).toBeInTheDocument();
  });
});

describe("页脚与加载更多", () => {
  it("页脚说自己只统计已加载条数，并给出总数", () => {
    render(<GanttView {...props()} />);

    expect(screen.getByText("仅显示已加载 4 条，共 12 条")).toBeInTheDocument();
  });

  it("有下一页时可以加载更多；在飞时禁用；没有下一页就不给入口", () => {
    const onNextPage = vi.fn<() => void>();
    const { rerender } = render(
      <GanttView {...props({ hasNext: true, onNextPage, total: undefined })} />,
    );

    expect(screen.getByText("仅显示已加载 4 条")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "加载更多" }));
    expect(onNextPage).toHaveBeenCalledTimes(1);

    rerender(<GanttView {...props({ hasNext: true, pending: true })} />);
    expect(screen.getByRole("button", { name: "加载更多" })).toBeDisabled();

    rerender(<GanttView {...props({ hasNext: false })} />);
    expect(screen.queryByRole("button", { name: "加载更多" })).toBeNull();
  });
});

describe("甘特的空态与三态", () => {
  it("没有配置起止字段时给空态，不画时间轴", () => {
    render(<GanttView {...props({ config: null })} />);

    expect(screen.getByRole("heading", { name: "甘特视图未配置起止日期字段" })).toBeInTheDocument();
    expect(screen.queryByText(/仅显示已加载/)).toBeNull();
  });

  it("没有记录时给空态，不画空轴", () => {
    render(<GanttView {...props({ records: [], total: 0 })} />);

    expect(screen.getByRole("heading", { name: "没有记录" })).toBeInTheDocument();
    expect(screen.queryByText("2026年2月")).toBeNull();
  });

  it("加载中与出错各有自己的状态，不出时间轴也不出空态", () => {
    const { rerender } = render(<GanttView {...props({ loading: true })} />);
    expect(screen.getByText("加载中")).toBeInTheDocument();
    expect(screen.queryByRole("separator", { name: "今天" })).toBeNull();

    const onRetry = vi.fn<() => void>();
    rerender(<GanttView {...props({ loading: false, error: "网络错误", onRetry })} />);
    expect(screen.getByText("网络错误")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
