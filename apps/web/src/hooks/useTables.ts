/** 某个应用下的表列表。 */
import type { paths } from "@onp/api-types";

import { useListQuery } from "@/hooks/useListQuery";
import type { ApiError } from "@/lib/api";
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
  const query = useListQuery<TablesResponse>(
    queryKeys.tables(appId),
    "/apps/" + encodeURIComponent(appId) + "/tables",
  );
  return {
    tables: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    loading: query.loading,
    error: query.error,
    reload: query.reload,
  };
}
