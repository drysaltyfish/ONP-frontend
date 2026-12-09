import { createBrowserRouter } from "react-router";

import { LoginPage } from "@/features/auth/LoginPage";
import { WorkspacePage } from "@/features/workspace/WorkspacePage";

export const router = createBrowserRouter([
  { path: "/", element: <WorkspacePage /> },
  { path: "/login", element: <LoginPage /> },
]);
