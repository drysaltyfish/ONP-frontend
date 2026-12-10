#!/usr/bin/env node
/**
 * 把仓库自带的 .githooks 接上（git config core.hooksPath）。
 * Docker 构建里没有 .git，这里安静跳过，不让 pnpm install 失败。
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
if (!existsSync(join(ROOT, ".git"))) process.exit(0);

try {
  execFileSync("git", ["config", "core.hooksPath", ".githooks"], { cwd: ROOT, stdio: "ignore" });
  console.log("已启用 .githooks（core.hooksPath=.githooks）");
} catch {
  console.warn("跳过 git 钩子安装：当前目录不可写或不是 git 仓库");
}
