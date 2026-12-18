// 虚拟化网格用 div 拼装：table 布局无法与绝对定位的虚拟行共存，ARIA 角色由容器与单元格承担。
// aria-readonly 在 ARIA 1.2 中属于 gridcell，oxlint 的规则表尚未覆盖这一点。
/* oxlint-disable jsx-a11y/prefer-tag-over-role, jsx-a11y/role-supports-aria-props */
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  ClipboardEvent,
  KeyboardEvent,
  MouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
  Ref,
} from "react";

import { writeAccess } from "./access";
import { CellContent } from "./CellContent";
import { CellEditor } from "./CellEditor";
import {
  clampColumnWidth,
  DEFAULT_COLUMN_WIDTH,
  isFrozenColumn,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  ROW_NUMBER_WIDTH,
  stepColumnWidth,
} from "./columns";
import { DEFAULT_DENSITY, rowHeight, type GridDensity } from "./density";
import { createEditSession, type EditEffect } from "./editSession";
import { fieldRegistry, inlineControlFor } from "./fields/registry";
import { moveSelection, type CellPosition } from "./selection";
import type { CellCommitIntent, CellCommitResult, CellViewField, CellViewRecord } from "./types";
import { useTextEditSession } from "./useTextEditSession";

const OVERSCAN = 8;
/** 视口高度的缺省值：调用方不给时保留 PoC 时代的 480（票 ui-foundation-07）。 */
const DEFAULT_VIEWPORT_HEIGHT = 480;
/** 行尾操作列的宽度：只放一个图标按钮，与行高一起给出触点面积（票 m2-frontend-04）。 */
const ROW_ACTIONS_WIDTH = 44;
/** 没有远端光标时的稳定空数组：逐格调用不该每次新建。 */
const NO_CURSORS: readonly string[] = [];
function cellFromEvent(event: MouseEvent<HTMLDivElement>): CellPosition | null {
  const target = event.target as HTMLElement | null;
  const cell = target?.closest("[data-row][data-col]") ?? null;
  if (cell === null) return null;
  const row = Number(cell.getAttribute("data-row"));
  const col = Number(cell.getAttribute("data-col"));
  if (Number.isNaN(row) || Number.isNaN(col)) return null;
  return { row, col };
}

export type CellCommitHandler = (
  intent: CellCommitIntent,
) => void | CellCommitResult | Promise<void | CellCommitResult>;

/** 单次点按命中的单元格：窄屏用它打开底部弹层（票 ui-foundation-10）。 */
export interface CellActivation {
  row: number;
  col: number;
  recordId: string;
  fieldId: string;
}

/**
 * 一次粘贴：锚点是当前聚焦的单元格，text 是剪贴板纯文本（票 m2-frontend-05）。
 * 网格只交接口，不解析矩阵、不映射字段、不发请求。
 */
export interface GridPaste {
  row: number;
  col: number;
  text: string;
}

export interface GridProps {
  fields: CellViewField[];
  records: CellViewRecord[];
  /** 提交意图的唯一出口；数据层由调用方决定怎么回写（grid-kernel spec 的 User Story 4）。 */
  onCellCommit: CellCommitHandler;
  onScrollSample?: () => void;
  /** 网格的无障碍名称；内核不认识具体产物，默认用中性文案。 */
  label?: string;
  /** 行高与字号档位；默认紧凑（票 ui-foundation-07）。 */
  density?: GridDensity;
  /** 视口高度（像素）；调用方按页面高度传，缺省 480。 */
  viewportHeight?: number;
  /**
   * 列宽变更的唯一出口（票 ui-foundation-08）：宽度状态归调用方，网格只发变更事件。
   * 受控值 fields[].width 优先；既没接线也没给宽度的页面才用网格的本地覆盖兜底。
   */
  onColumnResize?: (fieldId: string, width: number) => void;
  /**
   * 单次点按（触屏与鼠标走同一条 click 路径）的出口（票 ui-foundation-10）。
   * 接了它，桌面形态的行内双击编辑就让位给调用方的弹层。
   */
  onCellActivate?: (cell: CellActivation) => void;
  /**
   * 单次点按是否对所有字段触发激活（窄屏形态）。默认 true，与「接了 onCellActivate 就整行走弹层」一致；
   * 桌面传 false：点按只选中，浮层入口（editor: "sheet"）的字段仍在点按与双击时交给 onCellActivate，
   * 其余字段双击进入行内编辑。
   */
  activateOnClick?: boolean;
  /**
   * 粘贴的出口（票 m2-frontend-05）：从聚焦单元格开始粘一片数据。
   * 接了它，网格就拦下浏览器默认粘贴；编辑会话进行中不接管（那是编辑器的输入）。
   * 矩阵解析、只读列跳过与批量写入都在功能层，内核只转交剪贴板文本。
   */
  onPaste?: (paste: GridPaste) => void;
  /**
   * 状态说明元素 id（调用方工具栏里的只读状态行）：网格用它做 aria-describedby，
   * 读屏先播报「为什么整表只读」再读格。只读原因本身仍逐格挂着，两者不互相替代。
   */
  describedBy?: string;
  /**
   * 列头操作位（票 m2-frontend-08）：传入就在每个数据列头里多一个操作节点，节点由调用方给。
   * 内核只负责「列头有一个操作位」，隐藏列、左移右移这类业务菜单留在 features（约定第 10 条的目录边界）。
   * 操作节点与列宽手柄各占一处，互不遮挡；它不参与选区与单元格编辑。
   */
  columnHeaderAction?: (field: CellViewField, index: number) => ReactNode;
  /**
   * 行尾操作列（票 m2-frontend-04）：传入就在每行末尾多一个非数据列，节点由调用方给。
   * 删除等整行动作属于数据层的行为，网格只负责「行有一个操作位」，不判断能不能删。
   * 这一列不带 data-row/data-col，不参与选区与单元格编辑；读屏列头名是「记录操作」。
   */
  rowActions?: (record: CellViewRecord) => ReactNode;
  /**
   * 末尾追加的一行（ui-improve-14）：随内容滚动、排在最后一条记录之后，
   * 节点是这一行的单元格（role=gridcell），行容器与「在末尾」由网格负责。
   * 新建记录这类「表尾动作行」放在这里，而不是网格外面再钉一条。
   */
  trailingRow?: ReactNode;
  /**
   * 远端光标（票 m2-frontend-21）：按 (record, field) 返回停在该格的用户 id。
   * 网格只画框、不解释颜色与身份；窄屏由调用方决定不传。
   */
  remoteCursors?: (recordId: string, fieldId: string) => readonly string[] | undefined;
  /** 选中格变化的出口：调用方据此节流发送自己的光标。 */
  onCellCursor?: (recordId: string, fieldId: string) => void;
  /** 文本单元格编辑会话的起止（票 m2-frontend-22）：调用方据此创建/销毁 Y.Doc。 */
  onEditBegin?: (recordId: string, fieldId: string) => void;
  onEditEnd?: (recordId: string, fieldId: string) => void;
  /**
   * 网格视口元素（滚动容器）的引用：窄屏弹层关闭后把焦点还给网格用
   * （触屏点按没有可聚焦锚点，票 ui-foundation-14 第 5 条）。
   */
  ref?: Ref<HTMLDivElement>;
}

export function Grid({
  fields,
  records,
  onCellCommit,
  onScrollSample,
  label = "维枢表格",
  density = DEFAULT_DENSITY,
  viewportHeight = DEFAULT_VIEWPORT_HEIGHT,
  onColumnResize,
  onCellActivate,
  activateOnClick = true,
  onPaste,
  describedBy,
  columnHeaderAction,
  rowActions,
  trailingRow,
  remoteCursors,
  onCellCursor,
  onEditBegin,
  onEditEnd,
  ref,
}: GridProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // 内部虚拟器要拿滚动容器，调用方要拿焦点落点：两个引用都指向同一个元素。
  const setScrollNode = useCallback(
    (node: HTMLDivElement | null) => {
      scrollRef.current = node;
      if (typeof ref === "function") {
        ref(node);
        return;
      }
      if (ref !== null && ref !== undefined) {
        (ref as { current: HTMLDivElement | null }).current = node;
      }
    },
    [ref],
  );
  const gridId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [position, setPosition] = useState<CellPosition>({ row: 0, col: 0 });
  // 逐字段写失败原因（422 validation.invalid 的 details.fields[]）与字段级只读（field.readonly）。
  // 它们描述的是「这一列为什么没写进去」，与某一行的编辑会话无关，因此按字段 id 挂。
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [serverReadOnly, setServerReadOnly] = useState<Readonly<Record<string, string>>>({});
  // 服务端判定的字段只读折进有效字段：渲染、打开与外部刷新都按同一份判定。
  const effectiveFields = useMemo(() => {
    if (Object.keys(serverReadOnly).length === 0) return fields;
    return fields.map((field) => {
      const reason = serverReadOnly[field.id];
      return reason === undefined ? field : { ...field, readOnlyReason: reason };
    });
  }, [fields, serverReadOnly]);
  // 会话的提交与下一行查询读最新 props；回调只创建一次。
  const latest = useRef({ records, fields: effectiveFields, onCellCommit });
  useEffect(() => {
    latest.current = { records, fields: effectiveFields, onCellCommit };
  });
  const commit = useCallback((intent: CellCommitIntent) => latest.current.onCellCommit(intent), []);
  const nextRow = useCallback((current: { record: CellViewRecord; field: CellViewField }) => {
    const index = latest.current.records.findIndex((record) => record.id === current.record.id);
    const record = index === -1 ? undefined : latest.current.records[index + 1];
    const field = latest.current.fields.find((candidate) => candidate.id === current.field.id);
    return record === undefined || field === undefined ? null : { record, field };
  }, []);
  const [session] = useState(() => createEditSession({ commit, nextRow }));
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  // 数据或字段变化交给会话：草稿型保留用户输入；目标消失或变为只读时退出行内编辑。
  useEffect(() => {
    const current = session.getSnapshot();
    if (current.phase === "idle") return;
    const record = records.find((candidate) => candidate.id === current.target.recordId);
    const field = effectiveFields.find((candidate) => candidate.id === current.target.fieldId);
    session.dispatch({
      type: "refresh",
      seed: record !== undefined && field !== undefined ? { record, field } : null,
    });
  }, [effectiveFields, records, session]);
  // 外壳只执行效果：把焦点放回单元格或网格容器；编辑器自己的焦点由编辑态 effect 管理。
  const pendingFocus = useRef<Extract<EditEffect, { kind: "focus" }> | null>(null);
  useEffect(
    () =>
      session.onEffect((effect) => {
        switch (effect.kind) {
          case "field-errors":
            setFieldErrors((current) => {
              const next = { ...current };
              for (const failure of effect.errors) next[failure.fieldId] = failure.message;
              return next;
            });
            return;
          case "accepted":
            setFieldErrors((current) => {
              if (!(effect.target.fieldId in current)) return current;
              const next = { ...current };
              delete next[effect.target.fieldId];
              return next;
            });
            return;
          case "readonly":
            setServerReadOnly((current) => {
              const next = { ...current };
              for (const fieldId of effect.fieldIds) next[fieldId] = effect.reason;
              return next;
            });
            return;
          case "focus": {
            if (effect.mode === "grid") pendingFocus.current = effect;
            const target = effect.target;
            if (target !== "grid") {
              const row = latest.current.records.findIndex(
                (record) => record.id === target.recordId,
              );
              const col = latest.current.fields.findIndex((field) => field.id === target.fieldId);
              if (row !== -1 && col !== -1) setPosition({ row, col });
            }
            return;
          }
        }
      }),
    [session],
  );
  const focusKey =
    snapshot.phase === "idle"
      ? null
      : snapshot.target.recordId + ":" + snapshot.target.fieldId + ":" + snapshot.phase;
  useEffect(() => {
    if (snapshot.phase === "editing" || snapshot.phase === "rejected") inputRef.current?.focus();
  }, [focusKey, snapshot.phase]);
  useEffect(() => {
    const pending = pendingFocus.current;
    if (pending === null) return;
    pendingFocus.current = null;
    const container = scrollRef.current;
    if (container === null) return;
    const target = pending.target;
    if (target === "grid") {
      container.focus();
      return;
    }
    const row = latest.current.records.findIndex((record) => record.id === target.recordId);
    const col = latest.current.fields.findIndex((field) => field.id === target.fieldId);
    const cell =
      row === -1 || col === -1
        ? null
        : container.querySelector<HTMLElement>('[data-row="' + row + '"][data-col="' + col + '"]');
    (cell ?? container).focus();
  }, [snapshot, position]);
  const rowHeightPx = rowHeight(density);
  // 列宽的权威值在调用方：受控值（fields[].width）优先，本地覆盖只给既没接线也没给宽度的页面兜底。
  // 换表是否重挂载由调用方用 key 决定（记录页按 tableId 重挂），本组件不带表标识、也不清理覆盖。
  const [widthOverrides, setWidthOverrides] = useState<Record<string, number>>({});

  const widthOf = useCallback(
    (field: CellViewField): number =>
      clampColumnWidth(field.width ?? widthOverrides[field.id] ?? DEFAULT_COLUMN_WIDTH),
    [widthOverrides],
  );

  const applyWidth = useCallback(
    (field: CellViewField, width: number) => {
      const next = clampColumnWidth(width);
      // 受控时只上报、不落本地：本地值会遮蔽调用方下一次回写（同名字段换表时还会串宽度）。
      if (field.width === undefined) {
        setWidthOverrides((current) => ({ ...current, [field.id]: next }));
      }
      onColumnResize?.(field.id, next);
    },
    [onColumnResize],
  );

  // 进行中的列宽拖拽：卸载时按这个句柄收尾，监听不会留在 window 上（票 ui-foundation-14 第 3 条）。
  const stopResizeRef = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      stopResizeRef.current?.();
    },
    [],
  );

  // 拖动手势：指针捕获让事件始终回到手柄本身，指针滑出列头也继续跟手；
  // 松开、pointercancel 与卸载都会清掉监听，收尾时把手柄放回焦点，键盘可以接着调宽。
  const startResize = useCallback(
    (event: ReactPointerEvent<HTMLSpanElement>, field: CellViewField) => {
      if (event.button !== 0) return;
      const handle = event.currentTarget;
      const pointerId = event.pointerId;
      const startX = event.clientX;
      const startWidth = widthOf(field);
      const move = (moveEvent: PointerEvent) => {
        applyWidth(field, startWidth + (moveEvent.clientX - startX));
      };
      const stop = (returnFocus: boolean) => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onCancel);
        if (handle.hasPointerCapture?.(pointerId) === true) {
          handle.releasePointerCapture(pointerId);
        }
        stopResizeRef.current = null;
        if (returnFocus) handle.focus();
      };
      const onUp = () => stop(true);
      const onCancel = () => stop(false);
      stopResizeRef.current = () => stop(false);
      // jsdom 与老浏览器没有指针捕获：退化成「监听从手柄上冒泡」，其余行为一致。
      handle.setPointerCapture?.(pointerId);
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onCancel);
      // 拖动期间不选中文字；焦点由 stop 显式给回手柄。
      event.preventDefault();
    },
    [applyWidth, widthOf],
  );

  const resizeByKey = useCallback(
    (event: KeyboardEvent<HTMLSpanElement>, field: CellViewField) => {
      // 手柄本身是个控件：键盘事件不再冒泡给网格，免得 Enter 顺手打开单元格编辑。
      event.stopPropagation();
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      applyWidth(field, stepColumnWidth(widthOf(field), event.key === "ArrowRight" ? 1 : -1));
    },
    [applyWidth, widthOf],
  );

  /** 重新编辑或写成功后，这一格上一次的字段原因就不再成立。 */
  const clearFieldError = useCallback((fieldId: string | null) => {
    if (fieldId === null) return;
    setFieldErrors((current) => {
      if (!(fieldId in current)) return current;
      const next = { ...current };
      delete next[fieldId];
      return next;
    });
  }, []);

  const bounds = useMemo(
    () => ({ rowCount: records.length, colCount: fields.length }),
    [records.length, fields.length],
  );

  // TanStack Virtual 返回的函数无法被编译器安全 memoize（该库的已知限制），
  // 而网格本来就要随滚动每帧重渲染，因此在这里定点豁免。
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: records.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeightPx,
    overscan: OVERSCAN,
    initialRect: { width: 900, height: viewportHeight },
  });

  // 行与列头都要铺满内容宽度：粘列的 containing block 只有覆盖整个内容宽度，
  // 横向滚过一屏后首列才不会被行框一起带走。
  const totalWidth = useMemo(
    () =>
      ROW_NUMBER_WIDTH +
      fields.reduce((sum, field) => sum + widthOf(field), 0) +
      (rowActions === undefined ? 0 : ROW_ACTIONS_WIDTH),
    [fields, rowActions, widthOf],
  );

  const beginEdit = useCallback(
    (next: CellPosition) => {
      const record = records[next.row];
      const field = effectiveFields[next.col];
      if (record === undefined || field === undefined) return;
      // 行内入口由注册表声明；浮层入口由调用方的弹层承接。
      if (fieldRegistry.get(field.type).editor !== "inline") return;
      // 重新编辑这一列时，上一次的字段原因不再成立。
      clearFieldError(field.id);
      session.dispatch({ type: "open", seed: { record, field }, surface: "inline" });
    },
    [clearFieldError, effectiveFields, records, session],
  );

  const changeDraft = useCallback(
    (next: string) => session.dispatch({ type: "input", raw: next }),
    [session],
  );

  const commitDraft = useCallback(
    (trigger: "enter" | "blur", composing: boolean) =>
      session.dispatch({ type: "submit", trigger, composing }),
    [session],
  );

  const cancelEdit = useCallback(() => session.dispatch({ type: "cancel" }), [session]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (snapshot.phase !== "idle") return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setPosition((current) => moveSelection(current, { row: 1, col: 0 }, bounds));
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setPosition((current) => moveSelection(current, { row: -1, col: 0 }, bounds));
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        setPosition((current) => moveSelection(current, { row: 0, col: 1 }, bounds));
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setPosition((current) => moveSelection(current, { row: 0, col: -1 }, bounds));
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        // Enter 与点按同一条路径：浮层入口的字段打开弹层；窄屏对所有字段都把弹层当第一编辑形态。
        const record = records[position.row];
        const field = fields[position.col];
        if (record !== undefined && field !== undefined) {
          const sheet = fieldRegistry.get(field.type).editor === "sheet";
          if (sheet || (activateOnClick && onCellActivate !== undefined)) {
            onCellActivate?.({
              row: position.row,
              col: position.col,
              recordId: record.id,
              fieldId: field.id,
            });
            return;
          }
        }
        beginEdit(position);
      }
    },
    [activateOnClick, beginEdit, bounds, fields, onCellActivate, position, records, snapshot.phase],
  );

  const handleClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const cell = cellFromEvent(event);
      if (cell === null) return;
      setPosition(cell);
      const record = records[cell.row];
      const field = fields[cell.col];
      if (record === undefined || field === undefined) return;
      // 点按打开弹层：窄屏对所有字段（activateOnClick），桌面只给浮层入口的字段。
      if (!activateOnClick && fieldRegistry.get(field.type).editor !== "sheet") return;
      onCellActivate?.({ row: cell.row, col: cell.col, recordId: record.id, fieldId: field.id });
    },
    [activateOnClick, fields, onCellActivate, records],
  );

  // 粘贴的锚点是聚焦单元格：网格自身持有选区，调用方不必再传一份行列状态。
  // 编辑中的粘贴不进这里——收集到的文本会绕过编辑器自己的草稿与提交路径。
  const handlePaste = useCallback(
    (event: ClipboardEvent<HTMLDivElement>) => {
      if (onPaste === undefined) return;
      if (snapshot.phase !== "idle") return;
      const text = event.clipboardData.getData("text/plain");
      if (text === "") return;
      // 挪动选区到锚点之后才拦默认行为：没接管就不改变浏览器的粘贴语义。
      event.preventDefault();
      onPaste({ row: position.row, col: position.col, text });
    },
    [onPaste, position.col, position.row, snapshot.phase],
  );

  const handleDoubleClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const cell = cellFromEvent(event);
      if (cell === null) return;
      setPosition(cell);
      const record = records[cell.row];
      const field = fields[cell.col];
      // 浮层入口的字段在桌面也交给调用方的弹层：选项控件只在那里出现。
      if (
        record !== undefined &&
        field !== undefined &&
        fieldRegistry.get(field.type).editor === "sheet"
      ) {
        onCellActivate?.({ row: cell.row, col: cell.col, recordId: record.id, fieldId: field.id });
        return;
      }
      // 弹层是第一编辑形态（窄屏）时，双击不再叠一层行内编辑；
      // 没接弹层出口的页面（网格 PoC）仍按桌面形态就地编辑。
      if (activateOnClick && onCellActivate !== undefined) return;
      beginEdit(cell);
    },
    [activateOnClick, beginEdit, fields, onCellActivate, records],
  );

  useEffect(() => {
    virtualizer.scrollToIndex(position.row, { align: "auto" });
  }, [position.row, virtualizer]);

  // 选区变化（点按、方向键、滚动到新行）都算光标移动：坐标由网格持有，调用方只管发。
  useEffect(() => {
    const record = records[position.row];
    const field = fields[position.col];
    if (record === undefined || field === undefined) return;
    onCellCursor?.(record.id, field.id);
  }, [fields, onCellCursor, position.col, position.row, records]);

  // 文本单元格的编辑会话：进入编辑时建文档，提交成功或被取消后销毁（约定第 13 条第 3 款）。
  const editingText =
    snapshot.phase === "editing" ||
    snapshot.phase === "rejected" ||
    snapshot.phase === "submitting";
  const inlineText =
    editingText && snapshot.surface === "inline"
      ? {
          target: snapshot.target,
          field: fields.find((field) => field.id === snapshot.target.fieldId),
        }
      : null;
  useTextEditSession(
    inlineText !== null && inlineText.field?.type === "text"
      ? { recordId: inlineText.target.recordId, fieldId: inlineText.target.fieldId }
      : null,
    onEditBegin,
    onEditEnd,
  );

  const virtualItems = virtualizer.getVirtualItems();
  // jsdom 没有布局：量不到滚动容器时虚拟器给不出区间。
  // 退化到「按视口高度估一个首屏区间」，浏览器里永远走上面那条分支。
  const items =
    virtualItems.length > 0
      ? virtualItems
      : Array.from(
          { length: Math.min(records.length, Math.ceil(viewportHeight / rowHeightPx) + OVERSCAN) },
          (_, index) => ({ index, start: index * rowHeightPx, size: rowHeightPx }),
        );

  return (
    <div
      ref={setScrollNode}
      role="grid"
      aria-rowcount={records.length + (trailingRow === undefined ? 1 : 2)}
      aria-colcount={fields.length + (rowActions === undefined ? 0 : 1)}
      aria-label={label}
      aria-describedby={describedBy}
      data-density={density}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onPaste={handlePaste}
      onScroll={onScrollSample}
      className="grid-density relative overflow-auto bg-surface focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
      style={{ height: viewportHeight }}
    >
      <div
        role="row"
        aria-rowindex={1}
        className="sticky top-0 z-panel flex min-w-full bg-table-header"
        style={{ width: totalWidth }}
      >
        {/* 行号列只放行号：列头用同宽的空白占位保持左右对齐。 */}
        <div
          aria-hidden="true"
          className="sticky left-0 z-panel shrink-0 border-b border-border bg-table-header"
          style={{ width: ROW_NUMBER_WIDTH }}
        />
        {fields.map((field, index) => {
          const width = widthOf(field);
          const headerLabelId = gridId + "-header-" + field.id;
          return (
            <div
              key={field.id}
              role="columnheader"
              aria-colindex={index + 1}
              // 手柄自己带可读名称；列头靠 aria-labelledby 保住原名，不让手柄的名字拼进来。
              aria-labelledby={headerLabelId}
              className={[
                "group/header shrink-0 border-b border-r border-border-subtle px-3 py-2 text-left text-xs font-medium text-muted-foreground",
                isFrozenColumn(index) ? "sticky z-panel bg-table-header shadow-sticky" : "relative",
              ].join(" ")}
              style={{
                width,
                ...(isFrozenColumn(index) ? { left: ROW_NUMBER_WIDTH } : {}),
              }}
            >
              <span id={headerLabelId}>{field.name}</span>
              {columnHeaderAction === undefined ? null : (
                // 操作位钉在列头右缘内侧：列宽手柄占着 right-0 的 8px，两个热区不重叠。
                // 平时不占视觉，悬停或键盘聚焦列头时才显形（触屏点按同样能触发 focus-within）。
                <span className="absolute inset-y-0 right-2 flex items-center opacity-0 transition-opacity duration-fast group-hover/header:opacity-100 focus-within:opacity-100">
                  {columnHeaderAction(field, index)}
                </span>
              )}
              <span
                role="separator"
                aria-orientation="vertical"
                aria-label={"调整" + field.name + "列宽"}
                aria-valuenow={width}
                aria-valuemin={MIN_COLUMN_WIDTH}
                aria-valuemax={MAX_COLUMN_WIDTH}
                tabIndex={0}
                onPointerDown={(event) => startResize(event, field)}
                onKeyDown={(event) => resizeByKey(event, field)}
                onDoubleClick={() => applyWidth(field, DEFAULT_COLUMN_WIDTH)}
                className="absolute inset-y-0 right-0 w-2 cursor-col-resize hover:bg-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
              />
            </div>
          );
        })}
        {rowActions === undefined ? null : (
          <div
            role="columnheader"
            aria-colindex={fields.length + 1}
            className="shrink-0 border-b border-border px-1 py-2"
            style={{ width: ROW_ACTIONS_WIDTH }}
          >
            <span className="sr-only">记录操作</span>
          </div>
        )}
      </div>
      <div
        style={{
          height: virtualizer.getTotalSize() + (trailingRow === undefined ? 0 : rowHeightPx),
          position: "relative",
          width: totalWidth,
        }}
      >
        {items.map((item) => {
          const record = records[item.index];
          const activeTarget = snapshot.phase === "idle" ? null : snapshot.target;
          const rejection = snapshot.phase === "idle" ? null : snapshot.error;
          const activeDraft =
            snapshot.phase !== "idle" && typeof snapshot.draft === "string" ? snapshot.draft : "";
          if (!record) return null;
          return (
            <div
              key={record.id}
              role="row"
              aria-rowindex={item.index + 2}
              className="group/row absolute left-0 top-0 flex w-full h-cell"
              style={{ transform: "translateY(" + item.start + "px)" }}
            >
              {/* 行号：非数据列，既不带 data-row/data-col 也不参与选区与编辑。 */}
              <div
                role="rowheader"
                className="sticky left-0 z-panel flex shrink-0 items-center justify-center border-b border-border-subtle bg-table-header text-cell text-tertiary-foreground tabular-nums group-hover/row:bg-row-hover"
                style={{ width: ROW_NUMBER_WIDTH }}
              >
                {item.index + 1}
              </div>
              {fields.map((field, colIndex) => {
                // 服务端当场判定的字段只读压过本地登记的类型原因（422 field.readonly）。
                const access = writeAccess(record, field, serverReadOnly[field.id]);
                const fieldError = fieldErrors[field.id] ?? null;
                const isSelected = position.row === item.index && position.col === colIndex;
                // 会话是「这一格正在被编辑吗」的唯一来源，Grid 不自己读相位。
                const isActive =
                  activeTarget !== null &&
                  activeTarget.recordId === record.id &&
                  activeTarget.fieldId === field.id;
                const isSubmitting = isActive && snapshot.phase === "submitting";
                // 行内控件只有行内入口的字段才有；浮层入口的字段由调用方的弹层编辑。
                const inlineControl = inlineControlFor(field.type);
                // 只读原因是数据：它同时作为可读文本存在，不依赖 hover（约定第 4 条、第 13 条）。
                // 可写性未知不产生原因，因此这里只会出现「已知只读」的说明（docs/adr/0010）。
                // 描述优先级：这一列的字段原因（最具体）→ 本格的提交被拒原因 → 已知只读原因。
                const description =
                  fieldError ??
                  (isActive && rejection !== null
                    ? rejection
                    : access.writable
                      ? null
                      : access.reason);
                const descriptionId =
                  description === null
                    ? undefined
                    : gridId + "-cell-" + item.index + "-" + colIndex;
                const cursorUsers = remoteCursors?.(record.id, field.id) ?? NO_CURSORS;
                return (
                  <div
                    key={field.id}
                    role="gridcell"
                    aria-colindex={colIndex + 1}
                    aria-selected={isSelected}
                    aria-readonly={!access.writable}
                    aria-describedby={descriptionId}
                    data-row={item.index}
                    data-col={colIndex}
                    tabIndex={-1}
                    className={[
                      "relative flex shrink-0 items-center border-b border-border-subtle px-3 text-cell",
                      "group-hover/row:bg-row-hover",
                      isFrozenColumn(colIndex) ? "sticky z-panel shadow-sticky" : "",
                      // 已知只读只用弱化文字，不整块灰底：灰底会被读成「不可用」，而这里只是不可编辑。
                      access.writable ? "bg-surface" : "bg-surface text-muted-foreground",
                      isSelected ? "ring-2 ring-inset ring-grid-selected" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    style={{
                      width: widthOf(field),
                      ...(isFrozenColumn(colIndex) ? { left: ROW_NUMBER_WIDTH } : {}),
                    }}
                  >
                    {description === null ? null : (
                      <span id={descriptionId} className="sr-only">
                        {description}
                      </span>
                    )}
                    {cursorUsers.length === 0 ? null : (
                      <span
                        aria-hidden="true"
                        title={"协作者：" + cursorUsers.join("、")}
                        className="pointer-events-none absolute inset-0 border-2 border-ring"
                      />
                    )}
                    {isActive ? (
                      inlineControl === undefined ? null : (
                        <CellEditor
                          field={field}
                          control={inlineControl}
                          draft={activeDraft}
                          disabled={isSubmitting}
                          inputRef={inputRef}
                          onChange={changeDraft}
                          onCommit={commitDraft}
                          onCancel={cancelEdit}
                        />
                      )
                    ) : (
                      <CellContent field={field} value={record.values[field.id] ?? null} />
                    )}
                  </div>
                );
              })}
              {rowActions === undefined ? null : (
                <div
                  role="gridcell"
                  aria-colindex={fields.length + 1}
                  tabIndex={-1}
                  // 行操作不参与选区与编辑：不带 data-row/data-col，
                  // 键盘事件也不冒泡给网格，免得 Enter 顺手打开行内编辑。
                  onKeyDown={(event) => event.stopPropagation()}
                  className="flex shrink-0 items-center justify-center border-b border-border-subtle px-1"
                  style={{ width: ROW_ACTIONS_WIDTH }}
                >
                  {rowActions(record)}
                </div>
              )}
            </div>
          );
        })}
        {trailingRow === undefined ? null : (
          <div
            role="row"
            aria-rowindex={records.length + 2}
            className="group/trail absolute left-0 top-0 flex w-full h-cell transition-colors duration-fast hover:bg-row-hover"
            style={{ transform: "translateY(" + virtualizer.getTotalSize() + "px)" }}
          >
            {trailingRow}
          </div>
        )}
      </div>
    </div>
  );
}
