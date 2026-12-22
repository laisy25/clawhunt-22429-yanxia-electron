// G7 · 单实例与深链：冷启动参数、第二实例转发（单实例锁）、未知记录提示。
import {
  freshDir, rmDir, launch, close, waitFn, waitText, text, clickRow, sleep, spawnInstance, waitVisible,
} from '../lib/harness.mjs';

let targetDir = null;
let app = null;
let page = null;
let ud = null;

export default {
  id: 'G7',
  title: '单实例与深链（冷启动 / second-instance / 未知 id 提示）',
  async setup(ctx) {
    targetDir = ctx.target;
    ud = freshDir('verifier-g7');
    const launched = await launch({ appDir: targetDir, userDataDir: ud, platform: 'win32', appArgs: ['eaves://record/R-2026-007'] });
    app = launched.app;
    page = launched.page;
    await waitFn(page, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 12, null, { timeout: 10000 });
  },
  async teardown() {
    await close(app);
    rmDir(ud);
  },
  checks: [
    {
      id: 'G7-01',
      name: '冷启动深链：以 eaves://record/R-2026-007 启动即定位到该记录',
      async fn() {
        await waitText(page, 'detail-id', 'R-2026-007', 10000);
        if (!(await page.locator('[data-testid="detail-panel"]').isVisible())) throw new Error('冷启动深链后详情不可见');
        if ((await text(page, 'detail-checkpoint')) !== '钟楼 · 梁架') throw new Error('冷启动深链定位记录内容不符');
        if ((await text(page, 'detail-status')) !== '已归档') throw new Error('冷启动深链记录状态不符');
      },
    },
    {
      id: 'G7-02',
      name: '单实例 + 第二实例深链：第二进程退出、首实例定位记录、窗口数仍为 1',
      async fn() {
        const second = await spawnInstance({ appDir: targetDir, userDataDir: ud, platform: 'win32', appArgs: ['eaves://record/R-2026-002'] });
        if (second.timedOut) throw new Error('第二实例未在 12s 内退出（单实例锁未生效）');
        if (second.code !== 0) throw new Error(`第二实例退出码 ${second.code}，期望 0`);
        await waitText(page, 'detail-id', 'R-2026-002', 8000);
        if (!(await page.locator('[data-testid="detail-panel"]').isVisible())) throw new Error('第二实例深链后详情不可见');
        if ((await text(page, 'detail-checkpoint')) !== '望江楼 · 梁架') throw new Error('深链定位记录内容不符');
        const wins = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
        if (wins !== 1) throw new Error(`首实例窗口数 ${wins}，期望 1`);
        const shown = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((win) => win.isVisible()));
        if (shown) throw new Error('隐藏模式（EAVES_TEST_HIDDEN=1）下 second-instance 不得显示窗口');
        const alive = await app.evaluate(({ app: electronApp }) => electronApp.isReady());
        if (!alive) throw new Error('首实例不应被第二实例影响');
      },
    },
    {
      id: 'G7-03',
      name: '无深链的第二实例：静默退出，首实例窗口/详情不变',
      async fn() {
        const second = await spawnInstance({ appDir: targetDir, userDataDir: ud, platform: 'win32' });
        if (second.timedOut) throw new Error('无参第二实例未在 12s 内退出');
        await sleep(400);
        const wins = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
        if (wins !== 1) throw new Error(`窗口数 ${wins}，期望 1`);
        const shown = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((win) => win.isVisible()));
        if (shown) throw new Error('隐藏模式下无深链 second-instance 不得显示窗口');
        if ((await text(page, 'detail-id')) !== 'R-2026-002') throw new Error('无参第二实例不应改变当前详情');
        await clickRow(page, 'R-2026-001');
        await waitText(page, 'detail-id', 'R-2026-001');
      },
    },
    {
      id: 'G7-04',
      name: '未知记录深链：不打开/不切换详情，toast 提示未找到',
      async fn() {
        await clickRow(page, 'R-2026-001');
        const second = await spawnInstance({ appDir: targetDir, userDataDir: ud, platform: 'win32', appArgs: ['eaves://record/R-0000-000'] });
        if (second.timedOut) throw new Error('未知深链第二实例未退出');
        await waitFn(page, () => {
          const el = document.querySelector('[data-testid="toast"]');
          return Boolean(el) && !el.hidden && el.textContent.includes('未找到');
        }, null, { timeout: 8000 });
        await sleep(300);
        if (!(await page.locator('[data-testid="record-row-R-0000-000"]').count())) {
          // 记录不存在是预期；只校验详情未被切走
        }
        if ((await text(page, 'detail-id')) !== 'R-2026-001') throw new Error(`未知深链不应切换详情，当前 detail-id=${await text(page, 'detail-id')}`);
        if (!(await page.locator('[data-testid="detail-panel"]').isVisible())) throw new Error('未知深链后原详情应保持可见');
        const toast = await text(page, 'toast');
        if (!toast.includes('R-0000-000')) throw new Error(`未知深链提示未带记录编号：${toast}`);
      },
    },
  ],
};
