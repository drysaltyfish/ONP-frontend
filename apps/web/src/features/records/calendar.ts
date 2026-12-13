/**
 * 日历的纯函数（票 m2-frontend-14）：月网格与日期字符串归一。
 *
 * 日期一律按字符串或 Date.UTC 处理：`new Date("YYYY-MM-DD")` 按 UTC 解析、按设备时区显示，
 * 东八区会把 2 月 1 日显示成 1 月 31 日。网格的每个格子都从 UTC 时间戳重新取年月日，
 * 不把 Date 对象带到渲染层。
 */
import { columnConfigEntries, type ViewFieldEntry } from "@/grid/adapters/view-model";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/** 月网格固定 6 行：28 天的月份从周一起始时也要盖住上月的补位，行数固定才不会切月时跳动。 */
export const CALENDAR_WEEKS = 6;
/** 一周 7 天，周一开头（工作日在前，与中文日历习惯一致）。 */
export const CALENDAR_WEEK_LENGTH = 7;

/** 月网格的一格：日期键、当月第几天、是否属于给定的年月。 */
export interface CalendarDay {
  /** `YYYY-MM-DD`：分桶与比较都用它，不再解析回 Date。 */
  readonly date: string;
  readonly dayOfMonth: number;
  /** false 表示这一格是上月或下月的补位。 */
  readonly inMonth: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(value: number): string {
  return value < 10 ? "0" + value : String(value);
}

/** UTC 时间戳 → `YYYY-MM-DD`（取 UTC 分量，与构造时的时区无关）。 */
function dateKey(timestamp: number): string {
  const date = new Date(timestamp);
  return date.getUTCFullYear() + "-" + pad2(date.getUTCMonth() + 1) + "-" + pad2(date.getUTCDate());
}

/**
 * 给定年月（1–12）→ 6 × 7 的月网格。
 * 首格是包含当月 1 日的那一周的周一，跨月与跨年由 UTC 时间戳自然进位。
 */
export function monthGrid(year: number, month: number): CalendarDay[] {
  const firstOfMonth = Date.UTC(year, month - 1, 1);
  // getUTCDay(): 0 是周日；周一开头要把周日折到第 6 位。
  const mondayOffset = (new Date(firstOfMonth).getUTCDay() + 6) % 7;
  const gridStart = firstOfMonth - mondayOffset * DAY_MS;

  const days: CalendarDay[] = [];
  for (let index = 0; index < CALENDAR_WEEKS * CALENDAR_WEEK_LENGTH; index += 1) {
    const timestamp = gridStart + index * DAY_MS;
    const date = new Date(timestamp);
    days.push({
      date: dateKey(timestamp),
      dayOfMonth: date.getUTCDate(),
      inMonth: date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month,
    });
  }
  return days;
}
/** 日历视图消费的配置子集：date_field 决定落到哪一天，fields 决定展开列表的字段顺序与显隐。 */
export interface CalendarConfig {
  date_field?: string;
  fields?: readonly ViewFieldEntry[];
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * 严格解析 `YYYY-MM-DD`：格式、补零与真实日期都要对。
 * 回读一次 UTC 年月日来拒绝 2026-02-31 这类会「进位到下个月」的假日期，
 * 否则它会静默落到 3 月 3 日的格子里。
 */
export function parseCalendarDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = DATE_PATTERN.exec(value);
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return null;
  return dateKey(Date.UTC(year, month - 1, day)) === value ? value : null;
}

/**
 * 配置指向的日期字段。字段被删除或配置缺失时返回 undefined，
 * 渲染方按「未配置日期字段」空态处理，配置指向是分桶维度的唯一依据。
 */
export function calendarDateField(
  fields: readonly CellViewField[],
  config: CalendarConfig | null | undefined,
): CellViewField | undefined {
  const fieldId = config?.date_field;
  if (fieldId === undefined || fieldId === "") return undefined;
  return fields.find((field) => field.id === fieldId);
}

/** 一次分桶的结果：按日期键索引的记录，与不能落到任何一天的记录。 */
export interface CalendarBuckets {
  /** 键是 `YYYY-MM-DD`；空日期与非法日期不进这里。 */
  readonly byDate: Map<string, CellViewRecord[]>;
  /** 未排期：日期缺失或不是合法 `YYYY-MM-DD`，列在月网格下方，不塞进任何一天。 */
  readonly unscheduled: CellViewRecord[];
}

/**
 * 按日期把已加载的记录分桶：桶内保持传入顺序（页序就是列表顺序），不在这里重排。
 * 只认字段的存储值，不解释业务语义；解析不了的记录进未排期而不是丢进某一天。
 */
export function calendarBuckets(
  field: CellViewField,
  records: readonly CellViewRecord[],
): CalendarBuckets {
  const byDate = new Map<string, CellViewRecord[]>();
  const unscheduled: CellViewRecord[] = [];

  for (const record of records) {
    const date = parseCalendarDate(record.values[field.id]);
    if (date === null) {
      unscheduled.push(record);
      continue;
    }
    const bucket = byDate.get(date);
    if (bucket === undefined) byDate.set(date, [record]);
    else bucket.push(record);
  }

  return { byDate, unscheduled };
}
/** 月视图当前显示的月份；月份 1–12，与月网格的参数一致。 */
export interface CalendarMonth {
  readonly year: number;
  readonly month: number;
}

/**
 * 今天的日期键：取设备本地年月日（用户说的「今天」是自己的今天）。
 * 不走 toISOString()：那是 UTC 日期，UTC+8 的 0 点会被算成前一天。
 */
export function todayKey(now: Date = new Date()): string {
  return now.getFullYear() + "-" + pad2(now.getMonth() + 1) + "-" + pad2(now.getDate());
}

/** 从完整日期键拆年月（调用方保证键来自 todayKey 或月网格）。 */
export function monthOf(date: string): CalendarMonth {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

/** 月份加减：跨年由月份序号自然进位，界面不用自己判 12 → 1。 */
export function shiftMonth(month: CalendarMonth, delta: number): CalendarMonth {
  const zeroBased = month.year * 12 + (month.month - 1) + delta;
  return { year: Math.floor(zeroBased / 12), month: (((zeroBased % 12) + 12) % 12) + 1 };
}
/** 展开列表的正文最多带几个字段：与看板卡片的 3 个同一取舍，一眼扫过，不做详情页。 */
const DETAIL_FIELD_LIMIT = 3;

/**
 * 展开某天的记录时，每条记录除主字段标题外还显示哪些字段：
 * config.fields 的可见顺序里去掉主字段与日期字段后的前 3 个。
 * 日期字段不重复出现在正文：它已经由「这一天」表达；隐藏字段按配置不显示。
 */
export function calendarDetailFields(
  fields: readonly CellViewField[],
  config: CalendarConfig | null | undefined,
  dateFieldId: string,
  primaryFieldId: string | null,
): CellViewField[] {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const detailFields: CellViewField[] = [];

  for (const entry of columnConfigEntries(fields, config)) {
    if (entry.hidden || entry.field === dateFieldId || entry.field === primaryFieldId) continue;
    const field = byId.get(entry.field);
    if (field === undefined) continue;
    detailFields.push(field);
    if (detailFields.length === DETAIL_FIELD_LIMIT) break;
  }
  return detailFields;
}
