/**
 * 甘特的纯函数（票 m2-frontend-15）：时间窗口、条的位置、异常与未排期、月/周两档刻度。
 *
 * 日期一律按 `YYYY-MM-DD` 字符串与 `Date.UTC` 处理：`new Date("YYYY-MM-DD")` 按 UTC 解析、
 * 按设备时区显示，东八区会把 2 月 1 日算成 1 月 31 日（同 calendar.ts 的取舍）。
 * 日期串的严格解析复用日历那一份，两处各写一遍迟早会对「2026-02-31」给出不同答案。
 *
 * 甘特没有时间窗口取数参数（后端 docs/views.md「类型矩阵」：gantt 只校验起止两个日期字段），
 * 因此窗口只能从已加载页推：最早开始 → 最晚结束。翻页追加后才可能扩展窗口，这一点由页脚
 * 「仅显示已加载 N 条」交代，不在本地假装看到了没加载的记录。
 */
import { parseCalendarDate } from "@/features/records/calendar";
import type { CellViewField, CellViewRecord } from "@/grid/types";

const DAY_MS = 24 * 60 * 60 * 1000;

/** 时间轴的两档刻度：月看全年，周看细节；缩放只改刻度粒度与每天像素，不改窗口。 */
export const GANTT_SCALES = ["month", "week"] as const;
export type GanttScale = (typeof GANTT_SCALES)[number];

export const GANTT_SCALE_LABELS: Readonly<Record<GanttScale, string>> = {
  month: "月",
  week: "周",
};

/**
 * 每天多少像素：月刻度要在一屏里放下几个月，压缩到 4px；周刻度放大到 20px，
 * 一周 140px 才放得下「2月2日」这样的刻度标签。
 */
const DAY_WIDTH: Readonly<Record<GanttScale, number>> = { month: 4, week: 20 };

/** 甘特消费的配置子集：起止两个日期字段；其它小节与时间轴无关。 */
export interface GanttConfig {
  start_field?: string;
  end_field?: string;
}

/** 解析出来的起止字段。 */
export interface GanttDateFields {
  start: CellViewField;
  end: CellViewField;
}

export interface GanttWindow {
  /** 窗口首日（`YYYY-MM-DD`）。 */
  start: string;
  /** 窗口末日，含。 */
  end: string;
  /** 窗口天数，含头含尾。 */
  days: number;
}

export interface GanttPlaced {
  record: CellViewRecord;
  start: string;
  end: string;
}

/** 不进时间轴的记录：未排期与异常共用「记录 + 原因」的形状，分区只差标题。 */
export interface GanttSkipped {
  record: CellViewRecord;
  reason: string;
}

export interface GanttBar {
  record: CellViewRecord;
  /** 记录自己的起止日期（标题用真实值），与下面的裁剪几何分开。 */
  start: string;
  end: string;
  /** 相对窗口首日的天数。 */
  offsetDays: number;
  /** 条的长度（天），含头含尾：同一天是 1，不是 0。 */
  lengthDays: number;
  /** 起点落在窗口之前、已被裁到窗口首日。 */
  clippedStart: boolean;
  /** 终点落在窗口之后、已被裁到窗口末日。 */
  clippedEnd: boolean;
}

export interface GanttLayout {
  window: GanttWindow | null;
  bars: GanttBar[];
  anomalies: GanttSkipped[];
  unscheduled: GanttSkipped[];
}

function pad2(value: number): string {
  return value < 10 ? "0" + value : String(value);
}

/** `YYYY-MM-DD` → UTC 时间戳。调用方保证已通过 parseCalendarDate。 */
function dayNumber(date: string): number {
  return (
    Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) /
    DAY_MS
  );
}

function dateFromDayNumber(day: number): string {
  const date = new Date(day * DAY_MS);
  return date.getUTCFullYear() + "-" + pad2(date.getUTCMonth() + 1) + "-" + pad2(date.getUTCDate());
}

/** 相差天数：to - from，含头不含尾。 */
function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

function addDays(date: string, delta: number): string {
  return dateFromDayNumber(dayNumber(date) + delta);
}

/** 日期所在自然月的首日。 */
function monthStartOf(date: string): string {
  return date.slice(0, 7) + "-01";
}

/** 日期所在自然月的末日：下个月的第 0 天就是本月最后一天，闰年由 UTC 自然处理。 */
function monthEndOf(date: string): string {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  return dateFromDayNumber(Date.UTC(year, month, 0) / DAY_MS);
}

/** 日期所在自然周的周一：刻度从周一切，与日历的周一起始一致。 */
function weekMondayOf(date: string): string {
  // getUTCDay(): 0 是周日；周一开头要把周日折到第 6 位。
  const weekday = new Date(dayNumber(date) * DAY_MS).getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}

/**
 * 配置指向的起止日期字段。任一端缺失、字段已被删除或两端指向同一字段时返回 null：
 * 起止同字段画出来永远是 1 天的点，与甘特的语义不符，给「未配置」空态而不是假装能排期。
 */
export function ganttDateFields(
  fields: readonly CellViewField[],
  config: GanttConfig | null | undefined,
): GanttDateFields | null {
  const startId = config?.start_field;
  const endId = config?.end_field;
  if (startId === undefined || startId === "" || endId === undefined || endId === "") return null;
  if (startId === endId) return null;
  const start = fields.find((field) => field.id === startId);
  const end = fields.find((field) => field.id === endId);
  if (start === undefined || end === undefined) return null;
  return { start, end };
}

/**
 * 把记录分成三堆：可排期、起点晚于终点（异常）、缺一端或日期不合法（未排期）。
 * 只认字段的存储值，不解释业务语义；三堆都保持传入顺序（页序就是列表顺序）。
 */
function classify(
  records: readonly CellViewRecord[],
  startFieldId: string,
  endFieldId: string,
): { placed: GanttPlaced[]; anomalies: GanttSkipped[]; unscheduled: GanttSkipped[] } {
  const placed: GanttPlaced[] = [];
  const anomalies: GanttSkipped[] = [];
  const unscheduled: GanttSkipped[] = [];

  for (const record of records) {
    const start = parseCalendarDate(record.values[startFieldId]);
    const end = parseCalendarDate(record.values[endFieldId]);
    if (start === null || end === null) {
      const reason =
        start === null && end === null
          ? "起止日期无效"
          : start === null
            ? "开始日期无效"
            : "结束日期无效";
      unscheduled.push({ record, reason });
      continue;
    }
    // 起点晚于终点不进时间轴：负宽度渲染不出来，落异常区让用户去改数据。
    if (start > end) {
      anomalies.push({ record, reason: "开始日期晚于结束日期" });
      continue;
    }
    placed.push({ record, start, end });
  }

  return { placed, anomalies, unscheduled };
}

/**
 * 时间窗口：最早开始 → 最晚结束；两端先按自然月对齐（月初 / 月末），再各留 1 天余量。
 * 对齐是为了刻度从整月看起，余量是为了贴边的条不被轴两端切掉描边。
 * 没有可排期记录时返回 null：没有条就没有轴的起点与终点。
 */
export function ganttWindowOf(
  records: readonly CellViewRecord[],
  startFieldId: string,
  endFieldId: string,
): GanttWindow | null {
  const { placed } = classify(records, startFieldId, endFieldId);
  if (placed.length === 0) return null;

  let earliest = placed[0]!.start;
  let latest = placed[0]!.end;
  for (const item of placed) {
    if (item.start < earliest) earliest = item.start;
    if (item.end > latest) latest = item.end;
  }

  const start = addDays(monthStartOf(earliest), -1);
  const end = addDays(monthEndOf(latest), 1);
  return { start, end, days: daysBetween(start, end) + 1 };
}

/**
 * 条的位置：按记录自己的起止算，落在窗口外的部分裁到窗口并标记；
 * 完全在窗口外的记录不画（画出来只有负偏移或零宽，没有可读信息）。
 */
export function ganttBars(
  records: readonly CellViewRecord[],
  startFieldId: string,
  endFieldId: string,
  window: GanttWindow,
): GanttBar[] {
  const { placed } = classify(records, startFieldId, endFieldId);
  const bars: GanttBar[] = [];

  for (const item of placed) {
    if (item.end < window.start || item.start > window.end) continue;
    const clippedStart = item.start < window.start;
    const clippedEnd = item.end > window.end;
    const start = clippedStart ? window.start : item.start;
    const end = clippedEnd ? window.end : item.end;
    bars.push({
      record: item.record,
      start: item.start,
      end: item.end,
      offsetDays: daysBetween(window.start, start),
      lengthDays: daysBetween(start, end) + 1,
      clippedStart,
      clippedEnd,
    });
  }

  return bars;
}

/** 一次布局：窗口、条、异常与未排期。组件与用例都走这一个入口，不各自拼装。 */
export function ganttLayout(
  records: readonly CellViewRecord[],
  startFieldId: string,
  endFieldId: string,
): GanttLayout {
  const { anomalies, unscheduled } = classify(records, startFieldId, endFieldId);
  const window = ganttWindowOf(records, startFieldId, endFieldId);
  return {
    window,
    bars: window === null ? [] : ganttBars(records, startFieldId, endFieldId, window),
    anomalies,
    unscheduled,
  };
}

/** 刻度的天粒度：`days` 是这一段占的天数，`offsetDays` 是它相对窗口首日的起点。 */
export interface GanttTick {
  key: string;
  label: string;
  offsetDays: number;
  days: number;
}

/**
 * 刻度：月刻度按自然月切，周刻度按周一开头的自然周切。
 * 窗口两端是被 1 天余量裁过的残月 / 残周，标签取「可见首日」而不是月首 / 周一，
 * 否则标签说的日期不在这一段里，读起来会错位。
 */
export function ganttTicks(window: GanttWindow, scale: GanttScale): GanttTick[] {
  const ticks: GanttTick[] = [];
  let cursor = window.start;

  while (cursor <= window.end) {
    const boundary = scale === "month" ? monthEndOf(cursor) : addDays(weekMondayOf(cursor), 6);
    const segmentEnd = boundary < window.end ? boundary : window.end;
    ticks.push({
      key: scale === "month" ? cursor.slice(0, 7) : weekMondayOf(cursor),
      label:
        scale === "month"
          ? Number(cursor.slice(0, 4)) + "年" + Number(cursor.slice(5, 7)) + "月"
          : Number(cursor.slice(5, 7)) + "月" + Number(cursor.slice(8, 10)) + "日",
      offsetDays: daysBetween(window.start, cursor),
      days: daysBetween(cursor, segmentEnd) + 1,
    });
    cursor = addDays(segmentEnd, 1);
  }

  return ticks;
}

/** 每天像素：条与刻度的宽度都从它换算，缩放只改这一个数。 */
export function ganttDayWidth(scale: GanttScale): number {
  return DAY_WIDTH[scale];
}

/** 整条时间轴的像素宽度。 */
export function ganttAxisWidth(window: GanttWindow, scale: GanttScale): number {
  return window.days * ganttDayWidth(scale);
}

/** 条的像素盒：只依赖位置与长度，组件不重算像素换算。 */
export function ganttBarBox(
  bar: Pick<GanttBar, "offsetDays" | "lengthDays">,
  scale: GanttScale,
): { left: number; width: number } {
  const dayWidth = ganttDayWidth(scale);
  return { left: bar.offsetDays * dayWidth, width: bar.lengthDays * dayWidth };
}

/**
 * 今天竖线的偏移（天）：今天不在窗口内时返回 null，不画线。
 * 今天按设备本地日期给（用户说的今天是自己屏幕上的今天），与 calendar.todayKey 一致。
 */
export function ganttTodayOffset(window: GanttWindow, today: string): number | null {
  const date = parseCalendarDate(today);
  if (date === null || date < window.start || date > window.end) return null;
  return daysBetween(window.start, date);
}
