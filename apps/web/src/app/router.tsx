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

// PoC 页只在开发态挂载：它用的 mock 夹具留在测试目录，不随生产构建进 dist。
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
