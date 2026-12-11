import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "scripts", "check-docs.mjs");

// 夹具只造文档门禁要读的四类对象：README、docs/adr、三处别名配置、根 package.json。
const TSCONFIG =
  JSON.stringify({ compilerOptions: { paths: { "@/*": ["./src/*"] } } }, null, 2) + "\n";

const VITE = [
  'import { fileURLToPath, URL } from "node:url";',
  "",
  "export default {",
  "  resolve: {",
  '    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },',
  "  },",
  "};",
  "",
].join("\n");

const VITEST = [
  'import { fileURLToPath, URL } from "node:url";',
  "",
  "export default {",
  "  resolve: {",
  '    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },',
  "  },",
  "  test: {},",
  "};",
  "",
].join("\n");

function readme(options = {}) {
  const range = options.range ?? "0001–0002";
  return [
    "# 夹具",
    "",
    "运行 `pnpm test` 确认脚手架正常。",
    "",
    "决策见 `docs/adr/`（" + range + "）与 [ADR-0001](docs/adr/0001-alpha.md)。",
    "",
    options.extra ?? "",
    "",
  ].join("\n");
}

function makeRepo(overrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), "check-docs-"));
  mkdirSync(join(dir, "docs", "adr"), { recursive: true });
  mkdirSync(join(dir, "apps", "web"), { recursive: true });
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify(
      { name: "fixture", private: true, scripts: { test: 'node -e ""', gate: 'node -e ""' } },
      null,
      2,
    ) + "\n",
  );
  for (const name of overrides.adrNames ?? ["0001-alpha.md", "0002-beta.md"]) {
    writeFileSync(join(dir, "docs", "adr", name), "# 夹具决策\n");
  }
  writeFileSync(join(dir, "README.md"), overrides.readme ?? readme());
  writeFileSync(join(dir, "apps", "web", "tsconfig.json"), overrides.tsconfig ?? TSCONFIG);
  writeFileSync(join(dir, "apps", "web", "vite.config.ts"), overrides.vite ?? VITE);
  writeFileSync(join(dir, "apps", "web", "vitest.config.ts"), overrides.vitest ?? VITEST);
  return dir;
}

function withRepo(overrides, check) {
  const dir = makeRepo(overrides);
  try {
    check(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runCli(dir) {
  return spawnSync(process.execPath, [CLI, "--root", dir], { encoding: "utf8" });
}

test("一致时通过，并打印核对过的项", () => {
  withRepo({}, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.match(result.stdout, /文档门禁通过/);
    assert.match(result.stdout, /决策记录：2 个/);
    assert.match(result.stdout, /别名：3 处/);
  });
});

test("ADR 编号断号时报红", () => {
  withRepo({ adrNames: ["0001-alpha.md", "0003-gamma.md"] }, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /缺 0002/);
  });
});

test("README 的 ADR 范围与目录不符时报红", () => {
  withRepo({ readme: readme({ range: "0001–0001" }) }, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /0001–0001/);
    assert.match(result.stderr, /0001–0002/);
  });
});

test("别名在三处配置里指向不同目录时报红", () => {
  withRepo({ vite: VITE.replace("./src", "./source") }, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /别名/);
    assert.match(result.stderr, /不一致/);
  });
});

test("配置里没有声明 @ 别名时报红", () => {
  withRepo({ vitest: "export default {};\n" }, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /没有声明 @ 别名/);
  });
});

test("文档提到不存在的 pnpm 脚本时报红", () => {
  withRepo({ readme: readme({ extra: "再跑 `pnpm deploy`。" }) }, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /没有这个脚本/);
  });
});

test("相对链接不可解析时报红", () => {
  withRepo({ readme: readme({ extra: "[缺失](docs/missing.md)" }) }, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /链接目标不存在/);
  });
});

test("引用了不存在的决策记录时报红", () => {
  withRepo({ readme: readme({ extra: "见 `docs/adr/0009`。" }) }, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /不存在的决策记录/);
  });
});
