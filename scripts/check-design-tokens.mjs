#!/usr/bin/env node
/**
 * 视觉 token 守门：界面代码不写裸色值、调色板类、任意值、裸层级与时长。
 * 唯一样式来源是 src/styles/tokens.css；确需例外时在那一行或上面三行写 design-token-exception: <理由>。
 * 约定见 docs/agents/frontend-conventions.md 第 2 条与 docs/adr/0006。
 * 用法：node scripts/check-design-tokens.mjs [--root <dir>]，`--root` 只给自测夹具用。
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { isMain, parseRoot, stripComments, walkFiles } from "./tooling.mjs";

const SKIP_DIRS = new Set(["ui"]);
const SKIP_FILES = new Set(["styles/tokens.css"]);

const PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const paletteClass = new RegExp(
  "\\b(?:bg|text|border|ring|fill|stroke|from|via|to|divide|shadow|accent|caret|decoration)-(?:" +
    PALETTE +
    ")\\-\\d{2,3}\\b",
  "g",
);

const RULES = [
  { id: "raw-color", pattern: /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|color-mix)\s*\(/g },
  { id: "palette-class", pattern: paletteClass },
  { id: "arbitrary-value", pattern: /\[(?:#|\d+(?:px|rem|em|vh|vw|%))/g },
  { id: "raw-z-index", pattern: /\bz-\d+\b/g },
  { id: "raw-duration", pattern: /\bduration-\d+\b/g },
  { id: "linear-easing", pattern: /\bease-linear\b/g },
  { id: "bare-radius", pattern: /\brounded(?![\w-])/g },
];

const HINTS = {
  "raw-color": "裸色值请改用语义 token（tokens.css）",
  "palette-class": "不要用 Tailwind 调色板类，改用语义 token 类",
  "arbitrary-value": "不要写任意值，改用 token 刻度",
  "raw-z-index": "层级用 token（如 z-panel）",
  "raw-duration": "时长用 token（如 duration-fast）",
  "linear-easing": "缓动用 ease-standard",
  "bare-radius": "圆角用 token 刻度（rounded-sm/md/lg）",
};

function styleFile(entry, rel) {
  if (!/\.(ts|tsx|css)$/.test(entry)) return false;
  if (SKIP_FILES.has(rel)) return false;
  return !/\.(test|spec)\.tsx?$/.test(entry);
}

export function checkDesignTokens(root) {
  const src = join(root, "apps", "web", "src");
  const violations = [];

  for (const item of walkFiles(src, { skipDirs: SKIP_DIRS, match: styleFile })) {
    const raw = readFileSync(item.path, "utf8");
    const lines = raw.split("\n");
    const stripped = stripComments(raw).split("\n");
    stripped.forEach((line, index) => {
      const context = lines.slice(Math.max(0, index - 3), index + 1).join("\n");
      if (context.includes("design-token-exception:")) return;
      for (const rule of RULES) {
        rule.pattern.lastIndex = 0;
        if (rule.pattern.test(line)) {
          violations.push(item.rel + ":" + (index + 1) + " [" + rule.id + "] " + HINTS[rule.id]);
        }
      }
    });
  }

  return { violations };
}

if (isMain(import.meta.url)) {
  const { violations } = checkDesignTokens(parseRoot(process.argv.slice(2)));

  if (violations.length > 0) {
    console.error("视觉 token 守门失败：");
    for (const violation of violations) console.error("  " + violation);
    process.exit(1);
  }
  console.log("视觉 token 守门通过");
}
