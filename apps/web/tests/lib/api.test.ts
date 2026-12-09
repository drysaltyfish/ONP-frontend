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
