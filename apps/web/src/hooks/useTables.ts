/** 某个应用下的表列表。 */
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import type { paths } from "@onp/api-types";

import { useTransport } from "@/hooks/transport";
import { asApiError, type ApiError } from "@/lib/api";
import type { Table } from "@/lib/contract";
import { queryKeys } from "@/lib/queryKeys";

type TablesResponse =
  paths["/apps/{app_id}/tables"]["get"]["responses"][200]["content"]["application/json"];

export interface TablesState {
  tables: Table[];
  total: number;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
}

export function useTables(appId: string): TablesState {
  const transport = useTransport();
  const query = useQuery({
    queryKey: queryKeys.tables(appId),
    queryFn: () => transport<TablesResponse>("/apps/" + encodeURIComponent(appId) + "/tables"),
    retry: false,
  });

  const reload = useCallback(() => {
    void query.refetch();
  }, [query]);

  return {
    tables: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    loading: query.isPending,
    error: query.error === null ? null : asApiError(query.error),
    reload,
  };
}
