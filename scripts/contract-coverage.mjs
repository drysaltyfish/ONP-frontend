#!/usr/bin/env node
/**
 * 覆盖账本：从生成物读出全部操作，与入库的对账文件（contract-coverage.json）比对，
 * 只打印覆盖率，不设阈值（见 docs/agents/contract-coverage.md）。
 *
 * 只读仓库内文件：不 fetch、不访问后端、不重新生成。
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const HTTP_METHODS = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);

function assertUniqueKeys(operations) {
  const seen = new Set();
  for (const operation of operations) {
    if (seen.has(operation.key)) {
      throw new Error("生成物里出现重复的操作键：" + operation.key);
    }
    seen.add(operation.key);
  }
}

/**
 * 解析 openapi-typescript 生成的 paths 接口，产出操作清单。
 *
 * 有 operationId 时 operationId 就是键；没有时用「方法 + 路径」合成稳定键。
 * 生成物把有名字的操作写成 `get: operations["名字"]`，没有名字写成 `get: { ... }`，
 * 因此不需要读 spec 也能区分两者。
 */
export function parseOperations(source) {
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex((line) => /^export interface paths \{$/.test(line));
  if (start === -1) throw new Error("生成物里找不到 export interface paths");

  const operations = [];
  let path = null;
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.startsWith("}")) break;

    const pathMatch = /^ {4}"([^"]+)": \{$/.exec(line);
    if (pathMatch) {
      path = pathMatch[1];
      continue;
    }

    const methodMatch = /^ {8}([a-z]+): (never|operations\["([^"]+)"\];|\{)$/.exec(line);
    if (!methodMatch || path === null) continue;
    const [, method, value, operationId] = methodMatch;
    if (!HTTP_METHODS.has(method) || value === "never") continue;

    operations.push({
      key: operationId ?? method.toUpperCase() + " " + path,
      method: method.toUpperCase(),
      path,
      operationId: operationId ?? null,
      synthesized: operationId === undefined,
    });
  }

  if (operations.length === 0) throw new Error("生成物里没有读到任何操作");
  assertUniqueKeys(operations);
  return operations;
}
const STATES = new Set(["implemented", "planned", "blocked"]);

/**
 * 账本与生成物对账：三态计数、缺行、多行、无效状态。
 * implemented 必须写消费点，planned 写工单号，blocked 写等的是哪项后端能力；ref 不允许为空。
 * implemented 的消费点还会在命令行里核对成存在的文件——「有调用方」是可验证的（docs/agents/contract-coverage.md）。
 */
export function reconcile(operations, ledger) {
  const counts = { implemented: 0, planned: 0, blocked: 0 };
  /** implemented 的消费点，供调用方核对文件是否存在。 */
  const implemented = [];
  const missing = [];
  const extra = [];
  const problems = [];
  const generated = new Set(operations.map((operation) => operation.key));

  for (const operation of operations) {
    const entry = ledger.get(operation.key);
    if (!entry) {
      missing.push(operation.key);
      problems.push("账本缺少操作（生成物里有、账本里没有）：" + operation.key);
      continue;
    }
    if (!STATES.has(entry.state)) {
      problems.push(
        "账本状态无效（" +
          operation.key +
          "）：" +
          String(entry.state) +
          "，只允许 implemented / planned / blocked",
      );
      continue;
    }
    if (typeof entry.ref !== "string" || entry.ref.trim() === "") {
      problems.push("账本条目缺少 ref（工单号或原因）：" + operation.key);
      continue;
    }
    counts[entry.state] += 1;
    if (entry.state === "implemented") implemented.push({ key: operation.key, ref: entry.ref });
  }

  for (const key of ledger.keys()) {
    if (!generated.has(key)) {
      extra.push(key);
      problems.push("账本多出操作（生成物里没有）：" + key);
    }
  }

  return { counts, missing, extra, problems, implemented, total: operations.length };
}

/** 覆盖率一行；只打印，不设阈值。 */
export function formatCoverage(report, total) {
  const { counts } = report;
  return (
    "覆盖 " +
    counts.implemented +
    "/" +
    total +
    "（已实现 " +
    counts.implemented +
    " / 计划 " +
    counts.planned +
    " / 阻塞 " +
    counts.blocked +
    "）"
  );
}

/** 读账本：顶层 operations 对象，每个键一个三态条目。 */
export function parseLedger(source) {
  let data;
  try {
    data = JSON.parse(source);
  } catch (error) {
    throw new Error("账本不是合法 JSON：" + error.message);
  }
  const operations = data?.operations;
  if (!operations || typeof operations !== "object" || Array.isArray(operations)) {
    throw new Error("账本缺少 operations 对象");
  }

  const ledger = new Map();
  for (const [key, entry] of Object.entries(operations)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      ledger.set(key, { state: undefined, ref: undefined });
      continue;
    }
    ledger.set(key, { state: entry.state, ref: entry.ref });
  }
  return ledger;
}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const value = argv[index + 1];
    if (arg === "--generated" || arg === "--ledger") {
      if (!value) throw new Error(arg + " 缺少路径");
      options[arg.slice(2)] = value;
      index += 1;
      continue;
    }
    throw new Error("未知参数：" + arg);
  }
  return options;
}

export function main(argv) {
  try {
    const options = parseArgs(argv);
    const generatedPath = resolve(ROOT, options.generated ?? "packages/api-types/src/generated.ts");
    const ledgerPath = resolve(ROOT, options.ledger ?? "contract-coverage.json");
    const operations = parseOperations(readFileSync(generatedPath, "utf8"));
    const ledger = parseLedger(readFileSync(ledgerPath, "utf8"));
    const report = reconcile(operations, ledger);
    const synthesized = operations.filter((operation) => operation.synthesized).length;

    console.log(formatCoverage(report, operations.length));
    console.log(
      "键：操作名 " +
        (operations.length - synthesized) +
        " / 合成 " +
        synthesized +
        "（无 operationId 时用「方法 + 路径」）",
    );
    for (const problem of report.problems) console.log(problem);

    // 「已实现」的定义是有调用方：消费点必须是一个存在的文件。
    const stale = report.implemented.filter((entry) => !existsSync(resolve(ROOT, entry.ref)));
    for (const entry of stale) {
      console.log("消费点不存在：" + entry.key + " → " + entry.ref);
    }
    return report.problems.length === 0 && stale.length === 0 ? 0 : 1;
  } catch (error) {
    console.error("覆盖对账失败：" + error.message);
    return 1;
  }
}

const isMain =
  process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isMain) process.exitCode = main(process.argv.slice(2));
