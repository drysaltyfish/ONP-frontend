import { useMemo } from "react";

import type { GanttConfig } from "@/features/records/gantt";
import { GanttView } from "@/features/records/GanttView";
import { ViewBar, type ViewBarProps } from "@/features/records/ViewBar";
import { ViewWarnings } from "@/features/records/ViewWarnings";
import { toViewModel } from "@/grid/adapters/dto";
import { useRecordsPages } from "@/hooks/useRecordsPages";
import type { Field } from "@/lib/contract";

export interface GanttRecordsProps {
  tableId: string;
  viewId: string;
  /** 当前视图配置的甘特子集：起止字段来自它（视图是配置的唯一权威）。 */
  config: GanttConfig | undefined;
  /** 查询形状（筛选 + 排序的序列化）：它一变，甘特回到第一页。 */
  queryShape: string;
  /** 表级字段：起止日期字段与主字段标题的声明都从这里取。 */
  fields: readonly Field[];
  fieldsLoading: boolean;
  fieldsError: string | null;
  /** 视图入口：甘特顶部保留切换与维护入口，页面 chrome 不随渲染器变化。 */
  views: ViewBarProps;
  /** 表级字段的失败重试：甘特取数自己重试，两边原因不互相吞掉。 */
  onRetry: () => void;
}

/**
 * 甘特的数据编排（票 m2-frontend-15）：把「按视图取数 + 契约字段/记录」翻译成甘特要的视图模型。
 * 分页走 useRecordsPages（offset 追加）：后端没有时间窗口参数，翻页是扩展窗口的唯一入口，
 * 页脚的「加载更多」因此也是唯一取数入口。
 */
export function GanttRecords({
  tableId,
  viewId,
  config,
  queryShape,
  fields,
  fieldsLoading,
  fieldsError,
  views,
  onRetry,
}: GanttRecordsProps) {
  // 查询形状与表格同一条规则（由页面派生并传入）：筛选 + 排序变了就回到第一页。
  const gantt = useRecordsPages(tableId, {
    viewId,
    enabled: !fieldsLoading,
    configRevision: queryShape,
  });
  // 契约 DTO → 单元格视图模型走与表格相同的 adapter：左侧标题复用注册表的投影。
  const model = useMemo(
    () => toViewModel([...fields], gantt.records, { readOnlyReason: null }),
    [fields, gantt.records],
  );
  const primaryFieldId = fields.find((field) => field.is_primary === true)?.id ?? null;

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-3">
      <ViewBar {...views} />
      <ViewWarnings warnings={gantt.warnings} />
      <GanttView
        fields={model.fields}
        records={model.records}
        primaryFieldId={primaryFieldId}
        config={config ?? null}
        total={gantt.total}
        loading={fieldsLoading || gantt.loading}
        error={fieldsError ?? gantt.error?.message ?? null}
        hasNext={gantt.hasNext}
        pending={gantt.pending}
        onNextPage={gantt.nextPage}
        onRetry={() => {
          // 字段与记录都可能是失败原因：两边都重取，恢复后界面回到原处。
          gantt.reload();
          onRetry();
        }}
      />
    </div>
  );
}
