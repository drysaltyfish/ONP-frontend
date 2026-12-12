/**
 * 面包屑的纯函数接缝：路由表只在 handle 里声明「这一层是什么」，名称由外壳从 hooks 的数据里查。
 * 名称缺失时退化为 id，连 id 都没有时省略该层——不留空占位（票面 05「实现范围」）。
 * 这个文件不依赖 DOM，单测直接调用（票面「Testing Decisions」的纯函数接缝）。
 */

/** 路由 handle 声明的层级。 */
export type CrumbDecl = { kind: "app" } | { kind: "table" } | { kind: "text"; title: string };

/** 挂在路由 handle 上的外壳元数据。 */
export interface ShellHandle {
  breadcrumb: readonly CrumbDecl[];
}

export interface NamedItem {
  id: string;
  name: string;
}

export interface BreadcrumbContext {
  apps: readonly NamedItem[];
  tables: readonly NamedItem[];
  appId: string | null;
  tableId: string | null;
}

export interface BreadcrumbItem {
  key: string;
  label: string;
  /** 当前页那一层没有链接；其余层可点回上一层。 */
  to: string | null;
}

export function appTablesPath(appId: string): string {
  return "/apps/" + encodeURIComponent(appId) + "/tables";
}

export function tableRecordsPath(appId: string, tableId: string): string {
  return appTablesPath(appId) + "/" + encodeURIComponent(tableId);
}

/** 从 handle 里取层级声明；不是本仓库声明的 handle 就当没有层。 */
export function crumbsFromHandle(handle: unknown): readonly CrumbDecl[] {
  if (typeof handle !== "object" || handle === null) return [];
  const declared = (handle as { breadcrumb?: unknown }).breadcrumb;
  return Array.isArray(declared) ? (declared as readonly CrumbDecl[]) : [];
}

export function buildBreadcrumb(
  declarations: readonly CrumbDecl[],
  context: BreadcrumbContext,
): BreadcrumbItem[] {
  const items: BreadcrumbItem[] = [];
  const { appId, tableId } = context;

  for (const declaration of declarations) {
    if (declaration.kind === "text") {
      items.push({ key: "text:" + items.length, label: declaration.title, to: null });
      continue;
    }

    if (declaration.kind === "app") {
      if (appId === null) continue;
      const name = context.apps.find((app) => app.id === appId)?.name;
      items.push({ key: "app:" + items.length, label: name ?? appId, to: appTablesPath(appId) });
      continue;
    }

    if (tableId === null) continue;
    const name = context.tables.find((table) => table.id === tableId)?.name;
    items.push({
      key: "table:" + items.length,
      label: name ?? tableId,
      to: appId === null ? null : tableRecordsPath(appId, tableId),
    });
  }

  // 最后一层就是当前页：它不该是可点的祖先。
  const last = items.at(-1);
  if (last !== undefined) last.to = null;
  return items;
}
