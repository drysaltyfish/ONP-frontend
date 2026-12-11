/** 应用列表：页面只拿视图数据与回调，不接触端点与错误信封。 */
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import type { paths } from "@onp/api-types";

import { useTransport } from "@/hooks/transport";
import { asApiError, type ApiError } from "@/lib/api";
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
  const transport = useTransport();
  const query = useQuery({
    queryKey: queryKeys.apps,
    queryFn: () => transport<AppsResponse>("/apps"),
    retry: false,
  });

  const reload = useCallback(() => {
    void query.refetch();
  }, [query]);

  return {
    apps: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    loading: query.isPending,
    error: query.error === null ? null : asApiError(query.error),
    reload,
  };
}
