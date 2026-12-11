import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { checkLayers } from "./check-layers.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "scripts", "check-layers.mjs");

const BASE_FILES = {
  "apps/web/src/features/records/model.ts": "export const MODEL = 1;\n",
  "apps/web/src/components/Notice.tsx": "export function Notice() {\n  return null;\n}\n",
  "apps/web/src/grid/types.ts": "export interface CellViewField {\n  id: string;\n}\n",
  "apps/web/src/hooks/useThing.ts":
    'import type { CellViewField } from "@/grid/types";\n\nexport type X = CellViewField;\n',
  "apps/web/tests/fixtures/grid.ts": "export const FIXTURE = 1;\n",
};

function writeFileFor(dir, rel, content) {
  const path = join(dir, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function withRepo(overrides, check) {
  const dir = mkdtempSync(join(tmpdir(), "check-layers-"));
  try {
    for (const [rel, content] of Object.entries({ ...BASE_FILES, ...overrides })) {
      if (content === null) continue;
      writeFileFor(dir, rel, content);
    }
    check(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runCli(dir) {
  return spawnSync(process.execPath, [CLI, "--root", dir], { encoding: "utf8" });
}

test("干净夹具通过，并说明扫描规模", () => {
  withRepo({}, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.match(result.stdout, /分层守门通过/);
    assert.match(result.stdout, /4 个源文件/);
    assert.match(result.stdout, /2 个受 features 边界约束/);
  });
});

test("模块被 import 时不自执行，可直接调用 checkLayers", () => {
  withRepo({}, (dir) => {
    const result = checkLayers(dir);

    assert.deepEqual(result.problems, []);
    assert.equal(result.facts.scanned, 4);
  });
});

test("生产源码 import 测试夹具时报红", () => {
  withRepo(
    {
      "apps/web/src/grid/adapters/mock.ts":
        'import { FIXTURE } from "../../../tests/fixtures/grid";\n\nexport const X = FIXTURE;\n',
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /src-imports-tests/);
      assert.match(result.stderr, /grid\/adapters\/mock\.ts:1/);
    },
  );
});

test("别名写法指向 tests 时报红", () => {
  withRepo(
    {
      "apps/web/src/hooks/useThing.ts": "export const FIXTURE = 1;\n",
      "apps/web/src/lib/thing.ts":
        'import { FIXTURE } from "@/../tests/fixtures/grid";\n\nexport const X = FIXTURE;\n',
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /src-imports-tests/);
    },
  );
});

test("共享展示层 import features 时报红", () => {
  withRepo(
    {
      "apps/web/src/components/Notice.tsx":
        'import { MODEL } from "@/features/records/model";\n\nexport const Notice = MODEL;\n',
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /layer-import/);
    },
  );
});

test("网格模块 import features 时报红", () => {
  withRepo(
    {
      "apps/web/src/grid/types.ts":
        'import { MODEL } from "../features/records/model";\n\nexport const CellViewField = MODEL;\n',
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /layer-import/);
    },
  );
});

test("features 内部 import 自己与注释里的 import 都不算违规", () => {
  withRepo(
    {
      "apps/web/src/features/records/RecordsPage.tsx":
        'import { MODEL } from "@/features/records/model";\n\n// import { X } from "@/grid/types";\nexport const Page = MODEL;\n',
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 0, result.stderr + result.stdout);
    },
  );
});

test("源目录不存在时报红，而不是静默通过", () => {
  const dir = mkdtempSync(join(tmpdir(), "check-layers-empty-"));
  try {
    const result = runCli(dir);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /源目录不可读/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
