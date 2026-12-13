import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { parseDatabaseUrl, parseEnvFile, resolveBackendDir } from "./dev-all.mjs";

test("解析 .env.local：注释、空行、引号与等号都在值里", () => {
  const env = parseEnvFile(
    [
      "# 注释行",
      "",
      "DATABASE_URL=postgres://onp:onp@127.0.0.1:5433/onp?sslmode=disable",
      'JWT_SECRET="a=b=c"',
      "  BOOTSTRAP_ADMIN_PASSWORD = onp-dev-2026  ",
    ].join("\n"),
  );

  assert.equal(env.DATABASE_URL, "postgres://onp:onp@127.0.0.1:5433/onp?sslmode=disable");
  assert.equal(env.JWT_SECRET, "a=b=c");
  assert.equal(env.BOOTSTRAP_ADMIN_PASSWORD, "onp-dev-2026");
  assert.equal(env["# 注释行"], undefined);
});

test("DATABASE_URL 取 host/port，缺端口按 5432", () => {
  assert.deepEqual(parseDatabaseUrl("postgres://onp:onp@127.0.0.1:5433/onp?sslmode=disable"), {
    host: "127.0.0.1",
    port: 5433,
  });
  assert.deepEqual(parseDatabaseUrl("postgres://onp@db.local/onp"), {
    host: "db.local",
    port: 5432,
  });
});

test("后端目录默认取兄弟目录，缺 go.mod 时报错并提示 ONP_BACKEND_DIR", () => {
  const root = mkdtempSync(join(tmpdir(), "dev-all-"));
  try {
    const frontend = join(root, "ONP-frontend");
    mkdirSync(frontend, { recursive: true });
    assert.throws(() => resolveBackendDir(frontend, {}), /ONP_BACKEND_DIR/);

    const backend = join(root, "ONP-backend");
    mkdirSync(join(backend, "cmd", "onp"), { recursive: true });
    writeFileSync(join(backend, "go.mod"), "module onp\n");

    assert.equal(resolveBackendDir(frontend, {}), backend);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("ONP_BACKEND_DIR 可以指向别处的检出", () => {
  const root = mkdtempSync(join(tmpdir(), "dev-all-env-"));
  try {
    const backend = join(root, "checkouts", "api");
    mkdirSync(join(backend, "cmd", "onp"), { recursive: true });
    writeFileSync(join(backend, "go.mod"), "module onp\n");

    assert.equal(resolveBackendDir(root, { ONP_BACKEND_DIR: "checkouts/api" }), backend);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
