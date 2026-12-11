/**
 * 会话 hook：登录、登出与当前身份。令牌仍只由 lib/session.ts 与传输层读写（ADR-0004）。
 * 401 的静默续期由 lib/api.ts 负责；续期失败时 onSessionEnded 通知这里清缓存并结束会话。
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import type { paths } from "@onp/api-types";

import { useTransport } from "@/hooks/transport";
import { ApiError, asApiError } from "@/lib/api";
import type { User } from "@/lib/contract";
import { queryKeys } from "@/lib/queryKeys";
import { clearSession, getRefreshToken, onSessionEnded, setSession } from "@/lib/session";

type LoginResponse = paths["/auth/login"]["post"]["responses"][200]["content"]["application/json"];
type MeResponse = paths["/auth/me"]["get"]["responses"][200]["content"]["application/json"];

export interface SessionState {
  user: User | undefined;
  tenantId: string | null;
  scopes: NonNullable<MeResponse["scopes"]>;
  authenticated: boolean;
  sessionEnded: boolean;
  loading: boolean;
  error: ApiError | null;
  login: (username: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
}

export function useSession(): SessionState {
  const transport = useTransport();
  const queryClient = useQueryClient();
  const [authenticated, setAuthenticated] = useState(() => getRefreshToken() !== null);
  const [pending, setPending] = useState(false);
  const [loginError, setLoginError] = useState<ApiError | null>(null);
  const [sessionEnded, setSessionEnded] = useState(false);

  useEffect(
    () =>
      onSessionEnded(() => {
        setAuthenticated(false);
        setSessionEnded(true);
        queryClient.clear();
      }),
    [queryClient],
  );

  const identity = useQuery({
    queryKey: queryKeys.identity,
    queryFn: () => transport<MeResponse>("/auth/me"),
    enabled: authenticated,
    retry: false,
  });

  const login = useCallback(
    async (username: string, password: string): Promise<boolean> => {
      setPending(true);
      setLoginError(null);
      try {
        const tokens = await transport<LoginResponse>("/auth/login", {
          method: "POST",
          body: JSON.stringify({ username, password }),
          skipSessionRefresh: true,
        });
        if (!tokens.access_token || !tokens.refresh_token) {
          throw new ApiError(500, "auth.invalid_token_response", "登录响应缺少令牌");
        }
        setSession({ accessToken: tokens.access_token, refreshToken: tokens.refresh_token });
        setAuthenticated(true);
        setSessionEnded(false);
        await queryClient.invalidateQueries({ queryKey: queryKeys.identity });
        return true;
      } catch (error) {
        setLoginError(asApiError(error));
        return false;
      } finally {
        setPending(false);
      }
    },
    [queryClient, transport],
  );

  const logout = useCallback(async (): Promise<void> => {
    const refreshToken = getRefreshToken();
    try {
      await transport("/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refresh_token: refreshToken }),
        skipSessionRefresh: true,
      });
    } catch {
      // 退出接口失败也要清掉本地会话：令牌已不可信时继续持有只会让下一次请求再失败。
    }
    clearSession();
  }, [transport]);

  return {
    user: identity.data?.user,
    tenantId: identity.data?.tenant_id ?? null,
    scopes: identity.data?.scopes ?? [],
    authenticated,
    sessionEnded,
    loading: pending || (authenticated && identity.isPending),
    error: loginError ?? (identity.error === null ? null : asApiError(identity.error)),
    login,
    logout,
  };
}
