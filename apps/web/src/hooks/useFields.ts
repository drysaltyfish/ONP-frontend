/** 表字段列表：记录页据此决定列顺序、渲染类型与可读性。 */
import type { paths } from "@onp/api-types";

import { useListQuery } from "@/hooks/useListQuery";
import type { ApiError } from "@/lib/api";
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
  const query = useListQuery<FieldsResponse>(
    queryKeys.fields(tableId),
    "/tables/" + encodeURIComponent(tableId) + "/fields",
  );
  return {
    fields: query.data?.items ?? [],
    loading: query.loading,
    error: query.error,
    reload: query.reload,
  };
}
