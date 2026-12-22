// G5 · 三档响应式 / 紧凑触控 / 无横向溢出 / 对话框焦点陷阱 / 无障碍 / 交互性能。
import {
  tid, freshDir, rmDir, launch, close, waitFn, text, click, fill, select, visible, clickRow, waitVisible,
  waitHidden, sleep, writeTempFile, readExport,
} from '../lib/harness.mjs';
import { stats, waitStats, resetFilters, openNewDialog, fillRecord } from '../lib/flow.mjs';

let targetDir = null;
let app = null;
let page = null;
let ud = null;
let bundleDir = null;

async function setSize(w, h) {
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(size.w, size.h), { w, h });
  await sleep(500);
}

async function layout() {
  return page.evaluate(() => document.documentElement.dataset.layout);
}

async function waitLayout(expected, timeout = 6000) {
  await waitFn(page, (exp) => document.documentElement.dataset.layout === exp, expected, { timeout });
}

async function rect(selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
  }, selector);
}

export default {
  id: 'G5',
  title: '响应式（三档）/ 触控 / 焦点陷阱 / 无障碍 / 交互性能',
  async setup(ctx) {
    targetDir = ctx.target;
    ud = freshDir('verifier-g5');
    bundleDir = freshDir('verifier-g5-bundles');
    const launched = await launch({ appDir: targetDir, userDataDir: ud, platform: 'win32' });
    app = launched.app;
    page = launched.page;
    await waitFn(page, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 12, null, { timeout: 10000 });
  },
  async teardown() {
    await close(app);
    rmDir(ud);
    rmDir(bundleDir);
  },
  checks: [
    {
      id: 'G5-01',
      name: '最小窗口 ≤360×560；宽屏档（≥1180）列表与详情并排、无返回按钮',
      async fn() {
        const min = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getMinimumSize());
        if (!(min[0] <= 360 && min[1] <= 560)) throw new Error(`窗口最小尺寸 ${min[0]}×${min[1]}，应 ≤360×560`);
        const wa = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
        const targetW = Math.min(1280, wa.width);
        await setSize(targetW, Math.min(760, wa.height - 40));
        await waitLayout('wide');
        const inner = await page.evaluate(() => innerWidth);
        if (inner < 1180) throw new Error(`当前显示宽度仅 ${inner}px，无法验证宽屏档（需要 ≥1180 的可用显示宽度）`);
        await clickRow(page, 'R-2026-003');
        if (!(await visible(page, 'detail-panel'))) throw new Error('宽屏档详情未显示');
        if (!(await visible(page, 'list-view'))) throw new Error('宽屏档列表不应被详情替换');
        if (await visible(page, 'back-btn')) throw new Error('宽屏档不应显示返回按钮');
        const detail = await rect('[data-testid="detail-panel"]');
        const list = await rect('[data-testid="list-view"]');
        if (!(detail.x >= list.x + list.width - 2)) throw new Error('宽屏档详情应并排在列表右侧');
      },
    },
    {
      id: 'G5-02',
      name: '中档（821–1179）：详情固定抽屉覆盖，列表仍可见，返回按钮可关闭',
      async fn() {
        const wa = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
        const targetW = Math.min(1000, Math.max(900, Math.round(wa.width * 0.78)));
        await setSize(targetW, Math.min(700, wa.height - 40));
        await waitLayout('medium');
        const inner = await page.evaluate(() => innerWidth);
        if (!(inner >= 821 && inner <= 1179)) throw new Error(`中档目标宽度未命中：innerWidth=${inner}`);
        if (!(await visible(page, 'detail-panel'))) throw new Error('中档详情应保持显示（R-2026-003 仍选中）');
        if (!(await visible(page, 'list-view'))) throw new Error('中档列表应仍可见');
        if (!(await visible(page, 'back-btn'))) throw new Error('中档应显示返回按钮');
        const pos = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="detail-panel"]')).position);
        if (pos !== 'fixed') throw new Error(`中档详情应为覆盖抽屉（position:fixed），实际 ${pos}`);
        const detail = await rect('[data-testid="detail-panel"]');
        if (!(detail.width <= 470 && detail.right <= inner + 2 && detail.right >= inner - 30)) {
          throw new Error(`中档抽屉几何不符：${JSON.stringify(detail)} innerWidth=${inner}`);
        }
        await click(page, tid('back-btn'));
        await waitHidden(page, tid('detail-panel'));
        if (!(await visible(page, 'list-view'))) throw new Error('返回后列表应可见');
      },
    },
    {
      id: 'G5-03',
      name: '紧凑档（≤820）：单栏；选中记录后列表隐藏、详情全宽、返回恢复列表',
      async fn() {
        await setSize(760, Math.min(700, (await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea)).height - 40));
        await waitLayout('compact');
        await clickRow(page, 'R-2026-004');
        if (!(await visible(page, 'detail-panel'))) throw new Error('紧凑档详情未显示');
        if (await visible(page, 'list-view')) throw new Error('紧凑档选中记录后列表应隐藏');
        if (!(await visible(page, 'back-btn'))) throw new Error('紧凑档应显示返回按钮');
        const box = await page.evaluate(() => {
          const r = document.querySelector('[data-testid="detail-panel"]').getBoundingClientRect();
          return { width: r.width, height: r.height, innerWidth, innerHeight };
        });
        if (!(box.width >= box.innerWidth - 2)) throw new Error(`紧凑档详情应全宽：${box.width}/${box.innerWidth}`);
        if (!(box.height >= box.innerHeight - 2)) throw new Error(`紧凑档详情应全高：${box.height}/${box.innerHeight}`);
        await click(page, tid('back-btn'));
        await waitHidden(page, tid('detail-panel'));
        if (!(await visible(page, 'list-view'))) throw new Error('紧凑档返回后列表未恢复');
        if (!(await visible(page, 'record-row-R-2026-004'))) throw new Error('紧凑档返回后记录行未恢复');
      },
    },
    {
      id: 'G5-04',
      name: '360 级窄窗：无横向溢出；主要控件触控高度 ≥44px 且不出界',
      async fn() {
        await setSize(376, 640);
        await waitLayout('compact');
        const m = await page.evaluate(() => ({ innerWidth, scrollWidth: document.documentElement.scrollWidth, bodyScroll: document.body.scrollWidth }));
        if (!(m.innerWidth <= 380 && m.innerWidth >= 320)) throw new Error(`窄窗 innerWidth=${m.innerWidth} 不在 320–380`);
        if (m.scrollWidth > m.innerWidth + 1 || m.bodyScroll > m.innerWidth + 1) {
          throw new Error(`窄窗出现横向溢出：innerWidth=${m.innerWidth} scrollWidth=${m.scrollWidth} bodyScroll=${m.bodyScroll}`);
        }
        const rowH = (await rect('[data-testid="record-row-R-2026-012"]') || {}).height || 0;
        if (!(rowH >= 44)) throw new Error(`紧凑档记录行高度 ${rowH}px，应 ≥44px`);
        for (const id of ['new-btn', 'import-btn', 'export-btn', 'theme-toggle', 'shortcuts-btn']) {
          const r = await rect(`[data-testid="${id}"]`);
          if (!r) throw new Error(`窄窗缺少控件 ${id}`);
          if (!(r.height >= 43.5)) throw new Error(`窄窗 ${id} 高度 ${r.height}px，应 ≥44px`);
          if (r.x < -1 || r.right > m.innerWidth + 1) throw new Error(`窄窗 ${id} 超出视口：x=${r.x} right=${r.right} innerWidth=${m.innerWidth}`);
        }
        await clickRow(page, 'R-2026-012');
        const back = await rect('[data-testid="back-btn"]');
        if (!back || back.height < 43.5) throw new Error(`紧凑档返回按钮高度 ${back && back.height}px，应 ≥44px`);
        if (back.x < -1 || back.right > m.innerWidth + 1) throw new Error('返回按钮超出视口');
        await click(page, tid('back-btn'));
        await waitHidden(page, tid('detail-panel'));
      },
    },
    {
      id: 'G5-05',
      name: '对话框：自动聚焦、Tab/Shift+Tab 焦点陷阱、Esc 关闭并回焦触发按钮',
      async fn() {
        const wa = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
        await setSize(Math.min(1280, wa.width), Math.min(760, wa.height - 40));
        await waitLayout('wide');
        await click(page, tid('new-btn'));
        await waitVisible(page, tid('record-dialog'));
        const first = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid'));
        if (first !== 'input-inspector') throw new Error(`打开新建弹层后焦点应在 input-inspector，实际 ${first}`);
        for (let i = 0; i < 11; i += 1) {
          await page.keyboard.press('Tab');
          const inside = await page.evaluate(() => {
            const dlg = document.querySelector('[data-testid="record-dialog"]');
            return Boolean(dlg && dlg.contains(document.activeElement));
          });
          if (!inside) throw new Error(`第 ${i + 1} 次 Tab 后焦点逃出对话框`);
        }
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Shift+Tab');
        const insideShift = await page.evaluate(() => {
          const dlg = document.querySelector('[data-testid="record-dialog"]');
          return Boolean(dlg && dlg.contains(document.activeElement));
        });
        if (!insideShift) throw new Error('Shift+Tab 后焦点逃出对话框');
        await page.keyboard.press('Escape');
        await waitHidden(page, tid('record-dialog'));
        const back = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid'));
        if (back !== 'new-btn') throw new Error(`Esc 关闭后焦点应回到触发按钮 new-btn，实际 ${back}`);
        if (await visible(page, 'form-error')) throw new Error('未提交表单不应显示 form-error');
        if ((await page.evaluate(() => document.activeElement && document.activeElement.tagName)) === 'BODY') throw new Error('焦点丢失到 body');
      },
    },
    {
      id: 'G5-06',
      name: '表单校验无障碍：错误 role=alert、弹层不关闭、不落库、取消可关闭',
      async fn() {
        await openNewDialog(page);
        await fillRecord(page, { inspector: '无障碍测试', cp: 'CP-05', time: '2026-12-22 09:00', condition: 'defect', severity: 0, note: '隐患但未填严重度' });
        await click(page, tid('dialog-save'));
        await waitFn(page, () => !document.querySelector('[data-testid="form-error"]').hidden, null, { timeout: 5000 });
        const err = await page.evaluate(() => {
          const el = document.querySelector('[data-testid="form-error"]');
          const dlg = document.querySelector('[data-testid="record-dialog"]');
          return { role: el.getAttribute('role'), text: el.textContent.trim(), dialogOpen: !dlg.hidden, focusInside: dlg.contains(document.activeElement) };
        });
        if (err.role !== 'alert') throw new Error(`form-error role=${err.role}，应为 alert`);
        if (!/严重度/.test(err.text)) throw new Error(`校验错误文案不符：${err.text}`);
        if (!err.dialogOpen) throw new Error('校验失败时弹层不应关闭');
        if (!err.focusInside) throw new Error('校验失败后焦点应留在对话框内');
        await click(page, tid('dialog-cancel'));
        await waitHidden(page, tid('record-dialog'));
        await waitStats(page, { total: 12, defect: 4, draft: 3, submitted: 7 });
        if (await page.locator('[data-testid^="record-row-"]').count() !== 12) throw new Error('校验失败后记录数变化');
      },
    },
    {
      id: 'G5-07',
      name: '导入错误 role=alert + Esc 回焦；导出 toast 为 role=status/aria-live=polite',
      async fn() {
        const badFile = writeTempFile(bundleDir, 'bad.eaves', '{ definitely not json');
        await click(page, tid('import-btn'));
        await waitVisible(page, tid('import-panel'));
        const panelA11y = await page.evaluate(() => {
          const p = document.querySelector('[data-testid="import-panel"]');
          return { role: p.getAttribute('role'), modal: p.getAttribute('aria-modal'), labelled: Boolean(document.getElementById(p.getAttribute('aria-labelledby') || '')) };
        });
        if (panelA11y.role !== 'dialog' || panelA11y.modal !== 'true' || !panelA11y.labelled) {
          throw new Error(`导入面板无障碍属性不符：${JSON.stringify(panelA11y)}`);
        }
        await page.locator('[data-testid="import-input"]').setInputFiles(badFile, { timeout: 8000 });
        await waitFn(page, () => !document.querySelector('[data-testid="import-error"]').hidden, null, { timeout: 8000 });
        const err = await page.evaluate(() => {
          const el = document.querySelector('[data-testid="import-error"]');
          return { role: el.getAttribute('role'), text: el.textContent.trim() };
        });
        if (err.role !== 'alert') throw new Error(`import-error role=${err.role}`);
        if (!err.text.includes('E_BUNDLE_PARSE')) throw new Error(`导入坏包错误文案缺少 E_BUNDLE_PARSE：${err.text}`);
        await page.keyboard.press('Escape');
        await waitHidden(page, tid('import-panel'));
        const back = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid'));
        if (back !== 'import-btn') throw new Error(`Esc 关闭导入面板后焦点应回 import-btn，实际 ${back}`);

        await click(page, tid('export-btn'));
        await waitFn(page, () => !document.querySelector('[data-testid="toast"]').hidden, null, { timeout: 6000 });
        const toast = await page.evaluate(() => {
          const el = document.querySelector('[data-testid="toast"]');
          return { role: el.getAttribute('role'), live: el.getAttribute('aria-live'), text: el.textContent.trim() };
        });
        if (toast.role !== 'status' || toast.live !== 'polite') throw new Error(`toast 无障碍属性不符：${JSON.stringify(toast)}`);
        if (!/已导出/.test(toast.text) || !/12/.test(toast.text)) throw new Error(`导出 toast 文案不符：${toast.text}`);
        const exported = readExport(ud);
        if (exported.records.length !== 12) throw new Error('导出文件记录数不是 12');
      },
    },
    {
      id: 'G5-08',
      name: '减少动效（prefers-reduced-motion）：过渡时长降至近零',
      async fn() {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await sleep(150);
        const durations = await page.evaluate(() => {
          const read = (sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const cs = getComputedStyle(el);
            return { transition: cs.transitionDuration, animation: cs.animationDuration };
          };
          return { row: read('[data-testid="record-row-R-2026-012"]'), toast: read('[data-testid="toast"]') };
        });
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const parse = (v) => Math.max(...String(v || '0s').split(',').map((x) => parseFloat(x) || 0));
        if (!durations.row || !durations.toast) throw new Error('未找到样式探针元素');
        if (parse(durations.row.transition) > 0.05 || parse(durations.toast.transition) > 0.05) {
          throw new Error(`减少动效下过渡未收敛：${JSON.stringify(durations)}`);
        }
      },
    },
    {
      id: 'G5-09',
      name: '交互性能：点选记录→详情 ≤800ms；筛选更新 ≤600ms',
      async fn() {
        if ((await page.evaluate(() => document.documentElement.dataset.detail)) === 'open') {
          await page.keyboard.press('Escape');
          await sleep(150);
          if (await visible(page, 'back-btn')) {
            await click(page, tid('back-btn'));
            await waitHidden(page, tid('detail-panel'));
          }
        }
        await resetFilters(page, 12);
        const t0 = Date.now();
        await page.evaluate(() => {
          const row = document.querySelector('[data-testid="record-row-R-2026-007"]');
          if (row) row.click();
        });
        await waitFn(page, () => {
          const el = document.querySelector('[data-testid="detail-id"]');
          return el && el.textContent.trim() === 'R-2026-007' && !document.querySelector('[data-testid="detail-panel"]').hidden;
        }, null, { timeout: 4000, polling: 20 });
        const openMs = Date.now() - t0;
        if (openMs > 800) throw new Error(`点选记录到详情显示耗时 ${openMs}ms，应 ≤800ms`);
        const t1 = Date.now();
        await select(page, tid('site-select'), 'S-02');
        await waitFn(page, () => document.querySelector('[data-testid="result-count"]').textContent.trim() === '2', null, { timeout: 3000, polling: 20 });
        const filterMs = Date.now() - t1;
        if (filterMs > 600) throw new Error(`筛选更新耗时 ${filterMs}ms，应 ≤600ms`);
        if (await visible(page, 'detail-panel')) throw new Error('筛选后选中记录不在结果中，详情应关闭');
        await resetFilters(page, 12);
        if (await visible(page, 'detail-panel')) throw new Error('重置筛选后详情应保持关闭');
      },
    },
    {
      id: 'G5-10',
      name: '无障碍名称：搜索/主题按钮/记录行/对话框/表单项均有可读名称',
      async fn() {
        const info = await page.evaluate(() => {
          const labelOf = (id) => {
            const el = document.querySelector(`[data-testid="${id}"]`);
            if (!el) return null;
            const labels = el.labels ? Array.from(el.labels).map((l) => l.textContent.trim()).join(' ') : '';
            const labelledby = el.getAttribute('aria-labelledby');
            const refText = labelledby
              ? labelledby.split(/\s+/).map((ref) => { const node = document.getElementById(ref); return node ? node.textContent.trim() : ''; }).join(' ')
              : '';
            return (el.getAttribute('aria-label') || refText || labels || '').trim();
          };
          const dialog = document.querySelector('[data-testid="record-dialog"]');
          const labelledby = dialog.getAttribute('aria-labelledby');
          const title = labelledby ? document.getElementById(labelledby) : null;
          const row = document.querySelector('[data-testid="record-row-R-2026-012"]');
          return {
            search: labelOf('search-input'),
            theme: labelOf('theme-toggle'),
            shortcuts: labelOf('shortcuts-btn'),
            rowText: row ? row.textContent.trim() : '',
            dialogRole: dialog.getAttribute('role'),
            dialogModal: dialog.getAttribute('aria-modal'),
            dialogTitle: title ? title.textContent.trim() : '',
            labels: {
              inspector: labelOf('input-inspector'),
              checkpoint: labelOf('input-checkpoint'),
              time: labelOf('input-time'),
              condition: labelOf('input-condition'),
              severity: labelOf('input-severity'),
              note: labelOf('input-note'),
            },
            detailLabel: labelOf('detail-panel'),
            statsLabel: labelOf('stats'),
          };
        });
        for (const key of ['search', 'theme', 'shortcuts']) {
          if (!info[key] || info[key].length < 2) throw new Error(`${key} 缺少可读名称`);
        }
        if (info.rowText.length < 4 || !info.rowText.includes('望江楼')) throw new Error(`记录行可读文本异常：${info.rowText}`);
        if (info.dialogRole !== 'dialog' || info.dialogModal !== 'true' || !info.dialogTitle) throw new Error('记录对话框缺少 dialog/aria-modal/aria-labelledby 标题');
        for (const [name, value] of Object.entries(info.labels)) {
          if (!value) throw new Error(`表单项 ${name} 缺少 label 关联`);
        }
        if (!info.detailLabel || !info.statsLabel) throw new Error('详情/统计区域缺少 aria-label');
      },
    },
  ],
};
