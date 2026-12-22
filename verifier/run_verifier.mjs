#!/usr/bin/env node
// 檐下 v2 黑盒验收器（Electron + Playwright，隐藏窗口；不读候选源码、不依赖候选自测）。
//   node verifier/run_verifier.mjs --target solution [--json evidence/reference.json] [--group G4] [--verbose]
// 退出码：0 = 全部通过（RESOLVED: true）；1 = 存在失败；2 = 用法/环境错误。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { electronPath, repoRoot, TMP_TAG } from './lib/harness.mjs';

import g1 from './checks/g1_regression.mjs';
import g2 from './checks/g2_platform.mjs';
import g3 from './checks/g3_migration.mjs';
import g4 from './checks/g4_sync.mjs';
import g5 from './checks/g5_responsive_a11y.mjs';
import g6 from './checks/g6_security.mjs';
import g7 from './checks/g7_instance_deeplink.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const has = (name) => args.includes(name);

const targetArg = opt('--target');
if (!targetArg) {
  console.error('用法：node verifier/run_verifier.mjs --target <候选应用目录> [--json <输出>] [--group G1..G7] [--verbose]');
  process.exit(2);
}
const target = path.resolve(process.cwd(), targetArg);
if (!fs.existsSync(path.join(target, 'package.json'))) {
  console.error(`候选目录缺少 package.json：${target}`);
  process.exit(2);
}
const jsonOut = opt('--json');
const onlyGroup = opt('--group');
const verbose = has('--verbose');
const keep = has('--keep');

const ALL = [g1, g2, g3, g4, g5, g6, g7];
const groups = onlyGroup ? ALL.filter((g) => g.id === onlyGroup || g.id === onlyGroup.toUpperCase()) : ALL;
if (!groups.length) {
  console.error(`未知分组：${onlyGroup}（可选 G1..G7）`);
  process.exit(2);
}

function log(line = '') {
  process.stdout.write(`${line}\n`);
}

function cleanTmp() {
  if (keep) return;
  const tmpRoot = path.join(repoRoot, '.tmp');
  if (!fs.existsSync(tmpRoot)) return;
  for (const entry of fs.readdirSync(tmpRoot)) {
    if (TMP_TAG ? !entry.startsWith(`verifier-${TMP_TAG}`) : !/^verifier-/.test(entry)) continue;
    try {
      fs.rmSync(path.join(tmpRoot, entry), { recursive: true, force: true });
    } catch {
      /* 忽略清理失败 */
    }
  }
}

const startedAt = new Date();
const t0 = Date.now();
const results = [];
const ctx = { target };

log('檐下 v2 黑盒验收（Electron 桌面端 · 跨端适配）');
log(`目标：${target}`);
log(`时间：${startedAt.toISOString()}`);
log(`环境：node ${process.version} / ${process.platform} ${process.arch} / electron ${path.basename(electronPath)}`);
log('');

for (const group of groups) {
  log(`── ${group.id} · ${group.title} ──`);
  let setupError = null;
  try {
    if (group.setup) await group.setup(ctx);
  } catch (error) {
    setupError = error;
    log(`  [setup 失败] ${error && error.message ? error.message : error}`);
  }
  for (const check of group.checks) {
    const c0 = Date.now();
    let ok = false;
    let error = null;
    if (setupError) {
      error = `setup 失败：${setupError.message || setupError}`;
    } else {
      try {
        const run = Promise.resolve().then(() => check.fn());
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('检查超时（45s）')), 45000));
        await Promise.race([run, timeout]);
        ok = true;
      } catch (e) {
        error = e && e.message ? e.message : String(e);
      }
    }
    const ms = Date.now() - c0;
    results.push({ group: group.id, id: check.id, name: check.name, ok, ms, error });
    if (ok) {
      log(`  PASS  ${check.id}  ${check.name}  (${ms}ms)`);
    } else {
      log(`  FAIL  ${check.id}  ${check.name}  (${ms}ms)`);
      log(`        ${String(error).split('\n')[0].slice(0, 400)}`);
      if (verbose && error) log(`        ${String(error).split('\n').slice(1, 4).join('\n        ')}`);
    }
  }
  try {
    if (group.teardown) await group.teardown(ctx);
  } catch (error) {
    log(`  [teardown 警告] ${error && error.message ? error.message : error}`);
  }
  log('');
}

cleanTmp();

const passed = results.filter((r) => r.ok).length;
const total = results.length;
const totalAll = ALL.reduce((sum, g) => sum + g.checks.length, 0);
// 只有全量 7 组 62 项全部通过才 RESOLVED: true；--group 子集运行只用于调试，永不置 resolved。
const partialRun = total < totalAll;
const resolved = !partialRun && total === totalAll && passed === totalAll;
const durationMs = Date.now() - t0;

log('── 汇总 ──');
for (const group of groups) {
  const rows = results.filter((r) => r.group === group.id);
  if (!rows.length) continue;
  log(`  ${group.id}  ${rows.filter((r) => r.ok).length}/${rows.length}  ${group.title}`);
}
if (partialRun) {
  log(`  GROUP: ${passed}/${total}（--group 子集运行，仅调试；整题判定需全量 ${totalAll} 项）`);
  log(`  SCORE: ${passed}/${total}`);
  log(`  RESOLVED: false（子集运行不代表整题通过）`);
} else {
  log(`  SCORE: ${passed}/${total}`);
  log(`  RESOLVED: ${resolved}`);
}
log(`  耗时: ${(durationMs / 1000).toFixed(1)}s`);

const report = {
  tool: 'yanxia-verifier',
  task: 'clawhunt-22429',
  target,
  startedAt: startedAt.toISOString(),
  durationMs,
  partial: partialRun,
  total,
  passed,
  failed: total - passed,
  resolved,
  groups: groups.map((group) => {
    const rows = results.filter((r) => r.group === group.id);
    return {
      id: group.id,
      title: group.title,
      passed: rows.filter((r) => r.ok).length,
      total: rows.length,
      checks: rows.map((r) => ({ id: r.id, name: r.name, status: r.ok ? 'PASS' : 'FAIL', ms: r.ms, error: r.error })),
    };
  }),
};
if (jsonOut) {
  const file = path.resolve(process.cwd(), jsonOut);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  log(`  JSON: ${file}`);
}
process.exit(resolved || (partialRun && passed === total) ? 0 : 1);
