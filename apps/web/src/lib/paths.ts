/**
 * 应用内导航路径的唯一构造点（评审遗留：同一套路径曾在面包屑、侧栏与两个列表页各拼一份）。
 * 只做编码与拼接，不含路由状态；路由表与页面都从这里取。
 */

export function appTablesPath(appId: string): string {
  return "/apps/" + encodeURIComponent(appId) + "/tables";
}

export function tableRecordsPath(appId: string, tableId: string): string {
  return appTablesPath(appId) + "/" + encodeURIComponent(tableId);
}
