import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { routes } from "@/app/router";

// 外壳只通过 hooks 取数据（约定第 1 条），因此这里替换 hooks、保留真实路由表：
// 断言的是「外壳 + 页面」拼装后的行为，而不是组件内部状态（票面「Testing Decisions」）。
const logout = vi.hoisted(() => vi.fn<() => Promise<void>>(async () => {}));

// 会话态由用例控制：登录守卫要能覆盖「未登录」这一支。
const session = vi.hoisted(() => ({
  authenticated: true,
  user: { id: "user-1", username: "zhangsan" },
}));

vi.mock("@/hooks/useApps", () => ({
  useApps: () => ({
    apps: [
      { id: "app-1", name: "市场部" },
      { id: "app-2", name: "研发部" },
    ],
    total: 2,
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

vi.mock("@/hooks/useTables", () => ({
  useTables: (appId: string) => ({
    tables: appId === "app-1" ? [{ id: "tbl-1", app_id: "app-1", name: "客户" }] : [],
    total: appId === "app-1" ? 1 : 0,
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

vi.mock("@/hooks/useSession", () => ({
  useSession: () => ({
    user: session.authenticated ? session.user : undefined,
    tenantId: "tenant-1",
    scopes: [],
    authenticated: session.authenticated,
    sessionEnded: false,
    loading: false,
    error: null,
    login: async () => true,
    logout,
  }),
}));

// 记录页的 hooks 同样换成替身：面包屑要穿过真实路由表取到最深一层的表参数。
vi.mock("@/hooks/useFields", () => ({
  useFields: () => ({ fields: [], loading: false, error: null, reload: () => {} }),
}));

vi.mock("@/hooks/useRecords", () => ({
  useRecords: () => ({
    records: [],
    total: 0,
    hasNext: false,
    position: { kind: "offset", offset: 0 },
    loading: false,
    error: null,
    reload: () => {},
    nextPage: () => {},
  }),
}));

vi.mock("@/hooks/useCellWrite", async () => {
  const { cellWriteMock } = await import("../helpers/collabMocks");
  return cellWriteMock();
});

// 记录的新建/删除写入（票 m2-frontend-04）同样换成替身：外壳用例不碰记录写路径。
vi.mock("@/hooks/useRecordMutations", () => ({
  useRecordMutations: () => ({
    createRecord: async () => ({ ok: true, recordId: "rec-new" }),
    deleteRecord: async () => ({ ok: true }),
    readOnlyReason: null,
    pending: false,
  }),
}));

vi.mock("@/hooks/useViews", () => ({
  useViews: () => ({
    views: [],
    gridViews: [],
    current: null,
    loading: false,
    error: null,
    reload: () => {},
    select: () => {},
    createView: async () => ({ ok: true }),
    duplicateView: async () => false,
    renameView: async () => false,
    deleteView: async () => false,
    mutating: false,
    mutationError: null,
  }),
}));

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

/** 模拟 matchMedia：jsdom 不实现它，窄屏档只能由替身驱动。 */
function stubNarrowScreen(narrow: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: narrow,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
}

function breadcrumbItems(): string[] {
  const nav = screen.getByRole("navigation", { name: "面包屑" });
  return within(nav)
    .getAllByRole("listitem")
    .map((item) => item.textContent ?? "");
}

function sidebar(): HTMLElement {
  return screen.getByRole("navigation", { name: "应用与数据表" });
}

/** 展开按钮的可见名称：与应用名区分开，读屏能听出「展开哪个应用的表」。 */
function expandButton(appName: string): HTMLElement {
  return within(sidebar()).getByRole("button", { name: "「" + appName + "」的表" });
}

afterEach(() => {
  vi.unstubAllGlobals();
  session.authenticated = true;
});

// 批量粘贴（票 m2-frontend-05）的 hook：这批用例不覆盖粘贴，给一个不写任何行的替身。
vi.mock("@/hooks/usePasteWrite", () => ({
  usePasteWrite: () => ({
    paste: async () => ({ updated: 0, created: 0, skipped: [], failures: [], error: null }),
    pending: false,
    readOnlyReason: null,
  }),
}));

describe("应用外壳", () => {
  it("未登录直接访问主界面会回到登录页", async () => {
    session.authenticated = false;
    const router = renderAt("/apps/app-1/tables");

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
    });
    expect(screen.getByRole("heading", { name: "登录" })).toBeInTheDocument();
  });

  it("顶栏是 banner，侧栏是 navigation，当前应用带 aria-current", () => {
    renderAt("/apps/app-1/tables");

    const banner = screen.getByRole("banner");
    expect(within(banner).getByText("维枢表格")).toBeInTheDocument();
    expect(within(banner).getByText("zhangsan")).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "应用与数据表" });
    expect(within(nav).getByRole("link", { name: "市场部" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "客户" })).not.toHaveAttribute("aria-current");
  });

  it("侧栏从应用进到当前应用的表，登出走会话 hook", async () => {
    renderAt("/apps/app-1/tables");

    // 登出不常驻顶栏，收在用户菜单里（票 ui-improve-02「用户区」）。
    expect(screen.queryByRole("button", { name: "登出" })).toBeNull();
    fireEvent.pointerDown(screen.getByRole("button", { name: "zhangsan" }), { button: 0 });
    fireEvent.click(await screen.findByRole("menuitem", { name: "登出" }));
    await waitFor(() => {
      expect(logout).toHaveBeenCalledTimes(1);
    });
  });

  it("窄屏把侧栏收进抽屉：打开后焦点进入，Esc 关闭并回到按钮", async () => {
    stubNarrowScreen(true);
    renderAt("/apps/app-1/tables");

    expect(screen.queryByRole("navigation", { name: "应用与数据表" })).toBeNull();
    const toggle = screen.getByRole("button", { name: "打开导航" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggle);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("navigation", { name: "应用与数据表" })).toBeVisible();
    expect(within(dialog).getByRole("link", { name: "市场部" })).toBeInTheDocument();
    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true);
    });

    fireEvent.keyDown(dialog, { key: "Escape" });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await waitFor(() => {
      expect(toggle).toHaveFocus();
    });
  });

  it("窄屏抽屉在导航后关闭，不再盖住刚进入的表格", async () => {
    stubNarrowScreen(true);
    renderAt("/apps/app-1/tables");

    fireEvent.click(screen.getByRole("button", { name: "打开导航" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("link", { name: "客户" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(screen.getByText("没有记录")).toBeInTheDocument();
  });

  it("未进入应用时展开它也能看到它的表，且一次只展开一个", () => {
    renderAt("/");

    expect(within(sidebar()).queryByRole("link", { name: "客户" })).toBeNull();
    fireEvent.click(expandButton("市场部"));

    const controls = expandButton("市场部").getAttribute("aria-controls");
    expect(controls).not.toBeNull();
    expect(document.getElementById(controls!)).not.toBeNull();
    expect(within(sidebar()).getByRole("link", { name: "客户" })).toBeInTheDocument();

    fireEvent.click(expandButton("研发部"));
    expect(expandButton("市场部")).toHaveAttribute("aria-expanded", "false");
    expect(expandButton("研发部")).toHaveAttribute("aria-expanded", "true");
    expect(within(sidebar()).queryByRole("link", { name: "客户" })).toBeNull();
  });

  it("进入表后当前表带 aria-current，祖先应用不抢 aria-current 但仍被标记", () => {
    renderAt("/apps/app-1/tables/tbl-1");

    const nav = sidebar();
    expect(within(nav).getByRole("link", { name: "客户" })).toHaveAttribute("aria-current", "page");

    const appLink = within(nav).getByRole("link", { name: "市场部" });
    expect(appLink).not.toHaveAttribute("aria-current");
    expect(appLink).toHaveAttribute("data-current-ancestor", "true");
    expect(within(nav).getByRole("link", { name: "研发部" })).not.toHaveAttribute(
      "data-current-ancestor",
    );
  });

  it("键盘：应用行 → 展开、← 收起，焦点留在原地", () => {
    renderAt("/");

    const appLink = within(sidebar()).getByRole("link", { name: "市场部" });
    expect(within(sidebar()).queryByRole("link", { name: "客户" })).toBeNull();

    appLink.focus();
    fireEvent.keyDown(appLink, { key: "ArrowRight" });
    expect(within(sidebar()).getByRole("link", { name: "客户" })).toBeInTheDocument();
    expect(appLink).toHaveFocus();

    const toggle = expandButton("市场部");
    toggle.focus();
    fireEvent.keyDown(toggle, { key: "ArrowLeft" });
    expect(within(sidebar()).queryByRole("link", { name: "客户" })).toBeNull();
    expect(toggle).toHaveFocus();
  });

  it("应用没有表时，展开后给一行「没有数据表」", () => {
    renderAt("/");

    fireEvent.click(expandButton("研发部"));

    expect(within(sidebar()).getByText("没有数据表")).toBeInTheDocument();
  });

  it("收起应用时表区退出无障碍树，但仍保留 aria-controls 的目标（动画期间不卸载）", () => {
    renderAt("/");

    fireEvent.click(expandButton("市场部"));
    const regionId = expandButton("市场部").getAttribute("aria-controls");
    expect(regionId).not.toBeNull();
    const region = document.getElementById(regionId!);
    expect(region).not.toBeNull();
    expect(region).toHaveAttribute("aria-hidden", "false");
    expect(within(region!).getByRole("link", { name: "客户" })).toBeInTheDocument();

    // 展开另一个应用：手风琴让上一个收起，表区从读屏与 Tab 序里退出，
    // 但 DOM 还在（高度过渡要动画），aria-controls 的目标始终有效。
    fireEvent.click(expandButton("研发部"));

    const collapsed = document.getElementById(regionId!);
    expect(collapsed).toHaveAttribute("aria-hidden", "true");
    expect(within(collapsed!).queryByRole("link", { name: "客户" })).toBeNull();
  });

  it("点应用名进入该应用时自动展开它", async () => {
    const router = renderAt("/");

    fireEvent.click(within(sidebar()).getByRole("link", { name: "研发部" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/apps/app-2/tables");
    });
    expect(expandButton("研发部")).toHaveAttribute("aria-expanded", "true");
    expect(within(sidebar()).getByText("没有数据表")).toBeInTheDocument();
  });

  it("窄屏抽屉复用同一棵展开树：展开应用不会把抽屉顶掉", async () => {
    stubNarrowScreen(true);
    renderAt("/");

    fireEvent.click(screen.getByRole("button", { name: "打开导航" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "「市场部」的表" }));

    const opened = screen.getByRole("dialog");
    expect(within(opened).getByRole("link", { name: "客户" })).toBeInTheDocument();
  });

  it("面包屑按路由声明给出「市场部 → 客户」", () => {
    renderAt("/apps/app-1/tables/tbl-1");

    expect(breadcrumbItems()).toEqual(["市场部", "客户"]);

    const trail = within(screen.getByRole("navigation", { name: "面包屑" })).getAllByRole(
      "listitem",
    );
    expect(within(trail[0]!).getByRole("link")).toHaveAttribute("href", "/apps/app-1/tables");
    expect(within(trail[1]!).getByRole("heading", { name: "客户" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("应用列表的页头只有一层「应用」", () => {
    renderAt("/");

    expect(breadcrumbItems()).toEqual(["应用"]);
  });
});
