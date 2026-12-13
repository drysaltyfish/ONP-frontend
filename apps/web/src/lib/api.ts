/**
 * 传输层：全仓库唯一的请求入口（约定第 1 条，docs/adr/0001）。
 * 只负责「怎么发」：统一前缀与凭据、Bearer、401 单次刷新、错误信封；业务语义不进这里。
 * 令牌读写收在数据访问层（lib/session.ts）：调用方不再逐次传 token。
 */

import { clearSession, getAccessToken, getRefreshToken, setSession } from "@/lib/session";

/** 后端错误信封：{ error: { code, message, request_id, details? } }（docs/api/overview.md）。 */
export interface ApiErrorPayload {
  error?: { code?: string; message?: string; request_id?: string; details?: unknown };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  /**
   * 信封里的 details 原样保留：422 的逐字段原因（details.fields[]）要靠它落到具体单元格。
   * 传输层不解释它，解释在消费方（grid/write.ts）。
   */
  readonly details?: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId?: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

/** 把任意抛出物收敛成 ApiError：hooks 渲染错误文案时不必区分来源。 */
export function asApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  const message = error instanceof Error ? error.message : "请求失败";
  return new ApiError(0, "net.unknown", message);
}

/** 把非 2xx 的响应体解成 ApiError；不是标准信封时退化成通用错误。 */
export function parseErrorEnvelope(status: number, body: unknown): ApiError {
  const payload = (typeof body === "object" && body !== null ? body : {}) as ApiErrorPayload;
  const code = payload.error?.code ?? "http_error";
  const message = payload.error?.message ?? "请求失败（HTTP " + status + "）";
  return new ApiError(status, code, message, payload.error?.request_id, payload.error?.details);
}

export interface ApiFetchOptions extends RequestInit {
  /** 该请求自身的 401 不触发会话刷新：登录、刷新、登出走这条路。 */
  skipSessionRefresh?: boolean;
  /** 单次请求上限（毫秒），默认 DEFAULT_TIMEOUT_MS。 */
  timeoutMs?: number;
}

const BASE = "/v1";
const REFRESH_PATH = "/auth/refresh";
/** 请求默认上限（毫秒）：表格请求不应无限等待。 */
export const DEFAULT_TIMEOUT_MS = 15_000;
/** 以下错误码由客户端合成，不是后端信封里的 code。 */
const SESSION_EXPIRED_CODE = "auth.session_expired";
const TIMEOUT_CODE = "net.timeout";
const INVALID_JSON_CODE = "response.invalid_json";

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

/**
 * 协同握手失败时显式续一次令牌：WebSocket 握手失败在浏览器里只有 1006，读不到 403 的原因，
 * 适配层只能在反复失败后主动走同一条刷新路径。与 401 的静默续期共用一次在飞请求。
 */
export async function refreshAccessToken(): Promise<boolean> {
  if (!getRefreshToken()) return false;
  return refreshSession();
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

async function send(path: string, init: RequestInit, timeoutMs: number): Promise<Response> {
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

  // 超时与调用方 signal 合成一个中止信号：超时算失败，调用方主动取消原样抛出。
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const callerSignal = init.signal;
  const abortFromCaller = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener("abort", abortFromCaller, { once: true });
  }
  try {
    return await fetch(BASE + path, {
      ...init,
      body,
      headers,
      credentials: "same-origin",
      signal: controller.signal,
    });
  } catch (error) {
    if (timedOut) {
      throw new ApiError(0, TIMEOUT_CODE, "请求超时（" + timeoutMs + " 毫秒）");
    }
    throw error;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", abortFromCaller);
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  let parsed: unknown = null;
  if (text !== "") {
    try {
      parsed = JSON.parse(text);
    } catch {
      // 网关的 HTML 错误页与空响应都不是信封：退化成带状态码的 ApiError。
      if (!response.ok) throw parseErrorEnvelope(response.status, text);
      throw new ApiError(response.status, INVALID_JSON_CODE, "响应不是合法 JSON");
    }
  }
  if (!response.ok) throw parseErrorEnvelope(response.status, parsed);
  return parsed as T;
}

/** 只重放一次：刷新成功后重发原请求，重发仍 401 就登出，不静默重试。 */
async function run<T>(
  path: string,
  init: RequestInit,
  mayRefresh: boolean,
  timeoutMs: number,
): Promise<T> {
  const response = await send(path, init, timeoutMs);
  // 没有 refresh 令牌时没有可续的会话：401 就是原错误，不去碰 /auth/refresh。
  if (response.status === 401 && mayRefresh && getRefreshToken()) {
    const refreshed = await refreshSession();
    if (refreshed) {
      const replayed = await send(path, init, timeoutMs);
      // 换过新令牌仍被拒：会话不可续，与刷新失败同一条出口——清会话、发一次登出信号。
      if (replayed.status !== 401) return parseResponse<T>(replayed);
    }
    clearSession();
    throw new ApiError(401, SESSION_EXPIRED_CODE, "会话已过期，请重新登录");
  }
  return parseResponse<T>(response);
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { skipSessionRefresh, timeoutMs = DEFAULT_TIMEOUT_MS, ...init } = options;
  return run<T>(path, init, !skipSessionRefresh, timeoutMs);
}
