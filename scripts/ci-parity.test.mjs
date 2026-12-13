import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const WORKFLOW = join(ROOT, ".github", "workflows", "ci.yml");
const PKG = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

function workflow() {
  return readFileSync(WORKFLOW, "utf8");
}

/** 取出名为 job 的那一段（到下一个同级 job 为止）；job 目前只有 verify 与 image。 */
function jobBlock(text, job) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line === "  " + job + ":");
  assert.notEqual(start, -1, "工作流里没有 job：" + job);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^ {2}[a-z][\w-]*:$/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).join("\n");
}

/** 一段工作流里 `run:` 后面的命令。 */
function runCommands(text) {
  const commands = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*-?\s*run:\s*(.+)$/.exec(line);
    if (match) commands.push(match[1].trim());
  }
  return commands;
}

/** 只做工具链引导与安装、不参与校验的命令；校验命令一律走 pnpm 脚本（约定第 8 条）。 */
const BOOTSTRAP = new Set(["corepack enable", "pnpm install --frozen-lockfile"]);

test("verify job 的校验命令都是 pnpm 脚本，不裸跑 node", () => {
  const commands = runCommands(jobBlock(workflow(), "verify"));

  assert.ok(commands.length > 0, "verify job 里没有读到任何 run 命令");
  for (const command of commands) {
    if (BOOTSTRAP.has(command)) continue;
    assert.ok(command.startsWith("pnpm "), "裸命令会让本地与 CI 分叉：" + command);
  }
});

test("CI 调用的 pnpm 脚本都在根 package.json 里", () => {
  const scripts = Object.keys(PKG.scripts ?? {});
  const allowed = new Set([...scripts, "install"]);

  for (const command of runCommands(jobBlock(workflow(), "verify"))) {
    if (BOOTSTRAP.has(command)) continue;
    const tokens = command.split(/\s+/);
    assert.equal(tokens[0], "pnpm", "命令必须是 pnpm 脚本：" + command);
    const name = tokens[1];
    assert.ok(name !== undefined, "命令缺少脚本名：" + command);
    assert.ok(allowed.has(name), "CI 调用了不存在的脚本：" + command);
  }
});

test("verify job 的校验项只有 pnpm gate 一条，定义只在根 package.json", () => {
  const gates = runCommands(jobBlock(workflow(), "verify")).filter(
    (command) => !BOOTSTRAP.has(command),
  );

  assert.deepEqual(gates, ["pnpm gate"]);
});

test("pnpm gate 走摘要包装，gate:full 仍覆盖 lint、test、build、契约校验与覆盖账本", () => {
  const gate = PKG.scripts.gate ?? "";
  assert.match(gate, /node scripts\/gate\.mjs/, "gate 必须走 scripts/gate.mjs 的摘要包装");
  const full = PKG.scripts["gate:full"] ?? "";
  for (const step of ["lint", "test", "build", "contract:check", "contract:coverage"]) {
    assert.ok(full.includes("pnpm " + step), "gate:full 里缺少 " + step + "：" + full);
  }
  assert.equal(PKG.scripts["contract:coverage"], "node scripts/contract-coverage.mjs");
});
