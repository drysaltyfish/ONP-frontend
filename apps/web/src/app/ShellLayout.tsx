import { useCallback } from "react";
import { Navigate, Outlet, useMatches, useNavigate } from "react-router";

import { AppShell } from "@/components/shell/AppShell";
import type { ShellNavItem } from "@/components/shell/SidebarNav";
import { useApps } from "@/hooks/useApps";
import { useSession } from "@/hooks/useSession";
import { useTables } from "@/hooks/useTables";

const NO_TABLES: ShellNavItem[] = [];

/** 名称缺失时退化为 id：侧栏与页头都要能指认出一项。 */
function toNavItems(items: ReadonlyArray<{ id?: string; name?: string }>): ShellNavItem[] {
  const nav: ShellNavItem[] = [];
  for (const item of items) {
    if (item.id === undefined) continue;
    nav.push({ id: item.id, name: item.name ?? item.id });
  }
  return nav;
}

/**
 * 外壳是路由表的一层：页面成为子路由，侧栏、顶栏与内容区只写一次（约定第 1 条、docs/adr/0003）。
 * 布局层拿不到子路由的 params，当前应用从 useMatches 的最深一层取。
 */
export function ShellLayout() {
  const matches = useMatches();
  const appId = matches.at(-1)?.params.appId ?? null;
  const { authenticated } = useSession();

  // 未登录直接访问主界面时回到登录页：外壳不渲染任何真实数据请求之外的内容。
  // 会话令牌缺失即未登录（docs/adr/0004 的存储口径）；续期失败由 useSession 置为 false。
  if (!authenticated) return <Navigate to="/login" replace />;

  // useTables 需要应用 id，而 hook 不能条件调用：有应用时另起一层组件。
  return appId === null ? (
    <ShellFrame appId={null} tables={NO_TABLES} />
  ) : (
    <CurrentAppTables appId={appId} />
  );
}

function CurrentAppTables({ appId }: { appId: string }) {
  const { tables } = useTables(appId);
  return <ShellFrame appId={appId} tables={toNavItems(tables)} />;
}

function ShellFrame({ appId, tables }: { appId: string | null; tables: ShellNavItem[] }) {
  const { apps } = useApps();
  const { user, logout } = useSession();
  const navigate = useNavigate();

  const onLogout = useCallback(() => {
    void logout().then(() => navigate("/login", { replace: true }));
  }, [logout, navigate]);

  return (
    <AppShell
      apps={toNavItems(apps)}
      currentAppId={appId}
      tables={tables}
      userName={user?.username ?? null}
      onLogout={onLogout}
    >
      <Outlet />
    </AppShell>
  );
}
