import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "scripts", "check-data-access.mjs");

const API = [
  "export class ApiError extends Error {}",
  "",
  "export async function apiFetch(path: string): Promise<Response> {",
  "  return fetch(path);",
  "}",
  "",
].join("\n");

const SESSION = [
  "export function getRefreshToken(): string | null {",
  '  return sessionStorage.getItem("onp.session.refresh_token");',
  "}",
  "",
].join("\n");

const BASE_FILES = {
  "apps/web/src/lib/api.ts": API,
  "apps/web/src/lib/session.ts": SESSION,
  "apps/web/src/components/Notice.tsx": "export function Notice() {\n  return null;\n}\n",
  "apps/web/src/hooks/useThing.ts":
    'export async function useThing() {\n  return fetch("/v1/things");\n}\n',
};

function writeFileFor(dir, rel, content) {
  const path = join(dir, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function withRepo(overrides, check) {
  const dir = mkdtempSync(join(tmpdir(), "check-data-access-"));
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

test("干净夹具通过，并说明豁免对象", () => {
  withRepo({}, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.match(result.stdout, /数据访问守门通过/);
    assert.match(result.stdout, /lib\/api\.ts/);
    assert.match(result.stdout, /lib\/session\.ts/);
  });
});

test("组件里出现请求时报红", () => {
  withRepo(
    {
      "apps/web/src/components/Notice.tsx":
        'export function Notice() {\n  return fetch("/v1/x");\n}\n',
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /raw-fetch/);
    },
  );
});

test("hook 里出现请求是允许的", () => {
  withRepo({}, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 0, result.stderr + result.stdout);
  });
});

test("组件从 lib/api 只导入 ApiError 是允许的", () => {
  withRepo(
    {
      "apps/web/src/components/Notice.tsx":
        'import { ApiError } from "@/lib/api";\n\nexport function Notice(error: ApiError) {\n  return error.message;\n}\n',
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 0, result.stderr + result.stdout);
    },
  );
});

test("组件从 lib/api 导入 ApiError 之外的东西时报红", () => {
  withRepo(
    {
      "apps/web/src/components/Notice.tsx":
        'import { apiFetch } from "@/lib/api";\n\nexport function Notice() {\n  return apiFetch;\n}\n',
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /api-import/);
    },
  );
});

test("组件默认导入 lib/api 时报红", () => {
  withRepo(
    {
      "apps/web/src/components/Notice.tsx":
        'import api from "@/lib/api";\n\nexport function Notice() {\n  return api;\n}\n',
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /api-import/);
    },
  );
});

test("组件直接导入 yjs 时报红", () => {
  withRepo(
    {
      "apps/web/src/components/Notice.tsx":
        'import * as Y from "yjs";\n\nexport function Notice() {\n  return Y;\n}\n',
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /collab-import/);
    },
  );
});

test("组件直接导入协同客户端时报红", () => {
  withRepo(
    {
      "apps/web/src/components/Notice.tsx":
        'import { openSession } from "@onp/collab-client";\n\nexport function Notice() {\n  return openSession;\n}\n',
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /collab-import/);
    },
  );
});

test("组件读写浏览器存储时报红", () => {
  withRepo(
    {
      "apps/web/src/components/Notice.tsx":
        'export function Notice() {\n  return localStorage.getItem("x");\n}\n',
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /browser-storage/);
    },
  );
});

test("传输层里没有请求时报红：豁免对象不存在", () => {
  withRepo({ "apps/web/src/lib/api.ts": "export class ApiError extends Error {}\n" }, (dir) => {
    const result = runCli(dir);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /没有请求/);
  });
});

test("生成物 components/ui 不参与检查", () => {
  withRepo(
    {
      "apps/web/src/components/ui/button.tsx":
        'export function Button() {\n  return fetch("/v1/x");\n}\n',
    },
    (dir) => {
      const result = runCli(dir);

      assert.equal(result.status, 0, result.stderr + result.stdout);
    },
  );
});
