/**
 * 查询形状与分组视图判定（票 m2-frontend-16，沿用票 m2-frontend-08 的裁决）。
 *
 * 筛选、排序与**分组**都改变服务端取数结果：分组视图只走 offset，旧偏移接在新分组顺序上
 * 会指向别的组，所以形状一变分页位置就得作废。列宽与行高只影响渲染，不进这个形状。
 */
import type { Filter, SortKey } from "@/lib/contract";

/** 查询形状消费的配置子集：只取影响服务端取数的三节。 */
export interface QueryShapeConfig {
  filter?: Filter;
  sort?: readonly SortKey[];
  group?: readonly string[];
  /** 只出现在结构里，不参与形状（列宽与行高是渲染配置）。 */
  fields?: unknown;
  row_height?: unknown;
}

/** 查询形状的序列化：它一变，游标与偏移就作废（useRecords 的 configRevision）。 */
export function viewQueryRevision(config: QueryShapeConfig | null | undefined): string {
  return JSON.stringify([config?.filter ?? null, config?.sort ?? null, config?.group ?? null]);
}

/** 分组视图的配置子集：类型决定用哪个渲染器。 */
export interface GroupableView {
  type?: string;
  config?: { group?: readonly string[] };
}

/**
 * 表格视图且配置了分组维度时才是分组视图。
 * 看板也有 config.group，但它有自己的渲染器（一列一个选项值），不归这里管。
 */
export function isGroupedView(view: GroupableView | null | undefined): boolean {
  return view != null && view.type === "grid" && (view.config?.group?.length ?? 0) > 0;
}
