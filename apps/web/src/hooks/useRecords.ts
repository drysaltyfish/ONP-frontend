/**
 * 记录分页：游标与偏移按后端契约互斥（见 lib/queryKeys.ts 的 RecordsPosition）。
 * 首页用 offset=0；响应给了 next_cursor 就改用游标，只有 offset 分页（带 total）时继续算偏移。
 */
import { useQuery } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import type { paths } from "@onp/api-types";

import { useTransport } from "@/hooks/transport";
import { asApiError, type ApiError } from "@/lib/api";
import type { RecordRow } from "@/lib/contract";
import { queryKeys, type RecordsPosition } from "@/lib/queryKeys";

type RecordsResponse =
  paths["/tables/{table_id}/records"]["get"]["responses"][200]["content"]["application/json"];

export const RECORDS_PAGE_SIZE = 50;

function recordsPath(tableId: string, position: RecordsPosition): string {
  const params = new URLSearchParams({ limit: String(RECORDS_PAGE_SIZE) });
  if (position.kind === "cursor") params.set("cursor", position.cursor);
  else params.set("offset", String(position.offset));
  return "/tables/" + encodeURIComponent(tableId) + "/records?" + params.toString();
}

export interface RecordsState {
  records: RecordRow[];
  total: number | undefined;
  nextCursor: string | undefined;
  hasNext: boolean;
  position: RecordsPosition;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
  nextPage: () => void;
}

export function useRecords(tableId: string): RecordsState {
  const transport = useTransport();
  const [position, setPosition] = useState<RecordsPosition>({ kind: "offset", offset: 0 });

  const query = useQuery({
    queryKey: queryKeys.recordsPage(tableId, position),
    queryFn: () => transport<RecordsResponse>(recordsPath(tableId, position)),
    retry: false,
  });

  const total = query.data?.total;
  const nextCursor = query.data?.next_cursor;
  const hasNext =
    nextCursor !== undefined ||
    (position.kind === "offset" &&
      total !== undefined &&
      position.offset + RECORDS_PAGE_SIZE < total);

  const reload = useCallback(() => {
    void query.refetch();
  }, [query]);

  const nextPage = useCallback(() => {
    const page = query.data;
    if (page?.next_cursor !== undefined) {
      setPosition({ kind: "cursor", cursor: page.next_cursor });
      return;
    }
    if (
      position.kind === "offset" &&
      page?.total !== undefined &&
      position.offset + RECORDS_PAGE_SIZE < page.total
    ) {
      setPosition({ kind: "offset", offset: position.offset + RECORDS_PAGE_SIZE });
    }
  }, [position, query.data]);

  return {
    records: query.data?.items ?? [],
    total,
    nextCursor,
    hasNext,
    position,
    loading: query.isPending,
    error: query.error === null ? null : asApiError(query.error),
    reload,
    nextPage,
  };
}
