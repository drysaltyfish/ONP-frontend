#!/usr/bin/env node
/**
 * 数据访问守门：数据源只允许出现在 src/hooks/** 与传输层 src/lib/api.ts。
 * 约定见 docs/agents/frontend-conventions.md 第 1 条与 docs/adr/0001。
 * 违规即非零退出，由 pnpm lint 与 CI 拦截。
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../apps/web/src", import.meta.url));
const SKIP_DIRS = new Set(["ui", "hooks"]);
const SKIP_FILES = new Set(["lib/api.ts", "lib/session.ts"]);

const RULES = [
  {
    id: "api-import",
    pattern: /from\s+["']@\/lib\/api["']/g,
    message: "数据源只能出现在 hooks/：组件消费 hook 的状态与方法，不直接调用传输层",
  },
  {
    id: "raw-fetch",
    pattern: /\bfetch\s*\(|\bnew\s+(?:WebSocket|EventSource)\s*\(/g,
    message: "不要自己发请求或建连接：封装成 hook",
  },
  {
    id: "browser-storage",
    pattern: /\b(?:localStorage|sessionStorage|indexedDB)\b|\bdocument\.cookie\b/g,
    message: "浏览器存储属于会话与 hook 的职责，组件不要直接读写",
  },
  {
    id: "raw-clipboard",
    pattern: /\bnavigator\.clipboard\b/g,
    only: (rel) => rel.endsWith(".tsx"),
    message: "浏览器能力统一放 lib：组件不要自己调 navigator.clipboard",
  },
];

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
      out += rest.slice(0, slashes);
      return out;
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
    if (statSync(path).isDirectory()) {
      if (!SKIP_DIRS.has(entry)) found.push(...walk(path, rel));
    } else if (
      /\.(ts|tsx)$/.test(entry) &&
      !SKIP_FILES.has(rel) &&
      !/\.(test|spec)\.tsx?$/.test(entry)
    ) {
      found.push({ path, rel });
    }
  }
  return found;
}

const violations = [];
for (const item of walk(SRC, "")) {
  const lines = readFileSync(item.path, "utf8").split("\n");
  const state = { inBlock: false };
  lines.forEach((raw, index) => {
    const line = stripComments(raw, state);
    for (const rule of RULES) {
      if (rule.only && !rule.only(item.rel)) continue;
      rule.pattern.lastIndex = 0;
      if (rule.pattern.test(line)) {
        violations.push(item.rel + ":" + (index + 1) + " [" + rule.id + "] " + rule.message);
      }
    }
  });
}

if (violations.length > 0) {
  console.error("数据访问守门失败：");
  for (const v of violations) console.error("  " + v);
  process.exit(1);
}
console.log("数据访问守门通过");
