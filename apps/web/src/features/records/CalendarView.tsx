import { useState } from "react";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Skeleton } from "@/components/common/Skeleton";
import { Button } from "@/components/ui/button";
import {
  CALENDAR_WEEKS,
  type CalendarConfig,
  type CalendarMonth,
  calendarBuckets,
  calendarDateField,
  calendarDetailFields,
  monthGrid,
  monthOf,
  parseCalendarDate,
  shiftMonth,
  todayKey,
} from "@/features/records/calendar";
import { fieldRegistry } from "@/grid/fields/registry";
import { cn } from "@/lib/cn";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/** 周一起始的表头。 */
const WEEKDAY_LABELS = ["一", "二", "三", "四", "五", "六", "日"];

/** 每格最多预览几条记录的主字段：再多就靠点开当天。 */
const CELL_TITLE_LIMIT = 2;

export interface CalendarViewProps {
  /** 表级字段：日期字段、主字段与展开列表的字段都从它取。 */
  fields: CellViewField[];
  /** 已加载页的记录；切月只在它上面重排，不再取数。 */
  records: CellViewRecord[];
  /** 主字段 id：格子预览与展开列表的标题；没有主字段时退回记录 id。 */
  primaryFieldId: string | null;
  /** 当前视图配置的日历子集：date_field 决定分桶，fields 决定展开列表的字段。 */
  config: CalendarConfig | null;
  loading: boolean;
  error: string | null;
  hasNext: boolean;
  /** 下一页在飞：加载更多据此禁用，避免重复请求。 */
  pending: boolean;
  onNextPage: () => void;
  onRetry: () => void;
  /** 今天的日期键；缺省按设备本地日期，测试注入固定值。 */
  today?: string;
}

/** 记录标题：主字段的注册表投影；没有主字段时记录 id 是唯一可读标识。 */
function recordTitle(record: CellViewRecord, primaryField: CellViewField | null): ReactNode {
  if (primaryField === null) return record.id;
  return fieldRegistry
    .get(primaryField.type)
    .render(record.values[primaryField.id] ?? null, primaryField);
}

/**
 * 日历视图（票 m2-frontend-14）：按 config.date_field 把记录铺到月网格上，只读呈现。
 * 不做周/日视图、拖拽改期、筛选排序栏（票 17 再评估）；写回与协同留给 W3。
 *
 * 切月不重新取数：分页由页面按 offset 追加（useRecordsPages），这里只在已加载记录上重排，
 * 页脚因此明确写「仅显示已加载 N 条」，让用户知道没加载到的记录可能是哪几天的。
 */
export function CalendarView({
  fields,
  records,
  primaryFieldId,
  config,
  loading,
  error,
  hasNext,
  pending,
  onNextPage,
  onRetry,
  today: todayProp,
}: CalendarViewProps) {
  const today = todayProp ?? todayKey();
  // 初始月份跟今天走；之后的翻月是本地状态，不进入取数参数。
  const [month, setMonth] = useState<CalendarMonth>(() =>
    monthOf(parseCalendarDate(today) ?? todayKey()),
  );
  const [selected, setSelected] = useState<string | null>(null);

  if (loading) return <Skeleton variant="table" />;
  if (error !== null) return <ErrorState message={error} onRetry={onRetry} />;

  const dateField = calendarDateField(fields, config);
  // 没有日期字段就没有可分桶的维度：给空态，不改用别的日期字段猜一个。
  if (dateField === undefined) return <EmptyState title="日历视图未配置日期字段" actions={[]} />;

  const primaryField =
    primaryFieldId === null ? null : (fields.find((field) => field.id === primaryFieldId) ?? null);
  const detailFields = calendarDetailFields(fields, config, dateField.id, primaryFieldId);
  const buckets = calendarBuckets(dateField, records);
  const days = monthGrid(month.year, month.month);
  const weeks: (typeof days)[] = [];
  for (let index = 0; index < CALENDAR_WEEKS; index += 1) {
    weeks.push(days.slice(index * 7, index * 7 + 7));
  }
  const selectedRecords = selected === null ? [] : (buckets.byDate.get(selected) ?? []);

  const changeMonth = (delta: number) => {
    setMonth((current) => shiftMonth(current, delta));
    // 展开的日期已经不在这一屏，面板随之收起。
    setSelected(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => changeMonth(-1)}>
          上个月
        </Button>
        <h2 aria-live="polite" className="min-w-24 text-center text-sm font-medium text-foreground">
          {month.year}年{month.month}月
        </h2>
        <Button variant="outline" size="sm" onClick={() => changeMonth(1)}>
          下个月
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setMonth(monthOf(today));
            setSelected(null);
          }}
        >
          今天
        </Button>
      </div>

      {/* 窄屏横向滚动：列宽由表格自身撑开，不压缩格内文字。 */}
      <div className="min-h-0 flex-1 overflow-x-auto">
        <table className="w-full min-w-3xl table-fixed border-collapse text-sm">
          <thead>
            <tr>
              {WEEKDAY_LABELS.map((label) => (
                <th
                  key={label}
                  scope="col"
                  className="px-2 pb-1 text-xs font-normal text-muted-foreground"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, weekIndex) => (
              <tr key={weekIndex}>
                {week.map((day) => {
                  const dayRecords = buckets.byDate.get(day.date) ?? [];
                  const isSelected = selected === day.date;
                  const isToday = day.date === today;
                  return (
                    <td key={day.date} className="border border-border align-top">
                      <button
                        type="button"
                        aria-label={day.date + "，" + dayRecords.length + " 条记录"}
                        aria-current={isToday ? "date" : undefined}
                        aria-pressed={isSelected}
                        data-outside-month={day.inMonth ? undefined : "true"}
                        onClick={() => {
                          // 空天没有可展开的内容：点它只是收起已展开的那天。
                          setSelected((current) =>
                            current === day.date || dayRecords.length === 0 ? null : day.date,
                          );
                        }}
                        className={cn(
                          "flex h-full w-full flex-col items-start gap-1 p-1 text-left",
                          day.inMonth ? "text-foreground" : "text-muted-foreground",
                          isToday ? "bg-surface-muted font-medium" : "hover:bg-row-hover",
                          isSelected ? "ring-2 ring-ring ring-inset" : "",
                        )}
                      >
                        <span className="flex w-full items-center justify-between gap-1">
                          <span className="tabular-nums">{day.dayOfMonth}</span>
                          {dayRecords.length === 0 ? null : (
                            <span className="tabular-nums text-muted-foreground">
                              {dayRecords.length}
                            </span>
                          )}
                        </span>
                        {dayRecords.length === 0 ? (
                          <span className="text-muted-foreground">-</span>
                        ) : (
                          <span className="flex w-full flex-col gap-0.5">
                            {dayRecords.slice(0, CELL_TITLE_LIMIT).map((record) => (
                              <span key={record.id} className="w-full truncate text-xs">
                                {recordTitle(record, primaryField)}
                              </span>
                            ))}
                          </span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {buckets.unscheduled.length === 0 ? null : (
        <section
          aria-label="未排期"
          className="rounded-md border border-border bg-surface-muted p-2"
        >
          <h3 className="text-sm font-medium text-foreground">未排期</h3>
          <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
            {buckets.unscheduled.map((record) => (
              <li key={record.id} className="truncate">
                {recordTitle(record, primaryField)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {selected === null || selectedRecords.length === 0 ? null : (
        <section
          aria-label={selected + " 的记录"}
          className="rounded-md border border-border bg-panel p-2"
        >
          <h3 className="mb-1 text-sm font-medium text-foreground">{selected}</h3>
          <ul className="flex flex-col gap-1">
            {selectedRecords.map((record) => (
              <li key={record.id} className="flex flex-col gap-0.5 border-t border-border pt-1">
                <span className="truncate text-sm font-medium text-foreground">
                  {recordTitle(record, primaryField)}
                </span>
                <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  {detailFields.map((field) => (
                    <span key={field.id} className="flex items-baseline gap-1">
                      <span className="shrink-0">{field.name}</span>
                      <span className="min-w-0 truncate">
                        {fieldRegistry
                          .get(field.type)
                          .render(record.values[field.id] ?? null, field)}
                      </span>
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
        <p className="text-xs text-muted-foreground">仅显示已加载 {records.length} 条</p>
        {hasNext ? (
          <Button variant="outline" size="sm" disabled={pending} onClick={onNextPage}>
            加载更多
          </Button>
        ) : null}
      </footer>
    </div>
  );
}
