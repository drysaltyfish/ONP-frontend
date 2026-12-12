// @vitest-environment node
// 粘列判定的纯函数接缝：不加载 jsdom，只钉住「第几列是主字段」这条规则。
import { describe, expect, it } from "vitest";

import { FROZEN_COLUMN_INDEX, isFrozenColumn } from "@/grid/columns";

describe("粘列判定", () => {
  it("主字段是第 0 列", () => {
    expect(FROZEN_COLUMN_INDEX).toBe(0);
    expect(isFrozenColumn(0)).toBe(true);
  });

  it("其余列不粘", () => {
    expect(isFrozenColumn(1)).toBe(false);
    expect(isFrozenColumn(3)).toBe(false);
  });
});
