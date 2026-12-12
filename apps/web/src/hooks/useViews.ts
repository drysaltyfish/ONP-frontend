/**
 * 表格视图：列表、当前视图与最简维护入口（票 m2-frontend-06）。
 *
 * 视图配置是服务端的唯一权威（spec「视图是配置的唯一权威」）：这里只读列表、记住当前视图，
 * 并给出「新建表格视图 / 重命名 / 删除」三条最简写入；配置内容由服务端默认值生成，
 * 五种视图类型的创建留给 W2（票 12），所以这里只建 grid。
 * 默认视图取服务端列表里第一个表格视图（建表时自动创建的「表格」），不新增 is_default 概念。
 *
 * 视图列表的查询键定义在本 hook：本票写范围不含 lib/queryKeys.ts；记录取数的键仍以那里为前缀，
 * invalidateRecords 的前缀失效不会被视图段打断。
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import type { paths } from "@onp/api-types";

import { useListQuery } from "@/hooks/useListQuery";
import { useTransport } from "@/hooks/transport";
import { asApiError, type ApiError } from "@/lib/api";
import { invalidateRecords } from "@/lib/queryKeys";

type ViewsResponse =
  paths["/tables/{table_id}/views"]["get"]["responses"][200]["content"]["application/json"];
type ViewRecord = paths["/views/{view_id}"]["get"]["responses"][200]["content"]["application/json"];

type GridView = ViewRecord & { id: string };

/** 本票只做表格视图；其它类型在 W2 才可呈现，列表里存在但不参与默认与选择。 */
const GRID_TYPE = "grid";

const viewsKey = (tableId: string) => ["views", tableId] as const;

export interface ViewsState {
  views: ViewRecord[];
  gridViews: GridView[];
  current: GridView | null;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
  select: (viewId: string) => void;
  createGridView: (name: string) => Promise<boolean>;
  renameView: (viewId: string, name: string) => Promise<boolean>;
  deleteView: (viewId: string) => Promise<boolean>;
  /** 维护请求在飞：入口按钮据此禁用，避免重复提交。 */
  mutating: boolean;
  /** 最近一次维护失败的原因；成功后清空。 */
  mutationError: string | null;
}

export function useViews(tableId: string): ViewsState {
  const transport = useTransport();
  const queryClient = useQueryClient();
  const [selection, setSelection] = useState<{ tableId: string; viewId: string } | null>(null);
  const [mutating, setMutating] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const query = useListQuery<ViewsResponse>(
    viewsKey(tableId),
    "/tables/" + encodeURIComponent(tableId) + "/views",
  );
  const views = useMemo(() => query.data?.items ?? [], [query.data]);

  // 重试入口只重取列表，但上一次维护失败的原因要跟着清掉：同一行同时是重试按钮与错误提示，
  // 留着旧原因会让人以为重试又失败了一次。
  const reload = () => {
    setMutationError(null);
    query.reload();
  };

  const gridViews = useMemo(
    () =>
      views.filter((view): view is GridView => view.type === GRID_TYPE && view.id !== undefined),
    [views],
  );

  // 选择按表打标：换表后上一张表的选择不能当成本表的当前视图。
  const current = useMemo(() => {
    if (selection !== null && selection.tableId === tableId) {
      const picked = gridViews.find((view) => view.id === selection.viewId);
      if (picked !== undefined) return picked;
    }
    return gridViews[0] ?? null;
  }, [gridViews, selection, tableId]);

  const select = useCallback(
    (viewId: string) => {
      setSelection({ tableId, viewId });
    },
    [tableId],
  );

  /** 三条写入共用同一条收尾：失败收敛成可显示原因，当前视图保持不变。 */
  const runMutation = useCallback(async (task: () => Promise<void>): Promise<boolean> => {
    setMutating(true);
    setMutationError(null);
    try {
      await task();
      return true;
    } catch (rawError) {
      setMutationError(asApiError(rawError).message);
      return false;
    } finally {
      setMutating(false);
    }
  }, []);

  const createGridView = useCallback(
    (name: string) =>
      runMutation(async () => {
        const created = await transport<ViewRecord>(
          "/tables/" + encodeURIComponent(tableId) + "/views",
          { method: "POST", body: JSON.stringify({ name, type: GRID_TYPE }) },
        );
        await queryClient.invalidateQueries({ queryKey: viewsKey(tableId) });
        // 新建后直接切过去：用户刚起的视图应该是接下来编辑的那一个。
        if (created.id !== undefined) setSelection({ tableId, viewId: created.id });
      }),
    [queryClient, runMutation, tableId, transport],
  );

  const renameView = useCallback(
    (viewId: string, name: string) =>
      runMutation(async () => {
        await transport<ViewRecord>("/views/" + encodeURIComponent(viewId), {
          method: "PATCH",
          body: JSON.stringify({ name }),
        });
        await queryClient.invalidateQueries({ queryKey: viewsKey(tableId) });
      }),
    [queryClient, runMutation, tableId, transport],
  );

  const deleteView = useCallback(
    (viewId: string) =>
      runMutation(async () => {
        await transport<undefined>("/views/" + encodeURIComponent(viewId), { method: "DELETE" });
        await queryClient.invalidateQueries({ queryKey: viewsKey(tableId) });
        // 删掉的若是当前视图，当前页要换入口重取；随后的选择回落到第一个表格视图。
        await invalidateRecords(queryClient, tableId);
      }),
    [queryClient, runMutation, tableId, transport],
  );

  return {
    views,
    gridViews,
    current,
    loading: query.loading,
    error: query.error,
    reload,
    select,
    createGridView,
    renameView,
    deleteView,
    mutating,
    mutationError,
  };
}
