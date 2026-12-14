import { useEffect, useMemo, useState } from "react";

import { Notice } from "@/components/common/Notice";
import { AppButton } from "@/components/common/AppButton";
import { useFrameLatency } from "@/features/grid/useFrameLatency";
import { useGridRecordStore } from "@/features/grid/useGridRecordStore";
import { createMockGrid } from "@/grid/adapters/mock";
import { Grid } from "@/grid/Grid";
import { percentile } from "@/grid/perf";

const RECORD_COUNT = 10000;

export function GridPocPage() {
  const mock = useMemo(() => createMockGrid(RECORD_COUNT), []);
  const { records, commit } = useGridRecordStore(mock.records);
  const { samples, markScroll, reset } = useFrameLatency();
  const [firstFrameMs, setFirstFrameMs] = useState(0);

  useEffect(() => {
    const startedAt = performance.now();
    const frame = requestAnimationFrame(() => {
      setFirstFrameMs(performance.now() - startedAt);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const p50 = percentile(samples, 50);
  const p95 = percentile(samples, 95);

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-5xl flex-col gap-4 px-4 py-8">
      <h1 className="text-xl font-semibold text-foreground">网格内核 PoC</h1>
      <Notice tone="info" title="样本说明">
        10000 行只读数据；双击或 Enter 进入编辑，Esc 取消。第 50
        的倍数行是行级只读，备注列是字段级只读。
      </Notice>
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <span>行数 {records.length}</span>
        <span>首帧 {firstFrameMs.toFixed(1)} ms</span>
        <span>
          帧延迟 p50 {p50.toFixed(1)} ms / p95 {p95.toFixed(1)} ms（样本 {samples.length}）
        </span>
        <AppButton variant="outline" size="sm" onClick={reset}>
          重置样本
        </AppButton>
      </div>
      <Grid
        fields={mock.fields}
        records={records}
        onCellCommit={commit}
        onScrollSample={markScroll}
      />
    </main>
  );
}
