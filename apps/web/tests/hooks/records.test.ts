import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { useApps } from "@/hooks/useApps";
import { useRecords } from "@/hooks/useRecords";
import { useSession } from "@/hooks/useSession";
import { useTables } from "@/hooks/useTables";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import type { ApiFetchOptions } from "@/lib/api";
import { clearSession } from "@/lib/session";

interface Call {
  path: string;
  method: string;
  body: string | null;
}

/** 传输替身：只回答这条切片用到的端点，未预期请求立即失败。 */
function createTransport() {
  const calls: Call[] = [];
  const transport = (async (path: string, options: ApiFetchOptions = {}) => {
    calls.push({
      path,
      method: (options.method ?? "GET").toUpperCase(),
      body: typeof options.body === "string" ? options.body : null,
    });
    if (path === "/auth/login") {
      return { access_token: "access-1", refresh_token: "refresh-1", expires_in: 900 };
    }
    if (path === "/auth/me") {
      return {
        user: { id: "u1", username: "alice" },
        tenant_id: "t1",
        groups: [],
        apps: [],
        scopes: ["member"],
      };
    }
    if (path === "/apps") {
      return { items: [{ id: "app-1", name: "应用一" }], total: 1 };
    }
    if (path === "/apps/app-1/tables") {
      return { items: [{ id: "tbl-1", app_id: "app-1", name: "表一" }], total: 1 };
    }
    if (path.startsWith("/tables/tbl-1/records")) {
      return {
        items: [{ id: "rec-1", table_id: "tbl-1", version: 3, data: { title: "第一条" } }],
        total: 2,
        next_cursor: "cursor-2",
      };
    }
    throw new Error("未预期的请求：" + path);
  }) as ApiTransport;
  return { transport, calls };
}

function parseQuery(path: string): URLSearchParams {
  return new URL(path, "http://localhost").searchParams;
}

describe("登录到记录分页的纵向切片", () => {
  afterEach(() => {
    clearSession();
    sessionStorage.clear();
  });

  it("登录后能取到应用、表与第一页记录，并用游标翻下一页", async () => {
    const { transport, calls } = createTransport();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(TransportProvider, { value: transport }, children),
      );

    const session = renderHook(() => useSession(), { wrapper });
    let loggedIn = false;
    await act(async () => {
      loggedIn = await session.result.current.login("alice", "secret");
    });
    expect(loggedIn).toBe(true);
    await waitFor(() => {
      expect(session.result.current.authenticated).toBe(true);
    });
    expect(calls[0]).toMatchObject({ path: "/auth/login", method: "POST" });
    expect(JSON.parse(calls[0]?.body ?? "{}")).toEqual({ username: "alice", password: "secret" });

    const slice = renderHook(
      () => ({ apps: useApps(), tables: useTables("app-1"), records: useRecords("tbl-1") }),
      { wrapper },
    );
    await waitFor(() => {
      expect(slice.result.current.apps.apps).toHaveLength(1);
      expect(slice.result.current.tables.tables).toHaveLength(1);
      expect(slice.result.current.records.records).toHaveLength(1);
    });

    expect(slice.result.current.apps.apps[0]?.name).toBe("应用一");
    expect(slice.result.current.tables.tables[0]?.name).toBe("表一");
    expect(slice.result.current.records.records[0]?.data?.title).toBe("第一条");
    expect(slice.result.current.records.nextCursor).toBe("cursor-2");
    expect(slice.result.current.records.hasNext).toBe(true);

    const firstPage = calls.find((call) => call.path.startsWith("/tables/tbl-1/records"));
    expect(firstPage).toBeDefined();
    const firstQuery = parseQuery(firstPage?.path ?? "");
    expect(firstQuery.get("limit")).toBe("50");
    expect(firstQuery.get("offset")).toBe("0");
    expect(firstQuery.has("cursor")).toBe(false);

    await act(async () => {
      slice.result.current.records.nextPage();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(slice.result.current.records.records).toHaveLength(1);
    });
    const pageCalls = calls.filter((call) => call.path.startsWith("/tables/tbl-1/records"));
    expect(pageCalls.length).toBeGreaterThanOrEqual(2);
    const secondQuery = parseQuery(pageCalls[pageCalls.length - 1]?.path ?? "");
    expect(secondQuery.get("cursor")).toBe("cursor-2");
    expect(secondQuery.has("offset")).toBe(false);

    session.unmount();
    slice.unmount();
    queryClient.clear();
  });
});
