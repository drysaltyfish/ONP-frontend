import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { formatCoverage, parseOperations, reconcile } from "./contract-coverage.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "scripts", "contract-coverage.mjs");

// 最小生成物：两条路径、三个操作；其中只有 GET /things 带操作名。
const FIXTURE =
  'export interface paths {\n    "/things": {\n        parameters: {\n            query?: never;\n            header?: never;\n            path?: never;\n            cookie?: never;\n        };\n        get: operations["things:list"];\n        put?: never;\n        post: {\n            parameters: {\n                query?: never;\n                header?: never;\n                path?: never;\n                cookie?: never;\n            };\n            responses: {\n                200: {\n                    headers: {\n                        [name: string]: unknown;\n                    };\n                    content?: never;\n                };\n            };\n        };\n        delete?: never;\n        options?: never;\n        head?: never;\n        patch?: never;\n        trace?: never;\n    };\n    "/things/{id}": {\n        parameters: {\n            query?: never;\n            header?: never;\n            path?: never;\n            cookie?: never;\n        };\n        get: {\n            parameters: {\n                query?: never;\n                header?: never;\n                path?: never;\n                cookie?: never;\n            };\n            responses: {\n                200: {\n                    headers: {\n                        [name: string]: unknown;\n                    };\n                    content?: never;\n                };\n            };\n        };\n    };\n}\nexport type operations = Record<string, never>;\n';

test("操作清单：有操作名用操作名，缺操作名用「方法 + 路径」合成键", () => {
  const operations = parseOperations(FIXTURE);

  assert.deepEqual(
    operations.map((operation) => operation.key),
    ["things:list", "POST /things", "GET /things/{id}"],
  );
  assert.deepEqual(
    operations.map((operation) => operation.synthesized),
    [false, true, true],
  );
});

test("合成键稳定：同一份生成物解析两次得到同一批键", () => {
  const first = parseOperations(FIXTURE).map((operation) => operation.key);
  const second = parseOperations(FIXTURE).map((operation) => operation.key);

  assert.deepEqual(first, second);
});
const ENTRIES = new Map([
  ["things:list", { state: "implemented", ref: "apps/web/src/hooks/useThings.ts" }],
  ["GET /things/{id}", { state: "planned", ref: "未排期" }],
]);

test("对账：生成物里有、账本里没有的操作会被报出", () => {
  const report = reconcile(parseOperations(FIXTURE), ENTRIES);

  assert.deepEqual(report.missing, ["POST /things"]);
  assert.ok(
    report.problems.some((problem) => problem.includes("生成物里有、账本里没有")),
    report.problems.join("\n"),
  );
});

test("对账：覆盖率只打印，格式固定，不因已实现为 0 而失败", () => {
  const report = reconcile(parseOperations(FIXTURE), ENTRIES);

  assert.equal(report.counts.implemented, 1);
  assert.equal(formatCoverage(report, 3), "覆盖 1/3（已实现 1 / 计划 1 / 阻塞 0）");
});

test("对账：账本状态只能是三态之一，且必须写工单号或原因", () => {
  const ledger = new Map([
    ["things:list", { state: "done", ref: "" }],
    ["POST /things", { state: "planned", ref: "" }],
    ["GET /things/{id}", { state: "planned", ref: "未排期" }],
  ]);
  const report = reconcile(parseOperations(FIXTURE), ledger);

  assert.ok(report.problems.some((problem) => problem.includes("状态无效")));
  assert.ok(report.problems.some((problem) => problem.includes("缺少 ref")));
});
function writeFixture() {
  const dir = mkdtempSync(join(tmpdir(), "contract-coverage-"));
  const generated = join(dir, "generated.ts");
  const ledger = join(dir, "contract-coverage.json");
  writeFileSync(generated, FIXTURE);
  writeFileSync(
    ledger,
    JSON.stringify(
      {
        operations: {
          "things:list": { state: "implemented", ref: "apps/web/src/hooks/useApps.ts" },
          "POST /things": { state: "planned", ref: "未排期" },
          "GET /things/{id}": { state: "blocked", ref: "等后端能力 G11" },
        },
      },
      null,
      2,
    ),
  );
  return { dir, generated, ledger };
}

test("命令行：账本与生成物一致时打印覆盖率并退出 0", () => {
  const fixture = writeFixture();
  try {
    const result = spawnSync(
      process.execPath,
      [CLI, "--generated", fixture.generated, "--ledger", fixture.ledger],
      { encoding: "utf8" },
    );

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /覆盖 1\/3（已实现 1 \/ 计划 1 \/ 阻塞 1）/);
    assert.match(result.stdout, /键：操作名 1 \/ 合成 2/);
  } finally {
    rmSync(fixture.dir, { recursive: true, force: true });
  }
});

test("命令行：删掉账本一行后报「生成物里有、账本里没有」并退出 1", () => {
  const fixture = writeFixture();
  try {
    writeFileSync(
      fixture.ledger,
      JSON.stringify(
        {
          operations: {
            "things:list": { state: "implemented", ref: "apps/web/src/hooks/useApps.ts" },
            "GET /things/{id}": { state: "blocked", ref: "等后端能力 G11" },
          },
        },
        null,
        2,
      ),
    );
    const result = spawnSync(
      process.execPath,
      [CLI, "--generated", fixture.generated, "--ledger", fixture.ledger],
      { encoding: "utf8" },
    );

    assert.equal(result.status, 1);
    assert.match(result.stdout, /生成物里有、账本里没有/);
    assert.match(result.stdout, /POST \/things/);
  } finally {
    rmSync(fixture.dir, { recursive: true, force: true });
  }
});
test("命令行：implemented 的消费点必须指向存在的文件", () => {
  const fixture = writeFixture();
  try {
    writeFileSync(
      fixture.ledger,
      JSON.stringify(
        {
          operations: {
            "things:list": { state: "implemented", ref: "apps/web/src/hooks/useNothing.ts" },
            "POST /things": { state: "planned", ref: "未排期" },
            "GET /things/{id}": { state: "blocked", ref: "等后端能力 G11" },
          },
        },
        null,
        2,
      ),
    );
    const result = spawnSync(
      process.execPath,
      [CLI, "--generated", fixture.generated, "--ledger", fixture.ledger],
      { encoding: "utf8" },
    );

    assert.equal(result.status, 1);
    assert.match(result.stdout, /消费点不存在/);
    assert.match(result.stdout, /useNothing\.ts/);
  } finally {
    rmSync(fixture.dir, { recursive: true, force: true });
  }
});
