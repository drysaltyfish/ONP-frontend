import { LayoutGridIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

import { AppButton } from "@/components/common/AppButton";
import { Notice } from "@/components/common/Notice";
import { CONTROL_CLASS } from "@/components/common/controlClass";
import { Label } from "@/components/ui/label";
import { useSession } from "@/hooks/useSession";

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
    <main className="flex min-h-svh w-full items-center justify-center bg-page px-4 py-10">
      <section className="flex w-full max-w-sm flex-col gap-5 rounded-xl bg-panel p-8 shadow-card">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground"
          >
            <LayoutGridIcon className="size-4" />
          </span>
          <span className="text-sm font-medium text-muted-foreground">维枢表格</span>
        </div>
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
              className={CONTROL_CLASS}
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
              className={CONTROL_CLASS}
            />
          </div>
          <AppButton type="submit" disabled={loading}>
            登录
          </AppButton>
        </form>
      </section>
    </main>
  );
}
