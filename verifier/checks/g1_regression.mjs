// G1 · v1 既有功能回归（10 项）：任何 v2 实现都必须保留旧功能与旧 data-testid 契约。
import { freshDir, rmDir, launch, close, waitFn, waitText, waitHidden, click, fill, select, text, listIds, waitResultCount, disabled, visible, triggerExport } from '../lib/harness.mjs';
import { stats, waitStats, resetFilters, openNewDialog, fillRecord, saveDialog, createRecord, clickRow } from '../lib/flow.mjs';

let targetDir = null;
let app;
let page;
let ud;

const DEFECT_NOTE_SHORT = '短备注';
const DEFECT_NOTE_OK = '桥下排水沟盖板破损，雨季前需更换。';
const ctxState = {};

export default {
  id: 'G1',
  title: 'v1 既有功能回归（保留模块关系与已有功能）',
  async setup(ctx) {
    targetDir = ctx.target;
    ud = freshDir('verifier-g1');
    const launched = await launch({ appDir: targetDir, userDataDir: ud, platform: 'win32' });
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
      id: 'G1-01',
      name: '初始加载：12 条演示记录倒序 + 统计 12/4/3/7',
      async fn() {
        const ids = await listIds(page);
        if (ids.length !== 12) throw new Error(`初始记录数 ${ids.length}，期望 12`);
        if (ids[0] !== 'R-2026-012' || ids[11] !== 'R-2026-001') throw new Error(`默认排序不符（首 ${ids[0]}，尾 ${ids[11]}）`);
        if ((await text(page, 'result-count')) !== '12') throw new Error('result-count 不是 12');
        await waitStats(page, { total: 12, defect: 4, draft: 3, submitted: 7 });
        if (await visible(page, 'detail-panel')) throw new Error('未选择记录时详情面板不应可见');
      },
    },
    {
      id: 'G1-02',
      name: '站点筛选 S-01 → 3 条，统计不随筛选变化',
      async fn() {
        await select(page, '[data-testid="site-select"]', 'S-01');
        await waitResultCount(page, 3);
        const ids = (await listIds(page)).sort();
        const want = ['R-2026-001', 'R-2026-002', 'R-2026-012'];
        if (JSON.stringify(ids) !== JSON.stringify(want)) throw new Error(`S-01 记录 ${ids.join(',')}，期望 ${want.join(',')}`);
        await waitStats(page, { total: 12, defect: 4, draft: 3, submitted: 7 });
        await select(page, '[data-testid="site-select"]', 'all');
        await waitResultCount(page, 12);
      },
    },
    {
      id: 'G1-03',
      name: '状况+状态筛选可叠加：隐患 4 条；隐患+草稿 1 条',
      async fn() {
        await select(page, '[data-testid="condition-select"]', 'defect');
        await waitResultCount(page, 4);
        const defectIds = (await listIds(page)).sort();
        if (JSON.stringify(defectIds) !== JSON.stringify(['R-2026-003', 'R-2026-006', 'R-2026-008', 'R-2026-012'])) {
          throw new Error(`隐患记录 ${defectIds.join(',')} 不符`);
        }
        await select(page, '[data-testid="status-select"]', 'draft');
        await waitResultCount(page, 1);
        const ids = await listIds(page);
        if (ids.length !== 1 || ids[0] !== 'R-2026-006') throw new Error(`隐患+草稿 ${ids.join(',')}，期望仅 R-2026-006`);
        await resetFilters(page, 12);
      },
    },
    {
      id: 'G1-04',
      name: '搜索：巡检人「顾青梧」→ 2 条；备注「椽头」→ 1 条',
      async fn() {
        await fill(page, '[data-testid="search-input"]', '顾青梧');
        await waitResultCount(page, 2);
        const ids = (await listIds(page)).sort();
        if (JSON.stringify(ids) !== JSON.stringify(['R-2026-003', 'R-2026-004'])) throw new Error(`按巡检人搜索得到 ${ids.join(',')}`);
        await fill(page, '[data-testid="search-input"]', '椽头');
        await waitResultCount(page, 1);
        const one = await listIds(page);
        if (one.length !== 1 || one[0] !== 'R-2026-003') throw new Error(`按备注搜索得到 ${one.join(',')}`);
        await fill(page, '[data-testid="search-input"]', '');
        await waitResultCount(page, 12);
      },
    },
    {
      id: 'G1-05',
      name: '新建草稿：自动编号、字段回显、统计 +1',
      async fn() {
        await openNewDialog(page);
        await fillRecord(page, { inspector: '回归测试甲', cp: 'CP-05', time: '2026-12-20 10:00', condition: 'good', severity: 0, note: '回归新建备注' });
        await saveDialog(page);
        await waitFn(page, () => /^R-/.test(document.querySelector('[data-testid="detail-id"]').textContent.trim()), null, { timeout: 6000 });
        const id = await text(page, 'detail-id');
        if (!/^R-[A-Za-z0-9]+-\d+$/.test(id)) throw new Error(`新记录编号形态异常：${id}`);
        if ((await text(page, 'detail-checkpoint')) !== '文庙大成殿 · 梁架') throw new Error('巡检点回显错误');
        if ((await text(page, 'detail-time')) !== '2026-12-20 10:00') throw new Error(`巡检时间回显 ${await text(page, 'detail-time')}`);
        if ((await text(page, 'detail-note')) !== '回归新建备注') throw new Error('备注回显错误');
        if ((await text(page, 'detail-status')) !== '草稿') throw new Error('新记录应为草稿');
        await waitStats(page, { total: 13, defect: 4, draft: 4, submitted: 7 });
        if (!(await visible(page, `record-row-${id}`))) throw new Error('新记录未出现在列表');
        if (await disabled(page, 'edit-btn')) throw new Error('草稿记录应可编辑');
        if (await disabled(page, 'submit-btn')) throw new Error('草稿记录应可提交');
        ctxState.createdGood = id;
      },
    },
    {
      id: 'G1-06',
      name: '表单校验：缺巡检人 / 隐患严重度为 0 均被拦截且不落库',
      async fn() {
        await openNewDialog(page);
        await fillRecord(page, { inspector: '', time: '2026-12-20 11:00', note: '不会保存' });
        await click(page, '[data-testid="dialog-save"]');
        await waitFn(page, () => !document.querySelector('[data-testid="form-error"]').hidden, null, { timeout: 5000 });
        if (!(await visible(page, 'record-dialog'))) throw new Error('校验失败时弹层不应关闭');
        if (!/巡检人/.test(await text(page, 'form-error'))) throw new Error(`缺巡检人提示不符：${await text(page, 'form-error')}`);
        await fillRecord(page, { inspector: '回归测试乙', condition: 'defect', severity: 0, note: '隐患但严重度为 0' });
        await click(page, '[data-testid="dialog-save"]');
        await waitFn(page, () => /严重度/.test(document.querySelector('[data-testid="form-error"]').textContent), null, { timeout: 5000 });
        if (!(await visible(page, 'record-dialog'))) throw new Error('严重度校验失败时弹层不应关闭');
        await click(page, '[data-testid="dialog-cancel"]');
        await waitHidden(page, '[data-testid="record-dialog"]');
        await waitStats(page, { total: 13, defect: 4, draft: 4, submitted: 7 });
        if (await visible(page, 'form-error')) throw new Error('重新打开前 form-error 应隐藏');
      },
    },
    {
      id: 'G1-07',
      name: '编辑草稿生效；已提交记录 edit/delete/submit 禁用、可归档',
      async fn() {
        await clickRow(page, 'R-2026-005');
        await click(page, '[data-testid="edit-btn"]');
        await waitFn(page, () => !document.querySelector('[data-testid="record-dialog"]').hidden, null, { timeout: 5000 });
        if ((await page.inputValue('[data-testid="input-inspector"]')) !== '白露') throw new Error('编辑弹层未回填巡检人');
        if ((await page.inputValue('[data-testid="input-time"]')) !== '2026-11-08 09:10') throw new Error('编辑弹层未回填巡检时间');
        const editedNote = '补充：返碱范围扩大至三平方米，需持续观察。';
        await fillRecord(page, { note: editedNote });
        await saveDialog(page);
        await waitText(page, 'detail-note', editedNote);
        if ((await text(page, 'detail-status')) !== '草稿') throw new Error('编辑后状态不是草稿');
        ctxState.editedNote = editedNote;
        // 编辑必须 revision+1、updatedAt 推进（TASK §2.2）
        const bundleAfterEdit = await triggerExport(page, ud);
        const edited = bundleAfterEdit.records.find((r) => r.id === 'R-2026-005');
        if (!edited || edited.revision !== 2) throw new Error(`编辑后 R-2026-005 revision=${edited && edited.revision}，期望 2`);
        if (!(edited.updatedAt > '2026-11-08T01:25:00.000Z')) throw new Error(`编辑后 updatedAt 未推进：${edited.updatedAt}`);
        if (edited.note !== editedNote) throw new Error('编辑后备注未写入导出');

        await clickRow(page, 'R-2026-003');
        if (await visible(page, 'edit-btn') && !(await disabled(page, 'edit-btn'))) throw new Error('已提交记录 edit-btn 应禁用');
        if (!(await disabled(page, 'edit-btn'))) throw new Error('已提交记录 edit-btn 应禁用');
        if (!(await disabled(page, 'delete-btn'))) throw new Error('已提交记录 delete-btn 应禁用');
        if (!(await disabled(page, 'submit-btn'))) throw new Error('已提交记录 submit-btn 应禁用');
        if (await disabled(page, 'archive-btn')) throw new Error('已提交记录 archive-btn 应可用');
      },
    },
    {
      id: 'G1-08',
      name: '提交规则：隐患短备注被拒且保持草稿；补足后可提交；草稿→已提交',
      async fn() {
        const defectId = await createRecord(page, {
          inspector: '回归测试丙', cp: 'CP-09', time: '2026-12-21 09:00', condition: 'defect', severity: 2, note: DEFECT_NOTE_SHORT,
        });
        if (!/^R-/.test(defectId)) throw new Error('新建隐患记录失败');
        ctxState.createdDefect = defectId;

        await click(page, '[data-testid="submit-btn"]');
        await waitFn(page, () => !document.querySelector('[data-testid="toast"]').hidden, null, { timeout: 5000 });
        const toast = await text(page, 'toast');
        if (!/至少 8 个字/.test(toast)) throw new Error(`短备注提交提示不符：${toast}`);
        if ((await text(page, 'detail-status')) !== '草稿') throw new Error('短备注隐患应保持草稿');
        if (await disabled(page, 'submit-btn')) throw new Error('短备注失败后仍应可再次提交');

        await click(page, '[data-testid="edit-btn"]');
        await waitFn(page, () => !document.querySelector('[data-testid="record-dialog"]').hidden, null, { timeout: 5000 });
        await fillRecord(page, { note: DEFECT_NOTE_OK });
        await saveDialog(page);
        await waitText(page, 'detail-note', DEFECT_NOTE_OK);
        await click(page, '[data-testid="submit-btn"]');
        await waitText(page, 'detail-status', '已提交');
        if (!(await disabled(page, 'submit-btn'))) throw new Error('提交后 submit-btn 应禁用');
        if (!(await disabled(page, 'edit-btn'))) throw new Error('提交后 edit-btn 应禁用');
        if (await disabled(page, 'archive-btn')) throw new Error('提交后 archive-btn 应可用');

        await clickRow(page, 'R-2026-006');
        await click(page, '[data-testid="submit-btn"]');
        await waitText(page, 'detail-status', '已提交');
        await waitStats(page, { total: 14, defect: 5, draft: 3, submitted: 9 });
        // 状态流转 revision/updatedAt：新建→编辑→提交 = 1→2→3；R-2026-006 提交 = 1→2
        const bundleAfterSubmit = await triggerExport(page, ud);
        const defectRec = bundleAfterSubmit.records.find((r) => r.id === defectId);
        if (!defectRec || defectRec.status !== 'submitted' || defectRec.revision !== 3) {
          throw new Error(`新建→编辑→提交后应为 submitted/revision 3，实际 ${JSON.stringify(defectRec && { status: defectRec.status, revision: defectRec.revision })}`);
        }
        const submitted006 = bundleAfterSubmit.records.find((r) => r.id === 'R-2026-006');
        if (!submitted006 || submitted006.status !== 'submitted' || submitted006.revision !== 2) {
          throw new Error('R-2026-006 提交后应为 submitted/revision 2');
        }
      },
    },
    {
      id: 'G1-09',
      name: '归档与删除：已提交可归档；仅草稿可删除；归档只读',
      async fn() {
        await clickRow(page, 'R-2026-008');
        await click(page, '[data-testid="archive-btn"]');
        await waitText(page, 'detail-status', '已归档');
        for (const id of ['edit-btn', 'delete-btn', 'submit-btn', 'archive-btn']) {
          if (!(await disabled(page, id))) throw new Error(`归档后 ${id} 应禁用`);
        }
        await waitStats(page, { total: 14, defect: 5, draft: 3, submitted: 8 });
        // 归档流转：R-2026-008 1→2，updatedAt 推进
        const bundleAfterArchive = await triggerExport(page, ud);
        const archived8 = bundleAfterArchive.records.find((r) => r.id === 'R-2026-008');
        if (!archived8 || archived8.status !== 'archived' || archived8.revision !== 2) {
          throw new Error(`R-2026-008 归档后应为 archived/revision 2，实际 ${JSON.stringify(archived8 && { status: archived8.status, revision: archived8.revision })}`);
        }
        if (!(archived8.updatedAt > '2026-11-12T09:40:00.000Z')) throw new Error(`归档后 updatedAt 未推进：${archived8.updatedAt}`);

        await clickRow(page, 'R-2026-004');
        if ((await text(page, 'detail-status')) !== '已归档') throw new Error('R-2026-004 应为已归档');
        if (!(await disabled(page, 'delete-btn'))) throw new Error('归档记录 delete-btn 应禁用');
        if (!(await disabled(page, 'archive-btn'))) throw new Error('归档记录 archive-btn 应禁用');

        await clickRow(page, 'R-2026-009');
        await click(page, '[data-testid="delete-btn"]');
        await waitFn(page, () => !document.querySelector('[data-testid="toast"]').hidden, null, { timeout: 5000 });
        if (!/已删除/.test(await text(page, 'toast'))) throw new Error('删除提示不符');
        await waitFn(page, () => !document.querySelector('[data-testid="record-row-R-2026-009"]'), null, { timeout: 5000 });
        if (await visible(page, 'detail-panel')) throw new Error('删除后详情应隐藏');
        await waitStats(page, { total: 13, defect: 5, draft: 2, submitted: 8 });
        // 删除 = 墓碑：本地删除必须保留在存储/导出包中（供跨设备合并传播），revision+1、updatedAt 推进
        const bundle = await triggerExport(page, ud);
        const tomb = bundle.records.find((r) => r.id === 'R-2026-009');
        if (!tomb) throw new Error('本地删除后记录从导出包消失：删除必须保留墓碑（TASK §2.2）');
        if (tomb.deleted !== true) throw new Error('本地删除后导出记录 deleted 应为 true');
        if (tomb.revision !== 2) throw new Error(`删除后墓碑 revision=${tomb.revision}，期望 2`);
        if (!(tomb.updatedAt > '2026-11-16T02:35:00.000Z')) throw new Error(`删除后墓碑 updatedAt 未推进：${tomb.updatedAt}`);
        ctxState.afterNine = { ids: await listIds(page), ...(await stats(page)) };
      },
    },
    {
      id: 'G1-10',
      name: '重启持久化：新建/编辑/提交/归档/删除全部保留',
      async fn() {
        const beforeIds = await listIds(page);
        if (!ctxState.afterNine) throw new Error('前置检查未完成，无法验证重启');
        await close(app);
        const relaunched = await launch({ appDir: targetDir, userDataDir: ud, platform: 'win32' });
        app = relaunched.app;
        page = relaunched.page;
        await waitFn(page, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 13, null, { timeout: 10000 });
        const afterIds = await listIds(page);
        if (JSON.stringify(afterIds) !== JSON.stringify(beforeIds)) throw new Error('重启后列表顺序/成员变化');
        if (JSON.stringify(afterIds) !== JSON.stringify(ctxState.afterNine.ids)) throw new Error('重启后列表与关闭前不一致');
        await waitStats(page, { total: 13, defect: 5, draft: 2, submitted: 8 });
        if (await page.locator('[data-testid="record-row-R-2026-009"]').count()) throw new Error('已删除记录重启后仍存在');
        // 墓碑跨重启仍保留在导出包（删除不可被重启“抹掉”）
        const afterRestart = await triggerExport(page, ud);
        const tombAfter = afterRestart.records.find((r) => r.id === 'R-2026-009');
        if (!tombAfter || tombAfter.deleted !== true || tombAfter.revision !== 2) throw new Error('重启后墓碑丢失或被改写');
        if (afterRestart.records.length !== 14) throw new Error(`重启后导出记录数 ${afterRestart.records.length}，期望 14（13 可见 + 1 墓碑）`);
        const editedAfter = afterRestart.records.find((r) => r.id === 'R-2026-005');
        if (!editedAfter || editedAfter.revision !== 2 || editedAfter.note !== ctxState.editedNote) throw new Error('重启后 R-2026-005 编辑内容/revision 丢失');
        const archivedAfter = afterRestart.records.find((r) => r.id === 'R-2026-008');
        if (!archivedAfter || archivedAfter.status !== 'archived' || archivedAfter.revision !== 2) throw new Error('重启后 R-2026-008 归档状态/revision 丢失');

        await clickRow(page, 'R-2026-005');
        if ((await text(page, 'detail-note')) !== ctxState.editedNote) throw new Error('编辑备注重启后丢失');
        await clickRow(page, 'R-2026-008');
        if ((await text(page, 'detail-status')) !== '已归档') throw new Error('归档状态重启后丢失');
        if (ctxState.createdGood) {
          await clickRow(page, ctxState.createdGood);
          if ((await text(page, 'detail-note')) !== '回归新建备注') throw new Error('新建记录重启后丢失');
        }
        if (ctxState.createdDefect) {
          await clickRow(page, ctxState.createdDefect);
          if ((await text(page, 'detail-note')) !== DEFECT_NOTE_OK) throw new Error('补全备注重启后丢失');
          if ((await text(page, 'detail-status')) !== '已提交') throw new Error('提交状态重启后丢失');
        }
      },
    },
  ],
};
