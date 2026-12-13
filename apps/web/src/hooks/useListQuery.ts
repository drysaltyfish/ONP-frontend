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

export interface ListQueryOptions {
  /**
   * 前置数据还没到位时先不发请求（例如先等视图列表决定取数入口）。
   * 关闭期间 loading 报 false：调用方的前置加载态已经表达了「还在等」。
   */
  enabled?: boolean;
}

export function useListQuery<T>(
  queryKey: QueryKey,
  path: string,
  options: ListQueryOptions = {},
): ListQueryState<T> {
  const transport = useTransport();
  const enabled = options.enabled ?? true;
  const query = useQuery({
    queryKey,
    queryFn: () => transport<T>(path),
    retry: false,
    enabled,
  });

  const reload = useCallback(() => {
    void query.refetch();
  }, [query]);

  return {
    data: query.data,
    loading: enabled && query.isPending,
    error: query.error === null ? null : asApiError(query.error),
    reload,
  };
}
