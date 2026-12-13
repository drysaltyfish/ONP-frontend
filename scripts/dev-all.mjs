#!/usr/bin/env node
/**
 * 一键起本地调试栈：Postgres（已在监听就跳过）→ 后端 → 前端，Ctrl+C 一起收。
 *
 * 为什么是 Node：本仓库在 Windows/PowerShell 上开发（AGENTS.md 的环境事实），bash 配方不可移植；
 * Node 是两边都有的运行时，也不需要引入 concurrently 一类的依赖（约定第 11 条）。
 *
 * 不用 docker：调试阶段库跑本机的 PostgreSQL（数据目录默认 ../.local-pg），端口取自 DATABASE_URL；
 * 后端用 go run 起在 API_UPSTREAM 指向的端口，前端 Vite 的 /v1 代理因此天然对齐。
 *
 * 配置来自仓库根的 .env.local（gitignored）：首次运行会生成一份带随机密钥的模板并退出，
 * 让用户先看一眼再启动，避免把「生成的开发密钥」当成仓库资产。
 *
 * 用法：pnpm dev:all
 */
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { isMain } from "./tooling.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ENV_FILE = join(ROOT, ".env.local");
const WEB_PORT = 5173;
const WEB_URL = "http://localhost:" + WEB_PORT + "/";

/** 解析 .env.local：只认 KEY=VALUE，忽略空行与 # 注释，值两端的引号去掉。 */
export function parseEnvFile(text) {
  const env = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const index = line.indexOf("=");
    if (index <= 0) continue;
    const key = line.slice(0, index).trim();
    let value = line.slice(index + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

/** 从 DATABASE_URL 取出库的 host 与 port；缺端口按 PostgreSQL 默认 5432。 */
export function parseDatabaseUrl(value) {
  const url = new URL(value);
  return { host: url.hostname, port: Number(url.port === "" ? 5432 : url.port) };
}

/** 后端仓库：ONP_BACKEND_DIR 优先，默认取本仓库的兄弟目录。 */
export function resolveBackendDir(root, env) {
  const dir = resolve(root, env.ONP_BACKEND_DIR ?? join("..", "ONP-backend"));
  if (!existsSync(join(dir, "go.mod")) || !existsSync(join(dir, "cmd", "onp"))) {
    throw new Error(
      "找不到后端仓库：" + dir + "（需要 go.mod 与 cmd/onp；用 ONP_BACKEND_DIR 指定路径）",
    );
  }
  return dir;
}

/** 端口是否已有监听；host 依次试给定值、127.0.0.1、::1，覆盖 Windows 上 localhost 的两种解析。 */
export function portOpen(port, host) {
  const hosts = [host, "127.0.0.1", "::1"].filter(
    (item, index, all) => item && all.indexOf(item) === index,
  );
  const attempt = (candidate) =>
    new Promise((done) => {
      const socket = connect({ port, host: candidate });
      const finish = (open) => {
        socket.destroy();
        done(open);
      };
      socket.setTimeout(600);
      socket.once("connect", () => finish(true));
      socket.once("timeout", () => finish(false));
      socket.once("error", () => finish(false));
    });
  return hosts.reduce(
    (chain, candidate) => chain.then((open) => (open ? true : attempt(candidate))),
    Promise.resolve(false),
  );
}

async function waitForPort(port, host, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await portOpen(port, host)) return true;
    await new Promise((done) => setTimeout(done, 500));
  }
  return false;
}

async function waitForHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.ok) return true;
    } catch {
      // 还没起来，继续等。
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  return false;
}

/** 找 pg_ctl：ONP_PG_BIN → 数据目录 postmaster.opts 记录的二进制 → Program Files 下的安装。 */
function findPgCtl(dataDir, env) {
  const name = process.platform === "win32" ? "pg_ctl.exe" : "pg_ctl";
  const candidates = [];
  if (env.ONP_PG_BIN) candidates.push(join(env.ONP_PG_BIN, name));
  try {
    const opts = readFileSync(join(dataDir, "postmaster.opts"), "utf8").trim();
    const first = opts.split(/\s+/)[0];
    if (first) candidates.push(join(dirname(first.replace(/["']/g, "")), name));
  } catch {
    // 没有 postmaster.opts 时继续找别处。
  }
  const base =
    process.platform === "win32" ? "C:\\Program Files\\PostgreSQL" : "/usr/lib/postgresql";
  try {
    for (const version of readdirSync(base)) {
      candidates.push(join(base, version, "bin", name));
      candidates.push(join(base, version, "bin", "bin", name));
    }
  } catch {
    // 没装到默认位置。
  }
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

/** 库没起就用本机数据目录拉起来；返回是否由本脚本启动。 */
async function ensurePostgres(env, db) {
  if (await portOpen(db.port, db.host)) {
    console.log("[db]  已在监听 " + db.host + ":" + db.port + "，跳过启动");
    return false;
  }
  const dataDir = resolve(ROOT, env.ONP_PG_DATA ?? join("..", ".local-pg"));
  if (!existsSync(dataDir)) {
    throw new Error(
      "库没在监听，也没有本地数据目录：" +
        dataDir +
        "（用 ONP_PG_DATA 指定，或先启动自己的 PostgreSQL）",
    );
  }
  const pgCtl = findPgCtl(dataDir, env);
  if (pgCtl === null) {
    throw new Error("找不到 pg_ctl：用 ONP_PG_BIN 指向 PostgreSQL 的 bin 目录，或先手动启动库");
  }
  console.log("[db]  启动本地库 " + dataDir + "（端口 " + db.port + "）");
  const result = spawnSync(
    pgCtl,
    ["-D", dataDir, "-o", "-p " + db.port, "-l", join(dataDir, "pg.log"), "start"],
    { stdio: "inherit" },
  );
  if (result.status !== 0) {
    throw new Error(
      "pg_ctl 启动失败，看 " + join(dataDir, "pg.log") + "（data 目录的属主与二进制版本要对得上）",
    );
  }
  if (!(await waitForPort(db.port, db.host, 20000))) {
    throw new Error("库 20 秒内没有进入监听，看 " + join(dataDir, "pg.log"));
  }
  console.log("[db]  已就绪");
  return true;
}

function prefixOutput(name, child) {
  const tag = "[" + name + "] ";
  const pipe = (stream, sink) => {
    stream.setEncoding("utf8");
    let rest = "";
    stream.on("data", (chunk) => {
      rest += chunk;
      const lines = rest.split(/\r?\n/);
      rest = lines.pop() ?? "";
      for (const line of lines) sink.write(tag + line + "\n");
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
}

/** Windows 上 go run / pnpm 都会再生子进程，必须按进程树结束，否则端口一直占着。 */
function stopChild(child) {
  if (!child || child.exitCode !== null || child.killed) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  child.kill("SIGTERM");
}

/** 首次运行生成 .env.local：随机密钥只在开发用，文件已被 .gitignore 忽略。 */
function ensureEnvFile() {
  if (existsSync(ENV_FILE)) return { created: false };
  const content = [
    "# 本机调试配置，已被 .gitignore 忽略（pnpm dev:all 首次运行生成，可以按需改）。",
    "# 库：调试阶段用本机 PostgreSQL；用 docker 起的库时把端口改成 5432。",
    "DATABASE_URL=postgres://onp:onp@127.0.0.1:5433/onp?sslmode=disable",
    "JWT_SECRET=" + randomBytes(32).toString("hex"),
    "CURSOR_SECRET=" + randomBytes(32).toString("hex"),
    "BOOTSTRAP_ADMIN_USERNAME=admin",
    "BOOTSTRAP_ADMIN_PASSWORD=" + randomBytes(15).toString("base64url"),
    "BOOTSTRAP_ADMIN_EMAIL=admin@example.com",
    "# 后端目录与库的数据目录/二进制目录（默认取本仓库的兄弟目录与本机记录）。",
    "# ONP_BACKEND_DIR=../ONP-backend",
    "# ONP_PG_DATA=../.local-pg",
    "# ONP_PG_BIN=C:/path/to/postgresql/bin",
    "# 前端代理与后端监听共用的地址。",
    "# API_UPSTREAM=http://127.0.0.1:8080",
    "",
  ].join("\n");
  writeFileSync(ENV_FILE, content);
  return { created: true };
}

async function main() {
  const state = ensureEnvFile();
  if (state.created) {
    console.log("[env] 已生成 " + ENV_FILE + "（随机密钥，仅本机调试）");
    console.log("[env] 看一眼 env 后重新运行 pnpm dev:all；改动会在下次启动生效。");
    return;
  }

  const fileEnv = parseEnvFile(readFileSync(ENV_FILE, "utf8"));
  const env = { ...fileEnv, ...process.env };

  const backendDir = resolveBackendDir(ROOT, env);
  const apiBase = env.API_UPSTREAM ?? "http://127.0.0.1:8080";
  const apiUrl = new URL(apiBase);
  const apiPort = Number(apiUrl.port === "" ? 80 : apiUrl.port);
  // 后端监听与前端代理必须是同一个端口：以 API_UPSTREAM 为准，写进后端的 LISTEN_ADDR。
  env.LISTEN_ADDR = env.LISTEN_ADDR ?? ":" + apiPort;

  if (await portOpen(apiPort, apiUrl.hostname)) {
    throw new Error(
      "后端端口 " +
        apiPort +
        " 已被占用：先结束旧进程（Windows 用 Get-NetTCPConnection -LocalPort " +
        apiPort +
        "）",
    );
  }
  if (await portOpen(WEB_PORT, "localhost")) {
    throw new Error("前端端口 " + WEB_PORT + " 已被占用：先结束旧的 Vite 进程");
  }

  const db = parseDatabaseUrl(env.DATABASE_URL ?? "");
  if (!env.DATABASE_URL) throw new Error(".env.local 缺少 DATABASE_URL");
  if (!env.JWT_SECRET || !env.CURSOR_SECRET)
    throw new Error(".env.local 缺少 JWT_SECRET / CURSOR_SECRET");
  if (!env.BOOTSTRAP_ADMIN_PASSWORD) throw new Error(".env.local 缺少 BOOTSTRAP_ADMIN_PASSWORD");

  await ensurePostgres(env, db);

  const children = [];
  let stopping = false;
  const shutdown = (code) => {
    if (stopping) return;
    stopping = true;
    for (const { child } of children) stopChild(child);
    process.exit(code);
  };
  process.on("SIGINT", () => shutdown(0));
  process.on("SIGTERM", () => shutdown(0));

  const start = (name, command, args, cwd) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    prefixOutput(name, child);
    child.on("exit", (code) => {
      if (stopping) return;
      console.error("[" + name + "] 退出来了（code " + code + "），一并收掉另一半");
      shutdown(code === 0 ? 1 : (code ?? 1));
    });
    children.push({ name, child });
    return child;
  };

  console.log("[api] 启动后端 " + backendDir + "（go run ./cmd/onp）");
  start("api", "go", ["run", "./cmd/onp"], backendDir);

  console.log("[web] 启动前端 " + WEB_URL);
  // Windows 的 pnpm 是 .cmd 垫片：Node 24 起必须经 shell 才能执行，这里显式交给 cmd.exe，
  // 只用固定字符串作参数，不拼用户输入（传 args + shell:true 会触发 DEP0190）。
  if (process.platform === "win32") {
    start(
      "web",
      process.env.ComSpec ?? "cmd.exe",
      ["/d", "/s", "/c", "pnpm --filter @onp/web dev"],
      ROOT,
    );
  } else {
    start("web", "pnpm", ["--filter", "@onp/web", "dev"], ROOT);
  }

  console.log("[wait] 等后端 /healthz（首次 go build 可能几十秒）");
  if (!(await waitForHttp(apiUrl.origin + "/healthz", 240000))) {
    throw new Error("后端没有在 240 秒内就绪，看上面 [api] 的日志");
  }
  console.log("[wait] 等前端就绪");
  if (!(await waitForHttp(WEB_URL, 120000))) {
    throw new Error("前端没有在 120 秒内就绪，看上面 [web] 的日志");
  }

  console.log("");
  console.log("调试栈已就绪：");
  console.log("  前端  " + WEB_URL);
  console.log("  后端  " + apiUrl.origin + "（/healthz 探活）");
  console.log("  库    " + db.host + ":" + db.port);
  console.log(
    "管理员  " +
      (env.BOOTSTRAP_ADMIN_USERNAME ?? "admin") +
      "（首启用 BOOTSTRAP_ADMIN_PASSWORD 创建；库里已有管理员时密码以库中为准）",
  );
  console.log("Ctrl+C 结束三个进程。");
}

if (isMain(import.meta.url)) {
  main().catch((error) => {
    console.error("[dev:all] " + (error instanceof Error ? error.message : String(error)));
    process.exit(1);
  });
}
