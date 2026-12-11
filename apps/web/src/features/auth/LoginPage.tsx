import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

import { Notice } from "@/components/common/Notice";
import { Button } from "@/components/ui/button";
import { useSession } from "@/hooks/useSession";

export function LoginPage() {
  const navigate = useNavigate();
  const { login, loading, error, sessionEnded } = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ok = await login(username, password);
    if (ok) navigate("/");
  };

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-sm flex-col justify-center gap-4 px-4">
      <h1 className="text-xl font-semibold text-foreground">登录</h1>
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
      <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
        <label className="flex flex-col gap-1 text-sm text-foreground">
          用户名
          <input
            name="username"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            className="rounded-md border border-border bg-surface px-3 py-2 text-sm"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-foreground">
          密码
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="rounded-md border border-border bg-surface px-3 py-2 text-sm"
          />
        </label>
        <Button type="submit" disabled={loading}>
          登录
        </Button>
      </form>
    </main>
  );
}
