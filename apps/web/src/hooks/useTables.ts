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

/** 键在没选应用时也给一个固定的空槽：禁用查询不会去取它，切回来时也不会读到上一次的值。 */
const NO_APP = "__no_app__";

/**
 * appId 为 null 表示当前路由还没有应用（工作台、登录后首页）：这时不发请求。
 * 外壳因此可以一直挂在同一层，不必按「有没有应用」切成两棵组件树——
 * 那种切法会让整个外壳（包括侧栏）在进应用时重挂，界面闪一下（用户实测反馈）。
 */
export function useTables(appId: string | null): TablesState {
  const enabled = appId !== null;
  const query = useListQuery<TablesResponse>(
    queryKeys.tables(appId ?? NO_APP),
    "/apps/" + encodeURIComponent(appId ?? "") + "/tables",
    { enabled },
  );
  return {
    tables: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    loading: query.loading,
    error: query.error,
    reload: query.reload,
  };
}
