#!/usr/bin/env node
/**
 * 数据访问守门：数据源只允许出现在 src/hooks/**，传输层只有 src/lib/api.ts 一个请求入口
 * （约定第 1 条与 docs/adr/0001）。
 *
 * 检查对象是「传输层之外还有没有请求」：lib/api.ts 只豁免 raw-fetch 这一条规则，仍受其余规则约束；
 * 豁免必须有对象——传输层里没有请求时报红，否则这条规则会变成空检查。
 * 浏览器存储只允许 lib/api.ts 与 lib/session.ts（docs/adr/0004）。
 * 违规即非零退出，由 pnpm lint 与 CI 拦截。
 * 用法：node scripts/check-data-access.mjs [--root <dir>]，`--root` 只给自测夹具用。
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = fileURLToPath(new URL("..", import.meta.url));
/** 生成物与数据源入口不参与检查：components/ui/** 不得手改，hooks/** 就是数据源。 */
const SKIP_DIRS = new Set(["ui", "hooks"]);
const REQUEST = /\bfetch\s*\(|\bnew\s+(?:WebSocket|EventSource)\s*\(/g;

function stripLine(line, state) {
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

/** 去注释但保留换行：报错行号仍按原文件算。 */
function stripComments(text) {
  const state = { inBlock: false };
  return text
    .split("\n")
    .map((line) => stripLine(line, state))
    .join("\n");
}

function walk(dir, from, found) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const rel = from === "" ? entry : from + "/" + entry;
    if (statSync(path).isDirectory()) {
      if (!SKIP_DIRS.has(entry)) walk(path, rel, found);
    } else if (/\.(ts|tsx)$/.test(entry) && !/\.(test|spec)\.tsx?$/.test(entry)) {
      found.push({ path, rel });
    }
  }
  return found;
}

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

function isLibApi(specifier, fromPath, src) {
  if (specifier === "@/lib/api" || specifier === "@/lib/api.ts") return true;
  if (!specifier.startsWith(".")) return false;
  const target = resolve(dirname(fromPath), specifier).replace(/\.(ts|tsx)$/, "");
  return target === join(src, "lib", "api");
}

function isCollab(specifier) {
  if (specifier === "yjs" || specifier.startsWith("yjs/")) return true;
  if (specifier.startsWith("@onp/collab-client")) return true;
  return /(^|\/)collab-client(\/|$)/.test(specifier);
}

export function checkDataAccess(root) {
  const src = join(root, "apps", "web", "src");
  const problems = [];

  let files = [];
  try {
    files = walk(src, "", []);
  } catch {
    problems.push("源目录不可读：" + src);
    return { problems, facts: { scanned: 0, transportRequests: 0, exemptions: [] } };
  }
  if (files.length === 0) problems.push("没有扫描到任何源文件：" + src);

  let transportRequests = 0;
  let transportSeen = false;
  const exemptions = [];

  for (const item of files) {
    const raw = readFileSync(item.path, "utf8");
    const text = stripComments(raw);
    const lines = text.split("\n");

    if (item.rel === "lib/api.ts") {
      transportSeen = true;
      const matches = text.match(REQUEST);
      transportRequests = matches === null ? 0 : matches.length;
      exemptions.push("lib/api.ts 豁免请求检查");
    }
    if (item.rel === "lib/session.ts") exemptions.push("lib/session.ts 豁免浏览器存储");

    lines.forEach((line, index) => {
      const position = item.rel + ":" + (index + 1);

      if (item.rel !== "lib/api.ts" && REQUEST.test(line)) {
        problems.push(
          position + " [raw-fetch] 不要自己发请求或建连接：封装成 hook（传输层 lib/api.ts 除外）",
        );
      }
      REQUEST.lastIndex = 0;

      const storage = /\b(?:localStorage|sessionStorage|indexedDB)\b|\bdocument\.cookie\b/g;
      if (!["lib/api.ts", "lib/session.ts"].includes(item.rel) && storage.test(line)) {
        problems.push(
          position +
            " [browser-storage] 浏览器存储只能出现在 lib/api.ts 与 lib/session.ts：组件不要直接读写",
        );
      }

      if (item.rel.endsWith(".tsx") && /\bnavigator\.clipboard\b/.test(line)) {
        problems.push(
          position + " [raw-clipboard] 浏览器能力统一放 lib：组件不要自己调 navigator.clipboard",
        );
      }
    });

    // 导入语句可能跨行，这里按整份文件解析，再用偏移量还原行号。
    for (const match of text.matchAll(
      /(?:import|export)\s+(?:type\s+)?([^;]*?)\s*from\s*["']([^"']+)["']/g,
    )) {
      const clause = match[1];
      const specifier = match[2];
      const position = item.rel + ":" + lineOf(text, match.index ?? 0);

      if (isLibApi(specifier, item.path, src)) {
        const trimmed = clause.trim();
        const names =
          trimmed.startsWith("{") && trimmed.endsWith("}")
            ? trimmed
                .slice(1, -1)
                .split(",")
                .map((name) => name.trim().replace(/^type\s+/, ""))
                .filter((name) => name !== "")
            : null;
        if (names === null || names.some((name) => name !== "ApiError")) {
          problems.push(
            position +
              " [api-import] 组件从 lib/api 只允许导入 ApiError：数据源只能由 hook 消费（约定第 1 条）",
          );
        }
      }

      if (isCollab(specifier)) {
        problems.push(
          position +
            " [collab-import] 组件不得直接导入 yjs 或协同客户端：协同与 Y.Doc 只由 hook 持有（约定第 1 条、第 13 条第 3 款）",
        );
      }
    }
  }

  if (!transportSeen) {
    problems.push("传输层 apps/web/src/lib/api.ts 不存在：数据访问门禁没有可核对的对象");
  } else if (transportRequests === 0) {
    problems.push("传输层 lib/api.ts 里没有请求：raw-fetch 的豁免对象不存在，门禁会变成空检查");
  }

  return { problems, facts: { scanned: files.length, transportRequests, exemptions } };
}

function parseRoot(argv) {
  const index = argv.indexOf("--root");
  if (index === -1) return DEFAULT_ROOT;
  const value = argv[index + 1];
  if (!value) {
    console.error("--root 需要一个目录参数");
    process.exit(2);
  }
  return resolve(value);
}

const { problems, facts } = checkDataAccess(parseRoot(process.argv.slice(2)));

if (problems.length > 0) {
  console.error("数据访问守门失败：");
  for (const problem of problems) console.error("  " + problem);
  process.exit(1);
}

console.log(
  "数据访问守门通过：扫描 " +
    facts.scanned +
    " 个文件；传输层 lib/api.ts 豁免请求检查（" +
    facts.transportRequests +
    " 处请求），lib/session.ts 豁免浏览器存储。",
);
