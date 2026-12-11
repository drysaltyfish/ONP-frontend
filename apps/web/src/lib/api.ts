/**
 * 传输层：全仓库唯一的请求入口（约定第 1 条，docs/adr/0001）。
 * 只负责「怎么发」：统一前缀与凭据、Bearer、401 单次刷新、错误信封；业务语义不进这里。
 * 令牌读写收在数据访问层（hooks/session.ts）：调用方不再逐次传 token。
 */

import { clearSession, getAccessToken, getRefreshToken, setSession } from "@/hooks/session";

/** 后端错误信封：{ error: { code, message, request_id, details? } }（docs/api/overview.md）。 */
export interface ApiErrorPayload {
  error?: { code?: string; message?: string; request_id?: string; details?: unknown };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;

  constructor(status: number, code: string, message: string, requestId?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

/** 把非 2xx 的响应体解成 ApiError；不是标准信封时退化成通用错误。 */
export function parseErrorEnvelope(status: number, body: unknown): ApiError {
  const payload = (typeof body === "object" && body !== null ? body : {}) as ApiErrorPayload;
  const code = payload.error?.code ?? "http_error";
  const message = payload.error?.message ?? "请求失败（HTTP " + status + "）";
  return new ApiError(status, code, message, payload.error?.request_id);
}

export interface ApiFetchOptions extends RequestInit {
  /** 该请求自身的 401 不触发会话刷新：登录、刷新、登出走这条路。 */
  skipSessionRefresh?: boolean;
}

const BASE = "/v1";
const REFRESH_PATH = "/auth/refresh";
/** 刷新失败后本地合成的错误码：客户端语义，不是后端信封里的 code。 */
const SESSION_EXPIRED_CODE = "auth.session_expired";

interface TokenPairBody {
  access_token?: string;
  refresh_token?: string;
}

/** 并发 401 共用同一次刷新：刷新在飞时后来者只等待结果。 */
let refreshInFlight: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (refreshInFlight === null) {
    refreshInFlight = requestRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

/** POST /auth/refresh 换新令牌对；失败返回 false，由调用方触发整页登出。 */
async function requestRefresh(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  try {
    const response = await fetch(BASE + REFRESH_PATH, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
      credentials: "same-origin",
    });
    if (!response.ok) return false;
    const pair = (await response.json()) as TokenPairBody;
    if (!pair.access_token || !pair.refresh_token) return false;
    setSession({ accessToken: pair.access_token, refreshToken: pair.refresh_token });
    return true;
  } catch {
    return false;
  }
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  const body = init.body;
  // FormData 的 content-type 必须由浏览器补 boundary（约定第 1 条的反例里踩过）。
  if (
    body !== undefined &&
    body !== null &&
    !(body instanceof FormData) &&
    !headers.has("content-type")
  ) {
    headers.set("content-type", "application/json");
  }
  const accessToken = getAccessToken();
  if (accessToken) headers.set("authorization", "Bearer " + accessToken);
  return fetch(BASE + path, {
    ...init,
    body,
    headers,
    credentials: "same-origin",
  });
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  const parsed: unknown = text === "" ? null : JSON.parse(text);
  if (!response.ok) throw parseErrorEnvelope(response.status, parsed);
  return parsed as T;
}

/** 只重放一次：刷新成功后重发原请求，重发仍 401 就登出，不静默重试。 */
async function run<T>(path: string, init: RequestInit, mayRefresh: boolean): Promise<T> {
  const response = await send(path, init);
  // 没有 refresh 令牌时没有可续的会话：401 就是原错误，不去碰 /auth/refresh。
  if (response.status === 401 && mayRefresh && getRefreshToken()) {
    const refreshed = await refreshSession();
    if (refreshed) return run<T>(path, init, false);
    clearSession();
    throw new ApiError(401, SESSION_EXPIRED_CODE, "会话已过期，请重新登录");
  }
  return parseResponse<T>(response);
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { skipSessionRefresh, ...init } = options;
  return run<T>(path, init, !skipSessionRefresh);
}
