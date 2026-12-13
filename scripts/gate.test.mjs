import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";

import { gateCommand, logPathFor, summarize } from "./gate.mjs";

test("失败摘要挑出错误行并带上下文，不打印整份日志", () => {
  const output = [
    "apps/web lint: Found 0 warnings and 0 errors.",
    "apps/web lint: 检查格式…",
    "apps/web lint: src/a.ts (0ms)",
    "apps/web lint: Format issues found in above 1 files.",
    "apps/web lint: Failed",
    "ELIFECYCLE Command failed with exit code 1",
  ].join("\n");
  const { failures, tail } = summarize(output);
  assert.ok(failures.some((line) => line.includes("Format issues")));
  assert.ok(failures.some((line) => line.includes("ELIFECYCLE")));
  assert.ok(!failures.some((line) => line.includes("Found 0 warnings")));
  assert.ok(tail.at(-1)?.includes("ELIFECYCLE"));
});

test("成功摘要只取末尾几行", () => {
  const output = ["lint 通过", "test 通过", "build 通过", "覆盖 28/168"].join("\n");
  const { failures, tail } = summarize(output);
  assert.deepEqual(failures, []);
  assert.deepEqual(tail, ["lint 通过", "test 通过", "build 通过", "覆盖 28/168"]);
});

test("日志路径落在 .scratch/gate 且同一秒可加序号", () => {
  const now = new Date("2026-12-13T10:00:00.000Z");
  assert.equal(
    logPathFor("C:/repo", now),
    join("C:/repo", ".scratch", "gate", "gate-2026-12-13T10-00-00-000Z.log"),
  );
  assert.match(logPathFor("C:/repo", now, 1), /-1\.log$/);
});

test("优先复用 npm_execpath，避开 shell 拼接提示", () => {
  assert.deepEqual(gateCommand({ npm_execpath: "C:/pnpm/pnpm.exe" }, "win32"), {
    command: "C:/pnpm/pnpm.exe",
    args: ["run", "gate:full"],
    shell: false,
  });
  assert.deepEqual(gateCommand({ npm_execpath: "/usr/local/pnpm.cjs" }, "linux"), {
    command: process.execPath,
    args: ["/usr/local/pnpm.cjs", "run", "gate:full"],
    shell: false,
  });
  assert.equal(gateCommand({}, "win32").shell, true);
  assert.equal(gateCommand({}, "linux").command, "pnpm");
});
