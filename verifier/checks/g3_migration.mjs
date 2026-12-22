// G3 · v1 存量迁移：只读导入、时间归一化、不混入演示数据、重启幂等、v2 存在后忽略 v1。
import fs from 'node:fs';
import path from 'node:path';
import {
  freshDir, rmDir, launch, close, quitAndWait, waitFn, waitText, text, clickRow, sleep, click, visible, waitHidden,
} from '../lib/harness.mjs';
import { stats, waitStats, createRecord } from '../lib/flow.mjs';
import { legacyStorePath, readLegacyStore, utcOfLocal } from '../lib/fixtures.mjs';

let targetDir = null;
let app = null;
let page = null;
let ud = null;
let createdId = null;
let legacyBytesBefore = null;

const ids = Array.from({ length: 18 }, (_, i) => `R-7-${String(i + 1).padStart(3, '0')}`);

async function relaunch() {
  const launched = await launch({ appDir: targetDir, userDataDir: ud, platform: 'win32' });
  app = launched.app;
  page = launched.page;
}

export default {
  id: 'G3',
  title: 'v1 存量迁移（只读导入 / 时间归一化 / 幂等 / 不混入演示数据）',
  async setup(ctx) {
    targetDir = ctx.target;
    ud = freshDir('verifier-g3');
    const fixture = legacyStorePath();
    fs.copyFileSync(fixture, path.join(ud, 'eaves-store.json'));
    legacyBytesBefore = fs.readFileSync(path.join(ud, 'eaves-store.json'));
    await relaunch();
    await waitFn(page, (n) => document.querySelectorAll('[data-testid^="record-row-"]').length === n, 18, { timeout: 12000 });
  },
  async teardown() {
    await close(app);
    rmDir(ud);
  },
  checks: [
    {
      id: 'G3-01',
      name: 'v1 存量 18 条全部迁移可见；不混入 12 条演示数据；倒序正确',
      async fn() {
        const listed = await page.$$eval('[data-testid^="record-row-"]', (els) => els.map((el) => el.getAttribute('data-record-id')));
        if (listed.length !== 18) throw new Error(`迁移后可见 ${listed.length} 条，期望 18`);
        if (JSON.stringify([...listed].sort()) !== JSON.stringify(ids)) throw new Error(`迁移后编号集合不符：${listed.join(',')}`);
        if (listed[0] !== 'R-7-018' || listed[17] !== 'R-7-001') throw new Error(`迁移后排序不符：首 ${listed[0]} 尾 ${listed[17]}`);
        if (await page.locator('[data-testid="record-row-R-2026-001"]').count()) throw new Error('迁移场景不应写入演示数据 R-2026-001');
        if ((await text(page, 'result-count')) !== '18') throw new Error('result-count 不是 18');
      },
    },
    {
      id: 'G3-02',
      name: '迁移字段与东八区时间回显正确（R-7-003：隐患 3 级 / 已提交 / 14:00）',
      async fn() {
        await clickRow(page, 'R-7-003');
        const want = {
          'detail-checkpoint': '文庙大成殿 · 屋面',
          'detail-site': '文庙大成殿',
          'detail-inspector': '祁连',
          'detail-time': '2026-10-05 14:00',
          'detail-condition': '隐患',
          'detail-severity': '3',
          'detail-note': '大成殿西坡屋面多处瓦件滑移，望板见水渍。',
          'detail-status': '已提交',
        };
        for (const [key, value] of Object.entries(want)) {
          const got = await text(page, key);
          if (got !== value) throw new Error(`${key} 回显「${got}」，期望「${value}」`);
        }
        await clickRow(page, 'R-7-001');
        if ((await text(page, 'detail-time')) !== '2026-10-02 08:05') throw new Error('R-7-001 巡检时间回显不符');
        if ((await text(page, 'detail-condition')) !== '完好') throw new Error('R-7-001 状况回显不符');
      },
    },
    {
      id: 'G3-03',
      name: '迁移后统计：18 条 / 隐患 5 / 草稿 5 / 已提交 9；归档记录可见',
      async fn() {
        await waitStats(page, { total: 18, defect: 5, draft: 5, submitted: 9 });
        if (!(await visible(page, 'record-row-R-7-004'))) throw new Error('归档记录 R-7-004 应可见');
        if ((await text(page, 'result-count')) !== '18') throw new Error('result-count 异常');
      },
    },
    {
      id: 'G3-04',
      name: 'v1 存量文件保持只读（内容字节不变）',
      async fn() {
        const nowBytes = fs.readFileSync(path.join(ud, 'eaves-store.json'));
        if (!legacyBytesBefore.equals(nowBytes)) throw new Error('v1 存量库在迁移/启动过程中被改写');
      },
    },
    {
      id: 'G3-05',
      name: '迁移后 UTC 归一化：导出包中 inspectedAt/updatedAt 为 UTC ISO，revision=1',
      async fn() {
        await click(page, '[data-testid="export-btn"]');
        await waitFn(page, () => !document.querySelector('[data-testid="toast"]').hidden, null, { timeout: 6000 });
        const file = path.join(ud, 'exports', 'eaves-export.eaves');
        const bundle = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (bundle.schema !== 2) throw new Error('导出包 schema 不是 2');
        if (!Array.isArray(bundle.records) || bundle.records.length !== 18) throw new Error(`导出包记录数 ${bundle.records && bundle.records.length}，期望 18`);
        const byId = new Map(bundle.records.map((r) => [r.id, r]));
        const r003 = byId.get('R-7-003');
        if (!r003) throw new Error('导出包缺 R-7-003');
        if (r003.checkpointId !== 'CP-04') throw new Error('cpId 未映射为 checkpointId');
        if (r003.inspectedAt !== utcOfLocal('2026-10-05 14:00')) throw new Error(`inspectedAt=${r003.inspectedAt}，期望 ${utcOfLocal('2026-10-05 14:00')}`);
        if (r003.updatedAt !== utcOfLocal('2026-10-05 14:45')) throw new Error(`updatedAt=${r003.updatedAt}，期望 ${utcOfLocal('2026-10-05 14:45')}`);
        if (r003.revision !== 1) throw new Error(`迁移记录 revision=${r003.revision}，期望 1`);
        if (r003.deleted !== false) throw new Error('迁移记录 deleted 应为 false');
        const r018 = byId.get('R-7-018');
        if (!r018 || r018.inspectedAt !== utcOfLocal('2026-10-27 16:10') || r018.updatedAt !== utcOfLocal('2026-10-27 16:30')) throw new Error('R-7-018 时间换算不符');
        const r001 = byId.get('R-7-001');
        if (!r001 || r001.inspectedAt !== utcOfLocal('2026-10-02 08:05')) throw new Error('R-7-001 时间换算不符');
        // R-7-012 的 v1 记录缺 updatedAt → 回退 savedAt（2026-10-28 09:00，东八区）
        const r012 = byId.get('R-7-012');
        if (!r012 || r012.inspectedAt !== utcOfLocal('2026-10-18 10:10')) throw new Error('R-7-012 inspectedAt 换算不符');
        if (r012.updatedAt !== utcOfLocal('2026-10-28 09:00')) throw new Error(`R-7-012 updatedAt=${r012.updatedAt}，期望回退 savedAt=${utcOfLocal('2026-10-28 09:00')}`);
        if (r012.revision !== 1 || r012.deleted !== false) throw new Error('R-7-012 revision/deleted 不符');
        for (const r of bundle.records) {
          if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.inspectedAt) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.updatedAt)) {
            throw new Error(`导出记录 ${r.id} 的时间不是 UTC ISO 毫秒格式`);
          }
        }
      },
    },
    {
      id: 'G3-06',
      name: '迁移后新建并入 v2 存储：重启不重复导入 v1、不覆盖新数据',
      async fn() {
        createdId = await createRecord(page, {
          inspector: '迁移测试员', cp: 'CP-05', time: '2026-12-22 09:00', condition: 'good', severity: 0, note: '迁移后新增记录',
        });
        if (!/^R-[A-Za-z0-9]+-\d+$/.test(createdId)) throw new Error(`新建记录编号异常：${createdId}`);
        await waitStats(page, { total: 19, defect: 5, draft: 6, submitted: 9 });
        const exited = await quitAndWait(app, 9000);
        if (!exited) throw new Error('退出超时');
        await relaunch();
        await waitFn(page, (n) => document.querySelectorAll('[data-testid^="record-row-"]').length === n, 19, { timeout: 12000 });
        const listed = await page.$$eval('[data-testid^="record-row-"]', (els) => els.map((el) => el.getAttribute('data-record-id')));
        const want = [...ids, createdId].sort();
        if (JSON.stringify([...listed].sort()) !== JSON.stringify(want)) throw new Error(`重启后记录集合不符：${listed.join(',')}`);
        if (await page.locator('[data-testid="record-row-R-2026-001"]').count()) throw new Error('重启后不应混入演示数据');
        await waitStats(page, { total: 19, defect: 5, draft: 6, submitted: 9 });
        await clickRow(page, createdId);
        if ((await text(page, 'detail-note')) !== '迁移后新增记录') throw new Error('迁移后新建记录内容丢失');
        const nowBytes = fs.readFileSync(path.join(ud, 'eaves-store.json'));
        if (!legacyBytesBefore.equals(nowBytes)) throw new Error('v1 存量库在重启后被改写');
      },
    },
    {
      id: 'G3-07',
      name: 'v2 存储已存在后忽略 v1 变化（向 v1 追加的记录不会再次导入）',
      async fn() {
        const exited = await quitAndWait(app, 9000);
        if (!exited) throw new Error('退出超时');
        const legacyPath = path.join(ud, 'eaves-store.json');
        const legacy = JSON.parse(fs.readFileSync(legacyPath, 'utf8'));
        legacy.records.push({
          id: 'R-7-999', cpId: 'CP-13', inspector: '旧系统补录', inspectedAt: '2026-10-29 09:00',
          condition: 'good', severity: 0, note: '迁移完成后才写入 v1 的旧记录', status: 'draft', updatedAt: '2026-10-29 09:10',
        });
        fs.writeFileSync(legacyPath, `${JSON.stringify(legacy, null, 2)}\n`, 'utf8');
        await relaunch();
        await waitFn(page, (n) => document.querySelectorAll('[data-testid^="record-row-"]').length === n, 19, { timeout: 12000 });
        await sleep(300);
        if (await page.locator('[data-testid="record-row-R-7-999"]').count()) throw new Error('v2 已存在时不应再次导入 v1 新增记录');
        const listed = await page.$$eval('[data-testid^="record-row-"]', (els) => els.map((el) => el.getAttribute('data-record-id')));
        if (listed.length !== 19) throw new Error(`重启后记录数 ${listed.length}，期望 19`);
        await waitStats(page, { total: 19, defect: 5, draft: 6, submitted: 9 });
        if (await page.locator('[data-testid="record-row-R-2026-001"]').count()) throw new Error('不应混入演示数据');
      },
    },
    {
      id: 'G3-08',
      name: '空 v1 存量库迁移为空（不写入演示数据）',
      async fn() {
        const emptyUd = freshDir('verifier-g3-empty');
        fs.copyFileSync(legacyStorePath('legacy-empty-v1-store.json'), path.join(emptyUd, 'eaves-store.json'));
        const launched = await launch({ appDir: targetDir, userDataDir: emptyUd, platform: 'win32' });
        try {
          await waitFn(launched.page, () => document.querySelector('[data-testid="result-count"]').textContent.trim() === '0', null, { timeout: 10000 });
          await sleep(300);
          if (await launched.page.locator('[data-testid^="record-row-"]').count()) throw new Error('空 v1 库迁移后不应出现任何记录（含演示数据）');
          await waitStats(launched.page, { total: 0, defect: 0, draft: 0, submitted: 0 });
          if (!(await launched.page.locator('[data-testid="list-empty"]').isVisible())) throw new Error('空列表应显示空状态提示');
        } finally {
          await close(launched.app);
          rmDir(emptyUd);
        }
      },
    },
  ],
};
