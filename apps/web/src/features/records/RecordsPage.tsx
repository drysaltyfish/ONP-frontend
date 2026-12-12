import { useCallback, useMemo, useState } from "react";
import { useParams } from "react-router";

import { useNarrowScreen } from "@/components/shell/useNarrowScreen";
import { RecordsView } from "@/features/records/RecordsView";
import type { ViewBarProps } from "@/features/records/ViewBar";
import { useGridAreaHeight } from "@/features/records/useGridAreaHeight";
import { toViewModel } from "@/grid/adapters/dto";
import { densityForRowHeight, layoutViewFields } from "@/grid/adapters/view-model";
import type { CellCommitIntent } from "@/grid/session";
import { useCellWrite } from "@/hooks/useCellWrite";
import { useFields } from "@/hooks/useFields";
import { useRecords } from "@/hooks/useRecords";
import { useViews } from "@/hooks/useViews";

// 新建与导入要等后端能力（docs/backend-gaps.md）：当前只提示，不发请求。
const CREATE_HINT = "新建记录尚未接入后端";
const IMPORT_HINT = "导入尚未接入后端";

/**
 * 列宽是本次会话内的东西：字段 id → 像素。视图配置里的 width 是权威（服务端视图），
 * 会话宽度只覆盖它并随网格重挂清空；写回属于票 08。
 */
interface ColumnWidths {
  /** 会话宽度所属的网格：视图 id，没有视图时是表 id。 */
  scope: string;
  widths: Record<string, number>;
}

/** 未在当前网格调过宽度时的稳定空表：对象字面量会让下游 useMemo 每渲染都重算。 */
const NO_WIDTHS: Record<string, number> = {};

/** 记录页：只做编排，数据来自 hooks，展示交给 RecordsView。 */
export function RecordsPage() {
  const { tableId = "" } = useParams();
  const narrow = useNarrowScreen();
  const fields = useFields(tableId);
  const views = useViews(tableId);
  const currentViewId = views.current?.id ?? null;
  // 视图列表到位前先不取记录：取数入口还没定，先按表格取一次会白跑同一页。
  const records = useRecords(tableId, { viewId: currentViewId, enabled: !views.loading });
  const write = useCellWrite(tableId);
  const { writeCell } = write;
  const [emptyHint, setEmptyHint] = useState<string | null>(null);
  // 网格身份：换表与换视图都重挂，本地列宽覆盖与选区不跨网格残留（票 m2-frontend-06）。
  const gridKey = currentViewId ?? tableId;
  // 宽度与视口高度都归页面持有：网格只发变更事件、按传入高度定高（票 ui-foundation-07/08）。
  const [columnWidths, setColumnWidths] = useState<ColumnWidths>(() => ({
    scope: tableId,
    widths: {},
  }));
  const { gridAreaRef, height: viewportHeight } = useGridAreaHeight();

  // 网格身份一变（换表或换视图）就丢掉上一网格的会话列宽：视图配置里的 width 才是权威，
  // 拖动后的写回属于票 08；在本页里按「换网格即作废」处理，和换表的行为保持一致。
  // 渲染期间调整 state 是 React 对「props 变化时重置 state」的推荐写法，比 effect 少一帧旧值。
  if (columnWidths.scope !== gridKey) {
    setColumnWidths({ scope: gridKey, widths: {} });
  }

  const widths = useMemo(
    () => (columnWidths.scope === gridKey ? columnWidths.widths : NO_WIDTHS),
    [columnWidths, gridKey],
  );
  const onColumnResize = useCallback(
    (fieldId: string, width: number) => {
      setColumnWidths((current) => ({
        scope: gridKey,
        widths: { ...(current.scope === gridKey ? current.widths : {}), [fieldId]: width },
      }));
    },
    [gridKey],
  );

  // 可写性未知不进视图模型：未知按可写处理，只有 403 之后整表才带原因（docs/adr/0010）。
  const model = useMemo(
    () => toViewModel(fields.fields, records.records, { readOnlyReason: write.readOnlyReason }),
    [fields.fields, records.records, write.readOnlyReason],
  );

  const viewConfig = views.current?.config;
  // 视图配置决定列序、显隐与宽度；会话内拖动过的列宽最后覆盖，受控值才不会被本地覆盖遮蔽。
  const gridFields = useMemo(() => {
    const laidOut = layoutViewFields(model.fields, viewConfig);
    return laidOut.map((field) =>
      widths[field.id] === undefined ? field : { ...field, width: widths[field.id] },
    );
  }, [model.fields, viewConfig, widths]);

  const density = densityForRowHeight(views.current?.config?.row_height);

  const viewPanel: ViewBarProps = {
    views: views.gridViews.map((view) => ({ id: view.id, name: view.name ?? view.id })),
    currentId: currentViewId,
    busy: views.mutating,
    error: views.mutationError ?? views.error?.message ?? null,
    onRetry: views.reload,
    onSelect: views.select,
    onCreate: (name) => {
      void views.createGridView(name);
    },
    onRename: (viewId, name) => {
      void views.renameView(viewId, name);
    },
    onDelete: (viewId) => {
      void views.deleteView(viewId);
    },
  };

  const onCellCommit = useCallback(
    (intent: CellCommitIntent) =>
      writeCell(intent.recordId, model.versions.get(intent.recordId), intent.fieldId, intent.value),
    [model.versions, writeCell],
  );

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-4 px-4 py-4">
      <RecordsView
        // 换表换视图换网格的 key：本地宽度覆盖与选区随网格归零（Grid 不带表标识）。
        gridKey={gridKey}
        views={viewPanel}
        density={density}
        fields={gridFields}
        records={model.records}
        loading={fields.loading || records.loading || views.loading}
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
          views.reload();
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
