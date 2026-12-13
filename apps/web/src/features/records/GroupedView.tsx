import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { Fragment, useState } from "react";

import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Notice } from "@/components/common/Notice";
import { Skeleton } from "@/components/common/Skeleton";
import { groupCountLabel, type GroupNode } from "@/features/records/grouping";
import { ViewWarnings } from "@/features/records/ViewWarnings";
import { clampColumnWidth, DEFAULT_COLUMN_WIDTH } from "@/grid/columns";
import { fieldRegistry } from "@/grid/fields/registry";
import type { CellViewField, CellViewRecord } from "@/grid/types";

export interface GroupedViewProps {
  /** 视图可见列（列序、显隐与宽度已由 config.fields 决定）；组头横跨这一整行的列宽。 */
  columns: readonly CellViewField[];
  /** 按 items 顺序折成的组树（grouping.ts 的纯函数结果）。 */
  groups: readonly GroupNode[];
  /** 本页记录：分组配置降级（组字段被删/不可读）时 groups 为空，仍要平铺显示这些行。 */
  records: readonly CellViewRecord[];
  /** 当前视图 id：折叠状态按它分开记，换视图后不沿用上一视图的折叠。 */
  viewId: string;
  /** 选中的汇总字段；null 表示没有选。 */
  summaryField: CellViewField | null;
  /** 组键 → 求和值；null 表示该组没有数值。 */
  summarySums: ReadonlyMap<string, number | null>;
  summaryLoading: boolean;
  summaryError: string | null;
  /** 服务端分组摘要被截断（超过 1000 组）：只提示，不改变渲染。 */
  groupsTruncated: boolean;
  /** 服务端降级说明（已翻译成可读中文）：至少给一条提示。 */
  warnings: readonly string[];
  loading: boolean;
  error: string | null;
  empty: boolean;
  /** 行高档位（视图的 row_height）：与网格共用同一套密度 token。 */
  density: "compact" | "comfortable";
  onRetry: () => void;
}

/** 稳定的空集合：折叠状态在视图之外时不必每渲染造一个新 Set。 */
const NO_KEYS: ReadonlySet<string> = new Set();

/** 折叠状态带着视图 id：换视图后上一视图的组键不该继续生效。 */
interface FoldState {
  viewId: string;
  keys: ReadonlySet<string>;
}

function columnWidth(field: CellViewField): number {
  return clampColumnWidth(field.width ?? DEFAULT_COLUMN_WIDTH);
}

/** 一条记录行：只读，只有字段注册表的渲染，没有编辑入口、粘贴或行操作。 */
function RecordRow({
  record,
  columns,
}: {
  record: CellViewRecord;
  columns: readonly CellViewField[];
}) {
  return (
    <tr className="h-cell hover:bg-row-hover">
      {columns.map((field) => (
        <td
          key={field.id}
          className="border-b border-r border-border px-3 text-cell text-foreground"
        >
          {fieldRegistry.get(field.type).render(record.values[field.id] ?? null, field)}
        </td>
      ))}
    </tr>
  );
}

/**
 * 分组表格（票 m2-frontend-16）：共享表头 + 组头 + 该组记录行。
 *
 * 只读在这一层落地：单元格只走注册表的只读渲染，不挂编辑、粘贴与行操作——
 * 分组视图的行序由服务端的分组键决定，就地改一行会让它跳组；编辑入口留给未分组视图。
 * 组头横跨整行（colSpan），折叠只收起该组的记录行，组头留在原处。
 */
export function GroupedView({
  columns,
  groups,
  records,
  viewId,
  summaryField,
  summarySums,
  summaryLoading,
  summaryError,
  groupsTruncated,
  warnings,
  loading,
  error,
  empty,
  density,
  onRetry,
}: GroupedViewProps) {
  const [fold, setFold] = useState<FoldState>({ viewId, keys: NO_KEYS });
  // 视图身份变化时重置折叠：渲染期调整 state 是 React 对「props 变化时重置」的推荐写法。
  if (fold.viewId !== viewId) setFold({ viewId, keys: NO_KEYS });
  const folded = fold.viewId === viewId ? fold.keys : NO_KEYS;

  const toggle = (key: string) => {
    setFold((current) => {
      const base = current.viewId === viewId ? current.keys : NO_KEYS;
      const next = new Set(base);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return { viewId, keys: next };
    });
  };

  /** 叶子组的汇总文案：没有选择汇总是空串；加载/失败在组头就地说明，不阻塞记录。 */
  const summaryTextOf = (node: GroupNode): string => {
    if (summaryField === null || node.children.length > 0) return "";
    if (summaryLoading) return "汇总加载中";
    if (summaryError !== null) return "汇总失败";
    const value = summarySums.get(node.key);
    if (value === undefined || value === null) return "小计 -";
    return "小计 " + fieldRegistry.get(summaryField.type).toText(value, summaryField);
  };

  const groupHeader = (node: GroupNode, depth: number) => {
    const collapsed = folded.has(node.key);
    const summary = summaryTextOf(node);
    return (
      <tr key={node.key}>
        <th
          scope="rowgroup"
          colSpan={columns.length}
          aria-label={node.label + "，" + groupCountLabel(node)}
          className="border-b border-border bg-surface-muted text-left font-medium"
        >
          <span
            className={
              depth === 0
                ? "flex items-center gap-2 px-3 py-2"
                : "flex items-center gap-2 py-2 pr-3 pl-7"
            }
          >
            <button
              type="button"
              aria-expanded={!collapsed}
              aria-label={(collapsed ? "展开" : "折叠") + "「" + node.label + "」"}
              onClick={() => toggle(node.key)}
              className="rounded-sm text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
            >
              {collapsed ? (
                <ChevronRightIcon aria-hidden="true" className="size-4" />
              ) : (
                <ChevronDownIcon aria-hidden="true" className="size-4" />
              )}
            </button>
            <span className="text-sm text-foreground">{node.label}</span>
            <span className="text-xs tabular-nums text-muted-foreground">
              {groupCountLabel(node)}
            </span>
            {summary === "" ? null : (
              <span className="ml-auto text-xs tabular-nums text-muted-foreground">{summary}</span>
            )}
          </span>
        </th>
      </tr>
    );
  };

  /** 一个外层组的行序列：外层组头 →（二维）内层组头与记录，或直接是记录。 */
  const groupBody = (outer: GroupNode) => {
    const outerFolded = folded.has(outer.key);
    return (
      <tbody key={outer.key}>
        {groupHeader(outer, 0)}
        {outerFolded
          ? null
          : outer.children.length === 0
            ? outer.records.map((record) => (
                <RecordRow key={record.id} record={record} columns={columns} />
              ))
            : outer.children.map((inner) => {
                const innerFolded = folded.has(inner.key);
                return (
                  <Fragment key={inner.key}>
                    {groupHeader(inner, 1)}
                    {innerFolded
                      ? null
                      : inner.records.map((record) => (
                          <RecordRow key={record.id} record={record} columns={columns} />
                        ))}
                  </Fragment>
                );
              })}
      </tbody>
    );
  };

  const totalWidth = columns.reduce((sum, field) => sum + columnWidth(field), 0);

  let body;
  if (loading) {
    body = <Skeleton variant="table" />;
  } else if (error !== null) {
    body = <ErrorState message={error} onRetry={onRetry} />;
  } else if (empty) {
    // 分组视图只读：空态不提供新建入口，编辑请切回未分组视图。
    body = <EmptyState title="没有记录" actions={[]} />;
  } else {
    body = (
      <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border bg-surface">
        <div className="grid-density" data-density={density}>
          <table
            aria-label="分组记录"
            className="border-collapse"
            style={{ width: totalWidth, tableLayout: "fixed" }}
          >
            <colgroup>
              {columns.map((field) => (
                <col key={field.id} style={{ width: columnWidth(field) }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {columns.map((field) => (
                  <th
                    key={field.id}
                    scope="col"
                    className="sticky top-0 z-panel border-b border-r border-border bg-surface-muted px-3 py-2 text-left text-xs font-medium text-muted-foreground"
                  >
                    {field.name}
                  </th>
                ))}
              </tr>
            </thead>
            {/* 分组配置降级（字段被删/不可读）时 groups 为空：仍按平铺行显示本页记录。 */}
            {groups.length === 0 ? (
              <tbody>
                {records.map((record) => (
                  <RecordRow key={record.id} record={record} columns={columns} />
                ))}
              </tbody>
            ) : (
              groups.map(groupBody)
            )}
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-2">
      {/* 常驻说明：分组视图本期只读，编辑能力留在未分组视图（票面「只读边界」）。 */}
      <Notice tone="info" title="分组视图只读，编辑请切回未分组视图" />
      <ViewWarnings warnings={warnings} />
      {groupsTruncated ? <Notice tone="info" title="分组摘要已截断，仅展示前 1000 组" /> : null}
      {body}
    </div>
  );
}
