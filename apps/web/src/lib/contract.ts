/**
 * 生成契约类型的收口处（docs/adr/0002 与约定第 9 条）：页面与组件只拿 hooks 翻译后的视图模型，
 * DTO 别名只在数据访问层出现。
 */
import type { components, paths } from "@onp/api-types";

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
/**
 * 写入口的线格式：建应用、建表、建字段、改字段的请求体从生成契约的 paths 派生。
 * 调用方宁可多做一次 UI 输入 → 线格式的映射，也不手写一份接口去猜契约（约定第 9 条）。
 */
export type AppCreateRequest = paths["/apps"]["post"]["requestBody"]["content"]["application/json"];
export type TableCreateRequest =
  paths["/apps/{app_id}/tables"]["post"]["requestBody"]["content"]["application/json"];
export type FieldCreateRequest =
  paths["/tables/{table_id}/fields"]["post"]["requestBody"]["content"]["application/json"];
export type FieldPatchRequest =
  paths["/tables/{table_id}/fields/{field_id}"]["patch"]["requestBody"]["content"]["application/json"];
/**
 * 创建视图的线格式（票 m2-frontend-12）：名称、类型与服务端逐类型校验的配置。
 * 类型专属配置由 features/records/viewTypes 的注册表构造，数据层不解释类型。
 */
export type ViewCreateRequest =
  paths["/tables/{table_id}/views"]["post"]["requestBody"]["content"]["application/json"];
/**
 * 聚合响应的一条桶（票 m2-frontend-16）：key 是分组键、metrics 是指标键（`count` / `<fn>:<字段>`）。
 * 生成契约把两者都写成开放对象，这里只做投影，不手写字段。
 */
export type AggregateBucket = NonNullable<
  paths["/tables/{table_id}/records:aggregate"]["post"]["responses"][200]["content"]["application/json"]["buckets"]
>[number];
/**
 * 分组摘要的一条（票 m2-frontend-16）：分组视图的 groups[] 才返回，二维时 key 标识叶子组。
 * 数据层（useRecords）与分组纯函数（features/records/grouping）共用这一份形状。
 */
export type GroupSummary = NonNullable<
  paths["/views/{view_id}/records"]["get"]["responses"][200]["content"]["application/json"]["groups"]
>[number];
