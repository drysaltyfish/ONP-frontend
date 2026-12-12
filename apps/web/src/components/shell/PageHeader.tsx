import { useMemo, type ReactNode } from "react";
import { Link, useMatches } from "react-router";

import { buildBreadcrumb, crumbsFromHandle, type NamedItem } from "@/components/shell/breadcrumb";

export interface PageHeaderProps {
  apps: readonly NamedItem[];
  tables: readonly NamedItem[];
  /** 当前页的主操作位；本票只留位置，具体动作随页面票接入。 */
  action?: ReactNode;
}

/**
 * 页头：面包屑由路由 handle 声明生成（票面 05），右侧是当前页主操作位。
 * 层级取自 useMatches 的深层参数，页面不再各写标题。
 */
export function PageHeader({ apps, tables, action }: PageHeaderProps) {
  const matches = useMatches();
  const current = matches.at(-1);
  const handle = current?.handle;
  const appId = current?.params.appId ?? null;
  const tableId = current?.params.tableId ?? null;

  const items = useMemo(
    () => buildBreadcrumb(crumbsFromHandle(handle), { apps, tables, appId, tableId }),
    [handle, apps, tables, appId, tableId],
  );

  if (items.length === 0) return null;

  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2">
      <nav aria-label="面包屑">
        <ol className="flex flex-wrap items-center divide-x divide-border text-sm">
          {items.map((item, index) => (
            <li key={item.key} className={index === 0 ? "pr-2" : "px-2"}>
              {item.to === null ? (
                <h1 aria-current="page" className="text-base font-semibold text-foreground">
                  {item.label}
                </h1>
              ) : (
                <Link
                  to={item.to}
                  className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  {item.label}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <div className="ml-auto flex items-center gap-2">{action}</div>
    </div>
  );
}
