import { useId, type ReactNode } from "react";
import { Link } from "react-router";

import { NavigationDrawer } from "@/components/shell/NavigationDrawer";
import { PageHeader } from "@/components/shell/PageHeader";
import { SidebarNav, type ShellNavItem } from "@/components/shell/SidebarNav";
import { useNarrowScreen } from "@/components/shell/useNarrowScreen";
import { Button } from "@/components/ui/button";

export interface AppShellProps {
  apps: ShellNavItem[];
  currentAppId: string | null;
  tables: ShellNavItem[];
  /** 当前用户的显示名；没取到时给占位，不隐藏登出入口。 */
  userName: string | null;
  onLogout: () => void;
  children: ReactNode;
}

/**
 * 应用外壳：顶栏（产品名、当前用户、登出）、侧栏与内容区。
 * 页面只经 Outlet 进入内容区，不再各自写居中容器（票面「实现范围」）。
 */
export function AppShell({
  apps,
  currentAppId,
  tables,
  userName,
  onLogout,
  children,
}: AppShellProps) {
  const narrow = useNarrowScreen();
  const sidebarId = useId();
  // 两档（docs/adr/0008）：宽屏侧栏常驻；窄屏收进抽屉，由顶栏按钮打开。

  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <header
        role="banner"
        className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-surface px-4"
      >
        {narrow ? (
          <NavigationDrawer apps={apps} currentAppId={currentAppId} tables={tables} />
        ) : null}
        <Link to="/" className="text-sm font-semibold text-foreground">
          维枢表格
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <span className="max-w-40 truncate text-sm text-muted-foreground">
            {userName ?? "未登录"}
          </span>
          <Button variant="outline" size="sm" onClick={onLogout}>
            登出
          </Button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        {narrow ? null : (
          <SidebarNav
            id={sidebarId}
            visible
            apps={apps}
            currentAppId={currentAppId}
            tables={tables}
          />
        )}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          <PageHeader apps={apps} tables={tables} />
          {children}
        </main>
      </div>
    </div>
  );
}
