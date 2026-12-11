import { Grid } from "@/components/grid/Grid";
import { Notice } from "@/components/common/Notice";
import { Button } from "@/components/ui/button";
import type { GridField, GridRecord } from "@/features/grid/types";

export interface RecordsViewProps {
  fields: GridField[];
  records: GridRecord[];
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
  onCellCommit: (recordId: string, fieldId: string, value: string) => void;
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
}: RecordsViewProps) {
  if (loading) {
    return <output className="text-sm text-muted-foreground">加载中</output>;
  }

  if (error !== null) {
    return (
      <div className="flex flex-col items-start gap-2">
        <Notice tone="destructive" title="加载失败">
          {error}
        </Notice>
        <Button variant="outline" size="sm" onClick={onRetry}>
          重试
        </Button>
      </div>
    );
  }

  if (empty) return null;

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
      <Grid fields={fields} records={records} onCommit={onCellCommit} />
    </div>
  );
}
