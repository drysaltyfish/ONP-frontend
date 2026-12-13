import { useMemo } from "react";

import type { CalendarConfig } from "@/features/records/calendar";
import { CalendarView } from "@/features/records/CalendarView";
import { ViewBar, type ViewBarProps } from "@/features/records/ViewBar";
import { ViewWarnings } from "@/features/records/ViewWarnings";
import { toViewModel } from "@/grid/adapters/dto";
import { useRecordsPages } from "@/hooks/useRecordsPages";
import type { Field } from "@/lib/contract";

export interface CalendarRecordsProps {
  tableId: string;
  viewId: string;
  /** 当前视图配置的日历子集：日期字段与展开列表的字段都来自它（视图是配置的唯一权威）。 */
  config: CalendarConfig | undefined;
  /** 查询形状（筛选 + 排序的序列化）：它一变，日历回到第一页。 */
  queryShape: string;
  /** 表级字段：日期字段、主字段与展开列表的字段声明都从这里取。 */
  fields: readonly Field[];
  fieldsLoading: boolean;
  fieldsError: string | null;
  /** 视图入口：日历顶部保留切换与维护入口，页面 chrome 不随渲染器变化。 */
  views: ViewBarProps;
  /** 表级字段的失败重试：日历取数自己重试，两边原因不互相吞掉。 */
  onRetry: () => void;
}

/**
 * 日历的数据编排（票 m2-frontend-14）：把「按视图取数 + 契约字段/记录」翻译成日历要的视图模型。
 * 分页走 useRecordsPages（offset 追加）：切月不重新取数，页脚的「加载更多」才是唯一的取数入口。
 */
export function CalendarRecords({
  tableId,
  viewId,
  config,
  queryShape,
  fields,
  fieldsLoading,
  fieldsError,
  views,
  onRetry,
}: CalendarRecordsProps) {
  // 查询形状与表格同一条规则（由页面派生并传入）：筛选 + 排序变了就回到第一页。
  const calendar = useRecordsPages(tableId, {
    viewId,
    enabled: !fieldsLoading,
    configRevision: queryShape,
  });
  // 契约 DTO → 单元格视图模型走与表格相同的 adapter：格子与展开列表复用注册表的渲染。
  const model = useMemo(
    () => toViewModel([...fields], calendar.records, { readOnlyReason: null }),
    [fields, calendar.records],
  );
  const primaryFieldId = fields.find((field) => field.is_primary === true)?.id ?? null;

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-3">
      <ViewBar {...views} />
      <ViewWarnings warnings={calendar.warnings} />
      <CalendarView
        fields={model.fields}
        records={model.records}
        primaryFieldId={primaryFieldId}
        config={config ?? null}
        loading={fieldsLoading || calendar.loading}
        error={fieldsError ?? calendar.error?.message ?? null}
        hasNext={calendar.hasNext}
        pending={calendar.pending}
        onNextPage={calendar.nextPage}
        onRetry={() => {
          // 字段与记录都可能是失败原因：两边都重取，恢复后界面回到原处。
          calendar.reload();
          onRetry();
        }}
      />
    </div>
  );
}
