import { describe, expect, it } from "vitest";

import { DEFAULT_DENSITY } from "@/grid/density";
import {
  columnConfigEntries,
  densityForRowHeight,
  layoutViewFields,
} from "@/grid/adapters/view-model";
import type { CellViewField } from "@/grid/types";

// 视图配置 → 列布局与密度：服务端 config 是唯一权威（spec「视图是配置的唯一权威」），
// 这里只验证读配置后的列序、显隐、宽度与行高档位，不碰记录值。
function field(id: string, extra: Partial<CellViewField> = {}): CellViewField {
  return { id, name: id, type: "text", options: [], ...extra };
}

describe("视图配置映射到列", () => {
  it("config.fields 决定显隐与宽度：hidden 的字段不出列，width 覆盖默认", () => {
    const fields = [field("name"), field("budget")];

    const laidOut = layoutViewFields(fields, {
      fields: [
        { field: "name", width: 321 },
        { field: "budget", hidden: true },
      ],
    });

    expect(laidOut.map((column) => column.id)).toEqual(["name"]);
    expect(laidOut[0]?.width).toBe(321);
  });

  it("未列出的字段默认可见，排在已列出的字段之后", () => {
    const fields = [field("a"), field("b"), field("c")];

    const laidOut = layoutViewFields(fields, {
      fields: [{ field: "c" }, { field: "a", hidden: true }],
    });

    expect(laidOut.map((column) => column.id)).toEqual(["c", "b"]);
  });

  it("没有配置小节时全部字段按表序可见，不发明宽度", () => {
    const fields = [field("a"), field("b")];

    expect(layoutViewFields(fields, undefined).map((column) => column.id)).toEqual(["a", "b"]);
    expect(layoutViewFields(fields, {}).map((column) => column.id)).toEqual(["a", "b"]);
    expect(layoutViewFields(fields, {}).every((column) => column.width === undefined)).toBe(true);
  });

  it("视图引用了已删除的字段时忽略该条目，不产生空列", () => {
    const fields = [field("a"), field("b")];

    const laidOut = layoutViewFields(fields, {
      fields: [
        { field: "gone", width: 300 },
        { field: "b", width: 240 },
      ],
    });

    expect(laidOut.map((column) => column.id)).toEqual(["b", "a"]);
    expect(laidOut.find((column) => column.id === "b")?.width).toBe(240);
  });

  it("列布局与列模型出自同一份 config.fields 语义：顺序、显隐、宽度都一致", () => {
    const fields = [field("a"), field("b"), field("c")];
    const config = {
      fields: [
        { field: "c", width: 240 },
        { field: "gone" },
        { field: "a", hidden: true },
        { field: "c", width: 500 },
      ],
    };

    expect(columnConfigEntries(fields, config)).toEqual([
      { field: "c", hidden: false, width: 240 },
      { field: "a", hidden: true },
      { field: "b", hidden: false },
    ]);
    const laidOut = layoutViewFields(fields, config);
    expect(laidOut.map((column) => column.id)).toEqual(["c", "b"]);
    expect(laidOut[0]?.width).toBe(240);
  });
});

describe("行高映射到密度", () => {
  it("short 是紧凑档，medium 与 tall 落在舒适档，缺省按紧凑", () => {
    expect(densityForRowHeight("short")).toBe("compact");
    expect(densityForRowHeight("medium")).toBe("comfortable");
    expect(densityForRowHeight("tall")).toBe("comfortable");
    expect(densityForRowHeight(undefined)).toBe(DEFAULT_DENSITY);
  });
});
