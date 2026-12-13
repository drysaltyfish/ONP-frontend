import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { checkSkills } from "./check-skills.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "scripts", "check-skills.mjs");
const SKILL = "---\nname: demo\n---\n";

const BASE_FILES = {
  "pnpm-workspace.yaml": 'packages:\n  - "apps/web"\n',
  "apps/web/package.json": '{ "name": "@onp/web" }\n',
  "apps/web/node_modules/cleanpkg/package.json": '{ "name": "cleanpkg" }\n',
};

function writeFileFor(dir, rel, content) {
  const path = join(dir, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function withRepo(overrides, check) {
  const dir = mkdtempSync(join(tmpdir(), "check-skills-"));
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

test("没有带 skills 的依赖时通过", () => {
  withRepo({}, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.match(result.stdout, /技能守门通过/);
    assert.match(result.stdout, /带 skills 的依赖 0 个/);
  });
});

test("带 skills 却没有显式拒绝时报红，并指名包与配置位置", () => {
  withRepo(
    {
      "apps/web/node_modules/skillpkg/skills/getting-started/SKILL.md": SKILL,
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /skillpkg/);
      assert.match(result.stderr, /permissions/);
    },
  );
});

test("permissions 里写成 skills: false 后通过", () => {
  withRepo(
    {
      "pnpm-workspace.yaml":
        'packages:\n  - "apps/web"\n\npermissions:\n  skillpkg:\n    skills: false\n',
      "apps/web/node_modules/skillpkg/skills/getting-started/SKILL.md": SKILL,
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 0, result.stderr + result.stdout);
      assert.match(result.stdout, /已显式拒绝 1 个/);
    },
  );
});

test("scoped 包名带引号写进 permissions 也能拒绝", () => {
  withRepo(
    {
      "pnpm-workspace.yaml":
        'packages:\n  - "apps/web"\n\npermissions:\n  "@scope/tool":\n    skills: false\n',
      "apps/web/node_modules/@scope/tool/skills/SKILL.md": SKILL,
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 0, result.stderr + result.stdout);
    },
  );
});

test("写成 skills: true 时报红：放行不是默认值", () => {
  withRepo(
    {
      "pnpm-workspace.yaml":
        'packages:\n  - "apps/web"\n\npermissions:\n  skillpkg:\n    skills: true\n',
      "apps/web/node_modules/skillpkg/skills/SKILL.md": SKILL,
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /skillpkg/);
    },
  );
});

test("宽度超过两层的技能目录不算，避免把依赖的业务目录当技能", () => {
  withRepo(
    {
      "apps/web/node_modules/pkg/skills/a/b/deep/SKILL.md": SKILL,
    },
    (dir) => {
      const result = checkSkills(dir);

      assert.deepEqual(result.problems, []);
      assert.equal(result.facts.packages, 0);
    },
  );
});

test("没有安装依赖时通过，并说明扫描规模为 0", () => {
  withRepo(
    {
      "apps/web/node_modules/cleanpkg/package.json": null,
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 0, result.stderr + result.stdout);
      assert.match(result.stdout, /扫描 0 个 node_modules/);
    },
  );
});

test("模块被 import 时不自执行，可直接调用 checkSkills", () => {
  withRepo({}, (dir) => {
    const result = checkSkills(dir);

    assert.deepEqual(result.problems, []);
    assert.equal(result.facts.packages, 0);
    assert.equal(result.facts.roots, 1);
  });
});

test("pnpm-workspace.yaml 缺失时报红，而不是静默通过", () => {
  withRepo(
    {
      "pnpm-workspace.yaml": null,
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /pnpm-workspace.yaml 不可读/);
    },
  );
});
