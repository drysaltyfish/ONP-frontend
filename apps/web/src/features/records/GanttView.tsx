// 条的 ARIA 角色由容器承担：bar 是绝对定位的数据图形，<img> 需要 src，二者都用 div 拼装。
// 今天竖线同理：<hr> 的 UA 边框与外边距要逐条覆盖，反而更难保证一条干净的竖线。
/* oxlint-disable jsx-a11y/prefer-tag-over-role */
import { useState } from "react";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Skeleton } from "@/components/common/Skeleton";
import { Button } from "@/components/ui/button";
import {
  GANTT_SCALES,
  GANTT_SCALE_LABELS,
  type GanttConfig,
  type GanttScale,
  ganttAxisWidth,
  ganttBarBox,
  ganttDateFields,
  ganttDayWidth,
  ganttLayout,
  ganttTicks,
  ganttTodayOffset,
} from "@/features/records/gantt";
import { fieldRegistry } from "@/grid/fields/registry";
import type { CellViewField, CellViewRecord } from "@/grid/types";

/** 左侧记录列宽：主字段一行放得下四五个汉字，再宽就挤时间轴。 */
const LANE_WIDTH = 200;
/** 表头与每行的高度：与紧凑密度同一刻度，读起来不跳。 */
const HEADER_HEIGHT = 28;
const ROW_HEIGHT = 32;
/** 条的高度：行高的一半偏下，上下留白比条本身更醒目。 */
const BAR_HEIGHT = 12;

export interface GanttViewProps {
  /** 表级字段：起止日期字段与主字段标题都从它取。 */
  fields: CellViewField[];
  /** 已加载页的记录；窗口与条只在它上面算，切换缩放不重新取数。 */
  records: CellViewRecord[];
  /** 主字段 id：左侧列表的标题；没有主字段时退回记录 id。 */
  primaryFieldId: string | null;
  /** 当前视图配置的甘特子集：start_field 与 end_field 决定时间轴。 */
  config: GanttConfig | null;
  /** 服务端记录总数：页脚写「共 N 条」，缺省时只写已加载条数。 */
  total: number | undefined;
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

/** 当前本地日期键（`YYYY-MM-DD`）：与日历的 todayKey 同一口径，取设备本地年月日。 */
function localTodayKey(): string {
  const now = new Date();
  const pad = (value: number) => (value < 10 ? "0" + value : String(value));
  return now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
}

/**
 * 甘特视图（票 m2-frontend-15）：按 config.start_field 与 config.end_field 画条，只读呈现。
 * 不做拖拽改期、不做依赖箭头、不做关键路径：写回与协同留给 W3。
 *
 * 窗口与条都从已加载页算（后端取数没有时间窗口参数）：翻页只在页脚追加，
 * 左侧记录列粘住不随横滚，窄屏靠横向滚动看完整时间轴（约定第 4 条）。
 */
export function GanttView({
  fields,
  records,
  primaryFieldId,
  config,
  total,
  loading,
  error,
  hasNext,
  pending,
  onNextPage,
  onRetry,
  today: todayProp,
}: GanttViewProps) {
  const [scale, setScale] = useState<GanttScale>("month");
  const today = todayProp ?? localTodayKey();

  if (loading) return <Skeleton variant="table" />;
  if (error !== null) return <ErrorState message={error} onRetry={onRetry} />;

  const dateFields = ganttDateFields(fields, config);
  // 没有起止字段就没有时间轴的语义：给空态，不改用别的日期字段猜一个。
  if (dateFields === null) {
    return <EmptyState title="甘特视图未配置起止日期字段" actions={[]} />;
  }
  if (records.length === 0) return <EmptyState title="没有记录" actions={[]} />;

  const primaryField =
    primaryFieldId === null ? null : (fields.find((field) => field.id === primaryFieldId) ?? null);
  const layout = ganttLayout(records, dateFields.start.id, dateFields.end.id);
  const dayWidth = ganttDayWidth(scale);
  const axisWidth = layout.window === null ? 0 : ganttAxisWidth(layout.window, scale);
  const ticks = layout.window === null ? [] : ganttTicks(layout.window, scale);
  const todayOffset = layout.window === null ? null : ganttTodayOffset(layout.window, today);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">刻度</span>
        {GANTT_SCALES.map((option) => (
          <Button
            key={option}
            variant={scale === option ? "default" : "outline"}
            size="sm"
            aria-pressed={scale === option}
            onClick={() => setScale(option)}
          >
            {GANTT_SCALE_LABELS[option]}
          </Button>
        ))}
        <span className="text-xs tabular-nums text-muted-foreground">
          {layout.bars.length} / {records.length} 条可排期
        </span>
      </div>

      {/* 窄屏横向滚动：时间轴按天撑开，不压缩刻度与条；左侧列 sticky 粘住。 */}
      <div className="min-h-0 flex-1 overflow-x-auto">
        <div style={{ width: LANE_WIDTH + axisWidth }}>
          <div className="flex border-b border-border">
            <div
              className="sticky left-0 z-panel flex shrink-0 items-center bg-panel px-2 text-xs text-muted-foreground"
              style={{ width: LANE_WIDTH, height: HEADER_HEIGHT }}
            >
              记录
            </div>
            <div className="flex" style={{ width: axisWidth }}>
              {ticks.map((tick) => (
                <div
                  key={tick.key}
                  className="shrink-0 truncate border-l border-border px-1 text-xs tabular-nums text-muted-foreground"
                  style={{ width: tick.days * dayWidth, height: HEADER_HEIGHT }}
                >
                  {tick.label}
                </div>
              ))}
            </div>
          </div>

          <div className="relative">
            {/* 今天竖线画在整片行区之上：它表达的是「同一时刻」，不跟着某一行走。 */}
            {todayOffset === null ? null : (
              <div
                role="separator"
                aria-label="今天"
                aria-orientation="vertical"
                className="pointer-events-none absolute inset-y-0 z-panel border-l border-primary"
                style={{ left: LANE_WIDTH + todayOffset * dayWidth }}
              />
            )}
            {layout.bars.map((bar) => {
              const box = ganttBarBox(bar, scale);
              const title = recordTitle(bar.record, primaryField);
              const label = String(title) + " " + bar.start + " → " + bar.end;
              const clipped = bar.clippedStart ? "start" : bar.clippedEnd ? "end" : undefined;
              return (
                <div
                  key={bar.record.id}
                  className="flex border-b border-border last:border-b-0"
                  style={{ height: ROW_HEIGHT }}
                >
                  <div
                    className="sticky left-0 z-panel flex shrink-0 items-center bg-panel px-2"
                    style={{ width: LANE_WIDTH }}
                  >
                    <span className="truncate text-sm text-foreground">{title}</span>
                  </div>
                  <div className="relative shrink-0" style={{ width: axisWidth }}>
                    <div
                      role="img"
                      aria-label={label}
                      title={bar.start + " → " + bar.end}
                      data-clipped={clipped}
                      className="absolute top-1/2 -translate-y-1/2 rounded-sm bg-primary/70"
                      style={{ left: box.left, width: box.width, height: BAR_HEIGHT }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {layout.unscheduled.length === 0 ? null : (
        <section
          aria-label="未排期"
          className="rounded-md border border-border bg-surface-muted p-2"
        >
          <h3 className="text-sm font-medium text-foreground">未排期</h3>
          <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
            {layout.unscheduled.map((item) => (
              <li key={item.record.id} className="flex items-baseline gap-2">
                <span className="truncate">{recordTitle(item.record, primaryField)}</span>
                <span className="shrink-0">{item.reason}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {layout.anomalies.length === 0 ? null : (
        <section aria-label="异常" className="rounded-md border border-border bg-surface-muted p-2">
          <h3 className="text-sm font-medium text-foreground">异常</h3>
          <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
            {layout.anomalies.map((item) => (
              <li key={item.record.id} className="flex items-baseline gap-2">
                <span className="truncate">{recordTitle(item.record, primaryField)}</span>
                <span className="shrink-0">{item.reason}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
        <p className="text-xs text-muted-foreground">
          仅显示已加载 {records.length} 条{total === undefined ? null : "，共 " + total + " 条"}
        </p>
        {hasNext ? (
          <Button variant="outline" size="sm" disabled={pending} onClick={onNextPage}>
            加载更多
          </Button>
        ) : null}
      </footer>
    </div>
  );
}
