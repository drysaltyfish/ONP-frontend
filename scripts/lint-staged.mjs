#!/usr/bin/env node
/**
 * 提交钩子：只检查暂存文件，目标是 1 秒内退出。
 * 全量检查不在这里做——它是 pnpm gate 与 CI 的职责（见 docs/agents/frontend-conventions.md 第 8 条）。
 */
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CHECKABLE = /\.(ts|tsx|js|mjs|cjs|json|css)$/;

function stagedFiles() {
  const output = execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMR"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && CHECKABLE.test(line));
}

const files = stagedFiles();
if (files.length === 0) process.exit(0);

const bin = (name) => join(ROOT, "apps/web/node_modules", name, "bin", name);

function run(name, args) {
  try {
    execFileSync(process.execPath, [bin(name), ...args], { cwd: ROOT, stdio: "inherit" });
  } catch {
    console.error("提交被拦下：" + name + " 未通过。修好后重新 git add（绕过用 --no-verify）。");
    process.exit(1);
  }
}

run("oxlint", files);
run("oxfmt", ["--check", ...files]);

console.log("暂存文件检查通过（" + files.length + " 个文件）");
