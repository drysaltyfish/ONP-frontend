import { describe, expect, it } from "vitest";

import { buildBreadcrumb, type NamedItem } from "@/components/shell/breadcrumb";

const apps: NamedItem[] = [{ id: "app-1", name: "市场部" }];
const tables: NamedItem[] = [{ id: "tbl-1", name: "客户" }];

describe("buildBreadcrumb", () => {
  it("按声明的层级给出名称，祖先可点回上一层、当前页不给链接", () => {
    const items = buildBreadcrumb([{ kind: "app" }, { kind: "table" }], {
      apps,
      tables,
      appId: "app-1",
      tableId: "tbl-1",
    });

    expect(items.map((item) => [item.label, item.to])).toEqual([
      ["市场部", "/apps/app-1/tables"],
      ["客户", null],
    ]);
  });

  it("名称缺失时退化为 id", () => {
    const items = buildBreadcrumb([{ kind: "app" }, { kind: "table" }], {
      apps: [],
      tables: [],
      appId: "app-9",
      tableId: "tbl-9",
    });

    expect(items.map((item) => item.label)).toEqual(["app-9", "tbl-9"]);
  });

  it("连 id 都没有时省略该层，不留空占位", () => {
    const items = buildBreadcrumb([{ kind: "app" }, { kind: "table" }], {
      apps,
      tables,
      appId: "app-1",
      tableId: null,
    });

    expect(items.map((item) => item.label)).toEqual(["市场部"]);
    expect(items[0]?.to).toBeNull();
  });

  it("静态标题那一层是当前页", () => {
    const items = buildBreadcrumb([{ kind: "text", title: "应用" }], {
      apps,
      tables,
      appId: null,
      tableId: null,
    });

    expect(items).toHaveLength(1);
    expect(items[0]?.label).toBe("应用");
    expect(items[0]?.to).toBeNull();
  });

  it("没有声明时不给面包屑", () => {
    expect(buildBreadcrumb([], { apps, tables, appId: "app-1", tableId: null })).toEqual([]);
  });
});
