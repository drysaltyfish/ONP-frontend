import { useMemo } from "react";
import { Link, useMatches } from "react-router";

import { buildBreadcrumb, crumbsFromHandle, type NamedItem } from "@/components/shell/breadcrumb";

export interface PageHeaderProps {
  apps: readonly NamedItem[];
  tables: readonly NamedItem[];
}

/**
 * 页头：面包屑由路由 handle 声明生成（票面 05）。
 * 层级取自 useMatches 的深层参数，页面不再各写标题。
 * 主操作位不在这里预留：等真有页面要放主操作时再随那个页面一起加，避免留一个从没被传过的空位。
 */
export function PageHeader({ apps, tables }: PageHeaderProps) {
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
    <div className="flex shrink-0 items-center gap-2 px-4 pt-3 pb-1">
      <nav aria-label="面包屑">
        <ol className="flex flex-wrap items-center text-sm">
          {items.map((item) => (
            // 层级分隔由 crumb-item 的伪元素画，不进 DOM：列表项的文本内容要只有层名。
            <li key={item.key} className="crumb-item">
              {item.to === null ? (
                <h1 aria-current="page" className="text-base font-semibold text-foreground">
                  {item.label}
                </h1>
              ) : (
                <Link
                  to={item.to}
                  className="rounded-sm text-muted-foreground transition-colors duration-fast hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {item.label}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}
