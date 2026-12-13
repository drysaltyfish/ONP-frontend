/**
 * 协同帧落到记录缓存（票 m2-frontend-19）。
 *
 * 记录页的所有分页都在 `records` 前缀下；协同的单元格确认与远端写入只改命中的那几条，
 * 不重取整页——否则每次提交的确认都会换来一次网络请求。分组聚合另走失效，因为求和会变。
 */
import type { QueryClient } from "@tanstack/react-query";
import type { BridgeEffect } from "@onp/collab-client";

import type { RecordRow } from "@/lib/contract";
import { invalidateRecords, isAggregateQueryKey, queryKeys } from "@/lib/queryKeys";

/** 记录分页响应的最小形状：items 是唯一必须的，其余字段原样保留。 */
interface CachedRecordsPage {
  items?: RecordRow[];
  total?: number;
  [key: string]: unknown;
}

function updatePages(
  queryClient: QueryClient,
  tableId: string,
  update: (row: RecordRow) => RecordRow | null,
): void {
  queryClient.setQueriesData<CachedRecordsPage>(
    {
      queryKey: queryKeys.records(tableId),
      // 聚合缓存与记录分页同前缀，但没有 items；它由 invalidateAggregate 单独刷新。
      predicate: (query) => !isAggregateQueryKey(query.queryKey),
    },
    (previous) => {
      if (previous === undefined || !Array.isArray(previous.items)) return previous;
      let changed = false;
      let removed = 0;
      const items: RecordRow[] = [];
      for (const row of previous.items) {
        const next = update(row);
        if (next === null) {
          changed = true;
          removed += 1;
          continue;
        }
        if (next !== row) changed = true;
        items.push(next);
      }
      if (!changed) return previous;
      const total =
        removed > 0 && typeof previous.total === "number"
          ? Math.max(0, previous.total - removed)
          : previous.total;
      return { ...previous, items, total };
    },
  );
}

/** 一条 op_applied：把那一格改成服务端值，版本跟着走（下一次提交的 base_version 用它）。 */
export function applyCellToPages(
  queryClient: QueryClient,
  tableId: string,
  recordId: string,
  fieldId: string,
  value: unknown,
  version?: number,
  invalidateAggregate = true,
): void {
  updatePages(queryClient, tableId, (row) =>
    row.id === recordId
      ? {
          ...row,
          data: { ...row.data, [fieldId]: value },
          ...(version === undefined ? {} : { version }),
        }
      : row,
  );
  // 分组求和依赖被改的字段：只失效聚合，不动记录分页。
  // 乐观写入先不失效（提交还没确认），服务端值落地时再算一次。
  if (invalidateAggregate) {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.aggregatePrefix(tableId),
    });
  }
}

/** record_deleted：从当前页拿掉；计数与组头靠随后的失效对齐。 */
export function removeRecordFromPages(
  queryClient: QueryClient,
  tableId: string,
  recordId: string,
): void {
  updatePages(queryClient, tableId, (row) => (row.id === recordId ? null : row));
  void queryClient.invalidateQueries({
    queryKey: queryKeys.aggregatePrefix(tableId),
  });
}
/**
 * 桥翻译出的一条影响 → 记录缓存。提交通道只负责结算与提示，缓存投影只有这一处。
 * 冲突帧也在这里回写服务端值：编辑器要看见「现在服务端是什么」。
 */
export function applyCollabEffect(
  queryClient: QueryClient,
  tableId: string,
  effect: BridgeEffect,
): void {
  switch (effect.kind) {
    case "cell":
      applyCellToPages(
        queryClient,
        tableId,
        effect.recordId,
        effect.fieldId,
        effect.value,
        effect.version,
      );
      return;
    case "text":
      // 文本帧的 value 是服务端渲染后的投影：先对齐缓存，编辑中的草稿仍归编辑器。
      applyCellToPages(queryClient, tableId, effect.recordId, effect.fieldId, effect.value);
      return;
    case "conflict":
      applyCellToPages(
        queryClient,
        tableId,
        effect.recordId,
        effect.fieldId,
        effect.currentValue,
        effect.currentVersion,
      );
      return;
    case "record-deleted":
      removeRecordFromPages(queryClient, tableId, effect.recordId);
      void invalidateRecords(queryClient, tableId);
      return;
    case "record-restored":
      void invalidateRecords(queryClient, tableId);
      return;
    case "snapshot":
      // 快照是整页事实：分块收完重取一次，不把快照行与当前页逐条拼。
      if (effect.done) void invalidateRecords(queryClient, tableId);
      return;
    default:
      return;
  }
}
