import { ChevronDownIcon, LayoutGridIcon, LogOutIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

import { AppButton } from "@/components/common/AppButton";
import { NavigationDrawer } from "@/components/shell/NavigationDrawer";
import { PageHeader } from "@/components/shell/PageHeader";
import { PageTransition } from "@/components/shell/PageTransition";
import { SidebarNav, type ShellNavItem } from "@/components/shell/SidebarNav";
import { useNarrowScreen } from "@/components/shell/useNarrowScreen";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface AppShellProps {
  apps: ShellNavItem[];
  /** 当前页所在的应用（进入某张表后才有值）：侧栏据此给祖先标记，不占 aria-current。 */
  ancestorAppId: string | null;
  /** 侧栏里展开的应用；null 表示都收起。一次只有一个（手风琴）。 */
  expandedAppId: string | null;
  /** 展开应用的表区：取数在 app/ 那一层，外壳只负责转交。 */
  renderTables: (appId: string, onNavigate?: () => void) => ReactNode;
  onToggleApp: (appId: string) => void;
  /** 当前应用的表：面包屑查表名用，与侧栏展开哪个应用无关。 */
  tables: ShellNavItem[];
  /** 当前用户的显示名；没取到时给占位，不隐藏登出入口。 */
  userName: string | null;
  onLogout: () => void;
  children: ReactNode;
}

/** 用户名首字：头像位只有这一个字，完整名字仍在旁边（窄屏下头像自己带 title）。 */
function initialOf(name: string): string {
  return name.slice(0, 1).toUpperCase();
}

/**
 * 应用外壳：顶栏（产品名、用户菜单、登出）、侧栏与内容区。
 * 登出是破坏性动作，收进用户菜单，不常驻顶栏（票面「实现范围」第 1 条）。
 * 页面只经 Outlet 进入内容区，不再各自写居中容器（票面「实现范围」）。
 */
export function AppShell({
  apps,
  ancestorAppId,
  expandedAppId,
  renderTables,
  onToggleApp,
  tables,
  userName,
  onLogout,
  children,
}: AppShellProps) {
  const narrow = useNarrowScreen();
  // 两档（docs/adr/0008）：宽屏侧栏常驻；窄屏收进抽屉，由顶栏按钮打开。
  // 两档各自渲染自己的侧栏，同名导航元素不同时存在，所以没有跨档的 id / aria-controls 关联。

  return (
    <div className="flex min-h-svh flex-col bg-page text-foreground">
      <header
        role="banner"
        className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-surface px-3"
      >
        {narrow ? (
          <NavigationDrawer
            apps={apps}
            ancestorAppId={ancestorAppId}
            expandedAppId={expandedAppId}
            renderTables={renderTables}
            onToggleApp={onToggleApp}
          />
        ) : null}
        <Link
          to="/"
          className="flex items-center gap-2 rounded-md px-1 py-1 text-sm font-semibold text-foreground transition-colors duration-fast hover:bg-accent"
        >
          <span
            aria-hidden="true"
            className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground"
          >
            <LayoutGridIcon className="size-3.5" />
          </span>
          {/* 窄屏顶栏只留图标位：文字会挤掉导航与用户区，读屏仍能拿到产品名。 */}
          <span className={narrow ? "sr-only" : "whitespace-nowrap"}>维枢表格</span>
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <AppButton
                variant="ghost"
                size={narrow ? "icon-sm" : "sm"}
                className={narrow ? undefined : "gap-2"}
              >
                <span
                  aria-hidden="true"
                  className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-medium text-muted-foreground"
                >
                  {userName === null ? "-" : initialOf(userName)}
                </span>
                <span className={narrow ? "sr-only" : "max-w-40 truncate"}>
                  {userName ?? "未登录"}
                </span>
                {narrow ? null : (
                  <ChevronDownIcon
                    aria-hidden="true"
                    className="size-3.5 text-tertiary-foreground"
                  />
                )}
              </AppButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-32">
              <DropdownMenuItem onSelect={onLogout} className="gap-2">
                <LogOutIcon aria-hidden="true" />
                登出
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        {narrow ? null : (
          <SidebarNav
            apps={apps}
            ancestorAppId={ancestorAppId}
            expandedAppId={expandedAppId}
            renderTables={renderTables}
            onToggleApp={onToggleApp}
          />
        )}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          <PageHeader apps={apps} tables={tables} />
          <PageTransition>{children}</PageTransition>
        </main>
      </div>
    </div>
  );
}
