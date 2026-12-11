/** 表字段列表：记录页据此决定列顺序、渲染类型与可读性。 */
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import type { paths } from "@onp/api-types";

import { useTransport } from "@/hooks/transport";
import { asApiError, type ApiError } from "@/lib/api";
import type { Field } from "@/lib/contract";
import { queryKeys } from "@/lib/queryKeys";

type FieldsResponse =
  paths["/tables/{table_id}/fields"]["get"]["responses"][200]["content"]["application/json"];

export interface FieldsState {
  fields: Field[];
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
}

export function useFields(tableId: string): FieldsState {
  const transport = useTransport();
  const query = useQuery({
    queryKey: queryKeys.fields(tableId),
    queryFn: () => transport<FieldsResponse>("/tables/" + encodeURIComponent(tableId) + "/fields"),
    retry: false,
  });

  const reload = useCallback(() => {
    void query.refetch();
  }, [query]);

  return {
    fields: query.data?.items ?? [],
    loading: query.isPending,
    error: query.error === null ? null : asApiError(query.error),
    reload,
  };
}
