#!/usr/bin/env node
/**
 * 文档门禁：核对文档里的数字与清单是否仍与仓库一致，不只是检查形式。
 * 四件事：文档点名的 pnpm 脚本存在、相对链接可解析、决策记录编号连续且文档写的范围与目录一致、
 * `@` 别名在三处配置（tsconfig 的 paths、vite 与 vitest 的 resolve.alias）里指向同一目录。
 *
 * 数字与清单一律由脚本从仓库计算，不代写文档——自动改写会让每次提交都带无关 diff。
 * 用法：node scripts/check-docs.mjs [--root <dir>]，`--root` 只给自测夹具用。
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKIP = new Set(["node_modules", ".git", ".scratch", ".agents", "dist", "coverage"]);
const PNPM_NOT_SCRIPTS = new Set([
  "install",
  "workspace",
  "approve",
  "exec",
  "dlx",
  "add",
  "remove",
  "update",
]);

/** 三处必须互相一致的别名配置；路径相对仓库根。 */
const ALIAS_CONFIGS = [
  { rel: "apps/web/tsconfig.json", kind: "tsconfig" },
  { rel: "apps/web/vite.config.ts", kind: "vite" },
  { rel: "apps/web/vitest.config.ts", kind: "vite" },
];

function walk(dir, from, found) {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue;
    const path = join(dir, entry);
    const rel = from === "" ? entry : from + "/" + entry;
    if (statSync(path).isDirectory()) walk(path, rel, found);
    else if (entry.endsWith(".md")) found.push({ path, rel });
  }
  return found;
}

function readText(path) {
  return readFileSync(path, "utf8");
}

/** 决策记录目录：文件名的四位数前缀就是编号。 */
function adrNumbers(root, problems) {
  let entries;
  try {
    entries = readdirSync(join(root, "docs", "adr"));
  } catch {
    return [];
  }
  const numbers = [];
  for (const entry of entries) {
    if (!entry.endsWith(".md")) continue;
    const match = /^(\d{4})-/.exec(entry);
    if (match) numbers.push(match[1]);
  }
  numbers.sort();
  const seen = new Set();
  for (const number of numbers) {
    if (seen.has(number)) problems.push("docs/adr 编号重复：" + number);
    seen.add(number);
  }
  if (numbers.length === 0) return [];
  const max = Number(numbers[numbers.length - 1]);
  for (let index = 1; index <= max; index += 1) {
    const number = String(index).padStart(4, "0");
    if (!seen.has(number)) problems.push("docs/adr 编号不连续：缺 " + number);
  }
  return [...seen].sort();
}

/** 从配置里取出 `@` 别名指向的绝对目录；取不到返回 null。 */
function aliasTarget(root, config) {
  const path = join(root, config.rel);
  let text;
  try {
    text = readText(path);
  } catch {
    return null;
  }
  if (config.kind === "tsconfig") {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return null;
    }
    const paths = parsed?.compilerOptions?.paths ?? {};
    const entry = paths["@/*"];
    if (!Array.isArray(entry) || entry.length === 0) return null;
    const value = entry[0];
    if (typeof value !== "string") return null;
    return resolve(dirname(path), value.replace(/\*+$/, ""));
  }
  const patterns = [
    /["']@["']\s*:\s*fileURLToPath\(\s*new\s+URL\(\s*["']([^"']+)["']/,
    /["']@["']\s*:\s*resolve\(\s*__dirname\s*,\s*["']([^"']+)["']/,
    /["']@["']\s*:\s*["']([^"']+)["']/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) return resolve(dirname(path), match[1].replace(/\*+$/, ""));
  }
  return null;
}

export function checkDocs(root) {
  const problems = [];
  const facts = { documents: 0, scripts: 0, links: 0, adrs: [], alias: null, aliasConfigs: 0 };

  let pkg;
  try {
    pkg = JSON.parse(readText(join(root, "package.json")));
  } catch {
    problems.push("根 package.json 不可读，无法核对文档点名的命令");
    pkg = {};
  }
  const scripts = Object.keys(pkg.scripts ?? {});
  const mentioned = new Set();

  const documents = walk(root, "", []);
  facts.documents = documents.length;

  const adrs = adrNumbers(root, problems);
  facts.adrs = adrs;
  const adrSet = new Set(adrs);
  const adrRange = adrs.length === 0 ? null : [adrs[0], adrs[adrs.length - 1]];

  for (const file of documents) {
    const text = readText(file.path);
    const lines = text.split("\n");

    lines.forEach((line, index) => {
      const position = file.rel + ":" + (index + 1);

      for (const match of line.matchAll(/(?:^|[\s`])pnpm\s+([a-z][a-z0-9:-]*)/g)) {
        const name = match[1];
        if (PNPM_NOT_SCRIPTS.has(name)) continue;
        mentioned.add(name);
        if (!scripts.includes(name)) {
          problems.push(position + " 文档提到 pnpm " + name + "，但根 package.json 没有这个脚本");
        }
      }

      // 文档写死的 ADR 范围必须与目录里的实际首尾编号一致：删改 ADR 之后文档导航会漂。
      for (const match of line.matchAll(/docs\/adr\/`?（(\d{4})\s*[–—-]\s*(\d{4})）/g)) {
        const claimed = [match[1], match[2]];
        if (adrRange === null) {
          problems.push(
            position + " 写了 ADR 范围 " + claimed.join("–") + "，但 docs/adr 里没有决策记录",
          );
        } else if (claimed[0] !== adrRange[0] || claimed[1] !== adrRange[1]) {
          problems.push(
            position + " 写的 ADR 范围是 " + claimed.join("–") + "，实际是 " + adrRange.join("–"),
          );
        }
      }

      for (const match of line.matchAll(/docs\/adr\/(\d{4})/g)) {
        if (adrs.length > 0 && !adrSet.has(match[1])) {
          problems.push(position + " 引用了不存在的决策记录：docs/adr/" + match[1]);
        }
      }
    });

    for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = match[1];
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const clean = target.split("#")[0];
      if (clean === "") continue;
      facts.links += 1;
      try {
        statSync(resolve(dirname(file.path), clean));
      } catch {
        problems.push(file.rel + " 链接目标不存在：" + clean);
      }
    }
  }
  facts.scripts = mentioned.size;

  const targets = [];
  for (const config of ALIAS_CONFIGS) {
    const target = aliasTarget(root, config);
    facts.aliasConfigs += 1;
    if (target === null) {
      problems.push(config.rel + " 没有声明 @ 别名（三处配置必须成对维护）");
      continue;
    }
    targets.push({ rel: config.rel, target });
  }
  if (targets.length > 1) {
    const first = targets[0];
    for (const current of targets.slice(1)) {
      if (current.target !== first.target) {
        problems.push(
          "别名不一致：" +
            first.rel +
            " 的 @ 指向 " +
            first.target +
            "，" +
            current.rel +
            " 的 @ 指向 " +
            current.target,
        );
      }
    }
  }
  if (targets.length > 0) facts.alias = targets[0].target;

  return { problems, facts };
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

const root = parseRoot(process.argv.slice(2));
const { problems, facts } = checkDocs(root);

if (problems.length > 0) {
  console.error("文档门禁失败：");
  for (const problem of problems) console.error("  - " + problem);
  process.exit(1);
}

const aliasLabel =
  facts.alias === null ? "（未声明）" : relative(root, facts.alias).split(sep).join("/");
console.log("文档门禁通过（核对 4 项）：");
console.log(
  "  - pnpm 脚本：文档提到 " +
    facts.scripts +
    " 个，均存在于 package.json（扫描 " +
    facts.documents +
    " 份文档）",
);
console.log("  - 相对链接：" + facts.links + " 个均可解析");
console.log(
  "  - 决策记录：" +
    facts.adrs.length +
    " 个（" +
    (facts.adrs.length === 0 ? "无" : facts.adrs[0] + "–" + facts.adrs[facts.adrs.length - 1]) +
    "），编号连续；文档写的范围与目录一致",
);
console.log("  - 别名：" + facts.aliasConfigs + " 处配置均指向 " + aliasLabel);
