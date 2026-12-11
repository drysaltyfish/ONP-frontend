#!/usr/bin/env node
/**
 * 提交钩子：只检查暂存文件，目标是 1 秒内退出。
 * 全量检查不在这里做——它是 pnpm gate 与 CI 的职责（见 docs/agents/frontend-conventions.md 第 8 条）。
 *
 * oxlint 只接受 TS/JS：暂存区只有 JSON 或 Markdown 时它没有目标，会以「No files found to lint」退出 1，
 * 把一次正常的提交拦下来。工具没有目标就跳过，不把「没有可处理文件」当成失败。
 * 用法：node scripts/lint-staged.mjs [--root <dir>]，`--root` 只给自测夹具用。
 */
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = fileURLToPath(new URL("..", import.meta.url));
/** oxlint 能处理的扩展名。 */
const LINTABLE = /\.(ts|tsx|js|mjs|cjs)$/;
/** oxlint 与 oxfmt 能处理的扩展名之和。 */
const FORMATTABLE = /\.(ts|tsx|js|mjs|cjs|json|css)$/;

/** 把暂存文件分给两个工具；各自没有目标时对应的数组为空。 */
export function planTargets(files) {
  return {
    lint: files.filter((file) => LINTABLE.test(file)),
    format: files.filter((file) => FORMATTABLE.test(file)),
  };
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

function stagedFiles(root) {
  const output = execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMR"], {
    cwd: root,
    encoding: "utf8",
  });
  return output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && FORMATTABLE.test(line));
}

function main() {
  const root = parseRoot(process.argv.slice(2));
  const plan = planTargets(stagedFiles(root));
  if (plan.lint.length === 0 && plan.format.length === 0) {
    console.log("暂存区没有需要 lint 或格式化的文件，跳过检查。");
    return;
  }

  const bin = (name) => join(root, "apps/web", "node_modules", name, "bin", name);

  function run(name, args) {
    try {
      execFileSync(process.execPath, [bin(name), ...args], { cwd: root, stdio: "inherit" });
    } catch {
      console.error("提交被拦下：" + name + " 未通过。修好后重新 git add（绕过用 --no-verify）。");
      process.exit(1);
    }
  }

  if (plan.lint.length === 0) {
    console.log("暂存区没有可 lint 的文件（oxlint 只处理 TS/JS），跳过 oxlint。");
  } else {
    run("oxlint", plan.lint);
  }
  run("oxfmt", ["--check", ...plan.format]);

  console.log(
    "暂存文件检查通过（lint " +
      plan.lint.length +
      " 个 / 格式化 " +
      plan.format.length +
      " 个文件）",
  );
}

const entry = process.argv[1] === undefined ? "" : resolve(process.argv[1]).toLowerCase();
const self = fileURLToPath(import.meta.url).toLowerCase();
if (entry === self) main();
