/**
 * Query 键与失效策略的唯一来源（docs/adr/0001、票面「Query 键集中在唯一一处」）。
 * 页面不拼键：新增页面只复用这里的键与失效函数。
 */
import type { QueryClient } from "@tanstack/react-query";

/** 记录分页的两种形态按后端契约互斥：游标不再带 offset，偏移不再带 cursor。 */
export type RecordsPosition =
  | { kind: "offset"; offset: number }
  | { kind: "cursor"; cursor: string };

/** 分页位置在键里的写法：两种形态前缀不同，游标与偏移不会撞到同一个缓存槽。 */
function positionKey(position: RecordsPosition): readonly [string, string] {
  return position.kind === "cursor"
    ? (["cursor", position.cursor] as const)
    : (["offset", String(position.offset)] as const);
}

export const queryKeys = {
  identity: ["identity"] as const,
  apps: ["apps"] as const,
  tables: (appId: string) => ["tables", appId] as const,
  fields: (tableId: string) => ["fields", tableId] as const,
  /** 表的全部视图：列表即配置，视图维护（新建/改名/删除/写配置）失效这一条（票 m2-frontend-06/08）。 */
  views: (tableId: string) => ["views", tableId] as const,
  records: (tableId: string) => ["records", tableId] as const,
  /** 聚合汇总的前缀：与记录分页同根，但形状不同，单独给一个键。 */
  aggregatePrefix: (tableId: string) => ["records", tableId, "aggregate"] as const,
  recordsPage: (tableId: string, position: RecordsPosition) =>
    ["records", tableId, ...positionKey(position)] as const,
  /**
   * 按视图取数：视图决定筛选、排序与分页能力，所以键里带视图 id；
   * 它仍在 records 前缀下，invalidateRecords 的前缀失效同样覆盖视图取数。
   */
  viewRecords: (tableId: string, viewId: string, position: RecordsPosition) =>
    ["records", tableId, "view", viewId, ...positionKey(position)] as const,
  /**
   * 聚合汇总（票 m2-frontend-16）：仍在 records 前缀下，写入后的前缀失效会一起刷新小计；
   * 键里带分组维度与求和字段，换字段或换分组即换缓存槽。
   */
  aggregate: (tableId: string, groupBy: readonly string[], field: string, filterKey = "") =>
    ["records", tableId, "aggregate", ...groupBy, field, filterKey] as const,
};

/** 写入成功、冲突或权限降级后都要重取该表的当前页：失效范围与键在同一处定义。 */
export function invalidateRecords(client: QueryClient, tableId: string): Promise<void> {
  return client.invalidateQueries({ queryKey: queryKeys.records(tableId) });
}

/** 记录分页与聚合缓存同前缀：只改分页时用它把聚合排除掉。 */
export function isAggregateQueryKey(key: readonly unknown[]): boolean {
  return key[0] === "records" && key[2] === "aggregate";
}
