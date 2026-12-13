import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { useWorkspaceMutations } from "@/hooks/useWorkspaceMutations";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import { ApiError, type ApiFetchOptions } from "@/lib/api";

/** 传输替身记录的一次调用：路径、方法与请求体。 */
interface TransportCall {
  path: string;
  method: string;
  body: string | null;
}

function createTransport(answer: (path: string, method: string) => unknown) {
  const calls: TransportCall[] = [];
  const transport = (async (path: string, options: ApiFetchOptions = {}) => {
    const method = options.method ?? "GET";
    calls.push({ path, method, body: options.body === undefined ? null : String(options.body) });
    return answer(path, method);
  }) as ApiTransport;
  return { transport, calls };
}

function wrapperFor(transport: ApiTransport) {
  return ({ children }: { children: ReactNode }) =>
    createElement(TransportProvider, { value: transport }, children);
}

describe("工作区写入口", () => {
  it("创建应用走 POST /apps，请求体只带名称", async () => {
    const { transport, calls } = createTransport(() => ({ id: "app-9", name: "客户管理" }));
    const { result, unmount } = renderHook(() => useWorkspaceMutations(), {
      wrapper: wrapperFor(transport),
    });

    let outcome: Awaited<ReturnType<typeof result.current.createApp>> | undefined;
    await act(async () => {
      outcome = await result.current.createApp({ name: "客户管理" });
    });

    expect(outcome).toEqual({ ok: true, appId: "app-9" });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.path).toBe("/apps");
    expect(calls[0]?.method).toBe("POST");
    expect(JSON.parse(calls[0]?.body ?? "null")).toEqual({ name: "客户管理" });

    unmount();
  });

  it("创建表走 POST /apps/{app_id}/tables，带初始字段", async () => {
    const { transport, calls } = createTransport(() => ({ id: "tbl-9", name: "客户表" }));
    const { result, unmount } = renderHook(() => useWorkspaceMutations(), {
      wrapper: wrapperFor(transport),
    });

    let outcome: Awaited<ReturnType<typeof result.current.createTable>> | undefined;
    await act(async () => {
      outcome = await result.current.createTable("app-1", {
        name: "客户表",
        fields: [{ name: "金额", type: "number" }],
      });
    });

    expect(outcome).toEqual({ ok: true, tableId: "tbl-9" });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.path).toBe("/apps/app-1/tables");
    expect(calls[0]?.method).toBe("POST");
    expect(JSON.parse(calls[0]?.body ?? "null")).toEqual({
      name: "客户表",
      fields: [{ name: "金额", type: "number" }],
    });

    unmount();
  });

  it("建表可带单选字段与初始选项", async () => {
    const { transport, calls } = createTransport(() => ({ id: "tbl-9", name: "客户表" }));
    const { result, unmount } = renderHook(() => useWorkspaceMutations(), {
      wrapper: wrapperFor(transport),
    });

    let outcome: Awaited<ReturnType<typeof result.current.createTable>> | undefined;
    await act(async () => {
      outcome = await result.current.createTable("app-1", {
        name: "客户表",
        fields: [{ name: "状态", type: "single_select", options: [{ name: "待开始" }] }],
      });
    });

    expect(outcome).toEqual({ ok: true, tableId: "tbl-9" });
    expect(JSON.parse(calls[0]?.body ?? "null")).toEqual({
      name: "客户表",
      fields: [{ name: "状态", type: "single_select", options: [{ name: "待开始" }] }],
    });

    unmount();
  });

  it("冲突原样返回 ApiError，不吞掉原因", async () => {
    const failure = new ApiError(
      409,
      "app.name_conflict",
      "an app with this name already exists in the tenant",
    );
    const { transport } = createTransport(() => {
      throw failure;
    });
    const { result, unmount } = renderHook(() => useWorkspaceMutations(), {
      wrapper: wrapperFor(transport),
    });

    let outcome: Awaited<ReturnType<typeof result.current.createApp>> | undefined;
    await act(async () => {
      outcome = await result.current.createApp({ name: "客户管理" });
    });

    const error = outcome !== undefined && !outcome.ok ? outcome.error : null;
    expect(outcome?.ok).toBe(false);
    expect(error).toBe(failure);

    unmount();
  });

  it("响应缺少资源 id 时按失败返回，不把用户带进空地址", async () => {
    const { transport } = createTransport(() => ({ name: "客户管理" }));
    const { result, unmount } = renderHook(() => useWorkspaceMutations(), {
      wrapper: wrapperFor(transport),
    });

    let outcome: Awaited<ReturnType<typeof result.current.createApp>> | undefined;
    await act(async () => {
      outcome = await result.current.createApp({ name: "客户管理" });
    });

    const error = outcome !== undefined && !outcome.ok ? outcome.error : null;
    expect(outcome?.ok).toBe(false);
    expect(error?.code).toBe("response.invalid");

    unmount();
  });
});
