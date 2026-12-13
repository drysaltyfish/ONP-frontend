import { describe, expect, it } from "vitest";

import {
  GANTT_SCALES,
  ganttAxisWidth,
  ganttBarBox,
  ganttBars,
  ganttDateFields,
  ganttLayout,
  ganttTicks,
  ganttTodayOffset,
  ganttWindowOf,
} from "@/features/records/gantt";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/**
 * 甘特的纯函数（票 m2-frontend-15）：时间窗口、条的位置、异常、未排期与月/周两档刻度。
 * 期望值按日历本身手算（日期差、月首月末、周一），不从实现里反推；
 * 日期一律 `YYYY-MM-DD` 字符串，同一天算 1 天宽。
 */
const NAME: CellViewField = { id: "name", name: "名称", type: "text", options: [] };
const START: CellViewField = { id: "start", name: "开始", type: "date", options: [] };
const END: CellViewField = { id: "end", name: "结束", type: "date", options: [] };
const DUE: CellViewField = { id: "due", name: "截止", type: "date", options: [] };

function record(id: string, start: unknown, end: unknown): CellViewRecord {
  return { id, values: { name: id, start, end } };
}

/**
 * 四条记录：r1 与 r2 可排期（跨月），r3 缺开始日期，r4 起点晚于终点（异常），
 * r5 的日期不是 `YYYY-MM-DD`（与缺失同样进未排期）。
 */
const RECORDS: CellViewRecord[] = [
  record("r1", "2026-02-03", "2026-02-10"),
  record("r2", "2026-02-20", "2026-03-05"),
  record("r3", null, "2026-02-01"),
  record("r4", "2026-02-10", "2026-02-05"),
  record("r5", "2026/02/01", "2026-02-02"),
];

describe("起止日期字段", () => {
  it("按 config.start_field 与 config.end_field 取两个日期字段", () => {
    const fields = ganttDateFields([NAME, START, END, DUE], {
      start_field: "start",
      end_field: "end",
    });

    expect(fields?.start.id).toBe("start");
    expect(fields?.end.id).toBe("end");
  });

  it("配置缺失、字段已被删除或起止指向同一字段时返回 null：没有可画的时间轴", () => {
    expect(ganttDateFields([NAME, START, END], { start_field: "start" })).toBeNull();
    expect(
      ganttDateFields([NAME, START, END], { start_field: "start", end_field: "gone" }),
    ).toBeNull();
    expect(
      ganttDateFields([NAME, START, END], { start_field: "start", end_field: "start" }),
    ).toBeNull();
    expect(ganttDateFields([NAME, START, END], null)).toBeNull();
  });
});

describe("时间窗口", () => {
  it("最早开始 → 最晚结束，两端按自然月对齐并各留 1 天余量", () => {
    // 最早 2026-02-03 → 月初 2026-02-01 再前推 1 天；最晚 2026-03-05 → 月末 2026-03-31 再后推 1 天。
    // 2026 年 2 月 28 天：1 月 31 日 + 28 + 31 + 4 月 1 日 = 61 天。
    expect(ganttWindowOf(RECORDS, "start", "end")).toEqual({
      start: "2026-01-31",
      end: "2026-04-01",
      days: 61,
    });
  });

  it("只有一天的任务窗口仍是整月加两端余量：1 + 28 + 1 = 30 天", () => {
    expect(ganttWindowOf([record("s", "2026-02-10", "2026-02-10")], "start", "end")).toEqual({
      start: "2026-01-31",
      end: "2026-03-01",
      days: 30,
    });
  });

  it("没有可排期的记录时没有窗口：异常与未排期不参与对齐", () => {
    expect(ganttWindowOf(RECORDS.slice(2), "start", "end")).toBeNull();
    expect(ganttWindowOf([], "start", "end")).toBeNull();
  });
});

describe("条的位置", () => {
  it("按窗口起点算偏移、按起止含头含尾算长度：跨月记录落在 20 与 14 天", () => {
    const window = ganttWindowOf(RECORDS, "start", "end")!;
    const bars = ganttBars(RECORDS, "start", "end", window);

    expect(bars.map((bar) => [bar.record.id, bar.offsetDays, bar.lengthDays])).toEqual([
      ["r1", 3, 8],
      ["r2", 20, 14],
    ]);
    expect(bars.every((bar) => bar.clippedStart === false && bar.clippedEnd === false)).toBe(true);
  });

  it("同一天的记录是 1 天宽，不是 0", () => {
    const window = { start: "2026-02-01", end: "2026-02-28", days: 28 };
    const bars = ganttBars([record("same", "2026-02-10", "2026-02-10")], "start", "end", window);

    expect(bars.map((bar) => [bar.offsetDays, bar.lengthDays])).toEqual([[9, 1]]);
  });

  it("窗口两边越界时按窗口裁剪并标记，不画负宽度", () => {
    const window = { start: "2026-02-01", end: "2026-02-28", days: 28 };
    const bars = ganttBars(
      [record("head", "2026-01-28", "2026-02-03"), record("tail", "2026-02-27", "2026-03-04")],
      "start",
      "end",
      window,
    );

    expect(
      bars.map((bar) => [
        bar.record.id,
        bar.offsetDays,
        bar.lengthDays,
        bar.clippedStart,
        bar.clippedEnd,
      ]),
    ).toEqual([
      ["head", 0, 3, true, false],
      ["tail", 26, 2, false, true],
    ]);
  });

  it("完全落在窗口外的记录不画条：负偏移与零宽都渲染不出来", () => {
    const window = { start: "2026-02-01", end: "2026-02-28", days: 28 };
    const bars = ganttBars(
      [record("before", "2026-01-01", "2026-01-05"), record("after", "2026-03-02", "2026-03-10")],
      "start",
      "end",
      window,
    );

    expect(bars).toEqual([]);
  });
});

describe("异常与未排期", () => {
  it("起点晚于终点的记录不进时间轴，落异常区并给出原因", () => {
    const layout = ganttLayout(RECORDS, "start", "end");

    expect(layout.bars.map((bar) => bar.record.id)).toEqual(["r1", "r2"]);
    expect(layout.anomalies.map((item) => [item.record.id, item.reason])).toEqual([
      ["r4", "开始日期晚于结束日期"],
    ]);
  });

  it("缺一端或两端缺失、以及不是合法日期的记录落未排期，并说明缺的是哪一端", () => {
    const layout = ganttLayout(
      [
        record("no-start", null, "2026-02-01"),
        record("no-end", "2026-02-01", ""),
        record("no-both", undefined, undefined),
        record("bad-format", "2026-02-31", "2026-02-02"),
      ],
      "start",
      "end",
    );

    expect(layout.bars).toEqual([]);
    expect(layout.anomalies).toEqual([]);
    expect(layout.unscheduled.map((item) => [item.record.id, item.reason])).toEqual([
      ["no-start", "开始日期无效"],
      ["no-end", "结束日期无效"],
      ["no-both", "起止日期无效"],
      ["bad-format", "开始日期无效"],
    ]);
  });

  it("异常与未排期都保留传入顺序：列表顺序就是页序", () => {
    const layout = ganttLayout(
      [record("z", "2026-02-10", "2026-02-05"), record("a", "2026-03-10", "2026-03-05")],
      "start",
      "end",
    );

    expect(layout.anomalies.map((item) => item.record.id)).toEqual(["z", "a"]);
  });
});

describe("月/周两档刻度", () => {
  it("只有月与周两档，顺序固定", () => {
    expect(GANTT_SCALES).toEqual(["month", "week"]);
  });

  it("月刻度按自然月切分窗口：两端是 1 天的残月，标签是年月", () => {
    const window = ganttWindowOf(RECORDS, "start", "end")!;
    const ticks = ganttTicks(window, "month");

    expect(ticks.map((tick) => [tick.key, tick.label, tick.offsetDays, tick.days])).toEqual([
      ["2026-01", "2026年1月", 0, 1],
      ["2026-02", "2026年2月", 1, 28],
      ["2026-03", "2026年3月", 29, 31],
      ["2026-04", "2026年4月", 60, 1],
    ]);
    expect(ticks.reduce((sum, tick) => sum + tick.days, 0)).toBe(window.days);
  });

  it("周刻度按周一开头的自然周切分：首尾是被窗口裁过的残周，标签取可见首日", () => {
    const window = ganttWindowOf(RECORDS, "start", "end")!;
    const ticks = ganttTicks(window, "week");

    expect(ticks).toHaveLength(10);
    expect(ticks[0]).toEqual({ key: "2026-01-26", label: "1月31日", offsetDays: 0, days: 2 });
    expect(ticks[1]).toEqual({ key: "2026-02-02", label: "2月2日", offsetDays: 2, days: 7 });
    expect(ticks[9]).toEqual({ key: "2026-03-30", label: "3月30日", offsetDays: 58, days: 3 });
    expect(ticks.reduce((sum, tick) => sum + tick.days, 0)).toBe(window.days);
  });
});

describe("缩放与今天竖线", () => {
  it("月刻度紧凑、周刻度放大：轴宽与条的像素都按每天像素换算", () => {
    const window = { start: "2026-01-31", end: "2026-04-01", days: 61 };
    const bar = { offsetDays: 3, lengthDays: 8 };

    expect(ganttAxisWidth(window, "month")).toBe(244);
    expect(ganttAxisWidth(window, "week")).toBe(1220);
    expect(ganttBarBox(bar, "month")).toEqual({ left: 12, width: 32 });
    expect(ganttBarBox(bar, "week")).toEqual({ left: 60, width: 160 });
  });

  it("今天竖线只在窗口内出现：窗口两端各给出 0 与 days - 1", () => {
    const window = { start: "2026-02-01", end: "2026-02-28", days: 28 };

    expect(ganttTodayOffset(window, "2026-02-03")).toBe(2);
    expect(ganttTodayOffset(window, "2026-02-01")).toBe(0);
    expect(ganttTodayOffset(window, "2026-02-28")).toBe(27);
    expect(ganttTodayOffset(window, "2026-01-31")).toBeNull();
    expect(ganttTodayOffset(window, "2026-03-01")).toBeNull();
    expect(ganttTodayOffset(window, "not-a-date")).toBeNull();
  });
});
