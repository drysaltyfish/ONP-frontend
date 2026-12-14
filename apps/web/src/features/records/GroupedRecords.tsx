import { useId, useMemo, useState, type ReactNode } from "react";

import { COMPACT_CONTROL_CLASS } from "@/components/common/controlClass";
import { FilterSortBar, type FilterSortBarProps } from "@/features/records/FilterSortBar";
import { GroupConfigBar, type GroupConfigProps } from "@/features/records/GroupConfigBar";
import { buildGroups, sumsByGroupKey } from "@/features/records/grouping";
import { GroupedView } from "@/features/records/GroupedView";
import { RecordsToolbar } from "@/features/records/RecordsToolbar";
import { ViewBar, type ViewBarProps } from "@/features/records/ViewBar";
import { ViewConfigSheet } from "@/features/records/ViewConfigSheet";
import { toViewModel } from "@/grid/adapters/dto";
import {
  densityForRowHeight,
  layoutViewFields,
  type ViewFieldEntry,
} from "@/grid/adapters/view-model";
import { useAggregate } from "@/hooks/useAggregate";
import { useRecords } from "@/hooks/useRecords";
import type { Field, Filter } from "@/lib/contract";

/** 本模块消费的视图配置子集：分组、列与行高；筛选排序由页面解析后以面板 props 传入。 */
export interface GroupedRecordsConfig {
  group?: readonly string[];
  fields?: readonly ViewFieldEntry[];
  row_height?: "short" | "medium" | "tall";
}

export interface GroupedRecordsProps {
  tableId: string;
  viewId: string;
  /** 当前视图配置：group 决定分组维度，fields 决定列序、显隐与宽度（视图是配置的唯一权威）。 */
  config: GroupedRecordsConfig | undefined;
  /** 当前视图筛选：分组小计与组头条数必须同一口径（票 16 收口）。 */
  filter?: Filter;
  /** 查询形状（筛选 + 排序 + 分组）：它一变，分组视图回到第一页。 */
  queryShape: string;
  /** 表级字段：分组字段的解析与列模型都从这里来。 */
  fields: readonly Field[];
  fieldsLoading: boolean;
  fieldsError: string | null;
  /** 视图入口：分组视图顶部保留切换与维护入口，页面 chrome 不随渲染器变化。 */
  views: ViewBarProps;
  /** 筛选与排序面板；null 表示没有当前视图配置可写。 */
  query: Omit<FilterSortBarProps, "narrow"> | null;
  /**
   * 分组入口（ui-improve-15）：分组视图自己也要留着它，否则应用分组之后没有任何入口能清空，
   * 用户被锁在分组视图里。null 表示没有当前视图可写。
   */
  group?: GroupConfigProps | null;
  /** 面板重挂标识：换视图或配置变化后草稿归零。 */
  queryRevision: string;
  narrow: boolean;
  /** 表级字段失败的重试：与记录取数各自重试，两边原因不互相吞掉。 */
  onRetry: () => void;
}

const NO_GROUP: readonly string[] = [];
const EMPTY_SUMS: ReadonlyMap<string, number | null> = new Map();

/**
 * 分组视图的数据编排（票 m2-frontend-16）：把「按视图取数 + 分组摘要 + 聚合小计」
 * 翻译成 GroupedView 要的组树与列，分页沿用 useRecords 的 offset 路径。
 *
 * 为什么不用 useRecordsPages（看板那条追加路径）：分组视图要的是「当前页」——
 * 翻页换掉整页记录，组头跟着这一页的 items 重排；追加会把两页的组混在一起。
 *
 * 汇总字段是会话内选择（不落库）：换视图即清空，避免把上一张表的字段 id 带过来。
 */
export function GroupedRecords({
  tableId,
  viewId,
  config,
  filter,
  queryShape,
  fields,
  fieldsLoading,
  fieldsError,
  views,
  query,
  group = null,
  queryRevision,
  narrow,
  onRetry,
}: GroupedRecordsProps) {
  const statusId = useId();
  const records = useRecords(tableId, {
    viewId,
    enabled: !fieldsLoading,
    configRevision: queryShape,
    // 分组 + cursor 后端一律 422（docs/views.md「分页」）：翻页只看 total。
    offsetOnly: true,
  });

  // 契约 DTO → 单元格视图模型走与表格相同的 adapter：组名、单元格与小计共用注册表的投影。
  const model = useMemo(
    () => toViewModel([...fields], records.records, { readOnlyReason: null }),
    [fields, records.records],
  );
  const columns = useMemo(() => layoutViewFields(model.fields, config), [model.fields, config]);

  // 只按本表现行字段分组：配置里指向已删字段的维度由服务端 warnings 说明（buildGroups 同一条降级）。
  const configuredGroup = config?.group ?? NO_GROUP;
  const groupIds = useMemo(() => {
    const known = new Set(fields.map((field) => field.id));
    return configuredGroup.filter((fieldId) => known.has(fieldId)).slice(0, 2);
  }, [configuredGroup, fields]);
  const groups = useMemo(
    () => buildGroups(model.fields, groupIds, model.records, records.groups),
    [groupIds, model.fields, model.records, records.groups],
  );

  // 汇总字段只在数值字段里选：后端的 sum 只接受 number 字段（docs/queries.md「聚合与分组」）。
  const numericFields = useMemo(
    () => model.fields.filter((field) => field.type === "number"),
    [model.fields],
  );
  const [summary, setSummary] = useState<{ viewId: string; fieldId: string | null }>({
    viewId,
    fieldId: null,
  });
  // 换视图重置会话内的汇总选择：字段 id 属于上一张表的列，带过去只会变成无效值。
  if (summary.viewId !== viewId) setSummary({ viewId, fieldId: null });
  const summaryFieldId = summary.viewId === viewId ? summary.fieldId : null;
  const summaryField = numericFields.find((field) => field.id === summaryFieldId) ?? null;

  const aggregate = useAggregate(tableId, {
    groupBy: groupIds,
    field: summaryField?.id ?? null,
    filter,
    enabled: !fieldsLoading,
  });
  const sums = useMemo(
    () =>
      summaryField === null
        ? EMPTY_SUMS
        : sumsByGroupKey(groupIds, aggregate.buckets, summaryField.id),
    [aggregate.buckets, groupIds, summaryField],
  );

  const summarySelect =
    numericFields.length === 0 ? null : (
      <label className="flex items-center gap-1 text-xs text-muted-foreground">
        汇总字段
        <select
          aria-label="汇总字段"
          className={COMPACT_CONTROL_CLASS + " w-auto"}
          value={summaryFieldId ?? ""}
          onChange={(event) => {
            const next = event.target.value;
            setSummary({ viewId, fieldId: next === "" ? null : next });
          }}
        >
          <option value="">不汇总</option>
          {numericFields.map((field) => (
            <option key={field.id} value={field.id}>
              {field.name}
            </option>
          ))}
        </select>
      </label>
    );

  const viewBar = <ViewBar {...views} />;
  const filterBar =
    query === null ? null : <FilterSortBar key={queryRevision} {...query} narrow={narrow} />;
  const leading = (
    <div className="flex flex-wrap items-center gap-2">
      {viewBar}
      {filterBar}
      {group === null ? null : <GroupConfigBar {...group} />}
      {summarySelect}
    </div>
  );
  const toolbar = (leadingNode: ReactNode) => (
    <RecordsToolbar
      statusId={statusId}
      readOnlyReason={null}
      hasNext={records.hasNext}
      onNextPage={records.nextPage}
      leading={leadingNode}
    />
  );

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-3">
      {narrow ? (
        <div className="flex items-center justify-end">
          <ViewConfigSheet>
            <div className="flex flex-col gap-4">
              {viewBar}
              {filterBar}
              {group === null ? null : <GroupConfigBar {...group} />}
              {summarySelect}
              {toolbar(null)}
            </div>
          </ViewConfigSheet>
        </div>
      ) : (
        toolbar(leading)
      )}
      <GroupedView
        columns={columns}
        groups={groups}
        records={model.records}
        viewId={viewId}
        summaryField={summaryField}
        summarySums={sums}
        summaryLoading={aggregate.loading}
        summaryError={aggregate.error?.message ?? null}
        groupsTruncated={records.groupsTruncated}
        warnings={records.warnings}
        loading={fieldsLoading || records.loading}
        error={fieldsError ?? records.error?.message ?? null}
        empty={records.records.length === 0}
        density={densityForRowHeight(config?.row_height)}
        onRetry={() => {
          records.reload();
          onRetry();
        }}
      />
    </div>
  );
}
