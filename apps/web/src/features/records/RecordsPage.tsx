import { useCallback, useMemo, useState } from "react";
import { useParams } from "react-router";

import { useNarrowScreen } from "@/components/shell/useNarrowScreen";
import { RecordsView } from "@/features/records/RecordsView";
import { useGridAreaHeight } from "@/features/records/useGridAreaHeight";
import { toViewModel } from "@/grid/adapters/dto";
import type { CellCommitIntent } from "@/grid/session";
import { useCellWrite } from "@/hooks/useCellWrite";
import { useFields } from "@/hooks/useFields";
import { useRecords } from "@/hooks/useRecords";

// 新建与导入要等后端能力（docs/backend-gaps.md）：当前只提示，不发请求。
const CREATE_HINT = "新建记录尚未接入后端";
const IMPORT_HINT = "导入尚未接入后端";

/** 列宽是本次会话内的东西：字段 id → 像素，换表即作废（后端没有字段宽度，见 README 已知限制）。 */
interface ColumnWidths {
  tableId: string;
  widths: Record<string, number>;
}

/** 未在当前表调过宽度时的稳定空表：对象字面量会让下游 useMemo 每渲染都重算。 */
const NO_WIDTHS: Record<string, number> = {};

/** 记录页：只做编排，数据来自 hooks，展示交给 RecordsView。 */
export function RecordsPage() {
  const { tableId = "" } = useParams();
  const narrow = useNarrowScreen();
  const fields = useFields(tableId);
  const records = useRecords(tableId);
  const write = useCellWrite(tableId);
  const { writeCell } = write;
  const [emptyHint, setEmptyHint] = useState<string | null>(null);
  // 宽度与视口高度都归页面持有：网格只发变更事件、按传入高度定高（票 ui-foundation-07/08）。
  const [columnWidths, setColumnWidths] = useState<ColumnWidths>(() => ({ tableId, widths: {} }));
  const { gridAreaRef, height: viewportHeight } = useGridAreaHeight();

  const widths = useMemo(
    () => (columnWidths.tableId === tableId ? columnWidths.widths : NO_WIDTHS),
    [columnWidths, tableId],
  );
  const onColumnResize = useCallback(
    (fieldId: string, width: number) => {
      // 切表后同名字段不能串宽度：上一张表的读数不参与新表的合并。
      setColumnWidths((current) => ({
        tableId,
        widths: { ...(current.tableId === tableId ? current.widths : {}), [fieldId]: width },
      }));
    },
    [tableId],
  );

  // 可写性未知不进视图模型：未知按可写处理，只有 403 之后整表才带原因（docs/adr/0010）。
  const model = useMemo(
    () => toViewModel(fields.fields, records.records, { readOnlyReason: write.readOnlyReason }),
    [fields.fields, records.records, write.readOnlyReason],
  );

  // 网格只认 fields[].width：把页面持有的宽度并进视图模型，受控值才不会被本地覆盖遮蔽。
  const gridFields = useMemo(
    () =>
      model.fields.map((field) =>
        widths[field.id] === undefined ? field : { ...field, width: widths[field.id] },
      ),
    [model.fields, widths],
  );

  const onCellCommit = useCallback(
    (intent: CellCommitIntent) =>
      writeCell(intent.recordId, model.versions.get(intent.recordId), intent.fieldId, intent.value),
    [model.versions, writeCell],
  );

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-4 px-4 py-4">
      <RecordsView
        // 换表换网格的 key：本地宽度覆盖与选区随表归零（Grid 不带表标识）。
        gridKey={tableId}
        fields={gridFields}
        records={model.records}
        loading={fields.loading || records.loading}
        error={fields.error?.message ?? records.error?.message ?? null}
        empty={records.records.length === 0}
        narrow={narrow}
        readOnlyReason={write.readOnlyReason}
        conflict={write.conflict}
        writeError={write.error}
        feedbackSeq={write.feedbackSeq}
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
        viewportHeight={viewportHeight}
        onColumnResize={onColumnResize}
        gridAreaRef={gridAreaRef}
      />
    </div>
  );
}
