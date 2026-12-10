#!/usr/bin/env node
/**
 * 契约同步：从 ONP-backend 的检出目录读 openapi.yaml，生成 TS 类型并写 contract.lock。
 * spec 本身不进本仓库（docs/adr/0002），所以这里是唯一「见过 spec」的脚本；
 * CI 只跑 contract-check.mjs，它只读仓库内文件，从不访问网络或后端。
 *
 * 用法：pnpm contract:sync --from <ONP-backend 路径>（或环境变量 ONP_BACKEND_DIR，默认 ../ONP-backend）
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SPEC_REL = "docs/api/openapi.yaml";
const OUTPUT_REL = "packages/api-types/src/generated.ts";
const LOCK_REL = "contract.lock";
const REPO_URL = "https://github.com/drysaltyfish/ONP-backend";

function argAfter(flag) {
  const index = process.argv.indexOf(flag);
  return index === -1 ? undefined : process.argv[index + 1];
}

const backend = resolve(
  argAfter("--from") ?? process.env.ONP_BACKEND_DIR ?? join(ROOT, "..", "ONP-backend"),
);
const specPath = join(backend, SPEC_REL);
const outputPath = join(ROOT, OUTPUT_REL);
const tmpPath = outputPath + ".tmp.ts";

const specBytes = readFileSync(specPath);
const specSha = createHash("sha256").update(specBytes).digest("hex");
const commit = execFileSync("git", ["-C", backend, "rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const generatorVersion = JSON.parse(
  readFileSync(join(ROOT, "node_modules/openapi-typescript/package.json"), "utf8"),
).version;

// 直接用当前 node 跑生成器的 CLI：Windows 上 spawnSync("pnpm.cmd") 会 EINVAL。
const cli = join(ROOT, "node_modules/openapi-typescript/bin/cli.js");
execFileSync(process.execPath, [cli, specPath, "--output", tmpPath], {
  cwd: ROOT,
  stdio: ["ignore", "ignore", "inherit"],
});

const header = [
  "// 由 scripts/contract-sync.mjs 生成，禁止手改（docs/adr/0002）。",
  "// 来源：ONP-backend " + commit + " 的 " + SPEC_REL,
  "// spec sha256：" + specSha,
  "// 重新生成：pnpm contract:sync --from <ONP-backend 路径>",
  "",
  "",
].join("\n");

const body = readFileSync(tmpPath, "utf8");
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, header + body, "utf8");
rmSync(tmpPath, { force: true });

const outputSha = createHash("sha256").update(readFileSync(outputPath)).digest("hex");
const lock = {
  $comment:
    "契约身份锁：spec 不进仓库，只钉它的哈希与来源（docs/adr/0002）。CI 用 contract-check.mjs 只读校验。",
  source: { repo: REPO_URL, spec_path: SPEC_REL, commit: commit, spec_sha256: specSha },
  generator: { name: "openapi-typescript", version: generatorVersion },
  output: { path: OUTPUT_REL, sha256: outputSha },
};
writeFileSync(join(ROOT, LOCK_REL), JSON.stringify(lock, null, 2) + "\n", "utf8");

console.log("契约已同步：");
console.log("  backend commit  " + commit);
console.log("  spec sha256     " + specSha);
console.log("  generator       openapi-typescript " + generatorVersion);
console.log("  output sha256   " + outputSha);
