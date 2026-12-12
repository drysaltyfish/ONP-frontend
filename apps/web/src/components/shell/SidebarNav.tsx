import { NavLink } from "react-router";

import { cn } from "@/lib/cn";

/** 侧栏里的一项：id 必填；名称缺失时已由外壳退化为 id。 */
export interface ShellNavItem {
  id: string;
  name: string;
}

export interface SidebarNavProps {
  /** 窄屏开关通过 aria-controls 指向它，所以 id 由外壳给。 */
  id: string;
  /** 窄屏收起时不卸载，只隐藏：aria-controls 必须始终指向存在的元素。 */
  visible: boolean;
  apps: ShellNavItem[];
  /** 当前应用：表列表这一层依赖它，未进入应用时缺省。 */
  currentAppId: string | null;
  tables: ShellNavItem[];
  /** 点链接后的通知：窄屏抽屉靠它收起（宽屏侧栏不传）。 */
  onNavigate?: () => void;
}

function itemClass({ isActive }: { isActive: boolean }): string {
  return cn(
    "block truncate rounded-md px-2 py-1 text-sm transition-colors duration-fast",
    isActive
      ? "bg-surface font-medium text-foreground"
      : "text-muted-foreground hover:bg-surface hover:text-foreground",
  );
}

function appPath(appId: string): string {
  return "/apps/" + encodeURIComponent(appId) + "/tables";
}

function tablePath(appId: string, tableId: string): string {
  return appPath(appId) + "/" + encodeURIComponent(tableId);
}

/**
 * 侧栏：应用 → 当前应用的表。当前页由 NavLink 的 aria-current 标出，不靠颜色单独传达（约定第 4 条）。
 * 纯展示：数据与事件都由外壳给（约定第 1 条）。
 */
export function SidebarNav({
  id,
  visible,
  apps,
  currentAppId,
  tables,
  onNavigate,
}: SidebarNavProps) {
  return (
    <nav
      id={id}
      aria-label="应用与数据表"
      hidden={!visible}
      className="w-56 shrink-0 overflow-y-auto border-r border-border bg-surface-muted px-2 py-3"
    >
      <h2 className="px-2 pb-1 text-xs font-medium text-muted-foreground">应用</h2>
      <ul className="flex flex-col">
        {apps.map((app) => (
          <li key={app.id}>
            {/* end：进入某张表后当前页是表，应用那一层不再标成当前页。 */}
            <NavLink end to={appPath(app.id)} className={itemClass} onClick={onNavigate}>
              {app.name}
            </NavLink>
          </li>
        ))}
      </ul>
      {currentAppId === null ? null : (
        <section>
          <h2 className="px-2 pb-1 pt-4 text-xs font-medium text-muted-foreground">数据表</h2>
          <ul className="flex flex-col">
            {tables.map((table) => (
              <li key={table.id}>
                <NavLink
                  end
                  to={tablePath(currentAppId, table.id)}
                  className={itemClass}
                  onClick={onNavigate}
                >
                  {table.name}
                </NavLink>
              </li>
            ))}
          </ul>
        </section>
      )}
    </nav>
  );
}
