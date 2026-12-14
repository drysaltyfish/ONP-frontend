import { useRouteError } from "react-router";

import { AppButton } from "@/components/common/AppButton";

/**
 * 路由级错误边界：渲染期抛错时给出可读的原因与一个确定的出口，
 * 取代默认的「Unexpected Application Error」堆栈页（约定第 3 条：错误提示必须保留）。
 */
export function messageOf(error: unknown): string {
  if (error instanceof Error && error.message !== "") return error.message;
  if (typeof error === "string" && error !== "") return error;
  // 路由错误不总是 Error：数据路由会把响应包成带 message / statusText 的对象。
  if (typeof error === "object" && error !== null) {
    const shaped = error as { message?: unknown; statusText?: unknown };
    if (typeof shaped.message === "string" && shaped.message !== "") return shaped.message;
    if (typeof shaped.statusText === "string" && shaped.statusText !== "") return shaped.statusText;
  }
  return "未知错误";
}

export function RouteError() {
  const error = useRouteError();

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-xl flex-col justify-center gap-3 px-4">
      <h1 className="text-xl font-semibold text-foreground">页面出错了</h1>
      <p role="alert" className="text-sm text-muted-foreground">
        {messageOf(error)}
      </p>
      <div>
        <AppButton variant="outline" onClick={() => window.location.reload()}>
          重新加载
        </AppButton>
      </div>
    </main>
  );
}
