import { Button } from "@/components/ui/button";

// 登录表单本身不含请求：提交行为属于 hooks（见 docs/adr/0001），等会话 hook 落地后接线。
export function LoginPage() {
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-sm flex-col justify-center gap-4 px-4">
      <h1 className="text-xl font-semibold text-foreground">登录</h1>
      <form className="flex flex-col gap-3" onSubmit={(event) => event.preventDefault()}>
        <label className="flex flex-col gap-1 text-sm text-foreground">
          用户名
          <input
            name="username"
            autoComplete="username"
            className="rounded-md border border-border bg-surface px-3 py-2 text-sm"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-foreground">
          密码
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            className="rounded-md border border-border bg-surface px-3 py-2 text-sm"
          />
        </label>
        <Button type="submit">登录</Button>
      </form>
    </main>
  );
}
