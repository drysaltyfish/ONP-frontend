/**
 * 视图列表、当前视图与维护入口（票 m2-frontend-06 / 12）。
 *
 * 视图配置是服务端的唯一权威（spec「视图是配置的唯一权威」）：这里只读列表、记住当前视图，
 * 并给出「按类型创建 / 复制 / 重命名 / 删除」几条写入；类型与配置由 features/records/viewTypes 的注册表构造，
 * 数据层只负责把请求发出去与在成功后切到新视图。
 * 默认视图优先取服务端列表里第一个表格视图（建表时自动创建的「表格」）；没有表格视图时，
 * 回落到列表里第一个渲染器已就位的视图（看板 / 日历 / 甘特，候选集由页面按类型注册表传入），
 * 不新增 is_default 概念（票 m2-frontend-17 修票 12 的回落风险）。
 *
 * 视图列表的查询键与记录取数的键统一在 lib/queryKeys.ts（票 m2-frontend-08 收编票 06 的偏离）；
 * 视图失效不碰 records 前缀，invalidateRecords 的范围也不因视图段变化而改变。
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { paths } from "@onp/api-types";

import { useListQuery } from "@/hooks/useListQuery";
import { useTransport } from "@/hooks/transport";
import type { CollabConnectionState } from "@/hooks/useCollabConnection";
import { asApiError, type ApiError } from "@/lib/api";
import type { Filter, SortKey, ViewCreateRequest } from "@/lib/contract";
import { invalidateRecords, queryKeys } from "@/lib/queryKeys";

type ViewsResponse =
  paths["/tables/{table_id}/views"]["get"]["responses"][200]["content"]["application/json"];
type ViewRecord = paths["/views/{view_id}"]["get"]["responses"][200]["content"]["application/json"];

type View = ViewRecord & { id: string };

/** 表格类型：默认视图的第一优先；它缺席时再由调用方给候选类型。 */
const GRID_TYPE = "grid";

/** 没有候选类型时只按表格回落：不认渲染能力的调用方不会把未知类型当默认入口。 */
const DEFAULT_TYPES: readonly string[] = [GRID_TYPE];

export interface ViewsOptions {
  /**
   * 可以充当默认入口的类型，由页面按视图类型注册表传入（`implementedViewTypes()`）。
   * 只在列表里没有表格视图时使用，按列表顺序取第一个，不按类型优先级猜。
   */
  implementedTypes?: readonly string[];
  /** 协同连接（票 m2-frontend-23）：view_op / view_deleted 与重连快照靠它；只读 ready 与订阅。 */
  collab?: Pick<CollabConnectionState, "ready" | "subscribe"> | null;
}

/**
 * config.fields 的一条（与契约 ViewConfig.fields 对齐）：字段 id、显隐、列宽。
 * 写回时整节替换，所以数组必须是全量列（含隐藏的列），不能只带改动的那一条。
 */
export interface ViewFieldPatch {
  field: string;
  hidden?: boolean;
  width?: number;
}

/**
 * 一次配置写回只带用户真正改过的小节：后端对小节是整体替换（docs/views.md「配置语义」），
 * 多带一节就等于替用户重写了那一节。清空用 {} / [] 表达，空小节同样会把服务端那一节清掉。
 */
export interface ViewConfigPatch {
  filter?: Filter;
  sort?: SortKey[];
  /** 分组维度（字段 ID，最多 2 个）；空数组清空本节（票 17 的分组入口）。 */
  group?: string[];
  fields?: ViewFieldPatch[];
}

export interface ViewConfigWriteOptions {
  /**
   * 409 之后重取视图、用新版本重放一次（票 m2-frontend-08）。
   * 列宽是「拖一次写一次」的配置，让用户为一次拖拽手动重试代价太大；筛选与排序仍按提示处理，
   * 因为那是用户显式点「应用」的动作，值得让他看见冲突。
   */
  replayOnConflict?: boolean;
  /**
   * 失败原因的回调：调用方要立刻用它提示用户（Toast）时不必等下一次渲染的 configError。
   * 只是把同一个原因交出去，失败状态本身仍由 configConflict / configError 表达。
   */
  onFailure?: (reason: string, conflict: boolean) => void;
}

/** 乐观更新的一步：把补丁并进当前视图的 config，整节替换语义与服务端一致。 */
function withConfigPatch(view: ViewRecord, patch: ViewConfigPatch): ViewRecord {
  return { ...view, config: { ...view.config, ...patch } };
}

export interface ViewsState {
  /** 全部视图（含尚未启用渲染器的类型）；工具栏的列表与选择器都用它。 */
  views: View[];
  /** 表格视图：只用于默认视图的回落，不参与按类型的渲染分派。 */
  gridViews: View[];
  /** 当前视图：按 id 取（含 type）；没有选择时回落到表格视图，没有表格时回落到已实现类型。 */
  current: View | null;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
  select: (viewId: string) => void;
  /** 按注册表构造的请求体创建视图；成功返回 true，失败把完整原因交回表单。 */
  createView: (body: ViewCreateRequest) => Promise<ViewMutationResult>;
  /** 复制视图并在成功后切到副本（票 12）。 */
  duplicateView: (viewId: string) => Promise<boolean>;
  renameView: (viewId: string, name: string) => Promise<boolean>;
  deleteView: (viewId: string) => Promise<boolean>;
  /**
   * 写回配置小节（票 m2-frontend-07 的 filter / sort、票 m2-frontend-08 的 fields）；
   * 成功返回 true，失败时配置回到服务端值。
   */
  updateViewConfig: (
    viewId: string,
    patch: ViewConfigPatch,
    options?: ViewConfigWriteOptions,
  ) => Promise<boolean>;
  /** 维护请求在飞：入口按钮据此禁用，避免重复提交。 */
  mutating: boolean;
  /** 最近一次维护失败的原因；成功后清空。 */
  mutationError: string | null;
  /** 配置写回的 409（view.version_conflict）原因；界面提示后由下一次写回清空。 */
  configConflict: string | null;
  /** 配置写回的其它失败原因（422 / 网络等）。 */
  configError: string | null;
}

/**
 * 创建视图的结果：422 的 details 要落到表单里的具体配置项，所以失败带回完整 ApiError。
 * 这类失败由创建表单显示，不写进工具栏的 mutationError（同一个原因不出现两次）。
 */
export type ViewMutationResult = { ok: true } | { ok: false; error: ApiError };

export function useViews(tableId: string, options: ViewsOptions = {}): ViewsState {
  const transport = useTransport();
  const queryClient = useQueryClient();
  const implementedTypes = options.implementedTypes ?? DEFAULT_TYPES;
  const collab = options.collab ?? null;
  const collabReady = collab?.ready ?? false;
  const subscribeCollab = collab?.subscribe;
  const [selection, setSelection] = useState<{ tableId: string; viewId: string } | null>(null);
  const [mutating, setMutating] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [configConflict, setConfigConflict] = useState<string | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  // 正在写回配置的视图：远端帧同时到达时提示「已采用最新配置」，避免两边的乐观值互相覆盖。
  const writingView = useRef<string | null>(null);
  // 重连后对视图快照对齐一次：首次就绪前列表已经取过，不重复。
  const sawReady = useRef(false);
  const tableRef = useRef(tableId);

  useEffect(() => {
    if (tableRef.current === tableId) return;
    tableRef.current = tableId;
    sawReady.current = false;
  }, [tableId]);

  const query = useListQuery<ViewsResponse>(
    queryKeys.views(tableId),
    "/tables/" + encodeURIComponent(tableId) + "/views",
  );
  // 列表里缺 id 的条目无法被选择，也无法成为当前视图；过滤掉而不是在下游逐个判空。
  const views = useMemo(
    () => (query.data?.items ?? []).filter((view): view is View => view.id !== undefined),
    [query.data],
  );

  // 重试入口只重取列表，但上一次维护失败的原因要跟着清掉：同一行同时是重试按钮与错误提示，
  // 留着旧原因会让人以为重试又失败了一次。
  const reload = () => {
    setMutationError(null);
    query.reload();
  };

  const gridViews = useMemo(() => views.filter((view) => view.type === GRID_TYPE), [views]);

  // 选择按表打标：换表后上一张表的选择不能当成本表的当前视图。
  const current = useMemo(() => {
    if (selection !== null && selection.tableId === tableId) {
      // 按 id 在所有视图里取：看板 / 日历 / 甘特也要能被选中（渲染分派在页面）。
      const picked = views.find((view) => view.id === selection.viewId);
      if (picked !== undefined) return picked;
    }
    // 表格视图优先（建表时的默认视图）；没有时回落到第一个渲染器已就位的视图。
    const grid = gridViews[0];
    if (grid !== undefined) return grid;
    return views.find((view) => implementedTypes.includes(view.type ?? "")) ?? null;
  }, [gridViews, implementedTypes, selection, tableId, views]);

  const select = useCallback(
    (viewId: string) => {
      setSelection({ tableId, viewId });
    },
    [tableId],
  );

  // 视图配置的实时同步（票 m2-frontend-23）：帧只提示，列表缓存才是本地副本；
  // 版本落后或乱序时不做合并，直接拉一次视图快照（协议「补齐语义：快照一致」）。
  useEffect(() => {
    if (subscribeCollab === undefined) return;
    const currentViewId = current?.id ?? null;
    return subscribeCollab((effect) => {
      if (effect.kind === "view-stale") {
        void queryClient.invalidateQueries({ queryKey: queryKeys.views(tableId) });
        return;
      }
      if (effect.kind !== "view") return;
      const key = queryKeys.views(tableId);
      const previous = queryClient.getQueryData<ViewsResponse>(key);
      if (previous === undefined) return;
      const items = previous.items ?? [];
      const local = items.find((view) => view.id === effect.viewId);
      if (local === undefined) return;

      if (effect.config === null) {
        queryClient.setQueryData<ViewsResponse>(key, {
          ...previous,
          items: items.filter((view) => view.id !== effect.viewId),
        });
        setSelection((current) => (current?.viewId === effect.viewId ? null : current));
        void invalidateRecords(queryClient, tableId);
        setConfigConflict("视图已被他人删除");
        return;
      }
      // 只对当前打开的视图生效：其它视图的缓存标记失效，下次打开时按快照重取。
      if (effect.viewId !== currentViewId) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.views(tableId) });
        return;
      }
      // 帧的版本不比本地新就忽略：乱序由桥的 view-stale 处理，这里不再回退。
      if (effect.version <= (local.version ?? -1)) return;
      queryClient.setQueryData<ViewsResponse>(key, {
        ...previous,
        items: items.map((view) =>
          view.id === effect.viewId
            ? { ...view, config: effect.config as View["config"], version: effect.version }
            : view,
        ),
      });
      // 筛选、排序、分组、显隐都可能变：当前页按视图取数的结果必须重取。
      void invalidateRecords(queryClient, tableId);
      // 自己的回显不提示：服务端把 view_op 也广播给写入者本人，靠帧上的 actor_id
      // 与当前登录用户比。身份取 /auth/me 的缓存（外壳启动时已取），
      // 读不到身份时保持旧行为——宁可多提示一次，也不静默吞掉别人的改动。
      const selfId =
        queryClient.getQueryData<{ user?: { id?: string } }>(queryKeys.identity)?.user?.id ?? null;
      const ownEcho = selfId !== null && effect.actorId === selfId;
      if (writingView.current === effect.viewId && !ownEcho) {
        setConfigConflict("他人已更新该视图，已采用最新配置");
      }
    });
  }, [current?.id, queryClient, subscribeCollab, tableId]);

  // 重连（断开后再次就绪）时用视图快照覆盖本地：服务端不重放视图帧。
  useEffect(() => {
    if (!collabReady) return;
    if (!sawReady.current) {
      sawReady.current = true;
      return;
    }
    void queryClient.invalidateQueries({ queryKey: queryKeys.views(tableId) });
  }, [collabReady, queryClient, tableId]);

  /** 维护写入（复制 / 重命名 / 删除）共用同一条收尾：失败收敛成可显示原因，当前视图保持不变。 */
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

  const createView = useCallback(
    async (body: ViewCreateRequest): Promise<ViewMutationResult> => {
      setMutating(true);
      setMutationError(null);
      try {
        const created = await transport<ViewRecord>(
          "/tables/" + encodeURIComponent(tableId) + "/views",
          { method: "POST", body: JSON.stringify(body) },
        );
        await queryClient.invalidateQueries({ queryKey: queryKeys.views(tableId) });
        // 新建后直接切过去：用户刚起的视图应该是接下来编辑的那一个。
        if (created?.id !== undefined) setSelection({ tableId, viewId: created.id });
        return { ok: true };
      } catch (rawError) {
        // 失败原因交给创建表单（含 422 的逐项原因）；工具栏不再重复显示同一条。
        return { ok: false, error: asApiError(rawError) };
      } finally {
        setMutating(false);
      }
    },
    [queryClient, tableId, transport],
  );

  const duplicateView = useCallback(
    (viewId: string) =>
      runMutation(async () => {
        const copy = await transport<ViewRecord>(
          "/views/" + encodeURIComponent(viewId) + "/duplicate",
          { method: "POST" },
        );
        await queryClient.invalidateQueries({ queryKey: queryKeys.views(tableId) });
        // 复制后切到副本：用户点「复制」就是为了接着改它。
        if (copy?.id !== undefined) setSelection({ tableId, viewId: copy.id });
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
        await queryClient.invalidateQueries({ queryKey: queryKeys.views(tableId) });
      }),
    [queryClient, runMutation, tableId, transport],
  );

  const deleteView = useCallback(
    (viewId: string) =>
      runMutation(async () => {
        await transport<undefined>("/views/" + encodeURIComponent(viewId), { method: "DELETE" });
        await queryClient.invalidateQueries({ queryKey: queryKeys.views(tableId) });
        // 删掉的若是当前视图，当前页要换入口重取；随后的选择回落到第一个表格视图。
        await invalidateRecords(queryClient, tableId);
      }),
    [queryClient, runMutation, tableId, transport],
  );

  /**
   * 写回配置小节：乐观更新 + 409 重取（票面「写回 PATCH /views/{id}」）。
   *
   * 为什么带 version：视图是多人可改的服务端配置，版本不匹配时静默覆盖别人的改动是错的；
   * 失败之后重取列表，界面回到服务端值，用户再决定要不要重做这次修改。
   * 列宽这类高频写回要求「重放一次」：重取到新版本后重发同一份配置，一次冲突不该让拖拽白做。
   * 失效范围：筛选与排序改变的是服务端取数结果，写完必须重取当前页；
   * 列显隐与宽度只影响渲染，重取记录只会白跑一次网络。
   */
  const updateViewConfig = useCallback(
    async (
      viewId: string,
      patch: ViewConfigPatch,
      options: ViewConfigWriteOptions = {},
    ): Promise<boolean> => {
      const key = queryKeys.views(tableId);
      const affectsRecords = patch.filter !== undefined || patch.sort !== undefined;
      writingView.current = viewId;
      setMutating(true);
      setConfigConflict(null);
      setConfigError(null);

      // 乐观更新与服务端整节替换语义一致：把补丁并进当前视图的 config，返回写时的版本。
      const optimistic = (): number | undefined => {
        const snapshot = queryClient.getQueryData<ViewsResponse>(key);
        if (snapshot === undefined) return undefined;
        queryClient.setQueryData<ViewsResponse>(key, {
          ...snapshot,
          items: (snapshot.items ?? []).map((view) =>
            view.id === viewId ? withConfigPatch(view, patch) : view,
          ),
        });
        return snapshot.items?.find((view) => view.id === viewId)?.version;
      };

      const send = async (): Promise<void> => {
        const version = optimistic();
        const updated = await transport<ViewRecord>("/views/" + encodeURIComponent(viewId), {
          method: "PATCH",
          body: JSON.stringify(
            version === undefined ? { config: patch } : { config: patch, version },
          ),
        });
        // 服务端是权威：用响应替换列表里的那一条（含 warnings 与递增后的 version）。
        if (updated === undefined) {
          await queryClient.invalidateQueries({ queryKey: key });
          return;
        }
        queryClient.setQueryData<ViewsResponse>(key, (previous) =>
          previous === undefined
            ? previous
            : {
                ...previous,
                items: (previous.items ?? []).map((view) => (view.id === viewId ? updated : view)),
              },
        );
      };

      try {
        let replayed = false;
        for (;;) {
          try {
            await send();
            break;
          } catch (rawError) {
            const apiError = asApiError(rawError);
            if (apiError.status === 409 && options.replayOnConflict === true && !replayed) {
              replayed = true;
              // 先重取视图拿到新版本；重放时 send 会把改动重新并进重取后的配置。
              await queryClient.refetchQueries({ queryKey: key });
              continue;
            }
            throw rawError;
          }
        }
        if (affectsRecords) await invalidateRecords(queryClient, tableId);
        return true;
      } catch (rawError) {
        await queryClient.invalidateQueries({ queryKey: key });
        const apiError = asApiError(rawError);
        if (apiError.status === 409) setConfigConflict(apiError.message);
        else setConfigError(apiError.message);
        options.onFailure?.(apiError.message, apiError.status === 409);
        return false;
      } finally {
        if (writingView.current === viewId) writingView.current = null;
        setMutating(false);
      }
    },
    [queryClient, tableId, transport],
  );

  return {
    views,
    gridViews,
    current,
    loading: query.loading,
    error: query.error,
    reload,
    select,
    createView,
    duplicateView,
    renameView,
    deleteView,
    updateViewConfig,
    mutating,
    mutationError,
    configConflict,
    configError,
  };
}
