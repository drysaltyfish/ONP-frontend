#!/usr/bin/env node
/**
 * 分层守门：共享展示层（components/**）与网格模块（grid/**）不得 import features/**。
 * 规则来源：docs/adr/0003 的目录边界；网格下沉见 docs/adr/0006。
 * 违规即非零退出，由 pnpm lint 与 CI 拦截。
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../apps/web/src", import.meta.url));
const FEATURES = join(SRC, "features") + sep;
const GUARDED_DIRS = ["components", "grid"];
const IMPORT_PATTERN = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']([^"']+)["']/g;

function stripComments(line, state) {
  let out = "";
  let rest = line;
  for (;;) {
    if (state.inBlock) {
      const end = rest.indexOf("*/");
      if (end === -1) return out;
      rest = rest.slice(end + 2);
      state.inBlock = false;
      continue;
    }
    const block = rest.indexOf("/*");
    const slashes = rest.indexOf("//");
    if (slashes !== -1 && (block === -1 || slashes < block)) {
      return out + rest.slice(0, slashes);
    }
    if (block === -1) return out + rest;
    out += rest.slice(0, block);
    rest = rest.slice(block + 2);
    state.inBlock = true;
  }
}

function walk(dir, from) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const rel = from === "" ? entry : from + "/" + entry;
    if (statSync(path).isDirectory()) found.push(...walk(path, rel));
    else if (/\.(ts|tsx)$/.test(entry) && !/\.(test|spec)\.tsx?$/.test(entry)) {
      found.push({ path, rel });
    }
  }
  return found;
}

function targetsFeatures(specifier, fromPath) {
  let target = null;
  if (specifier.startsWith("@/")) target = join(SRC, specifier.slice(2));
  else if (specifier.startsWith(".")) target = resolve(dirname(fromPath), specifier);
  if (target === null) return false;
  return (target + sep).startsWith(FEATURES);
}

const violations = [];
for (const dir of GUARDED_DIRS) {
  const root = join(SRC, dir);
  let exists = true;
  try {
    statSync(root);
  } catch {
    exists = false;
  }
  if (!exists) continue;
  for (const item of walk(root, dir)) {
    const lines = readFileSync(item.path, "utf8").split("\n");
    const state = { inBlock: false };
    lines.forEach((raw, index) => {
      const line = stripComments(raw, state);
      IMPORT_PATTERN.lastIndex = 0;
      for (const match of line.matchAll(IMPORT_PATTERN)) {
        const specifier = match[1];
        if (specifier && targetsFeatures(specifier, item.path)) {
          violations.push(
            item.rel + ":" + (index + 1) + " [layer-import] 不得 import features/：" + specifier,
          );
        }
      }
    });
  }
}

if (violations.length > 0) {
  console.error("分层守门失败：");
  for (const v of violations) console.error("  " + v);
  process.exit(1);
}
console.log("分层守门通过");
