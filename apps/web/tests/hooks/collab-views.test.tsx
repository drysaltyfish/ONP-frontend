import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import type { BridgeEffect } from "@onp/collab-client";

import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import { useViews } from "@/hooks/useViews";
import type { ApiFetchOptions } from "@/lib/api";

interface Call {
  path: string;
  method: string;
}

interface FakeView {
  id: string;
  name: string;
  type: string;
  version?: number;
  config?: Record<string, unknown>;
}

function createTransport() {
  const calls: Call[] = [];
  const views: FakeView[] = [
    {
      id: "v-1",
      name: "表格",
      type: "grid",
      version: 3,
      config: { row_height: "short", fields: [] },
    },
  ];
  const transport = (async (path: string, options: ApiFetchOptions = {}) => {
    calls.push({ path, method: (options.method ?? "GET").toUpperCase() });
    if (path === "/tables/tbl-1/views") return { items: views };
    if (path.startsWith("/tables/tbl-1/records")) return { items: [], total: 0 };
    if (path === "/views/v-1") return views[0];
    throw new Error("未预期的请求：" + path);
  }) as ApiTransport;
  return { transport, calls };
}

/**
 * 配置写回挂起的替身：PATCH 停在 release() 之前，测试可以在这个窗口里投递视图帧，
 * 复现「自己写配置时服务端把同一帧广播回来」的时序。
 */
function createPatchableTransport() {
  const views: FakeView[] = [
    {
      id: "v-1",
      name: "表格",
      type: "grid",
      version: 3,
      config: { row_height: "short", fields: [] },
    },
  ];
  let releasePatch: (() => void) | null = null;
  let markStarted: () => void = () => {};
  const patchStarted = new Promise<void>((done) => {
    markStarted = done;
  });
  const transport = (async (path: string, options: ApiFetchOptions = {}) => {
    const method = (options.method ?? "GET").toUpperCase();
    if (path === "/tables/tbl-1/views") return { items: views };
    if (path === "/tables/tbl-1/records") return { items: [], total: 0 };
    if (path === "/views/v-1" && method === "PATCH") {
      markStarted();
      await new Promise<void>((done) => {
        releasePatch = done;
      });
      return { ...views[0]!, version: 4, config: { row_height: "tall", fields: [] } };
    }
    if (path === "/views/v-1") return views[0];
    throw new Error("未预期的请求：" + path);
  }) as ApiTransport;
  return {
    transport,
    patchStarted,
    release: () => {
      releasePatch?.();
    },
  };
}

function renderViewsWith(transport: ApiTransport, collab: ReturnType<typeof createFakeCollab>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // 身份缓存：useViews 用它把自己写的回显与别人的改动分开（外壳启动时已取 /auth/me）。
  queryClient.setQueryData(["identity"], { user: { id: "u-self" } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(TransportProvider, { value: transport }, children),
    );
  return renderHook(() => useViews("tbl-1", { implementedTypes: ["grid"], collab }), { wrapper });
}
function createFakeCollab() {
  const listeners = new Set<(effect: BridgeEffect) => void>();
  return {
    ready: true,
    subscribe(listener: (effect: BridgeEffect) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit(effect: BridgeEffect): void {
      for (const listener of listeners) listener(effect);
    },
    setReady(ready: boolean): void {
      this.ready = ready;
    },
    listenerCount(): number {
      return listeners.size;
    },
  };
}

function setup() {
  const { transport, calls } = createTransport();
  const fake = createFakeCollab();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(TransportProvider, { value: transport }, children),
    );
  const view = renderHook(() => useViews("tbl-1", { implementedTypes: ["grid"], collab: fake }), {
    wrapper,
  });
  return { ...view, fake, calls, queryClient };
}

function viewFetches(calls: Call[]): number {
  return calls.filter((call) => call.method === "GET" && call.path === "/tables/tbl-1/views")
    .length;
}

describe("视图配置实时同步", () => {
  it("远端 version 更高时整份替换本地配置", async () => {
    const { result, fake, queryClient } = setup();
    await waitFor(() => expect(result.current.views).toHaveLength(1));

    act(() =>
      fake.emit({
        kind: "view",
        viewId: "v-1",
        version: 4,
        actorId: "u-other",
        config: { row_height: "tall", fields: [{ field: "f-1", hidden: true }] },
      }),
    );

    expect(fake.listenerCount()).toBe(1);
    expect(queryClient.getQueryData(["views", "tbl-1"])).toMatchObject({
      items: [{ id: "v-1", version: 4 }],
    });

    await waitFor(() => expect(result.current.views[0]?.version).toBe(4));
    expect(result.current.views[0]?.config?.row_height).toBe("tall");
    expect(result.current.current?.config?.row_height).toBe("tall");
  });

  it("远端 version 不高于本地时忽略，不回退", async () => {
    const { result, fake } = setup();
    await waitFor(() => expect(result.current.views).toHaveLength(1));

    act(() =>
      fake.emit({
        kind: "view",
        viewId: "v-1",
        version: 2,
        config: { row_height: "tall" },
        actorId: "u-other",
      }),
    );

    expect(result.current.views[0]?.version).toBe(3);
    expect(result.current.views[0]?.config?.row_height).toBe("short");
  });

  it("自己写配置时的回显不算「他人已更新」", async () => {
    const { transport, patchStarted, release } = createPatchableTransport();
    const fake = createFakeCollab();
    const { result } = renderViewsWith(transport, fake);
    await waitFor(() => expect(result.current.views).toHaveLength(1));

    let writing: Promise<boolean> = Promise.resolve(true);
    act(() => {
      writing = result.current.updateViewConfig("v-1", { sort: [] });
    });
    await act(async () => {
      await patchStarted;
    });
    // 服务端把刚写进去的配置广播回来：actor 就是自己。
    act(() =>
      fake.emit({
        kind: "view",
        viewId: "v-1",
        version: 4,
        config: { row_height: "tall", fields: [] },
        actorId: "u-self",
      }),
    );
    expect(result.current.configConflict).toBeNull();

    await act(async () => {
      release();
      await writing;
    });
    expect(result.current.configConflict).toBeNull();
  });

  it("别人在同一时刻改同一视图仍然提示", async () => {
    const { transport, patchStarted, release } = createPatchableTransport();
    const fake = createFakeCollab();
    const { result } = renderViewsWith(transport, fake);
    await waitFor(() => expect(result.current.views).toHaveLength(1));

    let writing: Promise<boolean> = Promise.resolve(true);
    act(() => {
      writing = result.current.updateViewConfig("v-1", { sort: [] });
    });
    await act(async () => {
      await patchStarted;
    });
    act(() =>
      fake.emit({
        kind: "view",
        viewId: "v-1",
        version: 4,
        config: { row_height: "tall", fields: [] },
        actorId: "u-other",
      }),
    );
    expect(result.current.configConflict).toBe("他人已更新该视图，已采用最新配置");

    await act(async () => {
      release();
      await writing;
    });
  });

  it("view_deleted 移除视图、当前视图回落并提示", async () => {
    const { result, fake } = setup();
    await waitFor(() => expect(result.current.views).toHaveLength(1));
    expect(result.current.current?.id).toBe("v-1");

    act(() =>
      fake.emit({ kind: "view", viewId: "v-1", version: 3, config: null, actorId: "u-other" }),
    );

    expect(result.current.views).toHaveLength(0);
    expect(result.current.current).toBeNull();
    expect(result.current.configConflict).toBe("视图已被他人删除");
  });

  it("版本回退触发视图快照重取", async () => {
    const { result, fake, calls } = setup();
    await waitFor(() => expect(result.current.views).toHaveLength(1));
    const before = viewFetches(calls);

    act(() => fake.emit({ kind: "view-stale", viewId: "v-1", version: 2, localVersion: 4 }));

    await waitFor(() => expect(viewFetches(calls)).toBeGreaterThan(before));
  });

  it("重连后重取一次视图快照", async () => {
    const { result, fake, calls, rerender } = setup();
    await waitFor(() => expect(result.current.views).toHaveLength(1));
    const before = viewFetches(calls);

    act(() => fake.setReady(false));
    rerender();
    act(() => fake.setReady(true));
    rerender();

    await waitFor(() => expect(viewFetches(calls)).toBeGreaterThan(before));
  });
});
