// 檐下 v1 测试公共工具：用 Playwright 的 Electron 驱动隐藏窗口，数据目录固定放在仓库 .tmp/ 下。
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const electronPath = require('electron');

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '../../..');
export const defaultAppDir = path.resolve(here, '..');

export function freshUserData(name) {
  const dir = path.join(repoRoot, '.tmp', name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function removeUserData(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* 忽略清理失败 */
  }
}

// 启动应用：隐藏窗口 + 仓库内 user-data-dir（本机 AppData 下的 Chromium 配置会触发 Electron 崩溃）
export async function launchApp({ appDir = process.env.EAVES_APP_DIR || defaultAppDir, userDataDir, env = {}, args = [] } = {}) {
  const env2 = { ...process.env, EAVES_TEST_HIDDEN: '1', ...env };
  delete env2.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({
    executablePath: electronPath,
    args: ['--no-sandbox', '--disable-gpu', `--user-data-dir=${userDataDir}`, ...args, appDir],
    env: env2,
    timeout: 90000,
  });
  const page = await app.firstWindow({ timeout: 45000 });
  await page.waitForSelector('[data-testid="app-shell"]', { timeout: 45000 });
  return { app, page };
}

export async function closeApp(app) {
  try {
    await app.close();
  } catch {
    /* 应用可能已退出 */
  }
}

export const q = (page, id) => page.locator(`[data-testid="${id}"]`);

export async function text(page, id) {
  return ((await q(page, id).textContent()) || '').trim();
}

export async function waitText(page, id, expected) {
  await page.waitForFunction(
    ([tid, exp]) => {
      const el = document.querySelector(`[data-testid="${tid}"]`);
      return Boolean(el) && el.textContent.trim() === exp;
    },
    [id, expected],
  );
}

export async function listIds(page) {
  return page.$$eval('[data-testid^="record-row-"]', (els) => els.map((el) => el.getAttribute('data-record-id')));
}

export async function waitResultCount(page, expected) {
  await page.waitForFunction(
    (exp) => {
      const el = document.querySelector('[data-testid="result-count"]');
      return Boolean(el) && el.textContent.trim() === String(exp);
    },
    expected,
  );
}
