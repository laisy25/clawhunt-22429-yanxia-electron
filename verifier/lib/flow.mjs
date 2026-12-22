// 通用 UI 流程（按 TASK.md 的 data-testid 契约操作；不读取候选源码）。
import {
  tid, click, fill, select, waitVisible, waitHidden, waitFn, waitText, text, clickRow, clickMenu,
} from './harness.mjs';

export async function stats(page) {
  return page.evaluate(() => ({
    total: Number(document.querySelector('[data-testid="stat-total"]').textContent.trim()),
    defect: Number(document.querySelector('[data-testid="stat-defect"]').textContent.trim()),
    draft: Number(document.querySelector('[data-testid="stat-draft"]').textContent.trim()),
    submitted: Number(document.querySelector('[data-testid="stat-submitted"]').textContent.trim()),
    count: Number(document.querySelector('[data-testid="result-count"]').textContent.trim()),
  }));
}

export async function waitStats(page, expected, timeout = 8000) {
  await waitFn(
    page,
    (exp) =>
      ['total', 'defect', 'draft', 'submitted'].every(
        (k) => Number(document.querySelector(`[data-testid="stat-${k}"]`).textContent.trim()) === exp[k],
      ),
    expected,
    { timeout },
  );
}

export async function resetFilters(page, expectedCount = null) {
  await select(page, tid('site-select'), 'all');
  await select(page, tid('condition-select'), 'all');
  await select(page, tid('status-select'), 'all');
  await fill(page, tid('search-input'), '');
  await waitFn(
    page,
    (exp) => {
      const el = document.querySelector('[data-testid="result-count"]');
      return exp == null ? Boolean(el) : el.textContent.trim() === String(exp);
    },
    expectedCount,
    { timeout: 8000 },
  );
}

export async function openNewDialog(page) {
  await click(page, tid('new-btn'));
  await waitVisible(page, tid('record-dialog'));
  await waitFn(page, () => document.activeElement && document.activeElement.getAttribute('data-testid') === 'input-inspector', null, { timeout: 5000 });
}

export async function fillRecord(page, { inspector, cp, time, condition, severity, note }) {
  if (inspector !== undefined) await fill(page, tid('input-inspector'), inspector);
  if (cp !== undefined) await select(page, tid('input-checkpoint'), cp);
  if (time !== undefined) await fill(page, tid('input-time'), time);
  if (condition !== undefined) await select(page, tid('input-condition'), condition);
  if (severity !== undefined) await select(page, tid('input-severity'), String(severity));
  if (note !== undefined) await fill(page, tid('input-note'), note);
}

export async function saveDialog(page) {
  await click(page, tid('dialog-save'));
  await waitHidden(page, tid('record-dialog'));
}

export async function createRecord(page, fields) {
  await openNewDialog(page);
  await fillRecord(page, fields);
  await saveDialog(page);
  await waitFn(page, () => /^R-/.test(document.querySelector('[data-testid="detail-id"]').textContent.trim()), null, { timeout: 6000 });
  return text(page, 'detail-id');
}

export async function openImportPanel(page) {
  await click(page, tid('import-btn'));
  await waitVisible(page, tid('import-panel'));
}

export async function pickBundle(page, file) {
  await page.locator(tid('import-input')).setInputFiles(file, { timeout: 8000 });
}

export async function waitImportSettled(page, timeout = 8000) {
  await waitFn(
    page,
    () => {
      const report = document.querySelector('[data-testid="import-report"]');
      const error = document.querySelector('[data-testid="import-error"]');
      return Boolean(report) && Boolean(error) && (!report.hidden || !error.hidden);
    },
    null,
    { timeout },
  );
}

export async function readImportReport(page) {
  return page.evaluate(() => {
    const num = (id) => Number((document.querySelector(`[data-testid="${id}"]`) || {}).textContent || 0);
    const report = document.querySelector('[data-testid="import-report"]');
    const error = document.querySelector('[data-testid="import-error"]');
    const conflicts = Array.from(document.querySelectorAll('[data-testid^="conflict-item-"]')).map((li) => ({
      id: li.getAttribute('data-testid').replace('conflict-item-', ''),
      reason: li.getAttribute('data-reason'),
      text: li.textContent.trim(),
    }));
    return {
      visible: Boolean(report) && !report.hidden,
      errorVisible: Boolean(error) && !error.hidden,
      errorText: error ? error.textContent.trim() : '',
      received: num('import-received'),
      added: num('import-added'),
      updated: num('import-updated'),
      unchanged: num('import-unchanged'),
      deleted: num('import-deleted'),
      conflicts: num('import-conflicts'),
      conflictItems: conflicts,
      conflictNoneVisible: (() => {
        const el = document.querySelector('[data-testid="conflict-none"]');
        return Boolean(el) && !el.hidden;
      })(),
    };
  });
}

export async function closeImportPanel(page) {
  await click(page, tid('import-close'));
  await waitHidden(page, tid('import-panel'));
}

export async function chooseBundle(page, file) {
  await pickBundle(page, file);
  await waitImportSettled(page);
  return readImportReport(page);
}

export async function clickBack(page) {
  await click(page, tid('back-btn'));
  await waitHidden(page, tid('detail-panel'));
}

export async function themeViaMenu(app, page, theme) {
  await clickMenu(app, `view-theme-${theme}`);
  if (theme === 'system') {
    const expected = await app.evaluate(({ nativeTheme }) => (nativeTheme.shouldUseDarkColors ? 'dark' : 'light'));
    await waitFn(page, (exp) => document.documentElement.dataset.theme === exp, expected, { timeout: 6000 });
    return expected;
  }
  await waitFn(page, (exp) => document.documentElement.dataset.theme === exp, theme, { timeout: 6000 });
  return theme;
}

export { clickRow };
