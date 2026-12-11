import { createBrowserRouter } from "react-router";

import { LoginPage } from "@/features/auth/LoginPage";
import { GridPocPage } from "@/features/grid/GridPocPage";
import { RecordsPage } from "@/features/records/RecordsPage";
import { TablesPage } from "@/features/workspace/TablesPage";
import { WorkspacePage } from "@/features/workspace/WorkspacePage";

export const router = createBrowserRouter([
  { path: "/", element: <WorkspacePage /> },
  { path: "/login", element: <LoginPage /> },
  { path: "/apps/:appId/tables", element: <TablesPage /> },
  { path: "/tables/:tableId", element: <RecordsPage /> },
  { path: "/poc/grid", element: <GridPocPage /> },
]);
