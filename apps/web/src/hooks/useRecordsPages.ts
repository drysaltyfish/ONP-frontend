/**
 * 看板等分组视图的分页取数（票 m2-frontend-13）：只走 offset，按页追加。
 *
 * 为什么不能直接用 useRecords：它表达的是「当前页」——翻页会换掉位置，旧的页从界面消失。
 * 看板要把已加载的页拼成一份列表再分桶，所以这里保留每一页的位置并订阅页数条查询；
 * 两者共用 lib/queryKeys 的键与 useRecords 的路径构造，取数入口与失效规则不出现第二套。
 *
 * 分组视图不返回 next_cursor（后端 docs/views.md「视图取数」：分组 + cursor 一律 422），
 * 因此这里不处理游标；查询形状一变（筛选 + 排序）就回到第一页，旧页不参与拼接。
 */
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import type { paths } from "@onp/api-types";

import { RECORDS_PAGE_SIZE, viewRecordsPath } from "@/hooks/useRecords";
import { useTransport } from "@/hooks/transport";
import { asApiError, type ApiError } from "@/lib/api";
import type { RecordRow } from "@/lib/contract";
import { queryKeys, type RecordsPosition } from "@/lib/queryKeys";
import { viewWarningText } from "@/lib/viewWarnings";

type RecordsResponse =
  paths["/views/{view_id}/records"]["get"]["responses"][200]["content"]["application/json"];

const FIRST_PAGE: RecordsPosition = { kind: "offset", offset: 0 };
const NO_WARNINGS: NonNullable<RecordsResponse["warnings"]> = [];

export interface RecordsPagesOptions {
  /** 当前视图：分组视图的取数入口；看板没有「表格入口」这一种形态。 */
  viewId: string;
  /** 前置数据（字段列表）还没到位时先不取数。 */
  enabled?: boolean;
  /** 查询形状（筛选 + 排序）：它一变，已加载的页作废并回到第一页。 */
  configRevision?: string;
}

export interface RecordsPagesState {
  /** 已加载页按顺序拼接的记录。 */
  records: RecordRow[];
  total: number | undefined;
  /** 服务端分组摘要被截断：只用于降级提示，计数仍从 records 分桶。 */
  groupsTruncated: boolean;
  /** 视图配置降级的可读说明（已翻译）；与错误是两条通道，没有降级时为空。 */
  warnings: string[];
  hasNext: boolean;
  /** 首页加载中：界面给骨架而不是空态。 */
  loading: boolean;
  /** 任一页在飞（含追加）：加载更多据此禁用。 */
  pending: boolean;
  error: ApiError | null;
  reload: () => void;
  nextPage: () => void;
}

/** 已加载页的位置与它们所属的网格、查询形状：任一变化，页列表回到第一页。 */
interface PagesTag {
  scope: string;
  revision: string;
  positions: RecordsPosition[];
}

export function useRecordsPages(tableId: string, options: RecordsPagesOptions): RecordsPagesState {
  const viewId = options.viewId;
  const enabled = options.enabled ?? true;
  const revision = options.configRevision ?? "";
  const scope = "view:" + viewId;
  const transport = useTransport();
  const queryClient = useQueryClient();
  const [tagged, setTagged] = useState<PagesTag>({
    scope,
    revision: "",
    positions: [FIRST_PAGE],
  });
  // 打标不匹配就回第一页：不 setState、不改缓存，只是这次渲染用第一页。
  // 记忆化让「同一份页列表」的引用稳定，nextPage 的依赖才不会被每个渲染的新数组带走。
  const positions = useMemo(
    () =>
      tagged.scope === scope && tagged.revision === revision ? tagged.positions : [FIRST_PAGE],
    [tagged, scope, revision],
  );

  const queries = useQueries({
    queries: positions.map((position) => ({
      queryKey: queryKeys.viewRecords(tableId, viewId, position),
      queryFn: () => transport<RecordsResponse>(viewRecordsPath(viewId, position)),
      retry: false,
      enabled,
    })),
  });

  const first = queries[0];
  const lastPosition = positions[positions.length - 1];
  const total = first?.data?.total;
  // 降级说明按 code 翻成中文（与 useRecords 同一条投影）：首页的 warnings 代表这批页的配置状态。
  const warnings = useMemo(
    () => (first?.data?.warnings ?? NO_WARNINGS).map((warning) => viewWarningText(warning.code)),
    [first?.data?.warnings],
  );
  const hasNext =
    enabled &&
    lastPosition?.kind === "offset" &&
    total !== undefined &&
    lastPosition.offset + RECORDS_PAGE_SIZE < total;
  const pending = enabled && queries.some((query) => query.isFetching);
  const loading = enabled && (first === undefined || first.isPending);
  const failed = queries.find((query) => query.error !== null && query.error !== undefined);
  const error = failed?.error == null ? null : asApiError(failed.error);

  const reload = useCallback(() => {
    // 与写入后的失效同一范围：records 前缀覆盖按视图取数的所有页。
    void queryClient.invalidateQueries({ queryKey: queryKeys.records(tableId) });
  }, [queryClient, tableId]);

  const nextPage = useCallback(() => {
    if (lastPosition?.kind !== "offset" || total === undefined) return;
    const nextOffset = lastPosition.offset + RECORDS_PAGE_SIZE;
    if (nextOffset >= total) return;
    // 函数式更新：同一帧里连点两次也只会追加同一页（已存在的偏移不再订阅第二份）。
    setTagged((current) => {
      const base =
        current.scope === scope && current.revision === revision ? current.positions : [FIRST_PAGE];
      const loaded = base.some(
        (position) => position.kind === "offset" && position.offset === nextOffset,
      );
      if (loaded) return current;
      return { scope, revision, positions: [...base, { kind: "offset", offset: nextOffset }] };
    });
  }, [lastPosition, revision, scope, total]);

  return {
    records: queries.flatMap((query) => query.data?.items ?? []),
    total,
    groupsTruncated: first?.data?.groups_truncated === true,
    warnings,
    hasNext,
    loading,
    pending,
    error,
    reload,
    nextPage,
  };
}
