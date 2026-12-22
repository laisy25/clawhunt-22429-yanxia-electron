// verifier 公共驱动：Playwright Electron（隐藏窗口）+ 通用交互/菜单/进程工具。
// 约定：所有 user-data-dir 放在仓库 .tmp/ 下（本机 AppData 下的 Chromium 配置会触发 Electron 崩溃）；
// 隐藏窗口通过 EAVES_TEST_HIDDEN=1 请求，平台画像通过 EAVES_PLATFORM 注入。
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
export const electronPath = require('electron');

const here = path.dirname(fileURLToPath(import.meta.url));
export const verifierRoot = path.resolve(here, '..');
export const repoRoot = path.resolve(verifierRoot, '..');
export const fixturesDir = path.join(verifierRoot, 'fixtures');

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const TMP_TAG = process.env.VERIFIER_TAG ? `${String(process.env.VERIFIER_TAG).replace(/[^a-z0-9-]/gi, '')}-` : '';

export function freshDir(name) {
  const dir = path.join(repoRoot, '.tmp', `verifier-${TMP_TAG}${name}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function rmDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* 忽略清理失败 */
  }
}

export function baseEnv(extra = {}) {
  const env = { ...process.env, EAVES_TEST_HIDDEN: '1', ...extra };
  delete env.ELECTRON_RUN_AS_NODE;
  if (!('EAVES_PLATFORM' in extra)) delete env.EAVES_PLATFORM;
  return env;
}

export async function launch({ appDir, userDataDir, platform, appArgs = [], env = {} }) {
  const merged = { ...env };
  if (platform) merged.EAVES_PLATFORM = platform;
  const childEnv = baseEnv(merged);
  const args = ['--no-sandbox', '--disable-gpu', `--user-data-dir=${userDataDir}`, appDir, ...appArgs];
  const app = await electron.launch({ executablePath: electronPath, args, env: childEnv, timeout: 90000 });
  const page = await app.firstWindow({ timeout: 45000 });
  await page.waitForSelector('[data-testid="app-shell"]', { timeout: 45000 });
  return { app, page };
}

export async function close(app) {
  if (!app) return;
  try {
    await app.close();
  } catch {
    /* 应用可能已退出 */
  }
}

export async function waitExit(app, timeout = 8000) {
  const proc = app.process();
  if (!proc || proc.exitCode !== null) return true;
  return Promise.race([
    new Promise((resolve) => proc.once('exit', () => resolve(true))),
    sleep(timeout).then(() => false),
  ]);
}

export async function quitAndWait(app, timeout = 8000) {
  let proc = null;
  try {
    proc = app.process();
  } catch {
    /* ignore */
  }
  const exited = new Promise((resolve) => {
    if (!proc || proc.exitCode !== null) resolve(true);
    else proc.once('exit', () => resolve(true));
  });
  try {
    await app.evaluate(({ app: electronApp }) => electronApp.quit());
  } catch {
    /* ignore */
  }
  const ok = await Promise.race([exited, sleep(timeout).then(() => false)]);
  if (ok) {
    await Promise.race([app.close().catch(() => {}), sleep(1500)]);
  }
  return ok;
}

// 启动第二个实例（用于单实例锁 / 深链），等它自行退出
export async function spawnInstance({ appDir, userDataDir, platform, appArgs = [], timeout = 12000 }) {
  const env = baseEnv(platform ? { EAVES_PLATFORM: platform } : {});
  const child = spawn(
    electronPath,
    ['--no-sandbox', '--disable-gpu', `--user-data-dir=${userDataDir}`, appDir, ...appArgs],
    { env, cwd: repoRoot, stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true },
  );
  let code = null;
  let timedOut = false;
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      resolve();
    }, timeout);
    child.once('exit', (exitCode) => {
      code = exitCode;
      clearTimeout(timer);
      resolve();
    });
    child.once('error', () => {
      clearTimeout(timer);
      resolve();
    });
  });
  return { code, timedOut };
}

/* ── 页面交互（隐藏窗口下 click 的稳定性等待会按 rAF 节流 → 用 force 点击 + 显式等待） ── */

export const tid = (id) => `[data-testid="${id}"]`;

export async function waitFn(page, fn, arg = null, { timeout = 8000, polling = 50 } = {}) {
  return page.waitForFunction(fn, arg, { polling, timeout });
}

export async function waitVisible(page, selector, timeout = 8000) {
  await page.waitForSelector(selector, { state: 'visible', timeout });
}

export async function waitHidden(page, selector, timeout = 8000) {
  await page.waitForSelector(selector, { state: 'hidden', timeout });
}

export async function click(page, selector, timeout = 8000) {
  await page.waitForSelector(selector, { state: 'visible', timeout });
  await page.locator(selector).click({ force: true, noWaitAfter: true, timeout });
}

export async function fill(page, selector, value) {
  await page.locator(selector).fill(value, { force: true, timeout: 8000 });
}

export async function select(page, selector, value) {
  await page.waitForSelector(selector, { state: 'attached', timeout: 8000 });
  await page.locator(selector).selectOption(value, { force: true, timeout: 8000 });
}

export async function text(page, id) {
  return ((await page.locator(tid(id)).textContent({ timeout: 8000 })) || '').trim();
}

export async function waitText(page, id, expected, timeout = 8000) {
  await waitFn(
    page,
    ([targetId, exp]) => {
      const el = document.querySelector(`[data-testid="${targetId}"]`);
      return Boolean(el) && el.textContent.trim() === exp;
    },
    [id, expected],
    { timeout },
  );
}

export async function waitTextIncludes(page, id, part, timeout = 8000) {
  await waitFn(
    page,
    ([targetId, needle]) => {
      const el = document.querySelector(`[data-testid="${targetId}"]`);
      return Boolean(el) && el.textContent.includes(needle);
    },
    [id, part],
    { timeout },
  );
}

export async function visible(page, id) {
  return page.locator(tid(id)).isVisible();
}

export async function disabled(page, id) {
  return page.locator(tid(id)).isDisabled();
}

export async function listIds(page) {
  return page.$$eval('[data-testid^="record-row-"]', (els) => els.map((el) => el.getAttribute('data-record-id')));
}

export async function waitRows(page, count, timeout = 10000) {
  await waitFn(page, (n) => document.querySelectorAll('[data-testid^="record-row-"]').length === n, count, { timeout });
}

export async function waitResultCount(page, count, timeout = 8000) {
  await waitText(page, 'result-count', String(count), timeout);
}

// 选中列表行：用 DOM click 触发真实行处理器（隐藏窗口下 toast/滚动可能盖住鼠标坐标，避免误点；行是否为按钮由 G5-10/结构检查覆盖）
export async function clickRow(page, id) {
  await waitFn(page, (rid) => Boolean(document.querySelector(`[data-testid="record-row-${rid}"]`)), id, { timeout: 8000 });
  await page.evaluate((rid) => {
    const el = document.querySelector(`[data-testid="record-row-${rid}"]`);
    if (el) el.click();
  }, id);
  await waitText(page, 'detail-id', id);
}

export async function openOverlay(page, openerTestId, overlayTestId) {
  await click(page, tid(openerTestId));
  await waitVisible(page, tid(overlayTestId));
}

/* ── 菜单 ───────────────────────────────────────────── */

export async function menuDump(app) {
  return app.evaluate(({ Menu }) => {
    const walk = (items) =>
      items.map((item) => ({
        id: item.id ?? null,
        label: item.label ?? null,
        role: item.role ?? null,
        accelerator: item.accelerator ?? null,
        type: item.type ?? null,
        checked: item.checked === true,
        submenu: item.submenu ? walk(item.submenu.items) : null,
      }));
    const menu = Menu.getApplicationMenu();
    return menu ? walk(menu.items) : null;
  });
}

export function flattenMenu(items, trail = []) {
  const out = [];
  for (const item of items || []) {
    const pathLabels = [...trail, item.label || item.role || item.id || '?'];
    out.push({ ...item, path: pathLabels });
    if (item.submenu) out.push(...flattenMenu(item.submenu, pathLabels));
  }
  return out;
}

export function topLabels(dump) {
  return (dump || []).map((item) => item.label);
}

export function findMenu(dump, predicate) {
  return flattenMenu(dump).find(predicate) || null;
}

export function findMenuById(dump, id) {
  return findMenu(dump, (item) => item.id === id);
}

export async function getMenuItem(app, id) {
  return app.evaluate(({ Menu }, itemId) => {
    const menu = Menu.getApplicationMenu();
    const item = menu ? menu.getMenuItemById(itemId) : null;
    if (!item) return null;
    return { id: item.id, label: item.label, role: item.role ?? null, accelerator: item.accelerator ?? null, type: item.type ?? null, checked: item.checked === true, enabled: item.enabled !== false };
  }, id);
}

export async function clickMenu(app, id) {
  await app.evaluate(({ Menu, BrowserWindow }, itemId) => {
    const menu = Menu.getApplicationMenu();
    const item = menu ? menu.getMenuItemById(itemId) : null;
    if (!item) throw new Error(`menu item not found: ${itemId}`);
    const win = BrowserWindow.getAllWindows()[0] || null;
    item.click(undefined, win, {});
  }, id);
}

/* ── 导出包 ─────────────────────────────────────────── */

export function exportPath(userDataDir) {
  return path.join(userDataDir, 'exports', 'eaves-export.eaves');
}

export function readExport(userDataDir) {
  const file = exportPath(userDataDir);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function exportRecordsSnapshot(userDataDir) {
  return JSON.stringify(readExport(userDataDir).records);
}

export async function triggerExport(page, userDataDir) {
  await click(page, tid('export-btn'));
  await waitFn(page, () => !document.querySelector('[data-testid="toast"]').hidden, null, { timeout: 6000 });
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      return readExport(userDataDir);
    } catch {
      await sleep(80);
    }
  }
  throw new Error('导出文件未生成：' + exportPath(userDataDir));
}

export function writeTempFile(dir, name, content) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`, 'utf8');
  return file;
}

/* ── 断言辅助 ───────────────────────────────────────── */

export function assertOk(condition, message) {
  if (!condition) {
    const error = new Error(message);
    error.name = 'VerifierAssertion';
    throw error;
  }
}

export function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    const error = new Error(`${message}（实际 ${JSON.stringify(actual)}，期望 ${JSON.stringify(expected)}）`);
    error.name = 'VerifierAssertion';
    throw error;
  }
}

export function assertDeepEqual(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    const error = new Error(`${message}（实际 ${JSON.stringify(actual)}，期望 ${JSON.stringify(expected)}）`);
    error.name = 'VerifierAssertion';
    throw error;
  }
}
