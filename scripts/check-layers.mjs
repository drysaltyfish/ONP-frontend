#!/usr/bin/env node
/**
 * 分层守门，两条规则：
 * 1. 共享展示层（components/**）与网格模块（grid/**）不得 import features/** —— 目录边界见 docs/adr/0003，网格下沉见 docs/adr/0006。
 * 2. src/** 不得 import tests/** —— 生产源码不依赖测试目录，夹具要放进模块（约定第 1 条与第 6 条）。
 * 违规即非零退出，由 pnpm lint 与 CI 拦截。
 * 用法：node scripts/check-layers.mjs [--root <dir>]，`--root` 只给自测夹具用。
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

import { isMain, isSourceFile, parseRoot, stripComments, walkFiles } from "./tooling.mjs";

const GUARDED_DIRS = ["components", "grid"];
const IMPORT_PATTERN = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']([^"']+)["']/g;

function within(target, dir) {
  return (target + sep).startsWith(dir + sep);
}

/** 把 import 说明符解析成绝对路径；包名与 URL 不在本规则范围内，返回 null。 */
function resolveSpecifier(specifier, fromPath, src) {
  if (specifier.startsWith("@/")) return join(src, specifier.slice(2));
  if (specifier.startsWith(".")) return resolve(dirname(fromPath), specifier);
  return null;
}

export function checkLayers(root) {
  const src = join(root, "apps", "web", "src");
  const tests = join(root, "apps", "web", "tests");
  const features = join(src, "features");
  const problems = [];

  let files;
  try {
    files = walkFiles(src, { match: isSourceFile });
  } catch {
    return { problems: ["源目录不可读：" + src], facts: { scanned: 0, guarded: 0 } };
  }
  if (files.length === 0) problems.push("没有扫描到任何源文件：" + src);

  let guarded = 0;
  for (const item of files) {
    const guardedFile = GUARDED_DIRS.some((dir) => within(item.path, join(src, dir)));
    if (guardedFile) guarded += 1;
    const lines = stripComments(readFileSync(item.path, "utf8")).split("\n");
    lines.forEach((line, index) => {
      IMPORT_PATTERN.lastIndex = 0;
      for (const match of line.matchAll(IMPORT_PATTERN)) {
        const specifier = match[1];
        if (specifier === undefined) continue;
        const target = resolveSpecifier(specifier, item.path, src);
        if (target === null) continue;
        const position = item.rel + ":" + (index + 1);
        if (within(target, tests)) {
          problems.push(position + " [src-imports-tests] 生产源码不得 import tests/：" + specifier);
        }
        if (guardedFile && within(target, features)) {
          problems.push(position + " [layer-import] 不得 import features/：" + specifier);
        }
      }
    });
  }

  return { problems, facts: { scanned: files.length, guarded } };
}

if (isMain(import.meta.url)) {
  const { problems, facts } = checkLayers(parseRoot(process.argv.slice(2)));
  if (problems.length > 0) {
    console.error("分层守门失败：");
    for (const problem of problems) console.error("  " + problem);
    process.exit(1);
  }
  console.log(
    "分层守门通过（扫描 " +
      facts.scanned +
      " 个源文件，其中 " +
      facts.guarded +
      " 个受 features 边界约束）。",
  );
}
