import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

import { Notice } from "@/components/common/Notice";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useSession } from "@/hooks/useSession";

// 输入框没有生成物可用（components/ui 只生成了 label / button 等），
// 这里用 token 类写原生 input，避免手改生成目录（约定第 10 条）。
const inputClass =
  "h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground outline-none transition-colors duration-fast focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

/**
 * 登录页：外壳之外的一张卡片（用户故事 1）。
 * 提交与错误语义沿用 useSession：表单只做受控输入，不发请求（约定第 1 条）。
 */
export function LoginPage() {
  const navigate = useNavigate();
  const { login, loading, error, sessionEnded } = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const titleId = useId();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ok = await login(username, password);
    if (ok) navigate("/");
  };

  return (
    <main className="flex min-h-svh w-full items-center justify-center bg-surface-muted px-4 py-10">
      <section className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-border bg-panel p-6 shadow-sm">
        <h1 id={titleId} className="text-xl font-semibold text-foreground">
          登录
        </h1>
        {sessionEnded ? (
          <Notice tone="destructive" title="会话已过期">
            请重新登录
          </Notice>
        ) : null}
        {error === null ? null : (
          <Notice tone="destructive" title="登录失败">
            {error.message}
          </Notice>
        )}
        <form className="flex flex-col gap-4" aria-labelledby={titleId} onSubmit={handleSubmit}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="username">用户名</Label>
            <input
              id="username"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">密码</Label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={inputClass}
            />
          </div>
          <Button type="submit" disabled={loading}>
            登录
          </Button>
        </form>
      </section>
    </main>
  );
}
