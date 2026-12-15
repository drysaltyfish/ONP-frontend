import { TableIcon } from "lucide-react";
import { NavLink } from "react-router";

import type { ShellNavItem } from "@/components/shell/SidebarNav";
import { cn } from "@/lib/cn";
import { tableRecordsPath } from "@/lib/paths";

export interface SidebarTablesProps {
  /** 这一组表属于哪个应用：拼记录页地址用。 */
  appId: string;
  tables: ShellNavItem[];
  /** 还在载入：先不给行，免得先报「没有数据表」再换成列表。 */
  loading: boolean;
  /** 点链接后的通知：窄屏抽屉靠它收起（宽屏侧栏不传）。 */
  onNavigate?: () => void;
}

function itemClass({ isActive }: { isActive: boolean }): string {
  return cn(
    "flex items-center gap-2 truncate rounded-md px-2 py-1.5 text-sm transition-colors duration-fast",
    isActive
      ? "bg-primary-soft font-medium text-primary"
      : "text-muted-foreground hover:bg-accent hover:text-foreground",
  );
}

/**
 * 展开应用下的表；当前表由 NavLink 标 aria-current（票面「当前项语义」）。
 * 纯展示：数据由外壳的 hook 取好后传进来（约定第 1 条）。
 */
export function SidebarTables({ appId, tables, loading, onNavigate }: SidebarTablesProps) {
  if (loading) return null;
  // 没有表时给一行，不留空白段（票面「空态」）。
  if (tables.length === 0) {
    return <li className="px-2 py-1.5 text-sm text-tertiary-foreground">没有数据表</li>;
  }

  return (
    <>
      {tables.map((table) => (
        <li key={table.id}>
          <NavLink
            end
            to={tableRecordsPath(appId, table.id)}
            onClick={onNavigate}
            className={itemClass}
          >
            <TableIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{table.name}</span>
          </NavLink>
        </li>
      ))}
    </>
  );
}
