#!/usr/bin/env node
/**
 * 文档与仓库的一致性检查：文档里的命令必须存在，相对链接必须可解析。
 * 这两处都在本次会话里手工查过一次，然后没人再查——所以把它变成门禁。
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKIP = new Set(["node_modules", ".git", ".scratch", "dist", "coverage"]);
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

function walk(dir, from) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue;
    const path = join(dir, entry);
    const rel = from === "" ? entry : from + "/" + entry;
    if (statSync(path).isDirectory()) found.push(...walk(path, rel));
    else if (entry.endsWith(".md")) found.push({ path, rel });
  }
  return found;
}

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const scripts = Object.keys(pkg.scripts ?? {});
const problems = [];

for (const file of walk(ROOT, "")) {
  const text = readFileSync(file.path, "utf8");
  const lines = text.split("\n");

  lines.forEach((line, index) => {
    for (const match of line.matchAll(/(?:^|[\s`])pnpm\s+([a-z][a-z0-9:-]*)/g)) {
      const name = match[1];
      if (PNPM_NOT_SCRIPTS.has(name)) continue;
      if (!scripts.includes(name)) {
        problems.push(
          file.rel +
            ":" +
            (index + 1) +
            " 文档提到 pnpm " +
            name +
            "，但根 package.json 没有这个脚本",
        );
      }
    }
  });

  for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = match[1];
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const clean = target.split("#")[0];
    if (clean === "") continue;
    const resolved = resolve(dirname(file.path), clean);
    try {
      statSync(resolved);
    } catch {
      problems.push(file.rel + " 链接目标不存在：" + clean);
    }
  }
}

if (problems.length > 0) {
  console.error("文档检查失败：");
  for (const problem of problems) console.error("  - " + problem);
  process.exit(1);
}
console.log("文档检查通过（命令存在、相对链接可解析）");
