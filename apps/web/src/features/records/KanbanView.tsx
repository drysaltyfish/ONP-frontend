import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Notice } from "@/components/common/Notice";
import { Skeleton } from "@/components/common/Skeleton";
import { AppButton } from "@/components/common/AppButton";
import {
  kanbanCardFields,
  kanbanColumns,
  kanbanGroupField,
  type KanbanConfig,
} from "@/features/records/kanban";
import { recordTitle } from "@/features/records/recordTitle";
import { fieldRegistry } from "@/grid/fields/registry";
import type { CellViewField, CellViewRecord } from "@/grid/types";

export interface KanbanViewProps {
  /** 表级字段：分组字段的选项与卡片正文的字段都从它取。 */
  fields: CellViewField[];
  /** 已加载页的记录；列与计数都从这里分桶，保持「列头数字 = 列里卡片数」。 */
  records: CellViewRecord[];
  /** 主字段 id：卡片标题；没有主字段时退回记录 id。 */
  primaryFieldId: string | null;
  /** 当前视图配置的看板子集：group 决定分列，fields 决定卡片正文。 */
  config: KanbanConfig | null;
  /** 服务端分组摘要被截断：只用于降级提示，不参与计数。 */
  groupsTruncated: boolean;
  loading: boolean;
  error: string | null;
  hasNext: boolean;
  /** 下一页在飞：加载更多据此禁用，避免重复请求。 */
  pending: boolean;
  /** 翻下一页：分页是全局的，任何一列的入口都走同一次请求。 */
  onNextPage: () => void;
  onRetry: () => void;
  /** 点卡片打开记录详情；不传则卡片不可点（与只读展示保持一致）。 */
  onOpenRecord?: (recordId: string) => void;
}

/**
 * 卡片：主字段当标题，正文是按配置顺序的前 3 个可见字段，值交给字段注册表投影。
 * 接了 onOpenRecord 时整张卡是一个按钮——点开的是这条记录的详情，不是某一格。
 */
function KanbanCard({
  record,
  primaryField,
  cardFields,
  onOpenRecord,
}: {
  record: CellViewRecord;
  primaryField: CellViewField | null;
  cardFields: readonly CellViewField[];
  onOpenRecord?: (recordId: string) => void;
}) {
  // 没有主字段时记录 id 是唯一可读标识；有主字段但值为空时注册表会给统一占位（"-"）。
  const title = recordTitle(record, primaryField);
  const body = (
    <>
      <h4 className="truncate text-sm font-medium text-foreground">{title}</h4>
      {cardFields.length === 0 ? null : (
        <div className="flex flex-col gap-0.5">
          {cardFields.map((field) => (
            <div
              key={field.id}
              className="flex min-w-0 items-baseline gap-1 text-xs text-muted-foreground"
            >
              <span className="shrink-0 text-tertiary-foreground">{field.name}</span>
              <span className="min-w-0 flex-1 truncate">
                {fieldRegistry.get(field.type).render(record.values[field.id] ?? null, field)}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );

  return (
    <li className="rounded-md bg-surface shadow-card transition-colors duration-fast hover:bg-surface-hover">
      {onOpenRecord === undefined ? (
        <div className="flex flex-col gap-1 p-3">{body}</div>
      ) : (
        <button
          type="button"
          onClick={() => onOpenRecord(record.id)}
          className="flex w-full flex-col gap-1 rounded-md p-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
        >
          {body}
        </button>
      )}
    </li>
  );
}

/**
 * 看板视图（票 m2-frontend-13）：按分组字段的选项分列，只读呈现。
 * 不做卡片拖拽与字段内联编辑：行序没有模型（后端缺口 G3），写回与协同留给 W3；
 * 点卡片打开记录详情（票 ui-improve-13）：容器负责详情弹层，看板只交出记录 id。
 *
 * 窄屏靠横向滚动：列宽固定，容器横向滚动，不压缩列内卡片。
 */
export function KanbanView({
  fields,
  records,
  primaryFieldId,
  config,
  groupsTruncated,
  loading,
  error,
  hasNext,
  pending,
  onNextPage,
  onRetry,
  onOpenRecord,
}: KanbanViewProps) {
  if (loading) return <Skeleton variant="table" />;
  if (error !== null) return <ErrorState message={error} onRetry={onRetry} />;

  const groupField = kanbanGroupField(fields, config);
  // 没有分组配置就没有可分列的维度：给空态。
  if (groupField === undefined) return <EmptyState title="未配置分组字段" actions={[]} />;
  if (records.length === 0) return <EmptyState title="没有记录" actions={[]} />;

  const primaryField =
    primaryFieldId === null ? null : (fields.find((field) => field.id === primaryFieldId) ?? null);
  const cardFields = kanbanCardFields(fields, config, groupField.id, primaryFieldId);
  const columns = kanbanColumns(groupField, records);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {groupsTruncated ? <Notice tone="info" title="分组摘要已截断" /> : null}
      <div className="min-h-0 flex-1 overflow-x-auto pb-2">
        <div className="flex items-start gap-3">
          {columns.map((column) => (
            <section
              key={column.value ?? "ungrouped"}
              aria-label={column.label}
              className="flex w-64 shrink-0 flex-col gap-2 rounded-md bg-accent p-2"
            >
              <h3 className="flex items-center justify-between gap-2 px-1 text-sm font-medium text-foreground">
                <span className="truncate">{column.label}</span>
                <span className="text-xs tabular-nums text-tertiary-foreground">
                  {"已加载 " + column.cards.length + " 条"}
                </span>
              </h3>
              <ul className="flex flex-col gap-2">
                {column.cards.map((record) => (
                  <KanbanCard
                    key={column.label + ":" + record.id}
                    record={record}
                    primaryField={primaryField}
                    cardFields={cardFields}
                    onOpenRecord={onOpenRecord}
                  />
                ))}
              </ul>
              {/* 空列也保留：选项还在，只是暂时没有卡片；占位符与表格空值同一套（约定第 3 条）。 */}
              {column.cards.length === 0 ? (
                <p className="px-1 py-4 text-center text-xs text-muted-foreground">-</p>
              ) : null}
              {hasNext ? (
                <AppButton
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  aria-label={"加载更多（" + column.label + "）"}
                  onClick={onNextPage}
                >
                  加载更多
                </AppButton>
              ) : null}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
