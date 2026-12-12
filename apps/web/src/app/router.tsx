import { lazy, Suspense } from "react";
import { createBrowserRouter, type RouteObject } from "react-router";

import { ShellLayout } from "@/app/ShellLayout";
import { RouteError } from "@/components/common/RouteError";
import type { ShellHandle } from "@/components/shell/breadcrumb";
import { LoginPage } from "@/features/auth/LoginPage";
import { RecordsPage } from "@/features/records/RecordsPage";
import { TablesPage } from "@/features/workspace/TablesPage";
import { WorkspacePage } from "@/features/workspace/WorkspacePage";

/**
 * 路由表：外壳是根布局，页面成为它的子路由（票面「实现范围」）。
 * 记录页挂在应用之下，外壳才能从地址里知道「当前应用」并列出该应用的表；
 * 登录页与 PoC 页在外壳之外，各自保持独立容器。
 */
export const routes: RouteObject[] = [
  {
    path: "/",
    element: <ShellLayout />,
    // 外壳与页面共用一个错误边界：渲染期抛错时给可读原因与出口，不显示默认堆栈页。
    errorElement: <RouteError />,
    children: [
      {
        index: true,
        element: <WorkspacePage />,
        handle: { breadcrumb: [{ kind: "text", title: "应用" }] } satisfies ShellHandle,
      },
      {
        path: "apps/:appId/tables",
        element: <TablesPage />,
        handle: { breadcrumb: [{ kind: "app" }] } satisfies ShellHandle,
      },
      {
        path: "apps/:appId/tables/:tableId",
        element: <RecordsPage />,
        handle: { breadcrumb: [{ kind: "app" }, { kind: "table" }] } satisfies ShellHandle,
      },
    ],
  },
  { path: "/login", element: <LoginPage /> },
];

// PoC 页只在开发态挂载：mock 数据由 grid/adapters 提供，生产构建整段摇掉，不进 dist。
if (import.meta.env.DEV) {
  const GridPocPage = lazy(() =>
    import("@/features/grid/GridPocPage").then((module) => ({ default: module.GridPocPage })),
  );
  routes.push({
    path: "/poc/grid",
    element: (
      <Suspense fallback={null}>
        <GridPocPage />
      </Suspense>
    ),
  });
}

export const router = createBrowserRouter(routes);
