import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router";

import { router } from "@/app/router";
import { Toaster } from "@/components/ui/sonner";

// 服务端没有 ETag / Cache-Control（见 docs/backend-gaps.md 的部署说明），
// 所以不假设浏览器 HTTP 缓存，服务端状态的寿命由 Query 决定。
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: false },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster />
    </QueryClientProvider>
  );
}
