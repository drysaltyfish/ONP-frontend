#!/usr/bin/env node
/**
 * 依赖技能守门：pnpm 会在 install 时提示链接依赖自带的 agent skills（包里的 skills/ 目录）。
 * 批准等于把第三方写的提示词放进每个会话的上下文，所以本仓库一律拒链（AGENTS.md 的环境事实）。
 *
 * 规则：任何一个工作区包链接到的依赖，只要带 skills，就必须在 pnpm-workspace.yaml 的
 * permissions.<pkg>.skills: false 里显式拒绝；没有条目、写成 true、或只写了别的键，都报红。
 * 为什么要有这一步：这条约定曾经只写在文档里，依赖移除时配置块被一起删掉，指针空掉也没有
 * 任何一步会失败（docs/pitfalls.md 第 8 条）。检查范围是已链接进 node_modules 的包，
 * .pnpm store 里的残留不算，所以 CI 必须先 install 再跑本脚本。
 * 违规即非零退出，由 pnpm lint 与 CI 拦截。
 * 用法：node scripts/check-skills.mjs [--root <dir>]，--root 只给自测夹具用。
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { isMain, parseRoot } from "./tooling.mjs";

/** 取出 permissions: 块里的包名与 skills 开关；YAML 只解析这一小块，不引依赖。 */
function readPermissions(root) {
  const path = join(root, "pnpm-workspace.yaml");
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return { known: false, entries: new Map() };
  }

  const entries = new Map();
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => /^permissions:\s*(#.*)?$/.test(line));
  if (start === -1) return { known: true, entries };

  let current = null;
  for (const line of lines.slice(start + 1)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const indent = line.length - line.trimStart().length;
    if (indent === 0) break;

    if (indent === 2) {
      const match = /^\s{2}(?:"([^"]+)"|'([^']+)'|([^:#]+?))\s*:\s*$/.exec(line);
      current = match === null ? null : (match[1] ?? match[2] ?? match[3]).trim();
      if (current !== null && !entries.has(current)) entries.set(current, { skills: undefined });
      continue;
    }

    if (current === null) continue;
    const skills = /^\s+skills:\s*(true|false)\s*(#.*)?$/.exec(line);
    if (skills !== null) entries.get(current).skills = skills[1] === "true";
  }

  return { known: true, entries };
}

/** 工作区包所在目录：根、apps/* 与 packages/*。 */
function workspaceDirs(root) {
  const dirs = [root];
  for (const group of ["apps", "packages"]) {
    const base = join(root, group);
    let entries;
    try {
      entries = readdirSync(base);
    } catch {
      continue;
    }
    for (const entry of entries) {
      const dir = join(base, entry);
      try {
        if (statSync(dir).isDirectory()) dirs.push(dir);
      } catch {
        // 悬空链接不是本门禁的问题，跳过。
      }
    }
  }
  return dirs;
}

/** node_modules 下已链接的包（含 @scope/name 一层）；.pnpm 与 .bin 跳过。 */
function linkedPackages(nodeModules) {
  const found = [];
  for (const entry of readdirSync(nodeModules)) {
    if (entry.startsWith(".")) continue;
    const dir = join(nodeModules, entry);
    if (entry.startsWith("@")) {
      let children;
      try {
        children = readdirSync(dir);
      } catch {
        continue;
      }
      for (const child of children)
        found.push({ name: entry + "/" + child, dir: join(dir, child) });
      continue;
    }
    found.push({ name: entry, dir });
  }
  return found;
}

/** 目录里（两层内）有没有 Markdown 技能文件；skills/SKILL.md 与 skills/<name>/SKILL.md 都算。 */
function hasSkillDocs(dir, depth = 0) {
  if (depth > 2) return false;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (hasSkillDocs(path, depth + 1)) return true;
      continue;
    }
    if (/\.md$/i.test(entry.name)) return true;
  }
  return false;
}

export function checkSkills(root) {
  const problems = [];
  const facts = { roots: 0, packages: 0, withSkills: [], denied: 0 };
  const { known, entries } = readPermissions(root);
  if (!known) {
    problems.push("pnpm-workspace.yaml 不可读，无法核对技能拒链策略");
    return { problems, facts };
  }

  /** 同一个包可能被多个工作区包链接，按包名去重后只核一次。 */
  const candidates = new Map();
  for (const dir of workspaceDirs(root)) {
    const nodeModules = join(dir, "node_modules");
    if (!existsSync(nodeModules)) continue;
    facts.roots += 1;
    for (const pkg of linkedPackages(nodeModules)) {
      if (candidates.has(pkg.name)) continue;
      if (!hasSkillDocs(join(pkg.dir, "skills"))) continue;
      candidates.set(pkg.name, pkg.dir);
      facts.withSkills.push(pkg.name);
    }
  }
  facts.packages = candidates.size;

  for (const name of candidates.keys()) {
    const entry = entries.get(name);
    if (entry !== undefined && entry.skills === false) {
      facts.denied += 1;
      continue;
    }
    problems.push(
      name +
        ' 带 agent skills 但没有显式拒绝：在 pnpm-workspace.yaml 里写 permissions."' +
        name +
        '".skills: false，并说明为什么需要这个依赖（约定第 11 条）',
    );
  }

  return { problems, facts };
}

if (isMain(import.meta.url)) {
  const { problems, facts } = checkSkills(parseRoot(process.argv.slice(2)));

  if (problems.length > 0) {
    console.error("技能守门失败：");
    for (const problem of problems) console.error("  " + problem);
    process.exit(1);
  }

  console.log(
    "技能守门通过：扫描 " +
      facts.roots +
      " 个 node_modules，带 skills 的依赖 " +
      facts.packages +
      " 个（已显式拒绝 " +
      facts.denied +
      " 个）。",
  );
}
