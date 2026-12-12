import { useCallback, useMemo, useState } from "react";
import { useParams } from "react-router";

import { useNarrowScreen } from "@/components/shell/useNarrowScreen";
import { RecordsView } from "@/features/records/RecordsView";
import { toViewModel } from "@/grid/adapters/dto";
import type { CellCommitIntent } from "@/grid/session";
import { useCellWrite } from "@/hooks/useCellWrite";
import { useFields } from "@/hooks/useFields";
import { useRecords } from "@/hooks/useRecords";

// 新建与导入要等后端能力（docs/backend-gaps.md）：当前只提示，不发请求。
const CREATE_HINT = "新建记录尚未接入后端";
const IMPORT_HINT = "导入尚未接入后端";

/** 记录页：只做编排，数据来自 hooks，展示交给 RecordsView。 */
export function RecordsPage() {
  const { tableId = "" } = useParams();
  const narrow = useNarrowScreen();
  const fields = useFields(tableId);
  const records = useRecords(tableId);
  const write = useCellWrite(tableId);
  const { writeCell } = write;
  const [trialWrite, setTrialWrite] = useState(false);
  const [emptyHint, setEmptyHint] = useState<string | null>(null);

  const model = useMemo(
    () =>
      toViewModel(fields.fields, records.records, {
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
    <div className="flex min-h-0 w-full flex-1 flex-col gap-4 px-4 py-4">
      <RecordsView
        fields={model.fields}
        records={model.records}
        loading={fields.loading || records.loading}
        error={fields.error?.message ?? records.error?.message ?? null}
        empty={records.records.length === 0}
        narrow={narrow}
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
        onCreateRecord={() => setEmptyHint(CREATE_HINT)}
        onImport={() => setEmptyHint(IMPORT_HINT)}
        emptyHint={emptyHint}
      />
    </div>
  );
}
