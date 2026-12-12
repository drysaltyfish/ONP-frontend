import { describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch, parseErrorEnvelope } from "@/lib/api";

describe("parseErrorEnvelope", () => {
  it("取出 code、message 与 request_id", () => {
    const error = parseErrorEnvelope(403, {
      error: { code: "perm.row_forbidden", message: "行不在可写范围", request_id: "req-1" },
    });
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(403);
    expect(error.code).toBe("perm.row_forbidden");
    expect(error.requestId).toBe("req-1");
  });

  it("保留 details（422 的逐字段原因靠它落到具体字段）", () => {
    const error = parseErrorEnvelope(422, {
      error: {
        code: "validation.invalid",
        message: "请求校验失败",
        details: { fields: [{ field: "amount", reason: "must be a decimal number" }] },
      },
    });
    expect(error.details).toEqual({
      fields: [{ field: "amount", reason: "must be a decimal number" }],
    });
  });

  it("不是信封时退化成通用错误，不抛异常", () => {
    const error = parseErrorEnvelope(502, "bad gateway");
    expect(error.code).toBe("http_error");
    expect(error.message).toContain("502");
  });
});

describe("apiFetch", () => {
  it("统一加 /v1 前缀并解析 JSON", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ items: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const data = await apiFetch<{ items: unknown[] }>("/apps");
    expect(data.items).toEqual([]);
    expect(spy.mock.calls[0]?.[0]).toBe("/v1/apps");
    spy.mockRestore();
  });

  it("非 2xx 抛 ApiError，并保留错误码", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "auth.token_invalid", message: "令牌无效" } }), {
        status: 401,
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(apiFetch("/apps")).rejects.toMatchObject({
      code: "auth.token_invalid",
      status: 401,
    });
    spy.mockRestore();
  });
});

describe("错误映射", () => {
  it("非 2xx 的非 JSON 响应（网关 HTML）映射成 ApiError，保留状态码", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("<html>502 Bad Gateway</html>", { status: 502 }));

    await expect(apiFetch("/apps")).rejects.toMatchObject({
      name: "ApiError",
      status: 502,
      code: "http_error",
    });
    spy.mockRestore();
  });

  it("2xx 的非 JSON 响应抛出可辨识的 ApiError", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("not-json", { status: 200 }));

    await expect(apiFetch("/apps")).rejects.toMatchObject({
      name: "ApiError",
      code: "response.invalid_json",
    });
    spy.mockRestore();
  });

  it("超过可配置上限时映射成 net.timeout", async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    );
    try {
      const settled = apiFetch("/records", { timeoutMs: 50 }).then(
        (value: unknown) => ({ value }),
        (error: unknown) => ({ error }),
      );
      await vi.advanceTimersByTimeAsync(50);
      await expect(settled).resolves.toMatchObject({
        error: { name: "ApiError", status: 0, code: "net.timeout" },
      });
    } finally {
      vi.useRealTimers();
      spy.mockRestore();
    }
  });
});
