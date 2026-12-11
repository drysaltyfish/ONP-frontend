import { lazy, Suspense } from "react";
import { createBrowserRouter, type RouteObject } from "react-router";

import { LoginPage } from "@/features/auth/LoginPage";
import { RecordsPage } from "@/features/records/RecordsPage";
import { TablesPage } from "@/features/workspace/TablesPage";
import { WorkspacePage } from "@/features/workspace/WorkspacePage";

const routes: RouteObject[] = [
  { path: "/", element: <WorkspacePage /> },
  { path: "/login", element: <LoginPage /> },
  { path: "/apps/:appId/tables", element: <TablesPage /> },
  { path: "/tables/:tableId", element: <RecordsPage /> },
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
