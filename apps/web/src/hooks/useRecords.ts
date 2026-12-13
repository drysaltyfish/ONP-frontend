/**
 * 记录分页：游标与偏移按后端契约互斥（见 lib/queryKeys.ts 的 RecordsPosition）。
 * 首页用 offset=0；响应给了 next_cursor 就改用游标，只有 offset 分页（带 total）时继续算偏移。
 * 查询本体走 useListQuery，这里只保留翻页状态。
 *
 * 取数入口由当前视图决定（票 m2-frontend-06）：有视图走 /views/{id}/records，没有时走表格入口，
 * 两条入口共用同一套记录模型与分页状态（spec「取数与分页」）。分页位置按入口打标：
 * 切换视图回到第一页——游标绑定上一视图的筛选与排序，带过去只会 422。
 *
 * 光看入口还不够（票 m2-frontend-08 修票 07 报的游标 bug）：同一个视图里改筛选或排序之后，
 * 旧游标同样失效。所以分页位置还按「查询形状」（configRevision，由页面从 filter + sort + group 派生）打标，
 * 形状一变就回到 offset=0 并丢掉游标；列宽与显隐不进这个形状，改列宽不会把用户翻回第一页。
 */
import { useCallback, useMemo, useState } from "react";
import type { paths } from "@onp/api-types";

import { useListQuery } from "@/hooks/useListQuery";
import type { ApiError } from "@/lib/api";
import type { RecordRow } from "@/lib/contract";
import { queryKeys, type RecordsPosition } from "@/lib/queryKeys";
import { viewWarningText } from "@/lib/viewWarnings";

// 按视图取数的响应是表格响应的超集（groups / groups_truncated / warnings）；
// 表格入口不返回这几项，读取时按缺省处理即可。
type RecordsResponse =
  paths["/views/{view_id}/records"]["get"]["responses"][200]["content"]["application/json"];

/** groups 摘要的一条（分组视图才返回）：二维时 key 标识叶子组。 */
export type RecordGroupBucket = NonNullable<RecordsResponse["groups"]>[number];

export const RECORDS_PAGE_SIZE = 50;

const FIRST_PAGE: RecordsPosition = { kind: "offset", offset: 0 };
const NO_GROUPS: RecordGroupBucket[] = [];
const NO_WARNINGS: NonNullable<RecordsResponse["warnings"]> = [];

export interface RecordsOptions {
  /** 当前视图；null 或缺省时走表格入口。 */
  viewId?: string | null;
  /** 视图列表还没到位时先不取数：否则会先按表格取一次、再按视图取一次同一页。 */
  enabled?: boolean;
  /**
   * 查询形状的版本（筛选 + 排序的序列化结果）：它一变，游标与偏移就作废。
   * 缺省视为空形状，于是只有切换取数入口会重置分页（票 06 的行为）。
   */
  configRevision?: string;
  /**
   * 只走 offset 分页（分组视图）：后端对分组 + cursor 返回 422，
   * 因此不把 next_cursor 当成翻页依据，hasNext 只看 total（票 m2-frontend-16）。
   */
  offsetOnly?: boolean;
}

function pageQuery(position: RecordsPosition): string {
  const params = new URLSearchParams({ limit: String(RECORDS_PAGE_SIZE) });
  if (position.kind === "cursor") params.set("cursor", position.cursor);
  else params.set("offset", String(position.offset));
  return params.toString();
}

function recordsPath(tableId: string, position: RecordsPosition): string {
  return "/tables/" + encodeURIComponent(tableId) + "/records?" + pageQuery(position);
}

/**
 * 按视图取数的路径：看板的分页取数（票 m2-frontend-13）复用这一条，
 * 两个 hook 的端点与分页参数只有一份构造，不各拼一次 query string。
 */
export function viewRecordsPath(viewId: string, position: RecordsPosition): string {
  return "/views/" + encodeURIComponent(viewId) + "/records?" + pageQuery(position);
}

/** 分页位置所属的网格与查询形状：任一变化，位置回到第一页。 */
interface PositionTag {
  scope: string;
  revision: string;
  position: RecordsPosition;
}

export interface RecordsState {
  records: RecordRow[];
  total: number | undefined;
  nextCursor: string | undefined;
  /** 分组摘要：分组视图才非空；组头条数用它（同一谓词下的全量计数）。 */
  groups: RecordGroupBucket[];
  /** 分组摘要被服务端截断（超过 1000 组）：只用于降级提示。 */
  groupsTruncated: boolean;
  /** 视图配置降级的可读说明（已翻译）；没有降级时为空。 */
  warnings: string[];
  hasNext: boolean;
  position: RecordsPosition;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
  nextPage: () => void;
}

export function useRecords(tableId: string, options: RecordsOptions = {}): RecordsState {
  const viewId = options.viewId ?? null;
  const enabled = options.enabled ?? true;
  const revision = options.configRevision ?? "";
  const offsetOnly = options.offsetOnly ?? false;
  const scope = viewId === null ? "table:" + tableId : "view:" + viewId;
  const [tagged, setTagged] = useState<PositionTag>({
    scope: "table:" + tableId,
    revision: "",
    position: FIRST_PAGE,
  });
  // 打标不匹配就回第一页：不 setState、不改缓存，只是这次渲染用第一页的键与参数。
  const position =
    tagged.scope === scope && tagged.revision === revision ? tagged.position : FIRST_PAGE;

  const queryKey =
    viewId === null
      ? queryKeys.recordsPage(tableId, position)
      : queryKeys.viewRecords(tableId, viewId, position);
  const path = viewId === null ? recordsPath(tableId, position) : viewRecordsPath(viewId, position);
  const query = useListQuery<RecordsResponse>(queryKey, path, { enabled });

  const total = query.data?.total;
  const nextCursor = query.data?.next_cursor;
  const nextOffset =
    position.kind === "offset" && total !== undefined
      ? position.offset + RECORDS_PAGE_SIZE
      : undefined;
  const hasOffsetNext = nextOffset !== undefined && total !== undefined && nextOffset < total;
  const hasNext = offsetOnly ? hasOffsetNext : nextCursor !== undefined || hasOffsetNext;
  // 降级说明按 code 翻成中文；译文函数是纯映射，这里只避免每次渲染都新建数组。
  const warnings = useMemo(
    () => (query.data?.warnings ?? NO_WARNINGS).map((warning) => viewWarningText(warning.code)),
    [query.data?.warnings],
  );

  const nextPage = useCallback(() => {
    const page = query.data;
    if (!offsetOnly && page?.next_cursor !== undefined) {
      setTagged({ scope, revision, position: { kind: "cursor", cursor: page.next_cursor } });
      return;
    }
    if (
      position.kind === "offset" &&
      page?.total !== undefined &&
      position.offset + RECORDS_PAGE_SIZE < page.total
    ) {
      setTagged({
        scope,
        revision,
        position: { kind: "offset", offset: position.offset + RECORDS_PAGE_SIZE },
      });
    }
  }, [offsetOnly, position, query.data, revision, scope]);

  return {
    records: query.data?.items ?? [],
    total,
    nextCursor,
    groups: query.data?.groups ?? NO_GROUPS,
    groupsTruncated: query.data?.groups_truncated === true,
    warnings,
    hasNext,
    position,
    loading: query.loading,
    error: query.error,
    reload: query.reload,
    nextPage,
  };
}
