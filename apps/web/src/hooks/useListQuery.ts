/**
 * 列表查询的共用形状：键、传输替身、加载 / 错误收敛与 reload 只写一次（约定第 1 条）。
 * 列表 hook 因此只剩「端点、键、取哪个数组」这三件事；错误文案与刷新时机不会各写一套。
 */
import { useQuery, type QueryKey } from "@tanstack/react-query";
import { useCallback } from "react";

import { useTransport } from "@/hooks/transport";
import { asApiError, type ApiError } from "@/lib/api";

export interface ListQueryState<T> {
  data: T | undefined;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
}

export function useListQuery<T>(queryKey: QueryKey, path: string): ListQueryState<T> {
  const transport = useTransport();
  const query = useQuery({
    queryKey,
    queryFn: () => transport<T>(path),
    retry: false,
  });

  const reload = useCallback(() => {
    void query.refetch();
  }, [query]);

  return {
    data: query.data,
    loading: query.isPending,
    error: query.error === null ? null : asApiError(query.error),
    reload,
  };
}
