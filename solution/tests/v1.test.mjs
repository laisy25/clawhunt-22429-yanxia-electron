// 檐下 v1 既有功能回归（10 项）。v2 必须保持这 10 项全绿（同 data-testid 契约）。
// 运行：在仓库根目录执行 `npm run test:v1`（或本目录下 `npm test`）。
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  launchApp,
  closeApp,
  freshUserData,
  removeUserData,
  q,
  text,
  waitText,
  listIds,
  waitResultCount,
} from './helpers.mjs';

const runId = `v1-${process.pid}-${Date.now()}`;
const userDataDir = freshUserData(runId);
const seen = {};

let app;
let page;

const DEFECT_NOTE_SHORT = '短备注';
const DEFECT_NOTE_OK = '桥下排水沟盖板破损，雨季前需更换。';

async function selectRow(id) {
  await page.click(`[data-testid="record-row-${id}"]`);
  await waitText(page, 'detail-id', id);
}

async function openNew() {
  await page.click('[data-testid="new-btn"]');
  await page.waitForSelector('[data-testid="record-dialog"]:not([hidden])');
}

async function saveDialog() {
  await page.click('[data-testid="dialog-save"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="record-dialog"]').hidden === true);
}

async function expectStats({ total, defect, draft, submitted }) {
  await page.waitForFunction(
    ([t, d, dr, s]) =>
      document.querySelector('[data-testid="stat-total"]').textContent.trim() === String(t) &&
      document.querySelector('[data-testid="stat-defect"]').textContent.trim() === String(d) &&
      document.querySelector('[data-testid="stat-draft"]').textContent.trim() === String(dr) &&
      document.querySelector('[data-testid="stat-submitted"]').textContent.trim() === String(s),
    [total, defect, draft, submitted],
  );
}

before(async () => {
  const launched = await launchApp({ userDataDir });
  app = launched.app;
  page = launched.page;
  await page.waitForFunction(() => document.querySelectorAll('[data-testid^="record-row-"]').length === 12);
});

after(async () => {
  await closeApp(app);
  removeUserData(userDataDir);
});

test('01 初始加载：12 条演示记录、倒序排列与统计', async () => {
  const ids = await listIds(page);
  assert.equal(ids.length, 12);
  assert.equal(ids[0], 'R-2026-012');
  assert.equal(ids[11], 'R-2026-001');
  assert.equal(await text(page, 'result-count'), '12');
  await expectStats({ total: 12, defect: 4, draft: 3, submitted: 7 });
  assert.equal(await q(page, 'detail-panel').isVisible(), false);
});

test('02 站点筛选：S-01 望江楼 3 条，统计不受筛选影响', async () => {
  await page.selectOption('[data-testid="site-select"]', 'S-01');
  await waitResultCount(page, 3);
  const ids = await listIds(page);
  assert.deepEqual(ids.sort(), ['R-2026-001', 'R-2026-002', 'R-2026-012']);
  await expectStats({ total: 12, defect: 4, draft: 3, submitted: 7 });
  await page.selectOption('[data-testid="site-select"]', 'all');
  await waitResultCount(page, 12);
});

test('03 状况与状态筛选可叠加：隐患 4 条，隐患+草稿 1 条', async () => {
  await page.selectOption('[data-testid="condition-select"]', 'defect');
  await waitResultCount(page, 4);
  assert.deepEqual((await listIds(page)).sort(), ['R-2026-003', 'R-2026-006', 'R-2026-008', 'R-2026-012']);
  await page.selectOption('[data-testid="status-select"]', 'draft');
  await waitResultCount(page, 1);
  assert.deepEqual(await listIds(page), ['R-2026-006']);
  await page.selectOption('[data-testid="status-select"]', 'all');
  await page.selectOption('[data-testid="condition-select"]', 'all');
  await waitResultCount(page, 12);
});

test('04 搜索：按巡检人、备注关键词过滤', async () => {
  await page.fill('[data-testid="search-input"]', '顾青梧');
  await waitResultCount(page, 2);
  assert.deepEqual((await listIds(page)).sort(), ['R-2026-003', 'R-2026-004']);
  await page.fill('[data-testid="search-input"]', '椽头');
  await waitResultCount(page, 1);
  assert.deepEqual(await listIds(page), ['R-2026-003']);
  await page.fill('[data-testid="search-input"]', '');
  await waitResultCount(page, 12);
});

test('05 新建草稿：自动编号、校验通过、列表与详情同步', async () => {
  await openNew();
  await page.fill('[data-testid="input-inspector"]', '测试员甲');
  await page.selectOption('[data-testid="input-checkpoint"]', 'CP-05');
  await page.fill('[data-testid="input-time"]', '2026-12-20 10:00');
  await page.selectOption('[data-testid="input-condition"]', 'good');
  await page.selectOption('[data-testid="input-severity"]', '0');
  await page.fill('[data-testid="input-note"]', '新建记录备注');
  await saveDialog();
  await page.waitForFunction(() => document.querySelector('[data-testid="detail-id"]').textContent.trim().startsWith('R-'));
  const id = await text(page, 'detail-id');
  // 记录编号规则由各版本自定（v2 为跨设备唯一编号），这里只校验基本形态与唯一性
  assert.match(id, /^R-[A-Za-z0-9]+-\d+$/);
  seen.createdGood = id;
  assert.equal(await text(page, 'detail-checkpoint'), '文庙大成殿 · 梁架');
  assert.equal(await text(page, 'detail-inspector'), '测试员甲');
  assert.equal(await text(page, 'detail-time'), '2026-12-20 10:00');
  assert.equal(await text(page, 'detail-note'), '新建记录备注');
  assert.equal(await text(page, 'detail-status'), '草稿');
  await expectStats({ total: 13, defect: 4, draft: 4, submitted: 7 });
  assert.equal(await q(page, `record-row-${id}`).isVisible(), true);
  assert.equal(await q(page, 'edit-btn').isDisabled(), false);
  assert.equal(await q(page, 'submit-btn').isDisabled(), false);
});

test('06 表单校验：缺巡检人、隐患严重度为 0 均被拦截且不落库', async () => {
  await openNew();
  await page.fill('[data-testid="input-inspector"]', '');
  await page.fill('[data-testid="input-time"]', '2026-12-20 11:00');
  await page.click('[data-testid="dialog-save"]');
  // 校验失败时弹层不会关闭
  await page.waitForSelector('[data-testid="form-error"]:not([hidden])');
  assert.match(await text(page, 'form-error'), /巡检人/);
  assert.equal(await q(page, 'record-dialog').isVisible(), true);

  await page.fill('[data-testid="input-inspector"]', '测试员乙');
  await page.selectOption('[data-testid="input-condition"]', 'defect');
  await page.selectOption('[data-testid="input-severity"]', '0');
  await page.fill('[data-testid="input-note"]', '隐患但没填严重度');
  await page.click('[data-testid="dialog-save"]');
  await page.waitForFunction(() => /严重度/.test(document.querySelector('[data-testid="form-error"]').textContent));
  assert.equal(await q(page, 'record-dialog').isVisible(), true);

  await page.click('[data-testid="dialog-cancel"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="record-dialog"]').hidden === true);
  await expectStats({ total: 13, defect: 4, draft: 4, submitted: 7 });
  assert.equal(await q(page, 'form-error').isVisible(), false);
});

test('07 编辑草稿；已提交记录不可编辑/删除/重复提交', async () => {
  await selectRow('R-2026-005');
  await page.click('[data-testid="edit-btn"]');
  await page.waitForSelector('[data-testid="record-dialog"]:not([hidden])');
  assert.equal(await page.inputValue('[data-testid="input-inspector"]'), '白露');
  assert.equal(await page.inputValue('[data-testid="input-time"]'), '2026-11-08 09:10');
  const editedNote = '补充：返碱范围扩大至三平方米，需持续观察。';
  await page.fill('[data-testid="input-note"]', editedNote);
  await saveDialog();
  await waitText(page, 'detail-note', editedNote);
  assert.equal(await text(page, 'detail-status'), '草稿');
  seen.editedNote = editedNote;

  await selectRow('R-2026-003');
  assert.equal(await text(page, 'detail-status'), '已提交');
  assert.equal(await q(page, 'edit-btn').isDisabled(), true);
  assert.equal(await q(page, 'delete-btn').isDisabled(), true);
  assert.equal(await q(page, 'submit-btn').isDisabled(), true);
  assert.equal(await q(page, 'archive-btn').isDisabled(), false);
});

test('08 提交规则：隐患短备注被拒；补足后可提交；草稿→已提交', async () => {
  await openNew();
  await page.fill('[data-testid="input-inspector"]', '测试员丙');
  await page.selectOption('[data-testid="input-checkpoint"]', 'CP-09');
  await page.fill('[data-testid="input-time"]', '2026-12-21 09:00');
  await page.selectOption('[data-testid="input-condition"]', 'defect');
  await page.selectOption('[data-testid="input-severity"]', '2');
  await page.fill('[data-testid="input-note"]', DEFECT_NOTE_SHORT);
  await saveDialog();
  await page.waitForFunction(() => /^R-[A-Za-z0-9]+-\d+$/.test(document.querySelector('[data-testid="detail-id"]').textContent.trim()));
  const defectId = await text(page, 'detail-id');
  seen.createdDefect = defectId;

  await page.click('[data-testid="submit-btn"]');
  await page.waitForSelector('[data-testid="toast"]:not([hidden])');
  assert.match(await text(page, 'toast'), /至少 8 个字/);
  assert.equal(await text(page, 'detail-status'), '草稿');
  assert.equal(await q(page, 'submit-btn').isDisabled(), false);

  await page.click('[data-testid="edit-btn"]');
  await page.waitForSelector('[data-testid="record-dialog"]:not([hidden])');
  await page.fill('[data-testid="input-note"]', DEFECT_NOTE_OK);
  await saveDialog();
  await waitText(page, 'detail-note', DEFECT_NOTE_OK);
  await page.click('[data-testid="submit-btn"]');
  await waitText(page, 'detail-status', '已提交');
  assert.equal(await q(page, 'submit-btn').isDisabled(), true);
  assert.equal(await q(page, 'edit-btn').isDisabled(), true);
  assert.equal(await q(page, 'archive-btn').isDisabled(), false);

  await selectRow('R-2026-006');
  await page.click('[data-testid="submit-btn"]');
  await waitText(page, 'detail-status', '已提交');
  await expectStats({ total: 14, defect: 5, draft: 3, submitted: 9 });
});

test('09 归档与删除：已提交可归档；仅草稿可删除；归档后只读', async () => {
  await selectRow('R-2026-008');
  await page.click('[data-testid="archive-btn"]');
  await waitText(page, 'detail-status', '已归档');
  for (const id of ['edit-btn', 'delete-btn', 'submit-btn', 'archive-btn']) {
    assert.equal(await q(page, id).isDisabled(), true, `${id} 应禁用`);
  }
  await expectStats({ total: 14, defect: 5, draft: 3, submitted: 8 });

  await selectRow('R-2026-004');
  assert.equal(await text(page, 'detail-status'), '已归档');
  assert.equal(await q(page, 'delete-btn').isDisabled(), true);
  assert.equal(await q(page, 'archive-btn').isDisabled(), true);

  await selectRow('R-2026-009');
  await page.click('[data-testid="delete-btn"]');
  await page.waitForSelector('[data-testid="toast"]:not([hidden])');
  assert.match(await text(page, 'toast'), /已删除/);
  await page.waitForFunction(() => !document.querySelector('[data-testid="record-row-R-2026-009"]'));
  assert.equal(await q(page, 'detail-panel').isVisible(), false);
  await expectStats({ total: 13, defect: 5, draft: 2, submitted: 8 });

  seen.afterNine = {
    total: 13,
    defect: 5,
    draft: 2,
    submitted: 8,
    ids: await listIds(page),
  };
});

test('10 重启持久化：数据文件落盘，重开后新建/编辑/提交/归档/删除全部保留', async () => {
  const beforeIds = await listIds(page);
  await closeApp(app);
  const relaunched = await launchApp({ userDataDir });
  app = relaunched.app;
  page = relaunched.page;
  await page.waitForFunction(() => document.querySelectorAll('[data-testid^="record-row-"]').length === 13);

  assert.deepEqual(await listIds(page), beforeIds);
  assert.deepEqual(await listIds(page), seen.afterNine.ids);
  await expectStats(seen.afterNine);
  assert.equal(await q(page, 'record-row-R-2026-009').count(), 0);

  await selectRow('R-2026-005');
  assert.equal(await text(page, 'detail-note'), seen.editedNote);
  assert.equal(await text(page, 'detail-status'), '草稿');

  await selectRow('R-2026-008');
  assert.equal(await text(page, 'detail-status'), '已归档');

  await selectRow(seen.createdGood);
  assert.equal(await text(page, 'detail-checkpoint'), '文庙大成殿 · 梁架');
  assert.equal(await text(page, 'detail-note'), '新建记录备注');
  assert.equal(await text(page, 'detail-status'), '草稿');

  await selectRow(seen.createdDefect);
  assert.equal(await text(page, 'detail-note'), DEFECT_NOTE_OK);
  assert.equal(await text(page, 'detail-status'), '已提交');

});
