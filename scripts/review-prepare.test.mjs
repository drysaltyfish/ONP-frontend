import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { parseArgs, prepareReview, reviewDirName } from "./review-prepare.mjs";

function git(cwd, args) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function tempRepo() {
  const dir = mkdtempSync(join(tmpdir(), "onp-review-"));
  git(dir, ["init", "-q"]);
  git(dir, ["config", "user.email", "review@example.com"]);
  git(dir, ["config", "user.name", "review"]);
  writeFileSync(join(dir, "a.txt"), "one\n");
  git(dir, ["add", "a.txt"]);
  git(dir, ["commit", "-q", "-m", "base"]);
  writeFileSync(join(dir, "a.txt"), "two\n");
  git(dir, ["commit", "-q", "-am", "change"]);
  return dir;
}

test("参数：基线必填，out 与 allow-dirty 可组合", () => {
  assert.deepEqual(parseArgs(["main"]), { base: "main", out: null, allowDirty: false });
  assert.deepEqual(parseArgs(["main", "--out", ".scratch/x", "--allow-dirty"]), {
    base: "main",
    out: ".scratch/x",
    allowDirty: true,
  });
  assert.throws(() => parseArgs([]), /用法/);
  assert.throws(() => parseArgs(["main", "other"]), /只接受一个基线/);
  assert.throws(() => parseArgs(["main", "--out"]), /需要一个目录/);
});

test("目录名去掉分支里的斜杠，保留短 sha", () => {
  assert.equal(reviewDirName("feat/m2-w3", "5c66f6f1234567"), "feat-m2-w3-5c66f6f");
  assert.equal(reviewDirName("HEAD", "abcdef0123"), "HEAD-abcdef0");
});

test("干净仓库生成 diff、提交与改动清单", () => {
  const dir = tempRepo();
  try {
    const result = prepareReview({ root: dir, base: "HEAD~1", out: ".review-out" });
    assert.equal(result.commits, 1);
    assert.ok(existsSync(join(dir, ".review-out", "diff.patch")));
    const diff = readFileSync(join(dir, ".review-out", "diff.patch"), "utf8");
    assert.match(diff, /\+two/);
    assert.match(readFileSync(join(dir, ".review-out", "changed-files.txt"), "utf8"), /a\.txt/);
    assert.match(readFileSync(join(dir, ".review-out", "README.md"), "utf8"), /工作区：干净/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("工作区不干净时拒绝，除非显式 allow-dirty", () => {
  const dir = tempRepo();
  try {
    writeFileSync(join(dir, "b.txt"), "dirty\n");
    assert.throws(
      () => prepareReview({ root: dir, base: "HEAD~1", out: ".review-out" }),
      /工作区不干净/,
    );
    const result = prepareReview({
      root: dir,
      base: "HEAD~1",
      out: ".review-out",
      allowDirty: true,
    });
    assert.ok(result.head.length > 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("空 diff 报错而不是写出空材料", () => {
  const dir = tempRepo();
  try {
    assert.throws(
      () => prepareReview({ root: dir, base: "HEAD", out: ".review-out" }),
      /diff 为空/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
