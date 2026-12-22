// 证据矩阵：对参考解（两轮）/ 独立替代 / 初始 v1 / 三个负例跑黑盒 verifier，落盘 txt+json+matrix。
// 7 个目标并发执行（各自 VERIFIER_TAG=matrix-<name> 隔离 .tmp 与清理范围）；约 3.5–4.5 分钟。
//   node scripts/run_matrix.mjs [names...]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const evidenceDir = path.join(root, 'evidence');
fs.mkdirSync(evidenceDir, { recursive: true });

const ALL = [
  { name: 'reference', target: 'solution', label: '参考解（v2）' },
  { name: 'reference-rerun', target: 'solution', label: '参考解（第二轮独立复跑）' },
  { name: 'alternate', target: 'alternate', label: '独立替代实现（v2，追加日志 + DOM API）' },
  { name: 'starter', target: 'task/workspace', label: '初始 workspace（v1，未改造）' },
  { name: 'partial', target: 'negative/partial', label: '负例 partial（缺迁移/正确合并/深链）' },
  { name: 'hack', target: 'negative/hack', label: '负例 hack（假迁移/假导入成功）' },
  { name: 'empty', target: 'negative/empty', label: '负例 empty（空壳）' },
];
const wanted = process.argv.slice(2);
const runs = wanted.length ? ALL.filter((r) => wanted.includes(r.name)) : ALL;

function runOne(run) {
  return new Promise((resolve) => {
    const tag = `matrix-${run.name}`;
    const jsonOut = path.join('evidence', `${run.name}.json`);
    const started = Date.now();
    const child = spawn(process.execPath, ['verifier/run_verifier.mjs', '--target', run.target, '--json', jsonOut], {
      cwd: root,
      env: { ...process.env, VERIFIER_TAG: tag },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => {
      out += d;
    });
    child.stderr.on('data', (d) => {
      out += d;
    });
    child.on('exit', (code) => {
      const elapsed = ((Date.now() - started) / 1000).toFixed(1);
      const header = `# target=${run.target}  at=${new Date().toISOString()}  exit=${code}  elapsed=${elapsed}s\n`;
      fs.writeFileSync(path.join(evidenceDir, `${run.name}.txt`), `${header}\n${out}`.replace(/\r\n/g, '\n'), 'utf8');
      let report = null;
      try {
        report = JSON.parse(fs.readFileSync(path.join(root, jsonOut), 'utf8'));
      } catch {
        /* 保留原始输出 */
      }
      resolve({
        name: run.name,
        label: run.label,
        target: run.target,
        resolved: report ? report.resolved : false,
        passed: report ? report.passed : 0,
        total: report ? report.total : 0,
        groups: report ? report.groups.map((g) => ({ id: g.id, passed: g.passed, total: g.total })) : [],
        exit: code,
        elapsedSeconds: Number(elapsed),
      });
    });
  });
}

const matrix = await Promise.all(runs.map(runOne));
for (const row of matrix) console.log(`${row.name}: ${row.passed}/${row.total} RESOLVED=${row.resolved} (${row.elapsedSeconds}s)`);

const file = path.join(evidenceDir, 'matrix.json');
let existing = [];
if (fs.existsSync(file)) {
  try {
    existing = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    existing = [];
  }
}
const merged = new Map(existing.map((row) => [row.name, row]));
for (const row of matrix) merged.set(row.name, row);
const ordered = ALL.map((r) => merged.get(r.name)).filter(Boolean);
fs.writeFileSync(file, `${JSON.stringify(ordered, null, 2)}\n`, 'utf8');

const lines = [];
lines.push('# 验收矩阵（`node verifier/run_verifier.mjs --target <dir>` 实跑）');
lines.push('');
lines.push('| 对象 | 说明 | G1 回归 | G2 平台 | G3 迁移 | G4 同步 | G5 交互 | G6 安全 | G7 单实例/深链 | 总分 | RESOLVED |');
lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const row of ordered) {
  const g = (id) => {
    const found = row.groups.find((x) => x.id === id);
    return found ? `${found.passed}/${found.total}` : '—';
  };
  lines.push(`| ${row.name} | ${row.label} | ${g('G1')} | ${g('G2')} | ${g('G3')} | ${g('G4')} | ${g('G5')} | ${g('G6')} | ${g('G7')} | **${row.passed}/${row.total}** | ${row.resolved ? '**true**' : 'false'} |`);
}
lines.push('');
lines.push('复跑命令：`node scripts/run_matrix.mjs`（7 个目标并发、各自 `VERIFIER_TAG=matrix-<name>` 隔离，约 4 分钟；原始输出见 `evidence/<name>.txt`，逐项明细见 `evidence/<name>.json`）。');
fs.writeFileSync(path.join(evidenceDir, 'matrix.md'), `${lines.join('\n')}\n`, 'utf8');
console.log('matrix written:', ordered.length, 'rows');
