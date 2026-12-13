/**
 * 记录取数的路径与分页参数（纯函数）。
 *
 * 「当前页」与「累积页」两种取数共用同一份端点构造与页大小：要追加一页，只是换一组位置，
 * 不需要再知道端点怎么写。缓存键仍由 lib/queryKeys.ts 负责。
 */
import type { RecordsPosition } from "@/lib/queryKeys";

export const RECORDS_PAGE_SIZE = 50;

function pageQuery(position: RecordsPosition): string {
  const params = new URLSearchParams({ limit: String(RECORDS_PAGE_SIZE) });
  if (position.kind === "cursor") params.set("cursor", position.cursor);
  else params.set("offset", String(position.offset));
  return params.toString();
}

export function recordsPath(tableId: string, position: RecordsPosition): string {
  return "/tables/" + encodeURIComponent(tableId) + "/records?" + pageQuery(position);
}

/** 按视图取数的路径：看板等追加式分页与表格共用这一条构造。 */
export function viewRecordsPath(viewId: string, position: RecordsPosition): string {
  return "/views/" + encodeURIComponent(viewId) + "/records?" + pageQuery(position);
}

/** 偏移分页是否还有下一页：游标分支由调用方另判（分组 + cursor 后端一律 422）。 */
export function offsetHasNext(position: RecordsPosition, total: number | undefined): boolean {
  return (
    position.kind === "offset" && total !== undefined && position.offset + RECORDS_PAGE_SIZE < total
  );
}
