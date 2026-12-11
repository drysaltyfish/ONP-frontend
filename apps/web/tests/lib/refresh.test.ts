import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearSession, getRefreshToken, onSessionEnded, setSession } from "@/lib/session";
import { apiFetch } from "@/lib/api";

interface Call {
  url: string;
  authorization: string | null;
  body: string | null;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function unauthorized(): Response {
  return jsonResponse(401, {
    error: { code: "auth.token_expired", message: "访问令牌过期" },
  });
}

function mockFetch(handler: (call: Call) => Response): Call[] {
  const calls: Call[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const headers = new Headers(init?.headers);
    const call: Call = {
      url: String(input),
      authorization: headers.get("authorization"),
      body: typeof init?.body === "string" ? init.body : null,
    };
    calls.push(call);
    return handler(call);
  });
  return calls;
}

function refreshCalls(calls: Call[]): Call[] {
  return calls.filter((call) => call.url === "/v1/auth/refresh");
}

function recordCalls(calls: Call[]): Call[] {
  return calls.filter((call) => call.url === "/v1/records");
}

describe("401 单次刷新", () => {
  beforeEach(() => {
    clearSession();
    sessionStorage.clear();
    setSession({ accessToken: "access-old", refreshToken: "refresh-old" });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearSession();
    sessionStorage.clear();
  });

  it("并发 401 合并为一次 /auth/refresh，刷新后各自重放一次原请求", async () => {
    let pending401 = 2;
    const calls = mockFetch((call) => {
      if (call.url === "/v1/auth/refresh") {
        return jsonResponse(200, { access_token: "access-new", refresh_token: "refresh-new" });
      }
      if (pending401 > 0) {
        pending401 -= 1;
        return unauthorized();
      }
      return jsonResponse(200, { items: [{ id: "r1" }] });
    });

    const [first, second] = await Promise.all([
      apiFetch<{ items: { id: string }[] }>("/records"),
      apiFetch<{ items: { id: string }[] }>("/records"),
    ]);

    expect(first.items[0]?.id).toBe("r1");
    expect(second.items[0]?.id).toBe("r1");
    expect(refreshCalls(calls)).toHaveLength(1);
    const records = recordCalls(calls);
    expect(records).toHaveLength(4);
    expect(records.slice(2).map((call) => call.authorization)).toEqual([
      "Bearer access-new",
      "Bearer access-new",
    ]);
    const refresh = refreshCalls(calls)[0];
    expect(refresh?.body).toBe(JSON.stringify({ refresh_token: "refresh-old" }));
    expect(getRefreshToken()).toBe("refresh-new");
  });

  it("刷新失败时不重放，只发一次登出信号", async () => {
    const ended = vi.fn<() => void>();
    const off = onSessionEnded(ended);
    const calls = mockFetch((call) =>
      call.url === "/v1/auth/refresh" ? unauthorized() : unauthorized(),
    );

    const results = await Promise.allSettled([apiFetch("/records"), apiFetch("/records")]);

    expect(results.map((result) => result.status)).toEqual(["rejected", "rejected"]);
    for (const result of results) {
      expect(result.status === "rejected" ? result.reason : null).toMatchObject({
        name: "ApiError",
        status: 401,
        code: "auth.session_expired",
      });
    }
    expect(recordCalls(calls)).toHaveLength(2);
    expect(refreshCalls(calls)).toHaveLength(1);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(getRefreshToken()).toBeNull();
    off();
  });

  it("刷新成功后重放仍 401 时清会话并结束会话", async () => {
    const ended = vi.fn<() => void>();
    const off = onSessionEnded(ended);
    const calls = mockFetch((call) =>
      call.url === "/v1/auth/refresh"
        ? jsonResponse(200, { access_token: "access-new", refresh_token: "refresh-new" })
        : unauthorized(),
    );

    await expect(apiFetch("/records")).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
      code: "auth.session_expired",
    });

    // 刷新后重放一次原请求（带新令牌），第二次 401 不再尝试刷新。
    const records = recordCalls(calls);
    expect(records).toHaveLength(2);
    expect(records[1]?.authorization).toBe("Bearer access-new");
    expect(refreshCalls(calls)).toHaveLength(1);
    // 会话不可续：清令牌并发一次登出信号（docs/adr/0004 不做静默重试）。
    expect(ended).toHaveBeenCalledTimes(1);
    expect(getRefreshToken()).toBeNull();
    off();
  });

  it("单个 401 刷新成功后重放一次并拿到 200 结果", async () => {
    const calls = mockFetch((call) => {
      if (call.url === "/v1/auth/refresh") {
        return jsonResponse(200, { access_token: "access-new", refresh_token: "refresh-new" });
      }
      return call.authorization === "Bearer access-new"
        ? jsonResponse(200, { items: [{ id: "r1" }] })
        : unauthorized();
    });

    const data = await apiFetch<{ items: { id: string }[] }>("/records");

    expect(data.items[0]?.id).toBe("r1");
    expect(recordCalls(calls)).toHaveLength(2);
    expect(refreshCalls(calls)).toHaveLength(1);
  });

  it("没有会话时的 401 直接返回原始错误，不尝试刷新", async () => {
    clearSession();
    const calls = mockFetch(() => unauthorized());

    await expect(apiFetch("/records")).rejects.toMatchObject({
      code: "auth.token_expired",
      status: 401,
    });

    expect(refreshCalls(calls)).toHaveLength(0);
  });

  it("标记 skipSessionRefresh 的请求（登录）不触发刷新", async () => {
    const calls = mockFetch(() => unauthorized());

    await expect(
      apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ username: "u", password: "p" }),
        skipSessionRefresh: true,
      }),
    ).rejects.toMatchObject({ code: "auth.token_expired" });

    expect(refreshCalls(calls)).toHaveLength(0);
  });
});
