#!/usr/bin/env node
/**
 * 契约只读校验：只读仓库内文件，不 fetch、不访问后端、不重新生成。
 * 它证明「产物与锁一致且没有被手改」，不证明「锁里的 spec 等于后端今天的样子」（docs/adr/0002）。
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const problems = [];

let lock;
try {
  lock = JSON.parse(readFileSync(join(ROOT, "contract.lock"), "utf8"));
} catch (error) {
  console.error("读不到 contract.lock：" + error.message);
  process.exit(1);
}

const source = lock.source ?? {};
const output = lock.output ?? {};
const generator = lock.generator ?? {};

if (!/^[0-9a-f]{64}$/.test(source.spec_sha256 ?? ""))
  problems.push("lock.source.spec_sha256 不是 sha256");
if (!/^[0-9a-f]{7,40}$/.test(source.commit ?? ""))
  problems.push("lock.source.commit 不是 git commit");
if (!generator.name || !generator.version) problems.push("lock.generator 缺少 name/version");
if (!output.path) problems.push("lock.output.path 缺失");

if (output.path) {
  try {
    const actual = createHash("sha256")
      .update(readFileSync(join(ROOT, output.path)))
      .digest("hex");
    if (actual !== output.sha256)
      problems.push("生成物 sha256 与 lock 不一致：手改过，或改了 spec 却没重新生成");
  } catch (error) {
    problems.push("读不到生成物 " + output.path + "：" + error.message);
  }
}

if (problems.length > 0) {
  console.error("契约校验失败：");
  for (const problem of problems) console.error("  - " + problem);
  process.exit(1);
}
console.log("契约校验通过（产物与 lock 一致；未访问网络）");
