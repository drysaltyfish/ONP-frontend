/**
 * 生成契约类型的收口处（docs/adr/0002 与约定第 9 条）：页面与组件只拿 hooks 翻译后的视图模型，
 * DTO 别名只在数据访问层出现。
 */
import type { components } from "@onp/api-types";

export type App = components["schemas"]["App"];
export type Table = components["schemas"]["Table"];
export type Field = components["schemas"]["Field"];
export type RecordRow = components["schemas"]["Record"];
export type RecordWrite = components["schemas"]["RecordWrite"];
export type User = components["schemas"]["User"];
/** 视图筛选 DSL（票 m2-frontend-07）：逻辑节点与叶子节点的联合。 */
export type Filter = components["schemas"]["Filter"];
export type FilterGroup = components["schemas"]["FilterGroup"];
export type FilterLeaf = components["schemas"]["FilterLeaf"];
/** 视图排序键：最多 3 个，多选与复选框在后端不接受。 */
export type SortKey = components["schemas"]["SortKey"];
