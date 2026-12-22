// G4 · 导出 / 导入 / 合并：报告计数、冲突裁决、墓碑传播、幂等、坏包原子拒绝。
import {
  freshDir, rmDir, launch, close, waitFn, waitText, text, clickRow, click, visible, waitVisible,
  writeTempFile, readExport, triggerExport, sleep,
} from '../lib/harness.mjs';
import {
  stats, waitStats, createRecord, openImportPanel, closeImportPanel, chooseBundle,
} from '../lib/flow.mjs';
import {
  bundleB1, bundleTombstone002, bundleStaleLive002, bundleRevive002, bundleInvalid, utcOfLocal,
} from '../lib/fixtures.mjs';

let targetDir = null;
let app = null;
let page = null;
let ud = null;
let bundleDir = null;
let deviceId = null;
let localNewId = null;

const RECORD_KEYS = ['checkpointId', 'deleted', 'id', 'inspectedAt', 'inspector', 'note', 'revision', 'severity', 'status', 'updatedAt'].concat(['condition']).sort();

function fileMap() {
  const map = {
    b1: writeTempFile(bundleDir, 'b1.eaves', bundleB1()),
    tomb: writeTempFile(bundleDir, 'tomb-002.eaves', bundleTombstone002()),
    stale: writeTempFile(bundleDir, 'stale-002.eaves', bundleStaleLive002()),
    revive: writeTempFile(bundleDir, 'revive-002.eaves', bundleRevive002()),
    empty: writeTempFile(bundleDir, 'empty.eaves', { schema: 2, app: 'eaves', records: [] }),
  };
  for (const kind of ['parse', 'schema-version', 'schema-records', 'record-condition', 'record-time', 'record-severity', 'record-extra-missing', 'record-id', 'record-inspector', 'record-note', 'record-checkpoint', 'record-deleted', 'record-updated', 'dup', 'atomic']) {
    map[kind] = writeTempFile(bundleDir, `invalid-${kind}.eaves`, bundleInvalid(kind));
  }
  return map;
}

let files = null;

async function importFile(file) {
  await openImportPanel(page);
  const report = await chooseBundle(page, file);
  await closeImportPanel(page);
  return report;
}

async function importError(file, expectedCode, expectedPart) {
  await openImportPanel(page);
  const report = await chooseBundle(page, file);
  if (!report.errorVisible) throw new Error(`坏包应显示 import-error（期望 ${expectedCode}），实际 report=${JSON.stringify(report)}`);
  if (report.visible) throw new Error('坏包不应显示 import-report');
  if (!report.errorText.includes(expectedCode)) throw new Error(`错误提示「${report.errorText}」未包含 ${expectedCode}`);
  if (expectedPart && !report.errorText.includes(expectedPart)) throw new Error(`错误提示「${report.errorText}」未包含 ${expectedPart}`);
  await closeImportPanel(page);
  return report;
}

async function currentRecordsSnapshot() {
  const bundle = await triggerExport(page, ud);
  return JSON.stringify(bundle.records);
}

export default {
  id: 'G4',
  title: '导出 / 导入 / 合并（报告、冲突裁决、墓碑、幂等、坏包原子拒绝）',
  async setup(ctx) {
    targetDir = ctx.target;
    ud = freshDir('verifier-g4');
    bundleDir = freshDir('verifier-g4-bundles');
    files = fileMap();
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
      id: 'G4-01',
      name: '导出契约：schema=2/app=eaves/UTC ISO/deviceId/11 字段/按 id 排序/12 条',
      async fn() {
        const bundle = await triggerExport(page, ud);
        if (bundle.schema !== 2) throw new Error(`schema=${bundle.schema}`);
        if (bundle.app !== 'eaves') throw new Error(`app=${bundle.app}`);
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(bundle.exportedAt || '')) throw new Error(`exportedAt 非 UTC ISO：${bundle.exportedAt}`);
        if (!/^[A-Z0-9]{4}$/.test(bundle.deviceId || '')) throw new Error(`deviceId 非法：${bundle.deviceId}`);
        deviceId = bundle.deviceId;
        if (!Array.isArray(bundle.records) || bundle.records.length !== 12) throw new Error(`导出记录数 ${bundle.records && bundle.records.length}，期望 12`);
        const ids = bundle.records.map((r) => r.id);
        if (JSON.stringify(ids) !== JSON.stringify([...ids].sort())) throw new Error('导出记录未按 id 排序');
        for (const r of bundle.records) {
          const keys = Object.keys(r).sort();
          if (JSON.stringify(keys) !== JSON.stringify(RECORD_KEYS)) throw new Error(`记录 ${r.id} 字段集不符：${keys.join(',')}`);
          if (typeof r.deleted !== 'boolean') throw new Error(`记录 ${r.id} deleted 非布尔`);
          if (!Number.isInteger(r.revision) || r.revision < 1) throw new Error(`记录 ${r.id} revision 非法`);
        }
        const r1 = bundle.records.find((r) => r.id === 'R-2026-001');
        if (!r1) throw new Error('导出缺少 R-2026-001');
        if (r1.inspectedAt !== '2026-11-03T01:30:00.000Z') throw new Error(`R-2026-001 inspectedAt=${r1.inspectedAt}`);
        if (r1.updatedAt !== '2026-11-03T02:10:00.000Z') throw new Error(`R-2026-001 updatedAt=${r1.updatedAt}`);
        if (r1.checkpointId !== 'CP-01' || r1.revision !== 1 || r1.deleted !== false) throw new Error('R-2026-001 字段不符');
        const toast = await text(page, 'toast');
        if (!/已导出/.test(toast) || !/12/.test(toast)) throw new Error(`导出提示不符：${toast}`);
      },
    },
    {
      id: 'G4-02',
      name: '新记录编号按设备号分配（R-<deviceId>-0001）且导出即时可见',
      async fn() {
        if (!deviceId) throw new Error('前置导出未完成');
        localNewId = await createRecord(page, {
          inspector: '同步测试甲', cp: 'CP-05', time: '2026-12-20 10:00', condition: 'good', severity: 0, note: '本地新建记录',
        });
        const expectedId = `R-${deviceId}-0001`;
        if (localNewId !== expectedId) throw new Error(`新记录编号 ${localNewId}，期望 ${expectedId}`);
        const bundle = await triggerExport(page, ud);
        if (bundle.records.length !== 13) throw new Error(`导出记录数 ${bundle.records.length}，期望 13`);
        const rec = bundle.records.find((r) => r.id === localNewId);
        if (!rec) throw new Error('导出包缺少新记录');
        if (rec.inspectedAt !== utcOfLocal('2026-12-20 10:00')) throw new Error(`新记录 inspectedAt=${rec.inspectedAt}`);
        if (rec.revision !== 1 || rec.deleted !== false || rec.status !== 'draft' || rec.checkpointId !== 'CP-05') throw new Error('新记录字段不符');
        if (bundle.deviceId !== deviceId) throw new Error('deviceId 在两次导出间发生变化');
      },
    },
    {
      id: 'G4-03',
      name: '首次导入报告：新增 2 / 更新 1 / 未变 1 / 删除 2 / 冲突 2（tie、stale 各 1）',
      async fn() {
        const report = await importFile(files.b1);
        if (!report.visible) throw new Error('导入成功后应显示 import-report');
        if (report.errorVisible) throw new Error('导入成功不应显示 import-error');
        const got = {
          received: report.received, added: report.added, updated: report.updated,
          unchanged: report.unchanged, deleted: report.deleted, conflicts: report.conflicts,
        };
        const want = { received: 8, added: 2, updated: 1, unchanged: 1, deleted: 2, conflicts: 2 };
        if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`导入报告 ${JSON.stringify(got)}，期望 ${JSON.stringify(want)}`);
        const reasons = report.conflictItems.map((c) => `${c.id}:${c.reason}`).sort();
        if (JSON.stringify(reasons) !== JSON.stringify(['R-2026-005:tie', 'R-2026-006:stale'])) {
          throw new Error(`冲突明细 ${JSON.stringify(reasons)}，期望 R-2026-005:tie 与 R-2026-006:stale`);
        }
        if (report.conflictNoneVisible) throw new Error('有冲突时不应显示“没有冲突”');
        await waitStats(page, { total: 14, defect: 4, draft: 4, submitted: 8 });
        await waitFn(page, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 14, null, { timeout: 6000 });
      },
    },
    {
      id: 'G4-04',
      name: '合并语义落到界面：新增可见、更新生效、tie/stale 保留本地、墓碑隐藏、导出含墓碑',
      async fn() {
        if (!(await visible(page, 'record-row-R-Z9Q8-0001'))) throw new Error('新增记录 R-Z9Q8-0001 未出现在列表');
        if (!(await visible(page, 'record-row-R-Z9Q8-0002'))) throw new Error('新增记录 R-Z9Q8-0002 未出现在列表');
        if (await page.locator('[data-testid="record-row-R-2026-009"]').count()) throw new Error('被墓碑删除的 R-2026-009 仍显示');
        if (await page.locator('[data-testid="record-row-R-Z9Q8-0009"]').count()) throw new Error('未知 id 的墓碑不应显示为记录');

        const rowText = async (id) => ((await page.locator(`[data-testid="record-row-${id}"]`).textContent()) || '').trim();
        const r1 = await rowText('R-2026-001');
        if (!r1.includes('外业复核')) throw new Error('R-2026-001 更新未生效（行内未见新备注）');
        const r5 = await rowText('R-2026-005');
        if (r5.includes('冲突版本') || !r5.includes('外墙东段返碱范围约两平方米')) throw new Error('R-2026-005 tie 冲突应保留本地版本');
        const r6 = await rowText('R-2026-006');
        if (r6.includes('过期版本') || !r6.includes('西侧次间门扇下槛糟朽')) throw new Error('R-2026-006 stale 冲突应保留本地版本');

        await clickRow(page, 'R-Z9Q8-0001');
        if ((await text(page, 'detail-note')) !== '外单位导入记录一') throw new Error('导入记录详情备注不符');
        if ((await text(page, 'detail-checkpoint')) !== '文庙大成殿 · 梁架') throw new Error('导入记录巡检点不符');
        if ((await text(page, 'detail-time')) !== '2026-12-01 09:00') throw new Error(`导入记录时间回显 ${await text(page, 'detail-time')}，期望 2026-12-01 09:00`);
        if ((await text(page, 'detail-status')) !== '草稿') throw new Error('导入记录状态不符');
        await clickRow(page, 'R-2026-001');
        if ((await text(page, 'detail-note')) !== '屋面瓦件整体完整，西侧檐口有少量杂草。（外业复核）') throw new Error('R-2026-001 更新后备注不符');
        if ((await text(page, 'detail-time')) !== '2026-11-03 09:30') throw new Error('R-2026-001 巡检时间回显不符');

        const bundle = await triggerExport(page, ud);
        if (bundle.records.length !== 16) throw new Error(`导出记录数 ${bundle.records.length}，期望 16（14 条可见 + 2 条墓碑）`);
        const map = new Map(bundle.records.map((r) => [r.id, r]));
        const t9 = map.get('R-2026-009');
        if (!t9 || t9.deleted !== true || t9.revision !== 2 || t9.updatedAt !== '2026-11-16T03:00:00.000Z') throw new Error('R-2026-009 墓碑未写入导出包');
        const tz = map.get('R-Z9Q8-0009');
        if (!tz || tz.deleted !== true || tz.revision !== 3) throw new Error('R-Z9Q8-0009 未知墓碑未保留在导出包');
        const r1e = map.get('R-2026-001');
        if (!r1e || r1e.revision !== 2 || r1e.updatedAt !== '2026-11-03T03:00:00.000Z' || r1e.deleted !== false) throw new Error('R-2026-001 导出字段不符');
        const r5e = map.get('R-2026-005');
        if (!r5e || r5e.note !== '外墙东段返碱范围约两平方米，暂未见结构性裂缝。') throw new Error('R-2026-005 导出应保留本地版本');
        const r6e = map.get('R-2026-006');
        if (!r6e || r6e.note !== '西侧次间门扇下槛糟朽，开关有阻滞。') throw new Error('R-2026-006 导出应保留本地版本');
      },
    },
    {
      id: 'G4-05',
      name: '重复导入同一包幂等：added/updated/deleted 归零，冲突重复、数据逐字节不变',
      async fn() {
        const before = JSON.stringify(readExport(ud).records);
        const report = await importFile(files.b1);
        const got = {
          received: report.received, added: report.added, updated: report.updated,
          unchanged: report.unchanged, deleted: report.deleted, conflicts: report.conflicts,
        };
        const want = { received: 8, added: 0, updated: 0, unchanged: 6, deleted: 0, conflicts: 2 };
        if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`二次导入报告 ${JSON.stringify(got)}，期望 ${JSON.stringify(want)}`);
        const reasons = report.conflictItems.map((c) => `${c.id}:${c.reason}`).sort();
        if (JSON.stringify(reasons) !== JSON.stringify(['R-2026-005:tie', 'R-2026-006:stale'])) throw new Error(`二次导入冲突明细 ${JSON.stringify(reasons)}`);
        await waitFn(page, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 14, null, { timeout: 6000 });
        const after = await currentRecordsSnapshot();
        if (after !== before) throw new Error('重复导入后记录集合发生变化');
      },
    },
    {
      id: 'G4-06',
      name: '墓碑优先且不可被旧活记录复活：删除 002 → 旧副本导入只记 stale 冲突',
      async fn() {
        let report = await importFile(files.tomb);
        const got = { received: report.received, added: report.added, updated: report.updated, unchanged: report.unchanged, deleted: report.deleted, conflicts: report.conflicts };
        if (JSON.stringify(got) !== JSON.stringify({ received: 1, added: 0, updated: 0, unchanged: 0, deleted: 1, conflicts: 0 })) {
          throw new Error(`墓碑导入报告 ${JSON.stringify(got)}`);
        }
        if (await page.locator('[data-testid="record-row-R-2026-002"]').count()) throw new Error('墓碑生效后 R-2026-002 仍显示');
        await waitStats(page, { total: 13, defect: 4, draft: 4, submitted: 7 });
        let bundle = await triggerExport(page, ud);
        let r2 = new Map(bundle.records.map((r) => [r.id, r])).get('R-2026-002');
        if (!r2 || r2.deleted !== true || r2.revision !== 2 || r2.updatedAt !== '2026-11-05T00:00:00.000Z') throw new Error('R-2026-002 墓碑未写入导出');

        report = await importFile(files.stale);
        const got2 = { received: report.received, added: report.added, updated: report.updated, unchanged: report.unchanged, deleted: report.deleted, conflicts: report.conflicts };
        if (JSON.stringify(got2) !== JSON.stringify({ received: 1, added: 0, updated: 0, unchanged: 0, deleted: 0, conflicts: 1 })) {
          throw new Error(`旧活记录导入报告 ${JSON.stringify(got2)}，期望仅 1 条 stale 冲突`);
        }
        if (report.conflictItems.length !== 1 || report.conflictItems[0].id !== 'R-2026-002' || report.conflictItems[0].reason !== 'stale') {
          throw new Error(`旧活记录冲突明细 ${JSON.stringify(report.conflictItems)}`);
        }
        if (await page.locator('[data-testid="record-row-R-2026-002"]').count()) throw new Error('旧活记录把已删除的 R-2026-002 复活了');
        bundle = await triggerExport(page, ud);
        r2 = new Map(bundle.records.map((r) => [r.id, r])).get('R-2026-002');
        if (!r2 || r2.deleted !== true || r2.revision !== 2) throw new Error('旧活记录导入改动了墓碑');
        await waitFn(page, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 13, null, { timeout: 6000 });
      },
    },
    {
      id: 'G4-07',
      name: '更新的活记录可合法复活：新版本覆盖墓碑并回到列表',
      async fn() {
        const report = await importFile(files.revive);
        const got = { received: report.received, added: report.added, updated: report.updated, unchanged: report.unchanged, deleted: report.deleted, conflicts: report.conflicts };
        if (JSON.stringify(got) !== JSON.stringify({ received: 1, added: 0, updated: 1, unchanged: 0, deleted: 0, conflicts: 0 })) {
          throw new Error(`复活导入报告 ${JSON.stringify(got)}`);
        }
        await waitFn(page, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 14, null, { timeout: 6000 });
        if (!(await visible(page, 'record-row-R-2026-002'))) throw new Error('新版本未让 R-2026-002 回到列表');
        await clickRow(page, 'R-2026-002');
        if ((await text(page, 'detail-note')) !== '复核后恢复：西山墙榫卯缝隙已灌浆处理。') throw new Error('复活后备注不符');
        if ((await text(page, 'detail-status')) !== '已提交') throw new Error('复活后状态不符');
        const bundle = await triggerExport(page, ud);
        const r2 = new Map(bundle.records.map((r) => [r.id, r])).get('R-2026-002');
        if (!r2 || r2.deleted !== false || r2.revision !== 3 || r2.updatedAt !== '2026-11-06T00:00:00.000Z') throw new Error(`复活后导出字段不符：${JSON.stringify(r2)}`);
        await waitStats(page, { total: 14, defect: 4, draft: 4, submitted: 8 });
      },
    },
    {
      id: 'G4-08',
      name: '坏包（非 JSON / schema 版本错 / records 非数组）→ 对应错误码且不改数据',
      async fn() {
        const before = await currentRecordsSnapshot();
        await importError(files.parse, 'E_BUNDLE_PARSE');
        await importError(files['schema-version'], 'E_BUNDLE_SCHEMA');
        await importError(files['schema-records'], 'E_BUNDLE_SCHEMA');
        await sleep(150);
        if ((await currentRecordsSnapshot()) !== before) throw new Error('坏包导入后数据发生变化');
        await waitFn(page, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 14, null, { timeout: 6000 });
      },
    },
    {
      id: 'G4-09',
      name: '坏记录/重复编号 → E_BUNDLE_RECORD / E_BUNDLE_DUP 且不改数据',
      async fn() {
        const before = await currentRecordsSnapshot();
        await importError(files['record-condition'], 'E_BUNDLE_RECORD');
        await importError(files['record-time'], 'E_BUNDLE_RECORD');
        await importError(files['record-severity'], 'E_BUNDLE_RECORD');
        await importError(files['record-extra-missing'], 'E_BUNDLE_RECORD');
        await importError(files['record-id'], 'E_BUNDLE_RECORD');
        await importError(files['record-inspector'], 'E_BUNDLE_RECORD');
        await importError(files['record-note'], 'E_BUNDLE_RECORD');
        await importError(files['record-checkpoint'], 'E_BUNDLE_RECORD');
        await importError(files['record-deleted'], 'E_BUNDLE_RECORD');
        await importError(files['record-updated'], 'E_BUNDLE_RECORD');
        await importError(files.dup, 'E_BUNDLE_DUP');
        await sleep(150);
        if ((await currentRecordsSnapshot()) !== before) throw new Error('坏包导入后数据发生变化');
        await waitFn(page, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 14, null, { timeout: 6000 });
      },
    },
    {
      id: 'G4-10',
      name: '坏包全有或全无：合法记录 + 非法记录同包 → 整包拒绝，合法记录也不落库',
      async fn() {
        const before = await currentRecordsSnapshot();
        await importError(files.atomic, 'E_BUNDLE_RECORD');
        await sleep(150);
        if ((await currentRecordsSnapshot()) !== before) throw new Error('原子拒绝失败：数据发生变化');
        if (await page.locator('[data-testid="record-row-R-Z9Q8-0100"]').count()) throw new Error('同包内合法记录被部分写入');
        await waitFn(page, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 14, null, { timeout: 6000 });
      },
    },
    {
      id: 'G4-11',
      name: '空包（records: []）合法且零副作用；报告计数归零',
      async fn() {
        const before = await currentRecordsSnapshot();
        const report = await importFile(files.empty);
        if (!report.visible || report.errorVisible) throw new Error('空包应被视为合法的空导入');
        const got = { received: report.received, added: report.added, updated: report.updated, unchanged: report.unchanged, deleted: report.deleted, conflicts: report.conflicts };
        if (JSON.stringify(got) !== JSON.stringify({ received: 0, added: 0, updated: 0, unchanged: 0, deleted: 0, conflicts: 0 })) {
          throw new Error(`空包报告 ${JSON.stringify(got)}`);
        }
        if (report.conflictNoneVisible !== true) throw new Error('空包应显示“没有冲突”');
        await sleep(150);
        if ((await currentRecordsSnapshot()) !== before) throw new Error('空包导入后数据发生变化');
      },
    },
  ],
};
