// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// 视觉 token 的唯一来源是 styles/tokens.css。这条用例固定的是「契约名必须存在」，
// 不校验取值——取值属于设计评审，不是测试能替代的东西。
// 组件库的生成物只认 background/card/popover/secondary/muted/input 这套名字，
// 缺任何一个都会让生成组件「有类无值」，所以由门禁而不是评审来兜。
// 固定用 node 环境：这层没有 DOM，jsdom 下 import.meta.url 不是 file 协议。
const CSS = readFileSync(new URL("../../src/styles/tokens.css", import.meta.url), "utf8");

const CONTRACT_VARS = [
  "--background",
  "--card",
  "--card-foreground",
  "--popover",
  "--popover-foreground",
  "--secondary",
  "--secondary-foreground",
  "--muted",
  "--input",
];

const RADIUS_STEPS = ["-sm", "-md", "-lg", "-xl", "-2xl", "-3xl", "-4xl"];

function countOf(name: string): number {
  return CSS.match(new RegExp("(?:^|[\\s{;])" + name + ":", "gm"))?.length ?? 0;
}

describe("tokens.css 的契约名", () => {
  it("亮/暗两套都定义了组件库需要的语义名", () => {
    for (const name of CONTRACT_VARS) {
      expect(countOf(name)).toBeGreaterThanOrEqual(2);
    }
  });

  it("圆角按上游刻度展开，且 md 仍是 0.5rem", () => {
    for (const step of RADIUS_STEPS) {
      expect(CSS).toContain("--radius" + step + ":");
    }
    expect(CSS).toMatch(/--radius:\s*0\.625rem/);
    expect(CSS).toMatch(/--radius-md:\s*calc\(var\(--radius\) \* 0\.8\)/);
    // 弹层圆角按规格收到 12px：xl 从上游的 ×1.4 压到 ×1.2（票 ui-improve 评审收口）。
    expect(CSS).toMatch(/--radius-xl:\s*calc\(var\(--radius\) \* 1\.2\)/);
  });

  it("字体栈有中文回退，并被映射成 font-sans", () => {
    expect(CSS).toContain("Noto Sans SC");
    expect(CSS).toMatch(/--font-sans:\s*var\(--app-font-sans\)/);
  });

  it("行悬停是独立语义，不直接复用 accent（否则只读格看不出变化）", () => {
    expect(CSS).toMatch(/--row-hover:\s*color-mix\(in oklab, var\(--accent\)/);
    expect(CSS).toMatch(/--color-row-hover:\s*var\(--row-hover\)/);
    expect(CSS).not.toMatch(/--row-hover:\s*var\(--accent\)/);
  });

  it("按钮的 hover / pressed 是独立两档，且都从 surface 与前景派生", () => {
    expect(CSS).toMatch(/--surface-hover:\s*color-mix\(in oklab, var\(--surface\)/);
    expect(CSS).toMatch(/--surface-pressed:\s*color-mix\(in oklab, var\(--surface\)/);
    expect(CSS).toMatch(/--color-surface-hover:\s*var\(--surface-hover\)/);
    expect(CSS).toMatch(/--color-surface-pressed:\s*var\(--surface-pressed\)/);
  });

  it("语义名指向既有 L2，不另立取值", () => {
    expect(CSS).toMatch(/--background:\s*var\(--surface\)/);
    expect(CSS).toMatch(/--card:\s*var\(--panel\)/);
    expect(CSS).toMatch(/--secondary:\s*var\(--surface-muted\)/);
    expect(CSS).toMatch(/--input:\s*var\(--border\)/);
  });
});
