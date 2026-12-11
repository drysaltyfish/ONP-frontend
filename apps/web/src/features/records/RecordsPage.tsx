import { useCallback, useMemo, useState } from "react";
import { useParams } from "react-router";

import { RecordsView } from "@/features/records/RecordsView";
import type { CellCommitIntent } from "@/grid/session";
import { buildRecordsModel } from "@/features/records/model";
import { useCellWrite } from "@/hooks/useCellWrite";
import { useFields } from "@/hooks/useFields";
import { useRecords } from "@/hooks/useRecords";

/** 记录页：只做编排，数据来自 hooks，展示交给 RecordsView。 */
export function RecordsPage() {
  const { tableId = "" } = useParams();
  const fields = useFields(tableId);
  const records = useRecords(tableId);
  const write = useCellWrite(tableId);
  const { writeCell } = write;
  const [trialWrite, setTrialWrite] = useState(false);

  const model = useMemo(
    () =>
      buildRecordsModel(fields.fields, records.records, {
        writeEnabled: trialWrite,
        readOnlyReason: write.readOnlyReason,
      }),
    [fields.fields, records.records, trialWrite, write.readOnlyReason],
  );

  const onCellCommit = useCallback(
    (intent: CellCommitIntent) =>
      writeCell(intent.recordId, model.versions.get(intent.recordId), intent.fieldId, intent.value),
    [model.versions, writeCell],
  );

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-5xl flex-col gap-4 px-4 py-10">
      <h1 className="text-2xl font-semibold text-foreground">记录</h1>
      <RecordsView
        fields={model.fields}
        records={model.records}
        loading={fields.loading || records.loading}
        error={fields.error?.message ?? records.error?.message ?? null}
        empty={records.records.length === 0}
        readOnlyReason={write.readOnlyReason}
        conflict={write.conflict}
        writeError={write.error}
        canEnableWrite={write.readOnlyReason === null && !trialWrite}
        onEnableWrite={() => setTrialWrite(true)}
        onRetry={() => {
          fields.reload();
          records.reload();
        }}
        onNextPage={records.nextPage}
        hasNext={records.hasNext}
        onCellCommit={onCellCommit}
      />
    </main>
  );
}
