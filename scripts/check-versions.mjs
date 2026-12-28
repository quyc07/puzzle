#!/usr/bin/env node
/**
 * 校验静态资源的缓存版本号（?v=N）。
 *
 * 1. 页面与入口脚本里引用的本地 js/css 资源必须存在、必须带 `?v=N`，
 *    且版本号是正整数；
 * 2. 相对 git HEAD 改动过的资源，它每一处引用上的版本号都必须已经递增。
 *
 * 用法：npm run check:versions
 * 不在 git 仓库里（或还没有 HEAD）时只做第 1 项检查。
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REFERRERS = [
  "index.html",
  "maze.html",
  "puzzle.html",
  "src/app.js",
  "src/puzzle-app.js",
  "src/puzzle.js",
];
const VERSIONED_REF = /["'`]\.\/([\w./-]+\.(?:js|css))\?v=(\d+)["'`]/g;
const PLAIN_REF = /["'`]\.\/([\w./-]+\.(?:js|css))["'`]/g;

function resolveAsset(referrer, specifier) {
  return path.posix.normalize(path.posix.join(path.posix.dirname(referrer), specifier));
}

function collectRefs(file) {
  const source = readFileSync(path.join(root, file), "utf8");
  const refs = [];
  const versioned = new Set();

  for (const match of source.matchAll(VERSIONED_REF)) {
    versioned.add(match[1]);
    refs.push({ referrer: file, asset: resolveAsset(file, match[1]), version: Number(match[2]) });
  }
  for (const match of source.matchAll(PLAIN_REF)) {
    if (!versioned.has(match[1])) {
      refs.push({ referrer: file, asset: resolveAsset(file, match[1]), version: null });
    }
  }
  return refs;
}

function git(args) {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

function headVersionOf(referrer, asset) {
  const source = git(["show", `HEAD:${referrer}`]);
  if (source === null) {
    return null;
  }
  for (const match of source.matchAll(VERSIONED_REF)) {
    if (resolveAsset(referrer, match[1]) === asset) {
      return Number(match[2]);
    }
  }
  return null;
}

const refs = REFERRERS.flatMap(collectRefs);
const errors = [];

for (const { referrer, asset, version } of refs) {
  if (!existsSync(path.join(root, asset))) {
    errors.push(`${referrer} 引用的 ./${asset} 不存在`);
    continue;
  }
  if (version === null) {
    errors.push(`${referrer} 引用 ./${asset} 时缺少 ?v=N 缓存版本号`);
  } else if (!Number.isInteger(version) || version < 1) {
    errors.push(`${referrer} 引用 ./${asset} 的版本号 ${version} 不是正整数`);
  }
}

const changedOutput = git(["diff", "--name-only", "HEAD"]);
if (changedOutput === null) {
  console.log("跳过版本号递增检查：当前不是 git 仓库或还没有 HEAD。");
} else {
  const changed = new Set(changedOutput.split("\n").map((line) => line.trim()).filter(Boolean));
  for (const { referrer, asset, version } of refs) {
    if (!changed.has(asset) || version === null) {
      continue;
    }
    const headVersion = headVersionOf(referrer, asset);
    if (headVersion !== null && version <= headVersion) {
      errors.push(
        `./${asset} 相对 HEAD 有改动，${referrer} 里的版本号需要从 v=${headVersion} 递增（当前 v=${version}）`,
      );
    }
  }
}

if (errors.length > 0) {
  console.error("资源版本号检查未通过：");
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

console.log(`资源版本号检查通过：${refs.length} 处引用`);
