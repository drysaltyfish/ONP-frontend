/**
 * 分组视图的求和汇总（票 m2-frontend-16）：POST /tables/{id}/records:aggregate。
 *
 * 视图取数只给 count（groups 摘要），小计必须另发一次聚合：group_by 用视图 config.group，
 * 指标键由后端规定为 `sum:<字段 ID>`（后端 docs/queries.md「聚合与分组」）。
 * 汇总失败与加载都只影响组头，不阻塞记录；请求在没选字段或没有分组维度时不发。
 */
import { useQuery } from "@tanstack/react-query";
import type { paths } from "@onp/api-types";

import { useTransport } from "@/hooks/transport";
import { asApiError, type ApiError } from "@/lib/api";
import type { AggregateBucket, Filter } from "@/lib/contract";
import { queryKeys } from "@/lib/queryKeys";

type AggregateResponse =
  paths["/tables/{table_id}/records:aggregate"]["post"]["responses"][200]["content"]["application/json"];

export interface AggregateOptions {
  /** 分组维度：与视图 config.group 一致（最多两项）。 */
  groupBy: readonly string[];
  /** 求和字段；null 表示用户没选汇总，不发请求。 */
  field: string | null;
  /** 视图筛选：小计必须与组头条数同一口径（票 16 收口）。 */
  filter?: Filter;
  /** 前置数据未到位时先不发（例如字段列表还在加载）。 */
  enabled?: boolean;
}

export interface AggregateState {
  buckets: AggregateBucket[];
  /** 服务端在 1000 个桶处截断：只提示，不改变桶值。 */
  truncated: boolean;
  loading: boolean;
  error: ApiError | null;
}

const NO_BUCKETS: AggregateBucket[] = [];

export function useAggregate(tableId: string, options: AggregateOptions): AggregateState {
  const transport = useTransport();
  const { groupBy, field, filter } = options;
  const ready = (options.enabled ?? true) && field !== null && groupBy.length > 0;
  // 清空筛选时后端存的是 {}：空对象没有筛选语义，带上去可能 422，按无筛选处理。
  const hasFilter = filter !== undefined && Object.keys(filter).length > 0;
  const filterKey = hasFilter ? JSON.stringify(filter) : "";

  const query = useQuery({
    queryKey:
      field === null
        ? (["records", tableId, "aggregate", "none"] as const)
        : queryKeys.aggregate(tableId, groupBy, field, filterKey),
    queryFn: () =>
      transport<AggregateResponse>(
        "/tables/" + encodeURIComponent(tableId) + "/records:aggregate",
        {
          method: "POST",
          body: JSON.stringify({
            ...(hasFilter ? { filter } : {}),
            group_by: [...groupBy],
            metrics: [{ fn: "sum", field }],
          }),
        },
      ),
    retry: false,
    enabled: ready,
  });

  if (!ready) {
    return { buckets: NO_BUCKETS, truncated: false, loading: false, error: null };
  }
  return {
    buckets: query.data?.buckets ?? NO_BUCKETS,
    truncated: query.data?.truncated === true,
    loading: query.isPending,
    error: query.error === null ? null : asApiError(query.error),
  };
}
