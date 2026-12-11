/**
 * 守门脚本的共享工具：目录遍历、去注释扫描、`--root` 参数与入口守卫。
 * 四个脚本原先各自带一份 walk 与去注释扫描，跳过规则与报错行号容易走样（约定第 0 条与第 12 条）。
 */
import { readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const DEFAULT_ROOT = fileURLToPath(new URL("..", import.meta.url));

/** 源文件判定：只看实现文件，测试与声明不算。 */
export function isSourceFile(entry) {
  return /\.(ts|tsx)$/.test(entry) && !/\.(test|spec)\.tsx?$/.test(entry);
}

function stripLine(line, state) {
  let out = "";
  let rest = line;
  for (;;) {
    if (state.inBlock) {
      const end = rest.indexOf("*/");
      if (end === -1) return out;
      rest = rest.slice(end + 2);
      state.inBlock = false;
      continue;
    }
    const block = rest.indexOf("/*");
    const slashes = rest.indexOf("//");
    if (slashes !== -1 && (block === -1 || slashes < block)) {
      return out + rest.slice(0, slashes);
    }
    if (block === -1) return out + rest;
    out += rest.slice(0, block);
    rest = rest.slice(block + 2);
    state.inBlock = true;
  }
}

/** 去注释但保留换行：报错行号仍按原文件算。 */
export function stripComments(text) {
  const state = { inBlock: false };
  return text
    .split("\n")
    .map((line) => stripLine(line, state))
    .join("\n");
}

/**
 * 递归列文件，返回 { path, rel }；rel 一律用 "/" 分隔，与文档里的路径写法一致。
 * `skipDirs` 按目录名整棵跳过，`match` 收到文件名与相对路径；目录不可读时抛给调用方处理。
 */
export function walkFiles(dir, options = {}) {
  const { from = "", skipDirs = new Set(), match = () => true } = options;
  const found = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const rel = from === "" ? entry : from + "/" + entry;
    if (statSync(path).isDirectory()) {
      if (!skipDirs.has(entry)) {
        found.push(...walkFiles(path, { from: rel, skipDirs, match }));
      }
    } else if (match(entry, rel)) {
      found.push({ path, rel });
    }
  }
  return found;
}

/** 解析 --root；缺参数直接以 2 退出，与既有脚本的用法一致。 */
export function parseRoot(argv, fallback = DEFAULT_ROOT) {
  const index = argv.indexOf("--root");
  if (index === -1) return fallback;
  const value = argv[index + 1];
  if (!value) {
    console.error("--root 需要一个目录参数");
    process.exit(2);
  }
  return resolve(value);
}

/** 入口守卫：脚本被自测 import 时不执行 main。 */
export function isMain(importMetaUrl) {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  return pathToFileURL(resolve(entry)).href === importMetaUrl;
}
