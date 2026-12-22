// 生成证据：自测输出、参考解/替代/初始 workspace 截图、环境信息。
//   node scripts/run_evidence.mjs
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import {
  repoRoot, freshDir, rmDir, launch, close, sleep, click, clickRow, waitVisible, waitHidden,
  clickMenu, tid, writeTempFile,
} from '../verifier/lib/harness.mjs';
import { bundleB1 } from '../verifier/lib/fixtures.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const evidenceDir = path.join(repoRoot, 'evidence');
const shotDir = path.join(evidenceDir, 'screenshots');
fs.mkdirSync(shotDir, { recursive: true });
const require = createRequire(import.meta.url);
const electronVersion = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(repoRoot, 'node_modules', 'electron', 'package.json'), 'utf8')).version;
  } catch {
    return 'unknown';
  }
})();

/* ── 1. 自测输出 ────────────────────────────────────── */
const SHOTS_ONLY = process.argv.includes('--shots-only');
const suites = [
  ['starter-v1-tests', ['--test', 'task/workspace/tests/v1.test.mjs'], 'v1 初始 workspace 既有 10 项回归'],
  ['reference-selftests', ['--test', 'solution/tests/v1.test.mjs', 'solution/tests/v2.test.mjs'], '参考解：v1 回归 10 项 + v2 纯逻辑自测 14 项'],
  ['alternate-v1-tests', ['--test', 'alternate/tests/v1.test.mjs'], '独立替代实现：v1 回归 10 项'],
];
for (const [name, args, label] of suites) {
  if (SHOTS_ONLY && fs.existsSync(path.join(evidenceDir, `${name}.txt`))) {
    console.log(`${name}: skipped (--shots-only)`);
    continue;
  }
  const started = new Date();
  const res = spawnSync(process.execPath, args, { cwd: repoRoot, encoding: 'utf8', timeout: 300000, maxBuffer: 8 * 1024 * 1024 });
  const out = `${res.stdout || ''}${res.stderr || ''}`.replace(/\r\n/g, '\n');
  const lines = out.trim().split('\n');
  const tail = lines.filter((l) => /^ℹ (tests|pass|fail|duration_ms)|^# (tests|pass|fail)/.test(l)).join('\n');
  const header = `# ${label}\n# command: node ${args.join(' ')}\n# at: ${started.toISOString()}\n# exit=${res.status}\n\n`;
  fs.writeFileSync(path.join(evidenceDir, `${name}.txt`), `${header}${out.trim()}\n\n# summary: ${tail.replace(/\n/g, ' | ')}\n`, 'utf8');
  console.log(`${name}: exit=${res.status} ${tail.replace(/\n/g, ' | ')}`);
}

/* ── 2. 截图 ────────────────────────────────────────── */
async function shot(app, name) {
  // 隐藏窗口的合成帧是节流的：先多等一会，再丢弃一帧后取第二帧，避免抓到旧画面。
  await sleep(900);
  await app.evaluate(async ({ BrowserWindow }) => {
    await BrowserWindow.getAllWindows()[0].webContents.capturePage();
  });
  await sleep(250);
  const b64 = await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    const img = await win.webContents.capturePage();
    return img.toPNG().toString('base64');
  });
  const file = path.join(shotDir, name);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  console.log(`shot ${name}: ${fs.statSync(file).size} bytes`);
}
async function resize(app, w, h) {
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(size.w, size.h), { w, h });
  await sleep(550);
}

const safe = async (fn, label) => {
  try {
    return await fn();
  } catch (error) {
    console.error(`[evidence ${label}] ${error && error.message ? error.message : error}`);
    return null;
  }
};

// 参考解
await safe(async () => {
  const ud = freshDir('evidence-ref');
  const { app, page } = await launch({ appDir: path.join(repoRoot, 'solution'), userDataDir: ud, platform: 'win32' });
  try {
    await resize(app, 1280, 760);
    await clickMenu(app, 'view-theme-light');
    await sleep(250);
    await clickRow(page, 'R-2026-003');
    await shot(app, 'reference-wide-light.png');

    await clickMenu(app, 'view-theme-dark');
    await sleep(350);
    await clickRow(page, 'R-2026-006');
    await shot(app, 'reference-wide-dark.png');

    await resize(app, 1000, 700);
    await clickRow(page, 'R-2026-003');
    await shot(app, 'reference-medium-drawer.png');

    await resize(app, 760, 700);
    await click(page, tid('back-btn'));
    await waitHidden(page, tid('detail-panel'));
    await clickRow(page, 'R-2026-004');
    await shot(app, 'reference-compact-detail.png');
    await click(page, tid('back-btn'));
    await waitHidden(page, tid('detail-panel'));
    await shot(app, 'reference-compact-list.png');

    await resize(app, 376, 640);
    await shot(app, 'reference-compact-360.png');

    await resize(app, 1280, 760);
    const bundleDir = freshDir('evidence-bundles');
    const b1 = writeTempFile(bundleDir, 'b1.eaves', bundleB1());
    await click(page, tid('import-btn'));
    await waitVisible(page, tid('import-panel'));
    await page.locator(tid('import-input')).setInputFiles(b1, { timeout: 8000 });
    await page.waitForFunction(() => {
      const r = document.querySelector('[data-testid="import-report"]');
      return Boolean(r) && !r.hidden;
    }, null, { polling: 50, timeout: 8000 });
    await shot(app, 'reference-import-report.png');
    await page.keyboard.press('Escape');
    await waitHidden(page, tid('import-panel'));

    await page.keyboard.press('Escape');
    await sleep(150);
    await clickMenu(app, 'help-shortcuts');
    await waitVisible(page, tid('shortcuts-dialog'));
    await shot(app, 'reference-shortcuts.png');
    await page.keyboard.press('Escape');
    await waitHidden(page, tid('shortcuts-dialog'));

    await clickMenu(app, 'help-about');
    await waitVisible(page, tid('about-dialog'));
    await shot(app, 'reference-about.png');
    await page.keyboard.press('Escape');
    await sleep(200);
    rmDir(bundleDir);
  } finally {
    await close(app);
    rmDir(ud);
  }
}, 'reference');

// 参考解 darwin 画像
await safe(async () => {
  const ud = freshDir('evidence-darwin');
  const { app, page } = await launch({ appDir: path.join(repoRoot, 'solution'), userDataDir: ud, platform: 'darwin' });
  try {
    await resize(app, 1280, 760);
    await clickMenu(app, 'view-theme-light');
    await sleep(250);
    await clickRow(page, 'R-2026-002');
    await shot(app, 'reference-darwin-titlebar.png');
  } finally {
    await close(app);
    rmDir(ud);
  }
}, 'darwin');

// 替代实现
await safe(async () => {
  const ud = freshDir('evidence-alt');
  const { app, page } = await launch({ appDir: path.join(repoRoot, 'alternate'), userDataDir: ud, platform: 'win32' });
  try {
    await resize(app, 1280, 760);
    await clickRow(page, 'R-2026-003');
    await shot(app, 'alternate-wide.png');
    await resize(app, 760, 700);
    await shot(app, 'alternate-compact-detail.png');
  } finally {
    await close(app);
    rmDir(ud);
  }
}, 'alternate');

// 初始 v1
await safe(async () => {
  const ud = freshDir('evidence-v1');
  const { app, page } = await launch({ appDir: path.join(repoRoot, 'task/workspace'), userDataDir: ud, platform: 'win32' });
  try {
    await resize(app, 1280, 820);
    await clickRow(page, 'R-2026-003');
    await shot(app, 'starter-v1-wide.png');
  } finally {
    await close(app);
    rmDir(ud);
  }
}, 'starter');

/* ── 3. 环境信息 ────────────────────────────────────── */
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: repoRoot, encoding: 'utf8', timeout: 20000 });
  return `${r.stdout || ''}${r.stderr || ''}`.trim();
};
let gitHead = 'n/a';
try {
  gitHead = run('git', ['rev-parse', 'HEAD']);
} catch {
  /* 未初始化 git */
}
const envLines = [
  '# 验收环境（evidence/env.txt）',
  `at: ${new Date().toISOString()}`,
  `os: ${os.type()} ${os.release()} (${os.arch()})`,
  `host: ${os.hostname()}`,
  `node: ${process.version}`,
  `electron: ${electronVersion}`,
  `playwright-core: ${(() => {
    try {
      return JSON.parse(fs.readFileSync(path.join(repoRoot, 'node_modules', 'playwright-core', 'package.json'), 'utf8')).version;
    } catch {
      return 'unknown';
    }
  })()}`,
  `python: ${run('python', ['--version'])}`,
  `pytest: ${run('python', ['-m', 'pytest', '--version'])}`,
  `git: ${run('git', ['--version'])}`,
  `git HEAD: ${gitHead}`,
  '',
  '说明：',
  '- 所有验收均以隐藏窗口（EAVES_TEST_HIDDEN=1）+ --user-data-dir=<仓库 .tmp/ 下目录> 运行；',
  '  本机（受限桌面）需要 --no-sandbox --disable-gpu；普通桌面可用 scripts/launch.mjs --sandbox 走默认沙箱。',
  '- 本机AppData 下的 Chromium 配置会触发 Electron 崩溃，故测试/验收的 user-data-dir 一律放在仓库 .tmp/ 下；',
  '  应用自身使用 app.getPath(userData)，普通桌面环境不受影响。',
  '- ELECTRON_RUN_AS_NODE=1 由宿主注入；scripts/launch.mjs、测试 helper、verifier 均在子进程环境里清除。',
  '- 无 Docker / CI / 云账号 / 真实外网服务依赖；运行时离线。',
];
fs.writeFileSync(path.join(evidenceDir, 'env.txt'), `${envLines.join('\n')}\n`, 'utf8');
console.log('env.txt written; screenshots:', fs.readdirSync(shotDir).length);
