import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { GroupedRecords } from "@/features/records/GroupedRecords";
import type { ViewBarProps } from "@/features/records/ViewBar";
import { type ApiTransport, TransportProvider } from "@/hooks/transport";
import type { ApiFetchOptions } from "@/lib/api";
import type { Field } from "@/lib/contract";

/**
 * 分组视图容器的接缝（票 m2-frontend-16）：同样的取数与分页规则下，
 * 组头来自 items 顺序、条数来自 groups 摘要；汇总下拉发 aggregate 并把桶值落到组头。
 * 分页只走 offset：分组页不该出现 cursor（后端对分组 + cursor 返回 422）。
 */
const FIELDS: Field[] = [
  { id: "name", name: "名称", type: "text", position: 0 },
  {
    id: "status",
    name: "状态",
    type: "single_select",
    position: 1,
    options: [
      { id: "todo", name: "待开始" },
      { id: "done", name: "已完成" },
    ],
  },
  { id: "amount", name: "金额", type: "number", position: 2, property: { precision: 2 } },
];

const CONFIG = {
  group: ["status"],
  fields: [{ field: "name" }, { field: "status" }, { field: "amount" }],
  row_height: "short" as const,
};

const VIEWS: ViewBarProps = {
  views: [{ id: "v-group", name: "分组" }],
  fields: FIELDS,
  currentId: "v-group",
  busy: false,
  error: null,
  onRetry: () => {},
  onSelect: () => {},
  onCreate: async () => null,
  onDuplicate: () => {},
  onRename: () => {},
  onDelete: () => {},
};

interface Call {
  path: string;
  method: string;
  body: string | null;
}

function page(offset: number) {
  const groups = [
    { field_id: "status", value: "todo", count: 3 },
    { field_id: "status", value: "done", count: 2 },
  ];
  if (offset === 0) {
    return {
      items: [
        { id: "r1", data: { name: "一", status: "todo", amount: "10" } },
        { id: "r2", data: { name: "二", status: "todo", amount: "20" } },
        { id: "r3", data: { name: "三", status: "done", amount: "5" } },
      ],
      total: 120,
      groups,
    };
  }
  return {
    items: [{ id: "r4", data: { name: "四", status: "todo", amount: "7" } }],
    total: 120,
    groups,
  };
}

function createTransport() {
  const calls: Call[] = [];
  const transport = (async (path: string, options: ApiFetchOptions = {}) => {
    const method = (options.method ?? "GET").toUpperCase();
    calls.push({ path, method, body: typeof options.body === "string" ? options.body : null });
    if (path.startsWith("/views/v-group/records")) {
      const params = new URLSearchParams(path.slice(path.indexOf("?") + 1));
      return page(Number(params.get("offset") ?? "0"));
    }
    if (path === "/tables/tbl-1/records:aggregate") {
      return {
        buckets: [
          { key: { status: "todo" }, metrics: { "sum:amount": 30 } },
          { key: { status: "done" }, metrics: { "sum:amount": 12.5 } },
        ],
        truncated: false,
      };
    }
    throw new Error("未预期的请求：" + method + " " + path);
  }) as ApiTransport;
  return { transport, calls };
}

function recordRows(): HTMLElement[] {
  return screen
    .getAllByRole("row")
    .filter((candidate) => within(candidate).queryAllByRole("cell").length > 0);
}

function renderContainer(transport: ApiTransport) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(TransportProvider, { value: transport }, children),
    );
  render(
    createElement(GroupedRecords, {
      tableId: "tbl-1",
      viewId: "v-group",
      config: CONFIG,
      queryShape: "shape-a",
      fields: FIELDS,
      fieldsLoading: false,
      fieldsError: null,
      views: VIEWS,
      query: null,
      queryRevision: "v-group:shape-a",
      narrow: false,
      onRetry: () => {},
    }),
    { wrapper },
  );
  return queryClient;
}

describe("分组视图取数", () => {
  it("首页按 offset=0 取数，组头与条数来自响应；下一页仍是 offset，不出现 cursor", async () => {
    const { transport, calls } = createTransport();
    renderContainer(transport);

    await screen.findByRole("rowheader", { name: "待开始，3 条 · 本页 2 条" });
    expect(calls[0]?.path).toBe("/views/v-group/records?limit=50&offset=0");
    expect(
      screen.getAllByRole("rowheader").map((header) => header.getAttribute("aria-label")),
    ).toEqual(["待开始，3 条 · 本页 2 条", "已完成，2 条 · 本页 1 条"]);
    expect(recordRows()).toHaveLength(3);

    // 第二页从组的中段开始：组头只出现一次且条数仍是全量。
    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    await waitFor(() => expect(recordRows()).toHaveLength(1));
    const last = calls.at(-1)?.path ?? "";
    expect(last).toBe("/views/v-group/records?limit=50&offset=50");
    expect(last).not.toContain("cursor=");
    expect(
      screen.getAllByRole("rowheader").map((header) => header.getAttribute("aria-label")),
    ).toEqual(["待开始，3 条 · 本页 1 条"]);
  });

  it("选数值字段后按视图分组发 aggregate，桶值映射到组头", async () => {
    const { transport, calls } = createTransport();
    renderContainer(transport);
    await screen.findByRole("rowheader", { name: "待开始，3 条 · 本页 2 条" });

    fireEvent.change(screen.getByRole("combobox", { name: "汇总字段" }), {
      target: { value: "amount" },
    });

    await screen.findByText("小计 30.00");
    const aggregate = calls.find((call) => call.path === "/tables/tbl-1/records:aggregate");
    expect(aggregate?.method).toBe("POST");
    expect(JSON.parse(aggregate?.body ?? "{}")).toEqual({
      group_by: ["status"],
      metrics: [{ fn: "sum", field: "amount" }],
    });
    expect(
      within(screen.getByRole("rowheader", { name: "已完成，2 条 · 本页 1 条" })).getByText(
        "小计 12.50",
      ),
    ).toBeInTheDocument();
  });

  it("分组视图只读：没有编辑入口与新建入口", async () => {
    const { transport } = createTransport();
    renderContainer(transport);
    await screen.findByRole("rowheader", { name: "待开始，3 条 · 本页 2 条" });

    expect(screen.getByText("分组视图只读，编辑请切回未分组视图")).toBeInTheDocument();
    expect(screen.queryByRole("grid")).toBeNull();
    expect(screen.queryByRole("button", { name: "新建记录" })).toBeNull();
    expect(screen.queryByRole("button", { name: /记录操作/ })).toBeNull();
  });
});
