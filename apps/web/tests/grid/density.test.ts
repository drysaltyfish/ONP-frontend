// @vitest-environment node
// 密度刻度的唯一来源是 styles/tokens.css；虚拟器只认数字，读数在 grid/density.ts。
// 这条用例钉住两边同值，避免「改 token 忘改读数」这种只有真机上才看得见的错位。
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { DEFAULT_DENSITY, rowHeight } from "@/grid/density";

const CSS = readFileSync(new URL("../../src/styles/tokens.css", import.meta.url), "utf8");

function pxOf(name: string): number {
  const match = CSS.match(new RegExp("--" + name + ":\\s*(\\d+)px"));
  return Number(match?.[1]);
}

describe("密度刻度", () => {
  it("两档行高在 tokens.css 与虚拟器读数里同值", () => {
    expect(pxOf("row-height-compact")).toBe(rowHeight("compact"));
    expect(pxOf("row-height-comfortable")).toBe(rowHeight("comfortable"));
  });

  it("紧凑是默认档，且两档确实不同高", () => {
    expect(DEFAULT_DENSITY).toBe("compact");
    expect(rowHeight("compact")).toBeLessThan(rowHeight("comfortable"));
  });

  it("字号也按两档进了 token", () => {
    expect(CSS).toContain("--cell-font-size-compact:");
    expect(CSS).toContain("--cell-font-size-comfortable:");
  });
});
