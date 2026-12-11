// 虚拟化网格用 div 拼装：table 布局无法与绝对定位的虚拟行共存，ARIA 角色由容器与单元格承担。
// aria-readonly 在 ARIA 1.2 中属于 gridcell，oxlint 的规则表尚未覆盖这一点。
/* oxlint-disable jsx-a11y/prefer-tag-over-role, jsx-a11y/role-supports-aria-props */
import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent } from "react";

import { CellContent } from "./CellContent";
import { moveSelection, type CellPosition } from "./selection";
import type { CellViewField, CellViewRecord } from "./types";

const ROW_HEIGHT = 36;
const OVERSCAN = 8;
const VIEWPORT_HEIGHT = 480;
const DEFAULT_COLUMN_WIDTH = 200;
const COLUMN_WIDTHS: Record<string, number> = { title: 280, status: 140, due: 160, note: 260 };

function columnWidth(field: CellViewField): number {
  return COLUMN_WIDTHS[field.id] ?? DEFAULT_COLUMN_WIDTH;
}

function cellFromEvent(event: MouseEvent<HTMLDivElement>): CellPosition | null {
  const target = event.target as HTMLElement | null;
  const cell = target?.closest("[data-row][data-col]") ?? null;
  if (cell === null) return null;
  const row = Number(cell.getAttribute("data-row"));
  const col = Number(cell.getAttribute("data-col"));
  if (Number.isNaN(row) || Number.isNaN(col)) return null;
  return { row, col };
}

export interface GridProps {
  fields: CellViewField[];
  records: CellViewRecord[];
  onScrollSample?: () => void;
  /** 提交一个单元格：有回调时由数据层写入，本地覆盖只负责乐观显示。 */
  onCommit?: (recordId: string, fieldId: string, value: string) => void;
}

export function Grid({ fields, records, onScrollSample, onCommit }: GridProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [position, setPosition] = useState<CellPosition>({ row: 0, col: 0 });
  const [editing, setEditing] = useState<CellPosition | null>(null);
  const [draft, setDraft] = useState("");
  const [overrides, setOverrides] = useState<Record<string, string>>({});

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
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
    initialRect: { width: 900, height: VIEWPORT_HEIGHT },
  });

  const readOnlyReason = useCallback(
    (record: CellViewRecord, field: CellViewField): string | undefined => {
      return record.rowReadOnlyReason ?? field.readOnlyReason;
    },
    [],
  );

  const valueOf = useCallback(
    (record: CellViewRecord, field: CellViewField): string => {
      return overrides[record.id + ":" + field.id] ?? record.values[field.id] ?? "";
    },
    [overrides],
  );

  const beginEdit = useCallback(
    (next: CellPosition) => {
      const record = records[next.row];
      const field = fields[next.col];
      if (!record || !field) return;
      if (readOnlyReason(record, field)) return;
      setEditing(next);
      setDraft(valueOf(record, field));
    },
    [fields, readOnlyReason, records, valueOf],
  );

  const commitEdit = useCallback(() => {
    if (!editing) return;
    const record = records[editing.row];
    const field = fields[editing.col];
    setEditing(null);
    if (!record || !field) return;
    setOverrides((previous) => ({ ...previous, [record.id + ":" + field.id]: draft }));
    onCommit?.(record.id, field.id, draft);
  }, [draft, editing, fields, onCommit, records]);

  const cancelEdit = useCallback(() => setEditing(null), []);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (editing) return;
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
        beginEdit(position);
      }
    },
    [beginEdit, bounds, editing, position],
  );

  const handleClick = useCallback((event: MouseEvent<HTMLDivElement>) => {
    const cell = cellFromEvent(event);
    if (cell !== null) setPosition(cell);
  }, []);

  const handleDoubleClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const cell = cellFromEvent(event);
      if (cell !== null) beginEdit(cell);
    },
    [beginEdit],
  );

  useEffect(() => {
    virtualizer.scrollToIndex(position.row, { align: "auto" });
  }, [position.row, virtualizer]);

  useEffect(() => {
    if (editing !== null) inputRef.current?.focus();
  }, [editing]);

  // 记录换了一页或被重取时丢弃本地覆盖：服务端数据才是权威（写入失败后也靠这条回滚）。
  useEffect(() => {
    setOverrides({});
  }, [records]);

  const virtualItems = virtualizer.getVirtualItems();
  // jsdom 没有布局：量不到滚动容器时虚拟器给不出区间。
  // 退化到「按视口高度估一个首屏区间」，浏览器里永远走上面那条分支。
  const items =
    virtualItems.length > 0
      ? virtualItems
      : Array.from(
          { length: Math.min(records.length, Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + OVERSCAN) },
          (_, index) => ({ index, start: index * ROW_HEIGHT, size: ROW_HEIGHT }),
        );

  return (
    <div
      ref={scrollRef}
      role="grid"
      aria-rowcount={records.length + 1}
      aria-colcount={fields.length}
      aria-label="维枢表格 PoC"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onScroll={onScrollSample}
      className="relative overflow-auto rounded-md border border-border bg-surface"
      style={{ height: VIEWPORT_HEIGHT }}
    >
      <div
        role="row"
        aria-rowindex={1}
        className="sticky top-0 z-panel flex w-full bg-surface-muted"
      >
        {fields.map((field, index) => (
          <div
            key={field.id}
            role="columnheader"
            aria-colindex={index + 1}
            className="shrink-0 border-b border-r border-border px-3 py-2 text-left text-xs font-medium text-muted-foreground"
            style={{ width: columnWidth(field) }}
          >
            {field.name}
          </div>
        ))}
      </div>
      <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
        {items.map((item) => {
          const record = records[item.index];
          if (!record) return null;
          return (
            <div
              key={record.id}
              role="row"
              aria-rowindex={item.index + 2}
              className="absolute left-0 top-0 flex w-full"
              style={{ height: item.size, transform: "translateY(" + item.start + "px)" }}
            >
              {fields.map((field, colIndex) => {
                const reason = readOnlyReason(record, field);
                const isSelected = position.row === item.index && position.col === colIndex;
                const isEditing = editing?.row === item.index && editing.col === colIndex;
                const value = valueOf(record, field);
                return (
                  <div
                    key={field.id}
                    role="gridcell"
                    aria-colindex={colIndex + 1}
                    aria-selected={isSelected}
                    aria-readonly={reason !== undefined}
                    title={reason}
                    data-row={item.index}
                    data-col={colIndex}
                    tabIndex={-1}
                    className={
                      "flex shrink-0 items-center border-b border-r border-border px-3 text-sm " +
                      (reason ? "bg-surface-muted text-muted-foreground " : "") +
                      (isSelected ? "ring-2 ring-inset ring-ring" : "")
                    }
                    style={{ width: columnWidth(field) }}
                  >
                    {isEditing ? (
                      <input
                        ref={inputRef}
                        aria-label={field.name + " 编辑"}
                        className="w-full bg-surface px-1 text-sm text-foreground"
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        onBlur={commitEdit}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            commitEdit();
                          }
                          if (event.key === "Escape") {
                            event.preventDefault();
                            cancelEdit();
                          }
                        }}
                      />
                    ) : (
                      <CellContent field={field} value={value} />
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
