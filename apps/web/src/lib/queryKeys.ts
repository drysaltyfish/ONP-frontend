/**
 * Query 键与失效策略的唯一来源（docs/adr/0001、票面「Query 键集中在唯一一处」）。
 * 页面不拼键：新增页面只复用这里的键与失效函数。
 */
import type { QueryClient } from "@tanstack/react-query";

/** 记录分页的两种形态按后端契约互斥：游标不再带 offset，偏移不再带 cursor。 */
export type RecordsPosition =
  | { kind: "offset"; offset: number }
  | { kind: "cursor"; cursor: string };

export const queryKeys = {
  identity: ["identity"] as const,
  apps: ["apps"] as const,
  tables: (appId: string) => ["tables", appId] as const,
  fields: (tableId: string) => ["fields", tableId] as const,
  records: (tableId: string) => ["records", tableId] as const,
  recordsPage: (tableId: string, position: RecordsPosition) =>
    position.kind === "cursor"
      ? (["records", tableId, "cursor", position.cursor] as const)
      : (["records", tableId, "offset", position.offset] as const),
};

/** 写入成功、冲突或权限降级后都要重取该表的当前页：失效范围与键在同一处定义。 */
export function invalidateRecords(client: QueryClient, tableId: string): Promise<void> {
  return client.invalidateQueries({ queryKey: queryKeys.records(tableId) });
}

export function invalidateTables(client: QueryClient, appId: string): Promise<void> {
  return client.invalidateQueries({ queryKey: queryKeys.tables(appId) });
}
