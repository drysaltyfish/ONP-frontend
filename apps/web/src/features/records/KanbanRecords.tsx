import { useMemo } from "react";

import type { KanbanConfig } from "@/features/records/kanban";
import { KanbanView } from "@/features/records/KanbanView";
import { ViewBar, type ViewBarProps } from "@/features/records/ViewBar";
import { ViewWarnings } from "@/features/records/ViewWarnings";
import { toViewModel } from "@/grid/adapters/dto";
import { useRecordsPages } from "@/hooks/useRecordsPages";
import type { Field } from "@/lib/contract";

export interface KanbanRecordsProps {
  tableId: string;
  viewId: string;
  /** 当前视图配置的看板子集：分组字段与卡片正文都来自它（视图是配置的唯一权威）。 */
  config: KanbanConfig | undefined;
  /** 查询形状（筛选 + 排序的序列化）：它一变，看板回到第一页。 */
  queryShape: string;
  /** 表级字段：分组字段的选项与卡片的字段声明都从这里取。 */
  fields: readonly Field[];
  fieldsLoading: boolean;
  fieldsError: string | null;
  /** 视图入口：看板顶部保留切换与维护入口，页面 chrome 不随渲染器变化。 */
  views: ViewBarProps;
  /** 表级字段的失败重试：看板取数自己重试，两边原因不互相吞掉。 */
  onRetry: () => void;
}

/**
 * 看板的数据编排（票 m2-frontend-13）：把「按视图取数 + 契约字段/记录」翻译成看板要的视图模型。
 * 分页走 useRecordsPages（offset 追加）：分组视图不返回 cursor，翻页是全局的，
 * 列脚「加载更多」触发的是同一次下一页请求，不为每列单独发请求。
 */
export function KanbanRecords({
  tableId,
  viewId,
  config,
  queryShape,
  fields,
  fieldsLoading,
  fieldsError,
  views,
  onRetry,
}: KanbanRecordsProps) {
  // 查询形状与表格同一条规则（由页面派生并传入）：筛选 + 排序变了就回到第一页。
  const board = useRecordsPages(tableId, {
    viewId,
    enabled: !fieldsLoading,
    configRevision: queryShape,
  });
  // 契约 DTO → 单元格视图模型走与表格相同的 adapter：卡片复用注册表的渲染与格式化。
  const model = useMemo(
    () => toViewModel([...fields], board.records, { readOnlyReason: null }),
    [fields, board.records],
  );
  const primaryFieldId = fields.find((field) => field.is_primary === true)?.id ?? null;

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-3">
      <ViewBar {...views} />
      <ViewWarnings warnings={board.warnings} />
      <KanbanView
        fields={model.fields}
        records={model.records}
        primaryFieldId={primaryFieldId}
        config={config ?? null}
        groupsTruncated={board.groupsTruncated}
        loading={fieldsLoading || board.loading}
        error={fieldsError ?? board.error?.message ?? null}
        hasNext={board.hasNext}
        pending={board.pending}
        onNextPage={board.nextPage}
        onRetry={() => {
          // 字段与记录都可能是失败原因：两边都重取，恢复后界面回到原处。
          board.reload();
          onRetry();
        }}
      />
    </div>
  );
}
