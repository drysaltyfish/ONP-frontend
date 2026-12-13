#!/usr/bin/env node
/**
 * gate 的本地摘要包装：完整跑 lint/test/build/contract，但只把失败段与结尾打到终端。
 * 完整输出落在 .scratch/gate/（gitignored）；CI 里直接继承输出，保留完整日志。
 * 结构：gate = node scripts/gate.mjs；gate:full = 原来的五步链（ci-parity.test.mjs 核对两段）。
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { DEFAULT_ROOT, isMain } from "./tooling.mjs";

const FAILURE =
  /\berror\b|Error|Failed|failed|×|✖|ELIFECYCLE|ERR_|not ok|Found [1-9]\d* errors|Format issues|无法|失败/;

/** 从完整输出里挑出失败行与少量上下文；成功时返回末尾若干行。 */
export function summarize(output, { maxFailureLines = 120, tailLines = 8 } = {}) {
  const lines = output.split(/\r?\n/);
  const picked = [];
  const seen = new Set();
  for (let index = 0; index < lines.length; index += 1) {
    if (!FAILURE.test(lines[index] ?? "")) continue;
    for (
      let offset = Math.max(0, index - 2);
      offset <= Math.min(lines.length - 1, index + 2);
      offset += 1
    ) {
      if (seen.has(offset)) continue;
      seen.add(offset);
      picked.push(lines[offset]);
      if (picked.length >= maxFailureLines) break;
    }
    if (picked.length >= maxFailureLines) break;
  }
  const tail = lines
    .map((line) => line.trimEnd())
    .filter((line) => line !== "")
    .slice(-tailLines);
  return { failures: picked, tail };
}

/** 日志路径按本地时间落盘：同一秒连续跑也不会互相覆盖（追加序号）。 */
export function logPathFor(root, now = new Date(), suffix = 0) {
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  return join(
    root,
    ".scratch",
    "gate",
    "gate-" + stamp + (suffix === 0 ? "" : "-" + suffix) + ".log",
  );
}

/** 找到当前 pnpm 的启动方式：优先复用 npm_execpath，避开 Windows 上 shell 拼接参数的弃用警告。 */
export function gateCommand(env = process.env, platform = process.platform) {
  const exec = env.npm_execpath;
  if (typeof exec === "string" && /\.exe$/i.test(exec)) {
    return { command: exec, args: ["run", "gate:full"], shell: false };
  }
  if (typeof exec === "string" && /\.(cjs|mjs|js)$/i.test(exec)) {
    return { command: process.execPath, args: [exec, "run", "gate:full"], shell: false };
  }
  if (typeof exec === "string" && /\.(cmd|bat)$/i.test(exec)) {
    return { command: exec, args: ["run", "gate:full"], shell: true };
  }
  return {
    command: platform === "win32" ? "pnpm.cmd" : "pnpm",
    args: ["run", "gate:full"],
    shell: platform === "win32",
  };
}

function writeLog(root, text) {
  mkdirSync(join(root, ".scratch", "gate"), { recursive: true });
  for (let suffix = 0; suffix < 100; suffix += 1) {
    const path = logPathFor(root, new Date(), suffix);
    try {
      writeFileSync(path, text, { flag: "wx" });
      return path;
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
    }
  }
  throw new Error("写 gate 日志失败：没有可用的文件名");
}

export function runGate({ root = DEFAULT_ROOT, inherit = false } = {}) {
  const spec = gateCommand();
  const child = spawn(spec.command, spec.args, {
    cwd: root,
    shell: spec.shell,
    stdio: inherit ? "inherit" : ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  if (inherit) {
    return new Promise((resolve) => {
      child.on("error", (error) => {
        console.error("启动 gate 失败：" + error.message);
        resolve(1);
      });
      child.on("close", (code, signal) => resolve(code ?? (signal === null ? 1 : 1)));
    });
  }
  let stdout = "";
  let stderr = "";
  child.stdout?.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr?.on("data", (chunk) => {
    stderr += chunk;
  });
  return new Promise((resolve) => {
    child.on("error", (error) => {
      console.error("启动 gate 失败：" + error.message);
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  }).then((code) => ({ code, stdout, stderr }));
}

async function main() {
  const inherit = process.env.CI === "true" || process.env.CI === "1";
  const started = Date.now();
  if (inherit) {
    const code = await runGate({ inherit: true });
    process.exitCode = code;
    return;
  }
  console.log("gate 运行中（完整日志会落盘，终端只显示失败段）…");
  const result = await runGate({});
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  const combined = ["## stdout", result.stdout, "## stderr", result.stderr].join("\n");
  const logPath = writeLog(DEFAULT_ROOT, combined);
  const { failures, tail } = summarize(combined);
  if (result.code === 0) {
    console.log("gate 全绿（" + elapsed + " 秒）");
    console.log("  完整日志：" + logPath);
    for (const line of tail) console.log("  " + line);
  } else {
    console.error("gate 失败（" + elapsed + " 秒）");
    for (const line of failures) console.error(line);
    console.error("  完整日志：" + logPath);
  }
  process.exitCode = result.code;
}

if (isMain(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
