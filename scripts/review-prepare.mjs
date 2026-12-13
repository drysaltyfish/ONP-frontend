#!/usr/bin/env node
/**
 * 评审材料冻结：把「评审哪个范围」变成一组可复算的文件，而不是让评审代理各自读工作区。
 * 用法：pnpm review:prepare <base> [--out <dir>] [--allow-dirty]
 * 输出默认到 .scratch/review/<branch>-<shortHead>/：diff.patch、commits.txt、stat.txt、changed-files.txt、README.md。
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { isMain } from "./tooling.mjs";

export function parseArgs(argv) {
  const parsed = { base: null, out: null, allowDirty: false };
  const rest = [...argv];
  while (rest.length > 0) {
    const arg = rest.shift();
    if (arg === "--allow-dirty") parsed.allowDirty = true;
    else if (arg === "--out") {
      const value = rest.shift();
      if (value === undefined) throw new Error("--out 需要一个目录");
      parsed.out = value;
    } else if (arg !== undefined && arg.startsWith("--")) {
      throw new Error("未知参数：" + arg);
    } else if (parsed.base === null) {
      parsed.base = arg;
    } else {
      throw new Error("只接受一个基线参数，多余的是：" + arg);
    }
  }
  if (parsed.base === null) {
    throw new Error("用法：pnpm review:prepare <base> [--out <dir>] [--allow-dirty]");
  }
  return parsed;
}

/** 分支名进目录前收敛成安全字符；评审目录只留本地，不影响仓库。 */
export function reviewDirName(branch, head) {
  const safe = branch.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "detached";
  return safe + "-" + head.slice(0, 7);
}

function git(root, args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

export function prepareReview({ root, base, out, allowDirty = false }) {
  const baseSha = git(root, ["rev-parse", "--verify", base + "^{commit}"]);
  const head = git(root, ["rev-parse", "HEAD"]);
  const branch = git(root, ["rev-parse", "--abbrev-ref", "HEAD"]);
  const dirty = git(root, ["status", "--porcelain"]);
  if (dirty !== "" && !allowDirty) {
    throw new Error("工作区不干净，评审行号会漂；先提交（或显式 --allow-dirty）：\n" + dirty);
  }
  const diff = git(root, ["diff", baseSha + "..." + head]);
  if (diff === "") throw new Error("diff 为空：该基线到 HEAD 没有改动");
  const commits = git(root, ["log", baseSha + ".." + head, "--oneline"]);
  const stat = git(root, ["diff", baseSha + "..." + head, "--stat"]);
  const changed = git(root, ["diff", "--name-only", baseSha + "..." + head]);

  const dir =
    out === null
      ? join(root, ".scratch", "review", reviewDirName(branch, head))
      : resolve(root, out);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "diff.patch"), diff + "\n");
  writeFileSync(join(dir, "commits.txt"), commits + "\n");
  writeFileSync(join(dir, "stat.txt"), stat + "\n");
  writeFileSync(join(dir, "changed-files.txt"), changed + "\n");
  const manifest = [
    "# 评审材料（冻结）",
    "",
    "- base：`" + baseSha + "`（" + base + "）",
    "- head：`" + head + "`",
    "- branch：`" + branch + "`",
    "- 生成时间：" + new Date().toISOString(),
    dirty === "" ? "- 工作区：干净" : "- 工作区：有未提交改动（--allow-dirty）",
    "",
    "## 文件",
    "",
    "- `diff.patch`：`git diff <base>...HEAD`，评审只读这份",
    "- `commits.txt` / `stat.txt` / `changed-files.txt`：提交与改动面",
    "",
    "## 评审提示",
    "",
    "- 以本目录的文件与 `HEAD` 为准，不要读工作区未提交改动。",
    "- 标准轴：diff + `docs/agents/frontend-conventions.md` + AGENTS.md + 坏味道基线。",
    "- 规格轴：diff + `.scratch/<feature>/spec.md` 与对应票面。",
    "",
  ].join("\n");
  writeFileSync(join(dir, "README.md"), manifest);
  return { dir, baseSha, head, branch, commits: commits.split("\n").filter(Boolean).length };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  const result = prepareReview({
    root,
    base: args.base,
    out: args.out,
    allowDirty: args.allowDirty,
  });
  console.log("评审材料已冻结：" + result.dir);
  console.log(
    "  base " +
      result.baseSha.slice(0, 7) +
      " -> head " +
      result.head.slice(0, 7) +
      "（" +
      result.commits +
      " 个提交）",
  );
}

if (isMain(import.meta.url)) main();
