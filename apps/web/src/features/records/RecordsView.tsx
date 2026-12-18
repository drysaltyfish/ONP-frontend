// 表尾动作行是 ARIA grid 的一行，网格用 div 拼装（与 grid/Grid.tsx 同一取舍：虚拟行不能用 table）。
/* oxlint-disable jsx-a11y/prefer-tag-over-role */
import { EllipsisIcon, PlusIcon } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Skeleton } from "@/components/common/Skeleton";
import { AppButton } from "@/components/common/AppButton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CellSheet } from "@/features/records/CellSheet";
import { CellOptionMenu } from "@/features/records/CellOptionMenu";
import { ColumnMenu, type ColumnMenuActions } from "@/features/records/ColumnMenu";
import { CreateRecordDialog } from "@/features/records/CreateRecordDialog";
import { PasteResultDialog } from "@/features/records/PasteResultDialog";
import { DeleteRecordDialog } from "@/features/records/DeleteRecordDialog";
import type { CreateRecordField } from "@/features/records/createRecordForm";
import { FilterSortBar, type FilterSortBarProps } from "@/features/records/FilterSortBar";
import { GroupConfigBar, type GroupConfigProps } from "@/features/records/GroupConfigBar";
import { ReadOnlyStatus, RecordsToolbar } from "@/features/records/RecordsToolbar";
import { ViewBar, type ViewBarProps } from "@/features/records/ViewBar";
import { ViewConfigSheet } from "@/features/records/ViewConfigSheet";
import {
  Grid,
  type CellActivation,
  type CellCommitHandler,
  type GridPaste,
  type GridProps,
} from "@/grid/Grid";
import { rowWriteAccess } from "@/grid/access";
import { ROW_NUMBER_WIDTH } from "@/grid/columns";
import { createEditSession, type EditEffect, type EditSession } from "@/grid/editSession";
import { fieldRegistry } from "@/grid/fields/registry";
import type { GridDensity } from "@/grid/density";
import type { CellViewField, CellViewRecord } from "@/grid/types";
import { recordTitleText } from "@/features/records/recordTitle";
import type { Notice } from "@/lib/notices";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import type { CreateRecordResult, DeleteRecordResult } from "@/hooks/useRecordMutations";
import type { PasteReport } from "@/hooks/usePasteWrite";

export interface RecordsViewProps {
  fields: CellViewField[];
  records: CellViewRecord[];
  loading: boolean;
  error: string | null;
  empty: boolean;
  /** 窄屏形态（<480px）：工具栏进抽屉，单元格点按打开底部弹层（票 ui-foundation-10）。 */
  narrow: boolean;
  /** 服务端 403 之后的整表只读原因；为空表示可写性未知（按可写处理，docs/adr/0010）。 */
  readOnlyReason: string | null;
  /** 一次性提示（写入 / 列宽）：按 source+seq 去重，文案与后果由数据层给全。 */
  notices: readonly Notice[];
  /** 网格视口高度（像素）：由页面按内容区量出来传入（票 ui-foundation-07）。 */
  viewportHeight: number;
  /** 列宽的唯一出口：宽度状态归页面，网格只发变更（票 ui-foundation-08）。 */
  onColumnResize: (fieldId: string, width: number) => void;
  /** 网格容器的测量目标（ref 回调）：页面用它量内容区高度。 */
  gridAreaRef?: (node: HTMLDivElement | null) => void;
  /** 网格的 key：换表或换视图时重挂网格，清掉本地列宽覆盖与选区。 */
  gridKey: string;
  /** 列头菜单的动作（票 m2-frontend-08）；null 表示没有可写的视图配置，列头不给菜单入口。 */
  columnMenu: ColumnMenuActions | null;
  /** 字段管理入口（ui-improve-17）：打开字段管理面板，不传就不出现。 */
  onManageFields?: () => void;
  /** 视图入口：切换与最简维护（票 m2-frontend-06）。 */
  views: ViewBarProps;
  /** 筛选与排序面板的数据与回调；null 表示没有当前视图，配置无处可写（票 m2-frontend-07）。 */
  query: Omit<FilterSortBarProps, "narrow"> | null;
  /** 分组入口（票 17 补 W2 缺口）；null 表示没有当前视图或没有可分组字段。 */
  group: GroupConfigProps | null;
  /** 面板重挂的标识：换视图或配置变化后草稿归零，不把上一视图的草稿带过去。 */
  queryRevision: string;
  /** 行高档位：当前视图的 row_height 映射到密度 token；缺省时网格用紧凑档。 */
  density?: GridDensity;
  /** 当前视图类型还没有渲染器：网格位置换成空态，视图入口仍保留以便切回。 */
  viewUnsupported: boolean;
  onRetry: () => void;
  onNextPage: () => void;
  hasNext: boolean;
  onCellCommit: CellCommitHandler;
  /** 新建表单的字段（只含可写字段）与主字段标记（票 m2-frontend-04）。 */
  createFields: readonly CreateRecordField[];
  /** 主字段：删除确认框与行操作的可读标识用它取值；没有主字段时退回记录 id。 */
  primaryField: CellViewField | null;
  /** 提交新建表单：结果回给表单，失败时弹层留在原地。 */
  onSubmitCreate: (values: Record<string, unknown>) => Promise<CreateRecordResult>;
  /** 删除一条记录：结果回给确认框，失败时弹层留在原地。 */
  onDeleteRecord: (recordId: string) => Promise<DeleteRecordResult>;
  /** 粘贴入口（票 m2-frontend-05）：网格交出锚点与剪贴板文本，解析与写入在页面。 */
  onPaste: (paste: GridPaste) => void;
  /** 粘贴结果；null 表示没有结果可看，结果面板收起。 */
  pasteReport: PasteReport | null;
  onClosePasteReport: () => void;
  /** 在线成员（票 m2-frontend-21）：窄屏不渲染成员列表，光标层也关掉。 */
  presence?: ReactNode;
  /** 远端光标查询：由页面按当前成员的 cursor 帧生成。 */
  remoteCursors?: GridProps["remoteCursors"];
  /** 选中格变化：页面据此节流上报自己的光标。 */
  onCellCursor?: GridProps["onCellCursor"];
  /** 文本编辑会话的起止：页面据此持有/释放 Y.Doc（票 m2-frontend-22）。 */
  onEditBegin?: GridProps["onEditBegin"];
  onEditEnd?: GridProps["onEditEnd"];
}

const NO_READ_ONLY_REASONS: Readonly<Record<string, string>> = {};
/** 浮层会话挂载前占位；没有打开入口，不会收到提交。 */
const INERT_OVERLAY_SESSION: EditSession = createEditSession({ commit: () => {} });

/** 选项类字段的编辑控件：桌面给贴着单元格的下拉，窄屏给底部弹层。 */
function isOptionField(field: CellViewField): boolean {
  const control = fieldRegistry.get(field.type).editControl;
  return control === "single_option" || control === "multi_option";
}

/**
 * 一次性提示的播报：视觉与播报都交给 Toast（sonner 的容器自带 aria-live，不再另挂 output）。
 * 去重按 source+seq：同一文案的第二次事件仍要提示；StrictMode 重放同一事件只提示一次。
 */
function useNoticeToasts(notices: readonly Notice[]): void {
  const seen = useRef(new Set<string>());

  useEffect(() => {
    for (const notice of notices) {
      const key = notice.source + ":" + notice.seq;
      if (seen.current.has(key)) continue;
      seen.current.add(key);
      toast.error(notice.message);
    }
  }, [notices]);
}

/**
 * 记录页的展示壳：只接收数据与回调（约定第 1 条），加载 / 错误 / 空三态都在这里。
 * 视图入口与分页是页面 chrome，三态切换时不消失：换个视图常常正是为了离开空态或错误态。
 */
export function RecordsView({
  fields,
  records,
  loading,
  error,
  empty,
  narrow,
  readOnlyReason,
  notices,
  viewportHeight,
  onColumnResize,
  gridAreaRef,
  gridKey,
  columnMenu,
  onManageFields,
  views,
  query,
  group,
  queryRevision,
  density,
  viewUnsupported,
  onRetry,
  onNextPage,
  hasNext,
  onCellCommit,
  createFields,
  primaryField,
  onSubmitCreate,
  onDeleteRecord,
  onPaste,
  pasteReport,
  onClosePasteReport,
  presence = null,
  remoteCursors,
  onCellCursor,
  onEditBegin,
  onEditEnd,
}: RecordsViewProps) {
  useNoticeToasts(notices);
  // 新建表单与删除确认框的开关归展示壳：它们由本页的入口打开（票 m2-frontend-04）。
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CellViewRecord | null>(null);
  // 所有 hook 必须在任何提前 return 之前：加载/错误/空态都会改变渲染分支，
  // hook 顺序一变就是「Rendered more hooks than during the previous render」。
  const statusId = useId();
  // 网格视口：目标单元格不在 DOM 时焦点的兜底落点。
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<{ key: string; rect: DOMRect } | null>(null);
  // 延迟显形：本机取数很快，立刻画骨架会闪；窗口内先留白（用户实测反馈）。
  const showSkeleton = useDelayedLoading(loading);

  // 下拉与弹层共用一个浮层编辑会话；活动目标、草稿与失败原因都从快照读。
  const latest = useRef(onCellCommit);
  useEffect(() => {
    latest.current = onCellCommit;
  });
  const [overlaySession, setOverlaySession] = useState<EditSession | null>(null);
  useEffect(() => {
    setOverlaySession(createEditSession({ commit: (intent) => latest.current(intent) }));
  }, []);
  const session = overlaySession ?? INERT_OVERLAY_SESSION;
  const overlay = useSyncExternalStore(session.subscribe, session.getSnapshot);
  // 服务端判定字段只读后，本页同名格都按只读渲染；随网格身份（视图）重置。
  const [fieldReadOnly, setFieldReadOnly] = useState<{
    scope: string;
    reasons: Readonly<Record<string, string>>;
  }>({ scope: gridKey, reasons: {} });
  if (fieldReadOnly.scope !== gridKey) setFieldReadOnly({ scope: gridKey, reasons: {} });
  const readOnlyReasons =
    fieldReadOnly.scope === gridKey ? fieldReadOnly.reasons : NO_READ_ONLY_REASONS;
  const viewFields = useMemo(() => {
    if (Object.keys(readOnlyReasons).length === 0) return fields;
    return fields.map((field) => {
      const reason = readOnlyReasons[field.id];
      return reason === undefined ? field : { ...field, readOnlyReason: reason };
    });
  }, [fields, readOnlyReasons]);

  const pendingFocus = useRef<Extract<EditEffect, { kind: "focus" }> | null>(null);
  useEffect(
    () =>
      session.onEffect((effect) => {
        if (effect.kind === "focus") {
          if (effect.mode === "grid") pendingFocus.current = effect;
          return;
        }
        if (effect.kind === "readonly") {
          setFieldReadOnly((current) => {
            const next = { ...(current.scope === gridKey ? current.reasons : {}) };
            for (const fieldId of effect.fieldIds) next[fieldId] = effect.reason;
            return { scope: gridKey, reasons: next };
          });
        }
      }),
    [gridKey, session],
  );

  // 浮层关闭（快照回到 idle）后按身份回位：目标单元格还在就聚焦它，否则回到网格容器。
  useEffect(() => {
    const pending = pendingFocus.current;
    if (pending === null) return;
    pendingFocus.current = null;
    const grid = gridRef.current;
    if (grid === null) return;
    const target = pending.target;
    if (target === "grid") {
      grid.focus();
      return;
    }
    const row = records.findIndex((record) => record.id === target.recordId);
    const col = viewFields.findIndex((field) => field.id === target.fieldId);
    const cell =
      row === -1 || col === -1
        ? null
        : grid.querySelector<HTMLElement>('[data-row="' + row + '"][data-col="' + col + '"]');
    (cell ?? grid).focus();
  }, [overlay, records, viewFields]);

  // 换视图/换表：目标不再属于当前网格，结束会话并回到网格。
  const gridKeyRef = useRef(gridKey);
  useEffect(() => {
    if (gridKeyRef.current === gridKey) return;
    gridKeyRef.current = gridKey;
    session.dispatch({ type: "refresh", seed: null });
  }, [gridKey, session]);

  // 数据或字段变化交给会话：草稿型保留用户输入，即时型跟随已确认值，目标消失即清空。
  useEffect(() => {
    const current = session.getSnapshot();
    if (current.phase === "idle") return;
    const record = records.find((candidate) => candidate.id === current.target.recordId);
    const field = viewFields.find((candidate) => candidate.id === current.target.fieldId);
    session.dispatch({
      type: "refresh",
      seed: record !== undefined && field !== undefined ? { record, field } : null,
    });
  }, [session, records, viewFields]);

  const activateCell = useCallback(
    (cell: CellActivation) => {
      const record = records.find((candidate) => candidate.id === cell.recordId);
      const field = viewFields.find((candidate) => candidate.id === cell.fieldId);
      if (record === undefined || field === undefined) return;
      let surface: "menu" | "sheet" = !narrow && isOptionField(field) ? "menu" : "sheet";
      if (surface === "menu") {
        const cellElement = gridRef.current?.querySelector<HTMLElement>(
          '[data-row="' + cell.row + '"][data-col="' + cell.col + '"]',
        );
        if (cellElement === null || cellElement === undefined) {
          surface = "sheet";
        } else {
          setMenuAnchor({
            key: record.id + ":" + field.id,
            rect: cellElement.getBoundingClientRect(),
          });
        }
      }
      session.dispatch({ type: "open", seed: { record, field }, surface });
    },
    [narrow, session, records, viewFields],
  );

  const overlayActive = overlay.phase === "idle" ? null : overlay;
  const activeRecord =
    overlayActive === null
      ? undefined
      : records.find((record) => record.id === overlayActive.target.recordId);
  const activeField =
    overlayActive === null
      ? undefined
      : viewFields.find((field) => field.id === overlayActive.target.fieldId);
  const anchorRect =
    overlayActive?.surface === "menu" &&
    menuAnchor !== null &&
    menuAnchor.key === overlayActive.target.recordId + ":" + overlayActive.target.fieldId
      ? menuAnchor.rect
      : null;
  // 没有具体原因就没有状态行：可写性未知不解释、不拦编辑（docs/adr/0010）。
  const describedBy = readOnlyReason === null ? undefined : statusId;

  /** 记录的可读标识：主字段的文本投影，没有主字段时退回记录 id。 */
  const labelOf = (record: CellViewRecord): string => recordTitleText(record, primaryField);

  /**
   * 行尾操作：删除是整行动作，能不能做的判据走 grid/access 的同一个入口；
   * 入口只是提示，服务端仍是边界（spec「权限与可写性」）。
   */
  const rowActions = (record: CellViewRecord) => {
    const access = rowWriteAccess(record);
    const disabled = readOnlyReason !== null || !access.writable;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <AppButton variant="ghost" size="icon-sm" aria-label={"记录操作：" + labelOf(record)}>
            <EllipsisIcon aria-hidden="true" />
          </AppButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            variant="destructive"
            disabled={disabled}
            title={access.writable ? undefined : access.reason}
            onSelect={() => setDeleteTarget(record)}
          >
            删除记录
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  /**
   * 列头操作位（票 m2-frontend-08）：能隐藏 / 左右移到哪一列由这里的可见列序决定，
   * 具体写什么由页面的回调决定；没有可写视图时整块为 undefined，网格里就不出现菜单。
   */
  const columnHeaderAction =
    columnMenu === null
      ? undefined
      : (field: CellViewField, index: number) => (
          <ColumnMenu
            fieldName={field.name}
            canHide={fields.length > 1}
            canShowAll={columnMenu.canShowAll}
            canMoveLeft={index > 0}
            canMoveRight={index < fields.length - 1}
            busy={columnMenu.busy}
            onHide={() => columnMenu.onHide(field.id)}
            onShowAll={columnMenu.onShowAll}
            onMoveLeft={() => columnMenu.onMove(field.id, -1)}
            onMoveRight={() => columnMenu.onMove(field.id, 1)}
          />
        );

  const viewBar = <ViewBar {...views} />;
  // 面板只在有当前视图时出现：没有视图就没有可写的 config.filter / config.sort。
  const queryBar =
    query === null ? null : <FilterSortBar key={queryRevision} {...query} narrow={narrow} />;
  const groupBar = group === null ? null : <GroupConfigBar {...group} />;
  const toolbarLeading =
    narrow || queryBar === null ? (
      viewBar
    ) : (
      <div className="flex flex-wrap items-center gap-2">
        {presence}
        {viewBar}
        {queryBar}
        {groupBar}
      </div>
    );
  const toolbarCreate = empty || loading || error !== null ? undefined : () => setCreateOpen(true);
  const pagination = (
    <RecordsToolbar
      statusId={statusId}
      readOnlyReason={narrow ? null : readOnlyReason}
      hasNext={hasNext}
      onNextPage={onNextPage}
      onCreateRecord={toolbarCreate}
      onManageFields={onManageFields}
      createDisabled={readOnlyReason !== null}
      leading={narrow ? null : toolbarLeading}
    />
  );

  // 空表只留空态里的入口；只读降级后不再给新建入口（按钮状态只是提示，服务端仍是边界）。
  const createOpenEntry = () => setCreateOpen(true);
  const emptyActions =
    readOnlyReason === null ? [{ label: "新建记录", onSelect: createOpenEntry }] : [];
  let content;
  if (viewUnsupported) {
    // 未启用的类型（或别的客户端建的新类型）：只给标题与切回入口，不渲染半成品。
    content = <EmptyState title="该视图类型尚未启用" actions={[]} />;
  } else if (loading) {
    content = showSkeleton ? <Skeleton variant="table" /> : <div className="min-h-0 flex-1" />;
  } else if (error !== null) {
    content = <ErrorState message={error} onRetry={onRetry} />;
  } else if (empty) {
    // 空表不是空白页：给标题与入口（用户故事 4）。
    content = <EmptyState title="没有记录" actions={emptyActions} />;
  } else {
    content = (
      <>
        <div ref={gridAreaRef} className="min-h-0 flex-1">
          <Grid
            ref={gridRef}
            key={gridKey}
            fields={viewFields}
            records={records}
            density={density}
            onCellCommit={onCellCommit}
            viewportHeight={viewportHeight}
            onColumnResize={onColumnResize}
            // 弹层是第一编辑形态：窄屏点按即开，桌面双击浮层入口的字段即开（票 m2-frontend-03/04）。
            onCellActivate={activateCell}
            activateOnClick={narrow}
            describedBy={describedBy}
            columnHeaderAction={columnHeaderAction}
            rowActions={rowActions}
            onPaste={onPaste}
            remoteCursors={narrow ? undefined : remoteCursors}
            onCellCursor={onCellCursor}
            onEditBegin={onEditBegin}
            onEditEnd={onEditEnd}
            // 表尾「+」行：随内容滚动，排在最后一条记录之后（ui-improve-14）。
            trailingRow={
              readOnlyReason === null ? (
                <div
                  role="gridcell"
                  aria-colindex={1}
                  className="flex min-w-0 flex-1 items-center border-b border-border-subtle"
                >
                  {/* 整行都是同一个按钮：加号与文字是一体的点击区，不是两个热区。 */}
                  <button
                    type="button"
                    onClick={createOpenEntry}
                    // Enter 由按钮自己处理：网格的键盘处理不该把它当成「激活选中格」。
                    onKeyDown={(event) => event.stopPropagation()}
                    className="flex h-full min-w-0 flex-1 items-center rounded-sm text-sm text-muted-foreground transition-colors duration-fast hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
                  >
                    <span
                      aria-hidden="true"
                      className="sticky left-0 z-panel flex shrink-0 items-center justify-center bg-surface group-hover/trail:bg-row-hover"
                      style={{ width: ROW_NUMBER_WIDTH }}
                    >
                      <PlusIcon className="size-4" />
                    </span>
                    <span className="px-3">新建记录</span>
                  </button>
                </div>
              ) : undefined
            }
          />
        </div>
      </>
    );
  }

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-3">
      {narrow ? (
        <>
          <div className="flex items-center justify-end">
            <ViewConfigSheet>
              <div className="flex flex-col gap-4">
                {viewBar}
                {queryBar}
                {groupBar}
                {pagination}
              </div>
            </ViewConfigSheet>
          </div>
          {/* 只读是当前状态，不是抽屉里的选项：窄屏也留在网格上方（约定第 4 条、票 ui-foundation-10）。 */}
          {readOnlyReason === null ? null : (
            <ReadOnlyStatus id={statusId} reason={readOnlyReason} />
          )}
        </>
      ) : (
        pagination
      )}
      {content}
      {overlayActive !== null && activeRecord !== undefined && activeField !== undefined ? (
        // 桌面态的选项字段走贴着单元格的下拉；窄屏或没有单元格锚点时走底部弹层。
        overlayActive.surface === "menu" && anchorRect !== null ? (
          <CellOptionMenu field={activeField} anchor={anchorRect} session={session} />
        ) : (
          <CellSheet field={activeField} record={activeRecord} session={session} />
        )
      ) : null}
      <CreateRecordDialog
        open={createOpen}
        fields={createFields}
        onOpenChange={setCreateOpen}
        onSubmit={onSubmitCreate}
      />
      <PasteResultDialog
        report={pasteReport}
        onOpenChange={(next) => {
          if (!next) onClosePasteReport();
        }}
      />
      {deleteTarget === null ? null : (
        <DeleteRecordDialog
          open
          label={labelOf(deleteTarget)}
          onOpenChange={(next) => {
            if (!next) setDeleteTarget(null);
          }}
          onConfirm={() => onDeleteRecord(deleteTarget.id)}
        />
      )}
    </div>
  );
}
