import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { TableSkeleton } from "@/components/common/TableSkeleton";
import { RecordsToolbar } from "@/features/records/RecordsToolbar";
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

interface WriteFeedback {
  /** 视觉 Toast 的完整文案：原因 + 后果。 */
  toast: string;
  /** 可访问播报：简短说明，不与 Toast 逐字重复。 */
  announcement: string;
}

function feedbackOf(conflict: string | null, writeError: string | null): WriteFeedback | null {
  if (conflict !== null) {
    return {
      toast: "写入冲突：" + conflict + "，已重新载入当前页",
      announcement: "写入冲突，已重新载入当前页",
    };
  }
  if (writeError !== null) {
    return {
      toast: "写入失败：" + writeError + "，已重新载入当前页",
      announcement: "写入失败，已重新载入当前页",
    };
  }
  return null;
}

/**
 * 写入冲突与失败是一次性事件：视觉走 Toast，可访问播报由 sr-only 的 output 承担（票 ui-foundation-09）。
 * 同一条原因只提示一次——StrictMode 会重复执行副作用。
 */
function useWriteFeedback(
  conflict: string | null,
  writeError: string | null,
): WriteFeedback | null {
  const feedback = feedbackOf(conflict, writeError);
  const toastMessage = feedback?.toast ?? null;
  const lastToast = useRef<string | null>(null);

  useEffect(() => {
    if (lastToast.current === toastMessage) return;
    lastToast.current = toastMessage;
    if (toastMessage !== null) toast.error(toastMessage);
  }, [toastMessage]);

  return feedback;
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
  const writeFeedback = useWriteFeedback(conflict, writeError);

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
      {writeFeedback === null ? null : (
        <output className="sr-only">{writeFeedback.announcement}</output>
      )}
      <RecordsToolbar
        readOnlyReason={readOnlyReason}
        canEnableWrite={canEnableWrite}
        onEnableWrite={onEnableWrite}
        hasNext={hasNext}
        onNextPage={onNextPage}
      />
      <Grid fields={fields} records={records} onCellCommit={onCellCommit} />
    </div>
  );
}
