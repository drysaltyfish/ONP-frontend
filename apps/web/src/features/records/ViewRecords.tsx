import type { ComponentType } from "react";
import { useMemo, useState } from "react";

import { FilterSortBar, type FilterSortBarProps } from "@/features/records/FilterSortBar";
import { RecordDetailSheet } from "@/features/records/RecordDetailSheet";
import { ViewBar, type ViewBarProps } from "@/features/records/ViewBar";
import { ViewConfigSheet } from "@/features/records/ViewConfigSheet";
import { ViewWarnings } from "@/features/records/ViewWarnings";
import type { ViewRenderConfig, ViewRendererProps } from "@/features/records/viewTypes";
import { toViewModel } from "@/grid/adapters/dto";
import { useRecordsPages } from "@/hooks/useRecordsPages";
import type { Field } from "@/lib/contract";

export interface ViewRecordsProps {
  tableId: string;
  viewId: string;
  /** 当前视图配置：各类型渲染器只读它自己那几项（视图是配置的唯一权威）。 */
  config: ViewRenderConfig | undefined;
  /** 查询形状（筛选 + 排序 + 分组的序列化）：它一变，已加载的页回到第一页。 */
  queryShape: string;
  /** 表级字段：主字段标题与各渲染器的字段声明都从这里取。 */
  fields: readonly Field[];
  fieldsLoading: boolean;
  fieldsError: string | null;
  /** 视图入口：切换与维护，容器只负责摆放，不解释语义。 */
  views: ViewBarProps;
  /** 筛选与排序面板；null 表示没有当前视图配置可写。 */
  query: Omit<FilterSortBarProps, "narrow"> | null;
  /** 面板重挂标识：换视图或配置变化后草稿归零。 */
  queryRevision: string;
  /** 窄屏：筛选排序进「视图配置」抽屉，与表格同一形态（约定第 4 条）。 */
  narrow: boolean;
  /** 表级字段的失败重试：与记录取数各自重试，两边原因不互相吞掉。 */
  onRetry: () => void;
  /** 注册表登记的专属渲染器（看板 / 日历 / 甘特）；表格走记录页的主渲染器。 */
  renderer: ComponentType<ViewRendererProps>;
}

/**
 * 非表格视图的统一容器（票 m2-frontend-13/14/15 的取数编排，票 17 收口后合并一处）：
 * 按视图取数（useRecordsPages，offset 追加）→ 契约 DTO 转单元格视图模型 → 交给注册表里的渲染器。
 *
 * 三个视图此前各有一份逐行同形的容器，差别只有渲染器与配置；合成一份之后，
 * 新增视图类型只需要注册渲染器，容器与记录页都不再改。
 */
export function ViewRecords({
  tableId,
  viewId,
  config,
  queryShape,
  fields,
  fieldsLoading,
  fieldsError,
  views,
  query,
  queryRevision,
  narrow,
  onRetry,
  renderer: Renderer,
}: ViewRecordsProps) {
  // 查询形状与表格同一条规则（由页面派生并传入）：筛选 + 排序 + 分组变了就回到第一页。
  const pages = useRecordsPages(tableId, {
    viewId,
    enabled: !fieldsLoading,
    configRevision: queryShape,
  });
  // 契约 DTO → 单元格视图模型走与表格相同的 adapter：卡片、格与条复用注册表的渲染与格式化。
  const model = useMemo(
    () => toViewModel([...fields], pages.records, { readOnlyReason: null }),
    [fields, pages.records],
  );
  const primaryFieldId = fields.find((field) => field.is_primary === true)?.id ?? null;
  // 记录详情（票 ui-improve-13）：看板卡片点开后的一张只读详情，记录从已加载页里取。
  const [detailRecordId, setDetailRecordId] = useState<string | null>(null);
  const detailRecord =
    detailRecordId === null
      ? undefined
      : model.records.find((record) => record.id === detailRecordId);
  const viewBar = <ViewBar {...views} />;
  const filterBar =
    query === null ? null : <FilterSortBar key={queryRevision} {...query} narrow={narrow} />;

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-3">
      {narrow ? (
        <div className="flex items-center justify-end">
          <ViewConfigSheet>
            <div className="flex flex-col gap-4">
              {viewBar}
              {filterBar}
            </div>
          </ViewConfigSheet>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {viewBar}
          {filterBar}
        </div>
      )}
      <ViewWarnings warnings={pages.warnings} />
      <Renderer
        fields={model.fields}
        records={model.records}
        primaryFieldId={primaryFieldId}
        config={config ?? null}
        groupsTruncated={pages.groupsTruncated}
        total={pages.total}
        loading={fieldsLoading || pages.loading}
        error={fieldsError ?? pages.error?.message ?? null}
        hasNext={pages.hasNext}
        pending={pages.pending}
        onNextPage={pages.nextPage}
        onRetry={() => {
          // 字段与记录都可能是失败原因：两边都重取，恢复后界面回到原处。
          pages.reload();
          onRetry();
        }}
        onOpenRecord={setDetailRecordId}
      />
      {detailRecord === undefined ? null : (
        <RecordDetailSheet
          record={detailRecord}
          fields={model.fields}
          primaryFieldId={primaryFieldId}
          onClose={() => setDetailRecordId(null)}
        />
      )}
    </div>
  );
}
