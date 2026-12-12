import { useCallback, useState, type ReactNode } from "react";
import { Navigate, Outlet, useMatches, useNavigate } from "react-router";

import { AppShell } from "@/components/shell/AppShell";
import { SidebarTables } from "@/components/shell/SidebarTables";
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
 *
 * 侧栏的表按「展开的应用」取：一次只取一个应用的表，不按应用数发请求；
 * 当前页所在的应用仍单独取一份给面包屑查表名（同一应用时共用同一次查询）。
 */
export function ShellLayout() {
  const deepest = useMatches().at(-1);
  const appId = deepest?.params.appId ?? null;
  const tableId = deepest?.params.tableId ?? null;
  const { authenticated } = useSession();

  // 展开集合只有一项（手风琴）。当前应用变化时自动展开它；手动收起后保持收起——
  // 展开状态是用户操作的结果，不能每次渲染都从路由重推一遍。
  // 应用变化在渲染期同步（React「随 props 调整 state」的写法）：在 effect 里同步 setState
  // 会多一轮渲染，并且被 react/set-state-in-effect 拦住。
  const [routeAppId, setRouteAppId] = useState<string | null>(appId);
  const [expandedAppId, setExpandedAppId] = useState<string | null>(appId);

  if (routeAppId !== appId) {
    setRouteAppId(appId);
    if (appId !== null) setExpandedAppId(appId);
  }

  const onToggleApp = useCallback((target: string) => {
    setExpandedAppId((current) => (current === target ? null : target));
  }, []);

  // 表区以元素形式交给侧栏：抽屉要在点链接时收起自己，所以带上 onNavigate。
  const renderTables = useCallback(
    (target: string, onNavigate?: () => void) => (
      <ExpandedAppTables appId={target} onNavigate={onNavigate} />
    ),
    [],
  );

  // 未登录直接访问主界面时回到登录页：外壳不渲染任何真实数据请求之外的内容。
  // 会话令牌缺失即未登录（docs/adr/0004 的存储口径）；续期失败由 useSession 置为 false。
  if (!authenticated) return <Navigate to="/login" replace />;

  // 祖先标记只在进入表这一层时给：应用页那一层自己就是当前页（aria-current）。
  const ancestorAppId = tableId === null ? null : appId;

  // useTables 需要应用 id，而 hook 不能条件调用：有当前应用时另起一层取面包屑用的表。
  return appId === null ? (
    <ShellFrame
      ancestorAppId={null}
      expandedAppId={expandedAppId}
      renderTables={renderTables}
      onToggleApp={onToggleApp}
      tables={NO_TABLES}
    />
  ) : (
    <CurrentAppTables
      appId={appId}
      ancestorAppId={ancestorAppId}
      expandedAppId={expandedAppId}
      renderTables={renderTables}
      onToggleApp={onToggleApp}
    />
  );
}

/** 外壳的状态与事件：数据部分由下面两层各自补齐。 */
interface FrameContext {
  ancestorAppId: string | null;
  expandedAppId: string | null;
  renderTables: (appId: string, onNavigate?: () => void) => ReactNode;
  onToggleApp: (appId: string) => void;
}

function CurrentAppTables({ appId, ...frame }: FrameContext & { appId: string }) {
  const { tables } = useTables(appId);
  return <ShellFrame {...frame} tables={toNavItems(tables)} />;
}

/**
 * 展开应用的表区：hook 只在 app/ 这一层调，侧栏与它下面那一层保持纯展示（约定第 1 条）。
 * 表区是在侧栏原地挂载的，所以展开/收起不会重挂外壳（抽屉不会被顶掉、焦点也不会掉）。
 */
function ExpandedAppTables({ appId, onNavigate }: { appId: string; onNavigate?: () => void }) {
  const { tables, loading } = useTables(appId);
  return (
    <SidebarTables
      appId={appId}
      tables={toNavItems(tables)}
      loading={loading}
      onNavigate={onNavigate}
    />
  );
}

function ShellFrame({
  ancestorAppId,
  expandedAppId,
  renderTables,
  onToggleApp,
  tables,
}: FrameContext & { tables: ShellNavItem[] }) {
  const { apps } = useApps();
  const { user, logout } = useSession();
  const navigate = useNavigate();

  const onLogout = useCallback(() => {
    void logout().then(() => navigate("/login", { replace: true }));
  }, [logout, navigate]);

  return (
    <AppShell
      apps={toNavItems(apps)}
      ancestorAppId={ancestorAppId}
      expandedAppId={expandedAppId}
      renderTables={renderTables}
      onToggleApp={onToggleApp}
      tables={tables}
      userName={user?.username ?? null}
      onLogout={onLogout}
    >
      <Outlet />
    </AppShell>
  );
}
