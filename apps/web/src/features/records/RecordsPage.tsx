import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";

import { useNarrowScreen } from "@/components/shell/useNarrowScreen";
import { Notice } from "@/components/common/Notice";
import { FieldDialog } from "@/components/fields/FieldDialog";
import {
  columnPatch,
  hideColumn,
  moveColumn,
  showAllColumns,
  withColumnWidth,
} from "@/features/records/columnConfig";
import type { ColumnMenuActions } from "@/features/records/ColumnMenu";
import { createFieldsOf } from "@/features/records/createRecordForm";
import { GroupedRecords } from "@/features/records/GroupedRecords";
import { CollabPresence } from "@/features/records/CollabPresence";
import type { GroupConfigProps } from "@/features/records/GroupConfigBar";
import { groupFieldCandidates, groupFromConfig } from "@/features/records/groupConfig";
import { RecordsView } from "@/features/records/RecordsView";
import type { FilterSortBarProps } from "@/features/records/FilterSortBar";
import { useColumnWrite } from "@/features/records/useColumnWrite";
import { ViewRecords } from "@/features/records/ViewRecords";
import { ViewWarnings } from "@/features/records/ViewWarnings";
import { implementedViewTypes, viewTypeOf } from "@/features/records/viewTypes";
import type { ViewBarProps } from "@/features/records/ViewBar";
import { useGridAreaHeight } from "@/features/records/useGridAreaHeight";
import { toViewModel } from "@/grid/adapters/dto";
import type { GridPaste } from "@/grid/Grid";
import {
  type ColumnConfigEntry,
  columnConfigEntries,
  densityForRowHeight,
  layoutViewFields,
} from "@/grid/adapters/view-model";
import type { CellCommitIntent } from "@/grid/session";
import type { FilterDraft } from "@/lib/filter";
import { filterOperatorsFor, filterPatch, parseFilter } from "@/lib/filter";
import {
  describeFieldError,
  fieldCreateBody,
  type FieldDraft,
  type FieldErrorCopy,
} from "@/lib/fieldRules";
import type { SortKey } from "@/lib/contract";
import { isSortableField, sortFromConfig } from "@/lib/sort";
import { useCellWrite } from "@/hooks/useCellWrite";
import { useCollabConnection } from "@/hooks/useCollabConnection";
import { useCollabPresence } from "@/hooks/useCollabPresence";
import { useFields } from "@/hooks/useFields";
import { useFieldMutations } from "@/hooks/useFieldMutations";
import { useRecordMutations } from "@/hooks/useRecordMutations";
import { type PasteReport, usePasteWrite } from "@/hooks/usePasteWrite";
import { useRecords } from "@/hooks/useRecords";
import { useViews } from "@/hooks/useViews";
import { parsePasteMatrix, planPaste } from "@/lib/paste";
import { columnNotice, type Notice as AppNotice } from "@/lib/notices";
import { isGroupedView, viewQueryRevision } from "@/lib/viewQuery";

/** 4403 的关闭原因：协同端点不再重连，界面要说清是权限还是表没了。 */
const COLLAB_FORBIDDEN_TEXT: Record<string, string> = {
  "perm.revoked": "表权限已被撤销",
  "table.deleted": "表已被删除",
  "tenant.suspended": "租户已挂起",
};

/**
 * 本地列宽的乐观层：字段 id → 像素，按网格（视图 id，没有视图时是表 id）打标。
 * 服务端视图配置里的 width 才是权威（票 m2-frontend-08）；这里只负责拖动过程中的即时反馈，
 * 写回落地后就把这一列交还给配置，失败时丢掉它就是回滚。
 */
interface ColumnWidths {
  /** 这份本地宽度所属的网格。 */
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
  // 记录页就地新建字段（ui-improve-10）：与字段管理面板共用同一份表单与请求体。
  const fieldWrites = useFieldMutations(tableId);
  const [creatingField, setCreatingField] = useState(false);
  // 协同连接只在这里建一次；视图同步、写入、在线状态与光标都复用它。
  const collab = useCollabConnection(tableId);
  // 默认入口：表格优先；列表里没有表格视图时回落到已实现渲染器的类型（票 m2-frontend-17）。
  const views = useViews(tableId, {
    implementedTypes: implementedViewTypes(),
    collab,
  });
  // 写配置的回调在 hook 里是稳定引用，单独取出后 useCallback 的依赖才不会被整个 views 对象带走。
  const { updateViewConfig } = views;
  const currentViewId = views.current?.id ?? null;
  const viewConfig = views.current?.config;
  // 渲染分派（票 m2-frontend-12 / 13 / 14 / 15）：渲染器随视图类型注册项登记，页面只查注册表。
  // 列表里出现别的客户端建的、还不认识的类型时给空态，页面不崩。
  const currentView = views.current;
  const viewRegistration = currentView === null ? null : viewTypeOf(currentView.type ?? "");
  const viewRenderer = viewRegistration?.renderer ?? null;
  const viewUnsupported =
    currentView !== null && (viewRegistration === null || !viewRegistration.implemented);
  // 表格视图带 config.group 时走分组渲染器（票 m2-frontend-16）：分组用共享表头的只读表格，
  // 不进网格内核，因此页面把这份数据交给 GroupedRecords，并停掉平铺取数。
  const groupedView = views.current !== null && isGroupedView(views.current);

  // 列配置写回失败的一次性提示（票 m2-frontend-08）：与写入共用同一个事件类型。
  const [columnEvent, setColumnEvent] = useState<AppNotice | null>(null);
  const reportColumnFailure = useCallback((reason: string) => {
    setColumnEvent((current) => columnNotice((current?.seq ?? 0) + 1, reason));
  }, []);

  // 查询形状（筛选 + 排序 + 分组）：游标与偏移绑定它，形状一变分页位置就得作废
  // （票 m2-frontend-08 修票 07 的游标 bug；票 m2-frontend-16 把分组也纳入）。
  // 列宽与显隐不进这个形状：拖一列不该把用户翻回第一页，也不该让记录重新取一遍。
  const queryShape = useMemo(() => viewQueryRevision(viewConfig), [viewConfig]);
  // 视图列表到位前先不取记录：取数入口还没定，先按表格取一次会白跑同一页。
  const records = useRecords(tableId, {
    viewId: currentViewId,
    // 看板、日历与甘特走统一的视图容器取数（offset 追加）：同一次切换里两边都不该白跑第一页。
    // 分组视图也走自己的取数（offset 单页）；未实现 / 未知类型没有取数入口，同样停掉。
    enabled: !views.loading && viewRenderer === null && !groupedView && !viewUnsupported,
    configRevision: queryShape,
  });
  const write = useCellWrite(tableId, collab);
  // 展示壳只播出：写入与列宽的一次性提示按 source+seq 去重。
  const notices = useMemo(() => {
    const list: AppNotice[] = [];
    if (write.notice !== null) list.push(write.notice);
    if (columnEvent !== null) list.push(columnEvent);
    return list;
  }, [columnEvent, write.notice]);
  const presence = useCollabPresence(collab);
  const cursorUsers = useCallback(
    (recordId: string, fieldId: string) => presence.userIdsByCell.get(recordId + ":" + fieldId),
    [presence.userIdsByCell],
  );
  const { writeCell } = write;
  // 批量粘贴（票 m2-frontend-05）：解析与映射在纯函数里算，这里只把计划交给写入 hook。
  const pasteWrite = usePasteWrite(tableId);
  const { paste: writePaste } = pasteWrite;
  const [pasteReport, setPasteReport] = useState<PasteReport | null>(null);
  // 新建与删除的写入（票 m2-frontend-04）；403 降级与单格写入共用同一份会话记忆。
  const mutations = useRecordMutations(tableId);
  // 网格身份：换表与换视图都重挂，本地列宽覆盖与选区不跨网格残留（票 m2-frontend-06）。
  const gridKey = currentViewId ?? tableId;
  // 宽度与视口高度都归页面持有：网格只发变更事件、按传入高度定高（票 ui-foundation-07/08）。
  const [columnWidths, setColumnWidths] = useState<ColumnWidths>(() => ({
    scope: tableId,
    widths: {},
  }));
  const { gridAreaRef, height: viewportHeight } = useGridAreaHeight();

  // 网格身份一变（换表或换视图）就丢掉上一网格的本地宽度：视图配置里的 width 才是权威。
  // 渲染期间调整 state 是 React 对「props 变化时重置 state」的推荐写法，比 effect 少一帧旧值。
  if (columnWidths.scope !== gridKey) {
    setColumnWidths({ scope: gridKey, widths: {} });
  }

  const widths = useMemo(
    () => (columnWidths.scope === gridKey ? columnWidths.widths : NO_WIDTHS),
    [columnWidths, gridKey],
  );

  // 可写性未知不进视图模型：未知按可写处理，只有 403 之后整表才带原因（docs/adr/0010）。
  const model = useMemo(
    () => toViewModel(fields.fields, records.records, { readOnlyReason: write.readOnlyReason }),
    [fields.fields, records.records, write.readOnlyReason],
  );

  /**
   * 列模型：config.fields 是列序、显隐与宽度的唯一权威（票 m2-frontend-08），
   * 本地宽度只是拖拽过程中的乐观覆盖。渲染与写回都从这一份条目出发，不出现第二套列模型。
   */
  const columnEntries = useMemo(() => {
    const entries = columnConfigEntries(model.fields, viewConfig);
    return Object.keys(widths).length === 0
      ? entries
      : entries.map((entry) =>
          widths[entry.field] === undefined ? entry : { ...entry, width: widths[entry.field] },
        );
  }, [model.fields, viewConfig, widths]);

  const gridFields = useMemo(
    () => layoutViewFields(model.fields, { fields: [...columnEntries] }),
    [model.fields, columnEntries],
  );

  /**
   * 列宽写回：拖动期间只更新本地宽度，停手后才 PATCH 一次（票面「拖拽结束防抖写回」）。
   * body 只带 config.fields 全量数组：后端对小节整体替换，少带一列就等于把那一列删掉。
   */
  const { schedule: scheduleColumnWrite, flush: flushColumnWrite } = useColumnWrite(
    useCallback(
      (pending: { fieldId: string; width: number }) => {
        if (currentViewId === null) return;
        const next = withColumnWidth(columnEntries, pending.fieldId, pending.width);
        void updateViewConfig(
          currentViewId,
          { fields: columnPatch(next) },
          { replayOnConflict: true, onFailure: reportColumnFailure },
        ).then(() => {
          // 落地后把本地宽度交还给服务端值：成功时配置里已是同一个宽度，
          // 失败时这一次本地覆盖就是不该留下的乐观值（回滚）。
          setColumnWidths((current) => {
            if (current.widths[pending.fieldId] !== pending.width) return current;
            const nextWidths = { ...current.widths };
            delete nextWidths[pending.fieldId];
            return { ...current, widths: nextWidths };
          });
        });
      },
      [columnEntries, currentViewId, reportColumnFailure, updateViewConfig],
    ),
  );

  // 换表或换视图：把还没写回的那一次立即发出（此时 writer 仍是上一网格的闭包）。
  useEffect(() => () => flushColumnWrite(), [flushColumnWrite, gridKey]);

  const onColumnResize = useCallback(
    (fieldId: string, width: number) => {
      setColumnWidths((current) => ({
        scope: gridKey,
        widths: { ...(current.scope === gridKey ? current.widths : {}), [fieldId]: width },
      }));
      // 没有当前视图时列宽无处落库：只留会话内的宽度。
      if (currentViewId === null) return;
      scheduleColumnWrite({ fieldId, width });
    },
    [currentViewId, gridKey, scheduleColumnWrite],
  );

  /** 列显隐与列序：写回模型算出的下一份全量字段节；无效操作（模型原样返回）不发请求。 */
  const writeColumns = useCallback(
    (next: readonly ColumnConfigEntry[]) => {
      if (currentViewId === null || next === columnEntries) return;
      void updateViewConfig(
        currentViewId,
        { fields: columnPatch(next) },
        { replayOnConflict: true, onFailure: reportColumnFailure },
      );
    },
    [columnEntries, currentViewId, reportColumnFailure, updateViewConfig],
  );

  const columnMenu: ColumnMenuActions | null =
    currentViewId === null
      ? null
      : {
          canShowAll: columnEntries.some((entry) => entry.hidden),
          busy: views.mutating,
          onHide: (fieldId) => writeColumns(hideColumn(columnEntries, fieldId)),
          onShowAll: () => writeColumns(showAllColumns(columnEntries)),
          onMove: (fieldId, direction) =>
            writeColumns(moveColumn(columnEntries, fieldId, direction)),
        };

  // 新建表单只列可写字段（注册表可编辑的类型），主字段标记来自契约 is_primary；
  // 表单字段与网格列分开：视图可以隐藏主字段，建行时它仍是必填的。
  const createFields = useMemo(() => createFieldsOf(fields.fields), [fields.fields]);
  const primaryField = useMemo(
    () =>
      model.fields.find((field) =>
        createFields.some((entry) => entry.primary && entry.id === field.id),
      ) ?? null,
    [createFields, model.fields],
  );

  const density = densityForRowHeight(views.current?.config?.row_height);

  // 筛选与排序面板（票 m2-frontend-07）：只有注册表给了算子白名单的类型可筛，
  // 只有后端可排序的类型可排；不可筛/不可排的字段不进下拉，避免界面先选后吃 422。
  const filterFields = useMemo(
    () =>
      model.fields
        .filter((field) => filterOperatorsFor(field.type).length > 0)
        .map((field) => ({
          id: field.id,
          type: field.type,
          name: field.name,
          options: field.options,
        })),
    [model.fields],
  );
  const sortFields = useMemo(
    () =>
      model.fields
        .filter((field) => isSortableField(field.type))
        .map((field) => ({
          id: field.id,
          type: field.type,
          name: field.name,
          options: field.options,
        })),
    [model.fields],
  );
  const filterRefs = useMemo(
    () => filterFields.map((field) => ({ id: field.id, type: field.type })),
    [filterFields],
  );
  // 服务端配置 → 面板草稿；editable=false 表示这份筛选超出可编辑形状，面板只给清除。
  const parsedFilter = useMemo(
    () => parseFilter(viewConfig?.filter, filterRefs),
    [viewConfig?.filter, filterRefs],
  );
  const sortKeys = useMemo(
    () => sortFromConfig(viewConfig?.sort, model.fields),
    [viewConfig?.sort, model.fields],
  );

  const configConflict = views.configConflict ?? null;
  const configError = views.configError ?? null;
  const queryError =
    configConflict !== null
      ? "视图配置冲突：" + configConflict + "，已重新载入视图配置"
      : configError === null
        ? null
        : "视图配置未保存：" + configError + "，已重新载入视图配置";

  const applyFilter = useCallback(
    (draft: FilterDraft) => {
      if (currentViewId === null) return;
      // 只带 filter 小节：后端对出现的小节整体替换，多带一节的语义是「重写那一节」。
      void updateViewConfig(currentViewId, {
        filter: filterPatch(draft, filterRefs),
      });
    },
    [currentViewId, filterRefs, updateViewConfig],
  );
  const applySort = useCallback(
    (sort: SortKey[]) => {
      if (currentViewId === null) return;
      void updateViewConfig(currentViewId, { sort });
    },
    [currentViewId, updateViewConfig],
  );

  const queryPanel: Omit<FilterSortBarProps, "narrow"> | null =
    currentViewId === null
      ? null
      : {
          fields: filterFields,
          sortFields,
          filter: parsedFilter.draft,
          filterEditable: parsedFilter.editable,
          sort: sortKeys,
          busy: views.mutating,
          error: queryError,
          onApplyFilter: applyFilter,
          onApplySort: applySort,
        };

  // 分组入口（票 17 补 W2 界面缺口）：候选按后端可枚举白名单，写回 config.group 小节。
  const groupCandidates = useMemo(() => groupFieldCandidates(fields.fields), [fields.fields]);
  const groupValue = useMemo(
    () => groupFromConfig(viewConfig?.group, groupCandidates),
    [viewConfig?.group, groupCandidates],
  );
  const applyGroup = useCallback(
    (group: string[]) => {
      if (currentViewId === null) return;
      // 只带 group 小节：空数组是「清空本节」，与后端整节替换的语义一致。
      void updateViewConfig(currentViewId, { group });
    },
    [currentViewId, updateViewConfig],
  );
  const groupPanel: GroupConfigProps | null =
    currentViewId === null
      ? null
      : {
          fields: groupCandidates,
          group: groupValue,
          busy: views.mutating,
          onApply: applyGroup,
        };

  const viewPanel: ViewBarProps = {
    // 选择器列出全部视图：未实现渲染器的类型也要能选进来（页面显示空态并允许切回）。
    views: views.views.map((view) => ({ id: view.id, name: view.name ?? view.id })),
    fields: fields.fields,
    currentId: currentViewId,
    busy: views.mutating,
    error: views.mutationError ?? views.error?.message ?? null,
    onRetry: views.reload,
    onSelect: views.select,
    onCreate: async (body) => {
      const result = await views.createView(body);
      // 创建失败由弹层显示（含 422 的逐项原因），页面不另弹通用提示。
      return result.ok ? null : result.error;
    },
    onDuplicate: (viewId) => {
      void views.duplicateView(viewId);
    },
    onRename: (viewId, name) => {
      void views.renameView(viewId, name);
    },
    onDelete: (viewId) => {
      void views.deleteView(viewId);
    },
  };

  /**
   * 粘贴：矩阵解析、列映射与本地归一化都在 lib/paste 里做完，写入 hook 只拿计划。
   * 锚点是网格当前聚焦的单元格；行落到当前页之外的部分由计划分成新建。
   */
  const onPaste = useCallback(
    (paste: GridPaste) => {
      const matrix = parsePasteMatrix(paste.text);
      if (matrix.length === 0) return;
      const plan = planPaste({
        fields: gridFields,
        records: model.records,
        versions: model.versions,
        anchor: { row: paste.row, col: paste.col },
        matrix,
      });
      void writePaste(plan).then(setPasteReport);
    },
    [gridFields, model.records, model.versions, writePaste],
  );

  /** 新建字段：成功后重取字段列表，新列立刻出现在网格里。 */
  const submitCreateField = async (draft: FieldDraft): Promise<FieldErrorCopy | null> => {
    const outcome = await fieldWrites.createField(fieldCreateBody(draft));
    if (!outcome.ok) return describeFieldError(outcome.error);
    fields.reload();
    setCreatingField(false);
    return null;
  };

  const onCellCommit = useCallback(
    (intent: CellCommitIntent) =>
      writeCell(intent.recordId, model.versions.get(intent.recordId), intent.fieldId, intent.value),
    [model.versions, writeCell],
  );

  // 注册表登记了专属渲染器的类型（看板 / 日历 / 甘特）：统一容器取数，渲染器只负责展示。
  // 网格、粘贴、列宽都不参与，视图入口仍保留；新增类型只扩注册表，不改这里。
  if (currentView !== null && viewRenderer !== null) {
    return (
      <div className="flex min-h-0 w-full flex-1 flex-col gap-4 px-4 py-4">
        <ViewRecords
          tableId={tableId}
          viewId={currentView.id}
          config={currentView.config}
          queryShape={queryShape}
          fields={fields.fields}
          fieldsLoading={fields.loading}
          fieldsError={fields.error?.message ?? null}
          views={viewPanel}
          query={queryPanel}
          queryRevision={(currentViewId ?? "none") + ":" + queryShape}
          narrow={narrow}
          renderer={viewRenderer}
          onRetry={() => {
            fields.reload();
            views.reload();
          }}
        />
      </div>
    );
  }

  if (groupedView && views.current !== null) {
    return (
      <div className="flex min-h-0 w-full flex-1 flex-col gap-4 px-4 py-4">
        <GroupedRecords
          tableId={tableId}
          viewId={views.current.id}
          config={viewConfig}
          filter={views.current.config?.filter}
          queryShape={queryShape}
          fields={fields.fields}
          fieldsLoading={fields.loading}
          fieldsError={fields.error?.message ?? null}
          views={viewPanel}
          query={queryPanel}
          group={groupPanel}
          queryRevision={(currentViewId ?? "none") + ":" + queryShape}
          narrow={narrow}
          onRetry={() => {
            fields.reload();
            views.reload();
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-4 px-4 py-4">
      <ViewWarnings warnings={records.warnings} />
      {write.mergeNotice === null || write.mergeNotice === undefined ? null : (
        <Notice tone="info" title="文本合并已降级">
          {write.mergeNotice}
        </Notice>
      )}
      {collab.writeMode === "forbidden" ? (
        <Notice tone="destructive" title="协同已断开">
          {COLLAB_FORBIDDEN_TEXT[collab.forbiddenReason ?? ""] ??
            collab.forbiddenReason ??
            "协同连接已被服务端拒绝"}
        </Notice>
      ) : collab.writeMode === "catching-up" ? (
        <Notice tone="info" title="同步中">
          补齐完成前修改按普通保存提交
        </Notice>
      ) : collab.writeMode === "rest" ? (
        <Notice tone="info" title="非实时">
          修改按普通保存提交
        </Notice>
      ) : null}
      <RecordsView
        // 换表换视图换网格的 key：本地宽度覆盖与选区随网格归零（Grid 不带表标识）。
        gridKey={gridKey}
        views={viewPanel}
        query={queryPanel}
        group={groupPanel}
        queryRevision={(currentViewId ?? "none") + ":" + queryShape}
        density={density}
        viewUnsupported={viewUnsupported}
        fields={gridFields}
        records={model.records}
        loading={fields.loading || records.loading || views.loading}
        error={fields.error?.message ?? records.error?.message ?? null}
        empty={records.records.length === 0}
        narrow={narrow}
        readOnlyReason={write.readOnlyReason}
        notices={notices}
        columnMenu={columnMenu}
        onCreateField={() => setCreatingField(true)}
        onRetry={() => {
          fields.reload();
          records.reload();
          views.reload();
        }}
        onNextPage={records.nextPage}
        hasNext={records.hasNext}
        onCellCommit={onCellCommit}
        onPaste={onPaste}
        pasteReport={pasteReport}
        onClosePasteReport={() => setPasteReport(null)}
        createFields={createFields}
        primaryField={primaryField}
        onSubmitCreate={mutations.createRecord}
        onDeleteRecord={mutations.deleteRecord}
        viewportHeight={viewportHeight}
        onColumnResize={onColumnResize}
        gridAreaRef={gridAreaRef}
        presence={<CollabPresence users={presence.users} />}
        remoteCursors={cursorUsers}
        onCellCursor={presence.sendCursor}
        onEditBegin={write.beginText}
        onEditEnd={write.endText}
      />
      <FieldDialog
        open={creatingField}
        onOpenChange={setCreatingField}
        field={null}
        onSubmit={submitCreateField}
      />
    </div>
  );
}
