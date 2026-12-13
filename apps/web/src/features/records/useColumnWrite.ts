/**
 * 列配置写回的防抖（票 m2-frontend-08）。
 *
 * 拖拽列宽时每次指针移动都是一次变更；按像素发 PATCH 会把服务端打满，也会让版本冲突成串。
 * 所以拖拽期间只改本地宽度，停手 COLUMN_WRITE_DELAY_MS 之后才写一次。
 * 卸载或换网格时把待写的一次立即发出去：用户拖完就切视图，这次调整不该丢。
 */
import { useCallback, useEffect, useRef } from "react";

/** 停手多久算「拖拽结束」：足够盖住连续的方向键，又不至于让人以为没保存。 */
export const COLUMN_WRITE_DELAY_MS = 400;

export interface ColumnWriteScheduler<T> {
  /** 记下一次待写值；连续调用只有最后一次会落库。 */
  schedule: (value: T) => void;
  /** 立刻发出待写值（切视图、卸载时调用）。 */
  flush: () => void;
}

export function useColumnWrite<T>(
  write: (value: T) => void,
  delay: number = COLUMN_WRITE_DELAY_MS,
): ColumnWriteScheduler<T> {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ value: T } | null>(null);
  // 写回调每渲染都会重新创建（依赖当次渲染的列配置）：用 ref 拿最新的一份。
  const writer = useRef(write);

  useEffect(() => {
    writer.current = write;
  });

  const flush = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const next = pending.current;
    pending.current = null;
    if (next !== null) writer.current(next.value);
  }, []);

  const schedule = useCallback(
    (value: T) => {
      pending.current = { value };
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(flush, delay);
    },
    [delay, flush],
  );

  // 卸载时补发：effect 的清理按声明顺序在本次提交里先跑，此时 writer 仍是上一渲染的闭包，
  // 写回的仍是用户刚才拖动的那张表 / 那个视图。
  useEffect(() => () => flush(), [flush]);

  return { schedule, flush };
}
