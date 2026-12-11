import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { planTargets } from "./lint-staged.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "scripts", "lint-staged.mjs");

// 桩代替真实工具：oxlint 桩在收到非 TS/JS 文件时按真实行为报「No files found to lint」并退出 1。
const OXLINT_STUB = [
  "#!/usr/bin/env node",
  'const LINTABLE = ["ts", "tsx", "js", "mjs", "cjs"];',
  'const files = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));',
  'if (files.some((file) => !LINTABLE.includes(file.split(".").pop()))) {',
  '  console.error("No files found to lint. Please check your paths and ignore patterns.");',
  "  process.exit(1);",
  "}",
  'console.log("oxlint 桩处理 " + files.length + " 个文件");',
  "",
].join("\n");

const OXFMT_STUB = [
  "#!/usr/bin/env node",
  'const files = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));',
  'console.log("oxfmt 桩处理 " + files.length + " 个文件");',
  "",
].join("\n");

function git(dir, args) {
  const result = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

function withRepo(files, check) {
  const dir = mkdtempSync(join(tmpdir(), "lint-staged-"));
  try {
    for (const [rel, content] of Object.entries(files)) {
      const path = join(dir, rel);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
    for (const [name, source] of [
      ["oxlint", OXLINT_STUB],
      ["oxfmt", OXFMT_STUB],
    ]) {
      const path = join(dir, "apps", "web", "node_modules", name, "bin", name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, source);
    }
    git(dir, ["init", "-q"]);
    git(dir, ["add", ...Object.keys(files)]);
    check(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runCli(dir) {
  return spawnSync(process.execPath, [CLI, "--root", dir], { encoding: "utf8" });
}

test("目标分组：Markdown 不进任何工具", () => {
  assert.deepEqual(planTargets(["README.md", "docs/agents/frontend-conventions.md"]), {
    lint: [],
    format: [],
  });
});

test("目标分组：JSON 只格式化，不交给 oxlint", () => {
  assert.deepEqual(planTargets(["package.json"]), { lint: [], format: ["package.json"] });
});

test("目标分组：TypeScript 既 lint 也格式化", () => {
  assert.deepEqual(
    planTargets(["apps/web/src/main.tsx", "README.md", "apps/web/src/styles/tokens.css"]),
    {
      lint: ["apps/web/src/main.tsx"],
      format: ["apps/web/src/main.tsx", "apps/web/src/styles/tokens.css"],
    },
  );
});

test("只暂存 Markdown 时正常退出 0", () => {
  withRepo({ "README.md": "# 夹具\n" }, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.match(result.stdout, /跳过/);
  });
});

test("只暂存 JSON 时跳过去 oxlint 的调用，正常退出 0", () => {
  withRepo({ "package.json": "{}\n" }, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.match(result.stdout, /跳过 oxlint/);
    assert.match(result.stdout, /oxfmt 桩处理 1 个文件/);
  });
});

test("暂存 TypeScript 时两个工具都跑", () => {
  withRepo({ "apps/web/src/main.ts": "export const a = 1;\n" }, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.match(result.stdout, /oxlint 桩处理 1 个文件/);
    assert.match(result.stdout, /oxfmt 桩处理 1 个文件/);
  });
});
