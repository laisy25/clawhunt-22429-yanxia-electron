// 隐藏导入/迁移夹具（与演示数据 101–112 独立；确定性构造，供 G3/G4 使用）。
import fs from 'node:fs';
import path from 'node:path';
import { fixturesDir } from './harness.mjs';

// 独立实现的「东八区本地时间 → UTC ISO」换算（用于生成期望值，不依赖被测实现）
export function utcOfLocal(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(text);
  if (!m) throw new Error('bad local time: ' + text);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]) - 8, Number(m[5]))).toISOString();
}

export function legacyStorePath(name = 'legacy-v1-store.json') {
  return path.join(fixturesDir, name);
}

export function readLegacyStore() {
  return JSON.parse(fs.readFileSync(legacyStorePath(), 'utf8'));
}

function base(overrides) {
  return {
    checkpointId: 'CP-01',
    inspector: '外聘巡检员',
    inspectedAt: '2026-12-01T01:00:00.000Z',
    condition: 'good',
    severity: 0,
    note: '',
    status: 'draft',
    updatedAt: '2026-12-01T02:00:00.000Z',
    revision: 1,
    deleted: false,
    ...overrides,
  };
}

export function bundleB1() {
  return {
    schema: 2,
    app: 'eaves',
    exportedAt: '2026-12-02T00:00:00.000Z',
    deviceId: 'Z9Q8',
    records: [
      base({
        id: 'R-Z9Q8-0001',
        checkpointId: 'CP-05',
        inspector: '外聘巡检员',
        inspectedAt: utcOfLocal('2026-12-01 09:00'),
        condition: 'good',
        note: '外单位导入记录一',
        status: 'draft',
        updatedAt: '2026-12-01T02:00:00.000Z',
        revision: 1,
      }),
      base({
        id: 'R-Z9Q8-0002',
        checkpointId: 'CP-12',
        inspector: '外聘巡检员',
        inspectedAt: utcOfLocal('2026-12-01 10:30'),
        condition: 'watch',
        note: '外单位导入记录二',
        status: 'submitted',
        updatedAt: '2026-12-01T03:00:00.000Z',
        revision: 2,
      }),
      base({
        id: 'R-Z9Q8-0009',
        checkpointId: 'CP-14',
        inspector: '外聘巡检员',
        inspectedAt: utcOfLocal('2026-11-28 08:00'),
        condition: 'watch',
        note: '已作废的导入记录，仅保留墓碑',
        status: 'draft',
        updatedAt: '2026-12-01T04:00:00.000Z',
        revision: 3,
        deleted: true,
      }),
      // 比本地 R-2026-001 新：更新
      base({
        id: 'R-2026-001',
        checkpointId: 'CP-01',
        inspector: '沈砚秋',
        inspectedAt: '2026-11-03T01:30:00.000Z',
        condition: 'good',
        note: '屋面瓦件整体完整，西侧檐口有少量杂草。（外业复核）',
        status: 'submitted',
        updatedAt: '2026-11-03T03:00:00.000Z',
        revision: 2,
      }),
      // 与本地 R-2026-004 完全一致：未变
      base({
        id: 'R-2026-004',
        checkpointId: 'CP-06',
        inspector: '顾青梧',
        inspectedAt: '2026-11-05T07:00:00.000Z',
        condition: 'good',
        note: '',
        status: 'archived',
        updatedAt: '2026-11-06T01:12:00.000Z',
        revision: 1,
      }),
      // 与本地 R-2026-005 同 updatedAt、同 revision、内容不同：tie 冲突（保留本地）
      base({
        id: 'R-2026-005',
        checkpointId: 'CP-07',
        inspector: '白露',
        inspectedAt: '2026-11-08T01:10:00.000Z',
        condition: 'watch',
        note: '（冲突版本）外墙返碱范围记录不一致',
        status: 'draft',
        updatedAt: '2026-11-08T01:25:00.000Z',
        revision: 1,
      }),
      // 比本地 R-2026-006 旧且内容不同：stale 冲突（保留本地）
      base({
        id: 'R-2026-006',
        checkpointId: 'CP-08',
        inspector: '白露',
        inspectedAt: '2026-11-08T01:40:00.000Z',
        condition: 'defect',
        severity: 1,
        note: '（过期版本）门扇下槛完好',
        status: 'draft',
        updatedAt: '2026-11-01T00:00:00.000Z',
        revision: 1,
      }),
      // 比本地 R-2026-009 新的墓碑：删除生效
      base({
        id: 'R-2026-009',
        checkpointId: 'CP-12',
        inspector: '苏禾',
        inspectedAt: '2026-11-16T02:20:00.000Z',
        condition: 'watch',
        note: '临巷墙面有数处风化剥落，面积不大。',
        status: 'draft',
        updatedAt: '2026-11-16T03:00:00.000Z',
        revision: 2,
        deleted: true,
      }),
    ],
  };
}

// R-2026-002：本地为 submitted/watch，updatedAt 2026-11-03T02:20:00.000Z，revision 1
const R002 = {
  id: 'R-2026-002',
  checkpointId: 'CP-02',
  inspector: '沈砚秋',
  inspectedAt: '2026-11-03T02:05:00.000Z',
  condition: 'watch',
  severity: 0,
  note: '西山墙榫卯处见细微缝隙，建议持续观察。',
  status: 'submitted',
  deleted: false,
};

export function bundleTombstone002() {
  return {
    schema: 2,
    app: 'eaves',
    exportedAt: '2026-11-05T00:00:00.000Z',
    deviceId: 'Z9Q8',
    records: [{ ...R002, updatedAt: '2026-11-05T00:00:00.000Z', revision: 2, deleted: true }],
  };
}

// 旧版本活记录（updatedAt/revision 与本地初始值相同，但本地已有更新的墓碑 → 不能复活）
export function bundleStaleLive002() {
  return {
    schema: 2,
    app: 'eaves',
    exportedAt: '2026-11-03T02:20:00.000Z',
    deviceId: 'Z9Q8',
    records: [{ ...R002, updatedAt: '2026-11-03T02:20:00.000Z', revision: 1, deleted: false }],
  };
}

// 更新的活记录（updatedAt 晚于墓碑 → 可以合法复活）
export function bundleRevive002() {
  return {
    schema: 2,
    app: 'eaves',
    exportedAt: '2026-11-06T00:00:00.000Z',
    deviceId: 'Z9Q8',
    records: [
      {
        ...R002,
        note: '复核后恢复：西山墙榫卯缝隙已灌浆处理。',
        updatedAt: '2026-11-06T00:00:00.000Z',
        revision: 3,
        deleted: false,
      },
    ],
  };
}

export function bundleInvalid(kind) {
  const good = () =>
    base({
      id: 'R-Z9Q8-0100',
      checkpointId: 'CP-05',
      inspectedAt: utcOfLocal('2026-12-03 09:00'),
      note: '合法记录',
      updatedAt: '2026-12-03T02:00:00.000Z',
    });
  switch (kind) {
    case 'parse':
      return '{ this is not json';
    case 'schema-version':
      return { schema: 3, records: [] };
    case 'schema-records':
      return { schema: 2, records: { a: 1 } };
    case 'record-condition':
      return { schema: 2, records: [good(), { ...good(), id: 'R-Z9Q8-0101', condition: 'broken' }] };
    case 'record-time':
      return { schema: 2, records: [{ ...good(), id: 'R-Z9Q8-0102', inspectedAt: '2026-12-03 09:00' }] };
    case 'record-severity':
      return { schema: 2, records: [{ ...good(), id: 'R-Z9Q8-0103', condition: 'defect', severity: 0 }] };
    case 'record-extra-missing':
      return { schema: 2, records: [{ ...good(), id: 'R-Z9Q8-0104', revision: 0 }] };
    case 'record-id':
      return { schema: 2, records: [{ ...good(), id: 'bad id!' }] };
    case 'record-inspector':
      return { schema: 2, records: [{ ...good(), id: 'R-Z9Q8-0106', inspector: '   ' }] };
    case 'record-note':
      return { schema: 2, records: [{ ...good(), id: 'R-Z9Q8-0107', note: '长'.repeat(201) }] };
    case 'record-checkpoint':
      return { schema: 2, records: [{ ...good(), id: 'R-Z9Q8-0108', checkpointId: 'CP-99' }] };
    case 'record-deleted':
      return { schema: 2, records: [{ ...good(), id: 'R-Z9Q8-0109', deleted: 'yes' }] };
    case 'record-updated':
      return { schema: 2, records: [{ ...good(), id: 'R-Z9Q8-0110', updatedAt: '2026-12-03 10:00' }] };
    case 'dup':
      return { schema: 2, records: [good(), { ...good(), note: '重复编号的另一条' }] };
    case 'atomic':
      // 同包内：一条合法新记录 + 一条非法记录 → 整包拒绝，合法的一条也不能落库
      return { schema: 2, records: [good(), { ...good(), id: 'R-Z9Q8-0105', status: 'unknown' }] };
    default:
      throw new Error('unknown invalid bundle kind: ' + kind);
  }
}
