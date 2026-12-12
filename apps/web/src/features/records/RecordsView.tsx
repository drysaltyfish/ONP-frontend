import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Notice } from "@/components/common/Notice";
import { TableSkeleton } from "@/components/common/TableSkeleton";
import { Button } from "@/components/ui/button";
import { Grid, type CellCommitHandler } from "@/grid/Grid";
import type { CellViewField, CellViewRecord } from "@/grid/types";

export interface RecordsViewProps {
  fields: CellViewField[];
  records: CellViewRecord[];
  loading: boolean;
  error: string | null;
  empty: boolean;
  readOnlyReason: string | null;
  conflict: string | null;
  writeError: string | null;
  canEnableWrite: boolean;
  onEnableWrite: () => void;
  onRetry: () => void;
  onNextPage: () => void;
  hasNext: boolean;
  onCellCommit: CellCommitHandler;
  /** 空表入口：页面给动作（后端未就绪时只回提示），展示壳不判断后端能力。 */
  onCreateRecord: () => void;
  onImport: () => void;
  emptyHint?: string | null;
}

/** 记录页的展示壳：只接收数据与回调（约定第 1 条），加载 / 错误 / 空三态都在这里。 */
export function RecordsView({
  fields,
  records,
  loading,
  error,
  empty,
  readOnlyReason,
  conflict,
  writeError,
  canEnableWrite,
  onEnableWrite,
  onRetry,
  onNextPage,
  hasNext,
  onCellCommit,
  onCreateRecord,
  onImport,
  emptyHint = null,
}: RecordsViewProps) {
  if (loading) return <TableSkeleton />;

  if (error !== null) return <ErrorState message={error} onRetry={onRetry} />;

  // 空表不是空白页：给标题与入口（用户故事 5）。
  if (empty) {
    return (
      <EmptyState
        title="没有记录"
        actions={[
          { label: "新建记录", onSelect: onCreateRecord },
          { label: "导入", onSelect: onImport },
        ]}
        hint={emptyHint}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {readOnlyReason === null ? null : (
        <Notice tone="info" title="只读">
          {readOnlyReason}
        </Notice>
      )}
      {conflict === null ? null : (
        <Notice tone="destructive" title="写入冲突">
          {conflict}，已重新载入当前页
        </Notice>
      )}
      {writeError === null ? null : (
        <Notice tone="destructive" title="写入失败">
          {writeError}
        </Notice>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {canEnableWrite ? (
          <Button variant="outline" size="sm" onClick={onEnableWrite}>
            试写
          </Button>
        ) : null}
        <Button variant="outline" size="sm" disabled={!hasNext} onClick={onNextPage}>
          下一页
        </Button>
      </div>
      <Grid fields={fields} records={records} onCellCommit={onCellCommit} />
    </div>
  );
}
