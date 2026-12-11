import { useCallback, useState } from "react";

import type { CellCommitIntent } from "@/grid/session";
import type { CellViewRecord } from "@/grid/types";

/**
 * PoC 页的本地回写 store：提交后立刻把值写进对应记录，行为与旧 Grid 内部覆盖表等价。
 * 纵向切片落地后由数据层 hook 接管（grid-kernel spec 的「覆盖存储搬出组件」）。
 */
export function useGridRecordStore(initialRecords: CellViewRecord[]) {
  const [records, setRecords] = useState(initialRecords);

  const commit = useCallback((intent: CellCommitIntent) => {
    setRecords((previous) => {
      const index = previous.findIndex((record) => record.id === intent.recordId);
      const current = previous[index];
      if (current === undefined) return previous;
      const next = [...previous];
      next[index] = { ...current, values: { ...current.values, [intent.fieldId]: intent.value } };
      return next;
    });
  }, []);

  return { records, commit };
}
