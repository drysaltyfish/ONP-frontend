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
