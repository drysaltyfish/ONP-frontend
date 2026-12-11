/** 应用列表：页面只拿视图数据与回调，不接触端点与错误信封。 */
import type { paths } from "@onp/api-types";

import { useListQuery } from "@/hooks/useListQuery";
import type { ApiError } from "@/lib/api";
import type { App } from "@/lib/contract";
import { queryKeys } from "@/lib/queryKeys";

type AppsResponse = paths["/apps"]["get"]["responses"][200]["content"]["application/json"];

export interface AppsState {
  apps: App[];
  total: number;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
}

export function useApps(): AppsState {
  const query = useListQuery<AppsResponse>(queryKeys.apps, "/apps");
  return {
    apps: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    loading: query.loading,
    error: query.error,
    reload: query.reload,
  };
}
