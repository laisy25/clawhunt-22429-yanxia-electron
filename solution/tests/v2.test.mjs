// 檐下 v2 参考解自测（纯逻辑，不启动 Electron）：时间 / 校验 / 状态机 / 合并 / 迁移 / 平台画像。
// 运行：node --test solution/tests/v2.test.mjs（或仓库根 npm run test:solution）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const time = require('../src/time.js');
const records = require('../src/records.js');
const sync = require('../src/sync.js');
const platform = require('../src/platform.js');
const store = require('../src/store.js');

const catalog = JSON.parse(fs.readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
const seed = JSON.parse(fs.readFileSync(new URL('../data/seed.json', import.meta.url), 'utf8'));
const demo = seed.records.map((r) => ({ ...r }));

const goodInput = (over = {}) => ({
  inspector: '测试员',
  checkpointId: 'CP-05',
  inspectedAt: '2026-12-20 10:00',
  condition: 'good',
  severity: 0,
  note: '备注',
  ...over,
});

test('V2-01 时间换算：东八区 ↔ UTC 往返无损，非法日期被拒', () => {
  assert.equal(time.localToIso('2026-11-03 09:30'), '2026-11-03T01:30:00.000Z');
  assert.equal(time.isoToLocal('2026-11-03T01:30:00.000Z'), '2026-11-03 09:30');
  assert.equal(time.isoToLocal('2026-12-31T16:05:00.000Z'), '2027-01-01 00:05');
  assert.equal(time.localToIso('2026-02-30 10:00'), null);
  assert.equal(time.localToIso('2026-11-03 24:00'), null);
  assert.equal(time.localToIso('2026/11/03 09:30'), null);
  assert.equal(time.isIsoUtc('2026-11-03T01:30:00.000Z'), true);
  assert.equal(time.isIsoUtc('2026-11-03 09:30'), false);
  assert.equal(time.isIsoUtc('2026-11-03T01:30:00Z'), false);
});

test('V2-02 平台画像：EAVES_PLATFORM 覆盖 / 未设回退 / 非法回退', () => {
  const mac = platform.resolveProfile({ EAVES_PLATFORM: 'darwin' });
  assert.equal(mac.os, 'darwin');
  assert.equal(mac.isMac, true);
  assert.equal(mac.shortcut('N'), '⌘N');
  const linux = platform.resolveProfile({ EAVES_PLATFORM: 'linux' });
  assert.equal(linux.os, 'linux');
  assert.equal(linux.shortcut('N'), 'Ctrl+N');
  const fallback = platform.resolveProfile({});
  assert.equal(fallback.os, process.platform);
  const bad = platform.resolveProfile({ EAVES_PLATFORM: 'solaris' });
  assert.equal(bad.os, process.platform);
});

test('V2-03 输入校验：巡检人/时间/状况/严重度/备注', () => {
  assert.equal(records.validateInput(goodInput(), catalog).ok, true);
  assert.match(records.validateInput(goodInput({ inspector: '  ' }), catalog).error.message, /巡检人/);
  assert.match(records.validateInput(goodInput({ inspector: 'x'.repeat(21) }), catalog).error.message, /巡检人/);
  assert.match(records.validateInput(goodInput({ inspectedAt: '2026-12-20T10:00' }), catalog).error.message, /YYYY-MM-DD HH:mm/);
  assert.match(records.validateInput(goodInput({ checkpointId: 'CP-99' }), catalog).error.message, /巡检点/);
  assert.match(records.validateInput(goodInput({ condition: 'defect', severity: 0 }), catalog).error.message, /严重度/);
  assert.match(records.validateInput(goodInput({ condition: 'good', severity: 2 }), catalog).error.message, /严重度/);
  assert.match(records.validateInput(goodInput({ note: 'x'.repeat(201) }), catalog).error.message, /备注/);
  assert.equal(records.validateInput(goodInput({ inspector: '  张三  ' }), catalog).value.inspector, '张三');
});

test('V2-04 新建：设备号编号、草稿、revision=1，跳过已占用 ID', () => {
  let list = [];
  const a = records.applyCreate(list, goodInput(), catalog, 'K7Q2', '2026-12-20T02:00:00.000Z');
  assert.equal(a.ok, true);
  assert.equal(a.record.id, 'R-K7Q2-0001');
  assert.equal(a.record.status, 'draft');
  assert.equal(a.record.revision, 1);
  assert.equal(a.record.deleted, false);
  assert.equal(a.record.inspectedAt, '2026-12-20T02:00:00.000Z');
  const b = records.applyCreate(a.records, goodInput(), catalog, 'K7Q2', '2026-12-20T02:05:00.000Z');
  assert.equal(b.record.id, 'R-K7Q2-0002');
  const withImported = [...b.records, { ...b.record, id: 'R-K7Q2-0003' }];
  const c = records.applyCreate(withImported, goodInput(), catalog, 'K7Q2', '2026-12-20T02:10:00.000Z');
  assert.equal(c.record.id, 'R-K7Q2-0004');
});

test('V2-05 编辑：仅草稿；revision+1；已提交/归档拒绝', () => {
  const created = records.applyCreate(demo, goodInput(), catalog, 'K7Q2', '2026-12-20T02:00:00.000Z');
  const edited = records.applyUpdate(created.records, created.record.id, goodInput({ note: '改后备注' }), catalog, '2026-12-20T03:00:00.000Z');
  assert.equal(edited.ok, true);
  assert.equal(edited.record.revision, 2);
  assert.equal(edited.record.note, '改后备注');
  assert.equal(edited.record.updatedAt, '2026-12-20T03:00:00.000Z');
  const submitted = records.applySubmit(edited.records, created.record.id, '2026-12-20T04:00:00.000Z');
  assert.equal(submitted.ok, true);
  assert.equal(submitted.record.status, 'submitted');
  assert.equal(submitted.record.revision, 3);
  const blocked = records.applyUpdate(submitted.records, created.record.id, goodInput({ note: '再改' }), catalog);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.code, 'E_STATE');
  const archived = records.applyArchive(submitted.records, created.record.id, '2026-12-20T05:00:00.000Z');
  assert.equal(archived.record.status, 'archived');
  assert.equal(archived.record.revision, 4);
  assert.equal(records.applyArchive(archived.records, created.record.id).error.code, 'E_STATE');
  assert.equal(records.applyUpdate(archived.records, created.record.id, goodInput(), catalog).error.code, 'E_STATE');
});

test('V2-06 提交规则：隐患短备注被拒且零副作用；补足后可提交', () => {
  const created = records.applyCreate(demo, goodInput({ condition: 'defect', severity: 2, note: '短备注' }), catalog, 'K7Q2', '2026-12-20T02:00:00.000Z');
  const before = JSON.stringify(created.records);
  const rejected = records.applySubmit(created.records, created.record.id);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.error.code, 'E_SUBMIT_NOTE');
  assert.match(rejected.error.message, /至少 8 个字/);
  assert.equal(JSON.stringify(created.records), before);
  const id = created.record.id;
  const fixed = records.applyUpdate(created.records, id, goodInput({ condition: 'defect', severity: 2, note: '桥下排水沟盖板破损，雨季前需更换。' }), catalog);
  const submitted = records.applySubmit(fixed.records, id);
  assert.equal(submitted.ok, true);
  assert.equal(submitted.record.status, 'submitted');
  const goodDraft = records.applyCreate(demo, goodInput({ note: '' }), catalog, 'K7Q2');
  const goodSub = records.applySubmit(goodDraft.records, goodDraft.record.id);
  assert.equal(goodSub.ok, true, '非隐患记录空备注也可提交');
});

test('V2-07 删除 = 墓碑：仅草稿；visible 过滤；已提交/归档拒绝', () => {
  const created = records.applyCreate(demo, goodInput(), catalog, 'K7Q2');
  const id = created.record.id;
  const deleted = records.applyDelete(created.records, id, '2026-12-20T06:00:00.000Z');
  assert.equal(deleted.ok, true);
  assert.equal(deleted.record.deleted, true);
  assert.equal(deleted.record.revision, 2);
  assert.equal(records.visible(deleted.records).some((r) => r.id === id), false);
  assert.equal(deleted.records.some((r) => r.id === id), true, '墓碑必须保留在存储中');
  assert.equal(records.applyDelete(created.records, 'R-2026-003').error.code, 'E_STATE');
  assert.equal(records.applyDelete(created.records, 'NOPE').error.code, 'E_NOT_FOUND');
  assert.equal(records.applyDelete(deleted.records, id).error.code, 'E_NOT_FOUND');
});

test('V2-08 迁移映射：cpId→checkpointId、东八区→UTC、revision=1、updatedAt 回退 savedAt', () => {
  const mapped = store.migrateV1Record(
    { id: 'R-7-003', cpId: 'CP-04', inspector: ' 祁连 ', inspectedAt: '2026-10-05 14:00', condition: 'defect', severity: 3, note: '瓦件滑移', status: 'submitted', updatedAt: '2026-10-05 14:45' },
    '2026-10-28 09:00',
  );
  assert.equal(mapped.checkpointId, 'CP-04');
  assert.equal(mapped.inspector, '祁连');
  assert.equal(mapped.inspectedAt, '2026-10-05T06:00:00.000Z');
  assert.equal(mapped.updatedAt, '2026-10-05T06:45:00.000Z');
  assert.equal(mapped.revision, 1);
  assert.equal(mapped.deleted, false);
  assert.equal(mapped.note, '瓦件滑移');
  const noUpdated = store.migrateV1Record(
    { id: 'R-7-004', cpId: 'CP-06', inspector: '祁连', inspectedAt: '2026-10-06 10:30', condition: 'good', severity: 0, note: '', status: 'archived' },
    '2026-10-28 09:00',
  );
  assert.equal(noUpdated.updatedAt, '2026-10-28T01:00:00.000Z');
});

test('V2-09 导入包校验：parse/schema/record/dup 四类错误码', () => {
  const okBundle = sync.buildExport(demo, 'K7Q2', '2026-12-02T00:00:00.000Z');
  assert.equal(sync.validateBundleText(JSON.stringify(okBundle), catalog).ok, true);
  const parse = sync.validateBundleText('{ oops', catalog);
  assert.equal(parse.error.code, 'E_BUNDLE_PARSE');
  assert.equal(sync.validateBundleText(JSON.stringify({ schema: 3, records: [] }), catalog).error.code, 'E_BUNDLE_SCHEMA');
  assert.equal(sync.validateBundleText(JSON.stringify({ schema: 2, records: {} }), catalog).error.code, 'E_BUNDLE_SCHEMA');
  const badRecord = { ...okBundle.records[0], condition: 'broken' };
  const rec = sync.validateBundleText(JSON.stringify({ schema: 2, records: [badRecord] }), catalog);
  assert.equal(rec.error.code, 'E_BUNDLE_RECORD');
  assert.match(rec.error.message, /第 1 条记录/);
  const dup = { schema: 2, records: [okBundle.records[0], { ...okBundle.records[0], note: '另一版本' }] };
  const dupRes = sync.validateBundleText(JSON.stringify(dup), catalog);
  assert.equal(dupRes.error.code, 'E_BUNDLE_DUP');
  const badSeverity = sync.validateBundleText(JSON.stringify({ schema: 2, records: [{ ...okBundle.records[0], condition: 'defect', severity: 0 }] }), catalog);
  assert.equal(badSeverity.error.code, 'E_BUNDLE_RECORD');
  const badTime = sync.validateBundleText(JSON.stringify({ schema: 2, records: [{ ...okBundle.records[0], inspectedAt: '2026-11-03 09:30' }] }), catalog);
  assert.equal(badTime.error.code, 'E_BUNDLE_RECORD');
});

test('V2-10 合并：新增/更新/未变/删除/两类冲突的计数与裁决', () => {
  const local = demo.map((r) => ({ ...r }));
  const incoming = [
    // 新增 2
    { id: 'R-Z9Q8-0001', checkpointId: 'CP-05', inspector: '外聘巡检员', inspectedAt: '2026-12-01T01:00:00.000Z', condition: 'good', severity: 0, note: '新增一', status: 'draft', updatedAt: '2026-12-01T02:00:00.000Z', revision: 1, deleted: false },
    { id: 'R-Z9Q8-0002', checkpointId: 'CP-12', inspector: '外聘巡检员', inspectedAt: '2026-12-01T02:30:00.000Z', condition: 'watch', severity: 0, note: '新增二', status: 'submitted', updatedAt: '2026-12-01T03:00:00.000Z', revision: 2, deleted: false },
    // 未知墓碑 1
    { id: 'R-Z9Q8-0009', checkpointId: 'CP-14', inspector: '外聘巡检员', inspectedAt: '2026-11-28T00:00:00.000Z', condition: 'watch', severity: 0, note: '已作废', status: 'draft', updatedAt: '2026-12-01T04:00:00.000Z', revision: 3, deleted: true },
    // 更新 1（比本地 R-2026-001 新）
    { ...local[0], note: '复核后备注', updatedAt: '2026-11-03T03:00:00.000Z', revision: 2 },
    // 未变 1（R-2026-004 原样）
    { ...local[3] },
    // tie 冲突（R-2026-005 同 updatedAt 同 revision 但内容不同）
    { ...local[4], note: '冲突版本' },
    // stale 冲突（R-2026-006 更旧且内容不同）
    { ...local[5], note: '过期版本', updatedAt: '2026-11-01T00:00:00.000Z' },
    // 墓碑删除 1（R-2026-009 更新墓碑）
    { ...local[8], deleted: true, updatedAt: '2026-11-16T03:00:00.000Z', revision: 2 },
  ];
  const merged = sync.mergeRecords(local, incoming, '2026-12-02T00:00:00.000Z');
  assert.deepEqual(
    { received: merged.report.received, added: merged.report.added, updated: merged.report.updated, unchanged: merged.report.unchanged, deleted: merged.report.deleted },
    { received: 8, added: 2, updated: 1, unchanged: 1, deleted: 2 },
  );
  assert.deepEqual(merged.report.conflicts, [{ id: 'R-2026-005', reason: 'tie' }, { id: 'R-2026-006', reason: 'stale' }]);
  const map = new Map(merged.records.map((r) => [r.id, r]));
  assert.equal(map.get('R-2026-001').note, '复核后备注');
  assert.equal(map.get('R-2026-005').note, local[4].note, 'tie 冲突保留本地');
  assert.equal(map.get('R-2026-006').note, local[5].note, 'stale 冲突保留本地');
  assert.equal(map.get('R-2026-009').deleted, true);
  assert.equal(records.visible(merged.records).length, 13);
  assert.equal(merged.records.length, 15, '含 2 条墓碑：R-2026-009 与 R-Z9Q8-0009');
});

test('V2-11 幂等：同一包再次合并 → 新增/更新/删除归零，冲突重复，数据不变', () => {
  const local = demo.map((r) => ({ ...r }));
  const incoming = [
    { id: 'R-Z9Q8-0001', checkpointId: 'CP-05', inspector: '外聘巡检员', inspectedAt: '2026-12-01T01:00:00.000Z', condition: 'good', severity: 0, note: '新增一', status: 'draft', updatedAt: '2026-12-01T02:00:00.000Z', revision: 1, deleted: false },
    { ...local[0], note: '复核后备注', updatedAt: '2026-11-03T03:00:00.000Z', revision: 2 },
    { ...local[4], note: '冲突版本' },
  ];
  const first = sync.mergeRecords(local, incoming);
  const snapshot = JSON.stringify(first.records);
  const second = sync.mergeRecords(first.records, incoming);
  assert.equal(second.report.added, 0);
  assert.equal(second.report.updated, 0);
  assert.equal(second.report.deleted, 0);
  assert.equal(second.report.unchanged, 2);
  assert.deepEqual(second.report.conflicts, [{ id: 'R-2026-005', reason: 'tie' }]);
  assert.equal(JSON.stringify(second.records), snapshot);
});

test('V2-12 墓碑裁决：新墓碑删除本地；旧活副本不能复活；更新的活记录可复活', () => {
  const base = demo.map((r) => ({ ...r }));
  const target = base.find((r) => r.id === 'R-2026-002');
  const tombstone = { ...target, deleted: true, updatedAt: '2026-11-05T00:00:00.000Z', revision: 2 };
  const del = sync.mergeRecords(base, [tombstone]);
  assert.equal(del.report.deleted, 1);
  assert.equal(del.records.find((r) => r.id === 'R-2026-002').deleted, true);

  const staleLive = { ...target, deleted: false, updatedAt: '2026-11-03T02:20:00.000Z', revision: 1 };
  const blocked = sync.mergeRecords(del.records, [staleLive]);
  assert.equal(blocked.report.updated, 0);
  assert.equal(blocked.report.deleted, 0);
  assert.deepEqual(blocked.report.conflicts, [{ id: 'R-2026-002', reason: 'stale' }]);
  assert.equal(blocked.records.find((r) => r.id === 'R-2026-002').deleted, true);

  const revive = { ...target, note: '复核后恢复', deleted: false, updatedAt: '2026-11-06T00:00:00.000Z', revision: 3 };
  const back = sync.mergeRecords(blocked.records, [revive]);
  assert.equal(back.report.updated, 1);
  assert.equal(back.report.conflicts.length, 0);
  const rec = back.records.find((r) => r.id === 'R-2026-002');
  assert.equal(rec.deleted, false);
  assert.equal(rec.revision, 3);
  assert.equal(records.visible(back.records).some((r) => r.id === 'R-2026-002'), true);
});

test('V2-13 导出包：schema/app/deviceId、按 id 排序、11 字段、含墓碑', () => {
  const bundle = sync.buildExport([...demo, { ...demo[0], id: 'R-0000-0001', deleted: true }], 'K7Q2', '2026-12-02T00:00:00.000Z');
  assert.equal(bundle.schema, 2);
  assert.equal(bundle.app, 'eaves');
  assert.equal(bundle.deviceId, 'K7Q2');
  assert.equal(bundle.exportedAt, '2026-12-02T00:00:00.000Z');
  const ids = bundle.records.map((r) => r.id);
  assert.deepEqual(ids, [...ids].sort());
  assert.equal(bundle.records.length, 13);
  for (const rec of bundle.records) {
    assert.deepEqual(Object.keys(rec).sort(), ['checkpointId', 'condition', 'deleted', 'id', 'inspectedAt', 'inspector', 'note', 'revision', 'severity', 'status', 'updatedAt']);
  }
  assert.equal(bundle.records.find((r) => r.id === 'R-0000-0001').deleted, true);
});

test('V2-14 演示种子可被导出并可原样作为合法导入包校验通过', () => {
  const bundle = sync.buildExport(demo, 'K7Q2', '2026-12-02T00:00:00.000Z');
  const checked = sync.validateBundleText(JSON.stringify(bundle), catalog);
  assert.equal(checked.ok, true);
  assert.equal(checked.records.length, 12);
  const merged = sync.mergeRecords(demo, checked.records);
  assert.equal(merged.report.added, 0);
  assert.equal(merged.report.updated, 0);
  assert.equal(merged.report.deleted, 0);
  assert.equal(merged.report.unchanged, 12);
  assert.equal(merged.report.conflicts.length, 0);
});
