/**
 * 传输层：全仓库唯一的请求入口（约定第 1 条，docs/adr/0001）。
 * 只负责「怎么发」，不负责业务语义；调用方来自 hooks。
 */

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
  token?: string | null;
}

const BASE = "/v1";

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { token, headers, body, ...rest } = options;
  const finalHeaders = new Headers(headers);
  // FormData 的 content-type 必须由浏览器补 boundary（约定第 1 条的反例里踩过）。
  if (
    body !== undefined &&
    body !== null &&
    !(body instanceof FormData) &&
    !finalHeaders.has("content-type")
  ) {
    finalHeaders.set("content-type", "application/json");
  }
  if (token) finalHeaders.set("authorization", "Bearer " + token);
  const response = await fetch(BASE + path, {
    ...rest,
    body,
    headers: finalHeaders,
    credentials: "same-origin",
  });
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  const parsed: unknown = text === "" ? null : JSON.parse(text);
  if (!response.ok) throw parseErrorEnvelope(response.status, parsed);
  return parsed as T;
}
