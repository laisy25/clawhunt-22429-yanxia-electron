// 生成 verifier 隐藏夹具（v1 存量库 / 空 v1 库）。确定性、可重建；与演示数据 101–112 完全独立。
//   node scripts/make_fixtures.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = path.join(root, 'verifier', 'fixtures');
fs.mkdirSync(outDir, { recursive: true });

// id, cpId, inspector, inspectedAt(东八区), condition, severity, note, status, updatedAt(东八区)
const rows = [
  ['R-7-001', 'CP-01', '闻溪', '2026-10-02 08:05', 'good', 0, '屋面瓦件整体完好，檐口排水通畅。', 'submitted', '2026-10-02 08:20'],
  ['R-7-002', 'CP-03', '闻溪', '2026-10-03 09:10', 'watch', 0, '台基西南角见轻微泛碱，待雨季复查。', 'draft', '2026-10-03 09:30'],
  ['R-7-003', 'CP-04', '祁连', '2026-10-05 14:00', 'defect', 3, '大成殿西坡屋面多处瓦件滑移，望板见水渍。', 'submitted', '2026-10-05 14:45'],
  ['R-7-004', 'CP-06', '祁连', '2026-10-06 10:30', 'good', 0, '墙体灰缝饱满，无新增裂缝。', 'archived', '2026-10-06 11:00'],
  ['R-7-005', 'CP-07', '时雨', '2026-10-08 16:20', 'defect', 2, '盐运司东墙中部鼓胀约三厘米，需设观测点。', 'draft', '2026-10-08 16:35'],
  ['R-7-006', 'CP-09', '时雨', '2026-10-09 08:15', 'watch', 0, '排水明沟北段淤积，雨后排水偏慢。', 'submitted', '2026-10-09 08:40'],
  ['R-7-007', 'CP-10', '祝遥', '2026-10-11 11:05', 'good', 0, '钟楼梁架结构稳定，未见新发变形。', 'archived', '2026-10-11 11:25'],
  ['R-7-008', 'CP-11', '祝遥', '2026-10-12 15:40', 'defect', 4, '台基东北角条石断裂，裂缝贯通两级踏步。', 'submitted', '2026-10-12 16:05'],
  ['R-7-009', 'CP-12', '南乔', '2026-10-14 09:50', 'watch', 0, '临巷墙面风化面积增大，局部见砖粉脱落。', 'draft', '2026-10-14 10:05'],
  ['R-7-010', 'CP-13', '南乔', '2026-10-15 13:15', 'good', 0, '屋面勾瓦完整，西侧天沟无堵塞。', 'submitted', '2026-10-15 13:30'],
  ['R-7-011', 'CP-14', '闻溪', '2026-10-17 08:00', 'watch', 0, '桥面栏板石缝渗水，雨后湿痕明显。', 'submitted', '2026-10-17 08:25'],
  ['R-7-012', 'CP-02', '祁连', '2026-10-18 10:10', 'good', 0, '梁架榫卯紧密，无松动迹象。', 'archived', ''],
  ['R-7-013', 'CP-05', '时雨', '2026-10-20 14:30', 'defect', 1, '文庙梁架东端见虫蛀孔洞，需做防虫处理。', 'draft', '2026-10-20 14:50'],
  ['R-7-014', 'CP-08', '祝遥', '2026-10-21 09:20', 'good', 0, '门窗五金完好，开合顺畅。', 'submitted', '2026-10-21 09:35'],
  ['R-7-015', 'CP-01', '南乔', '2026-10-23 15:00', 'watch', 0, '望江楼东檐瓦垄局部松动，已做临时固定。', 'submitted', '2026-10-23 15:20'],
  ['R-7-016', 'CP-04', '祁连', '2026-10-24 10:40', 'defect', 2, '大成殿北坡屋面局部塌陷，椽头腐朽明显。', 'submitted', '2026-10-24 11:00'],
  ['R-7-017', 'CP-07', '时雨', '2026-10-26 09:05', 'good', 0, '墙体鼓胀观测点数据稳定，暂未发展。', 'archived', '2026-10-26 09:25'],
  ['R-7-018', 'CP-11', '祝遥', '2026-10-27 16:10', 'watch', 0, '台基西北角沉降观测值较上月增加一毫米。', 'draft', '2026-10-27 16:30'],
];

// R-7-012 故意缺 updatedAt：用于验证迁移回退 savedAt（见 TASK.md §2.3）
const records = rows.map(([id, cpId, inspector, inspectedAt, condition, severity, note, status, updatedAt]) => {
  const record = { id, cpId, inspector, inspectedAt, condition, severity, note, status };
  if (updatedAt) record.updatedAt = updatedAt;
  return record;
});

const store = { schema: 1, savedAt: '2026-10-28 09:00', records };
fs.writeFileSync(path.join(outDir, 'legacy-v1-store.json'), `${JSON.stringify(store, null, 2)}\n`, 'utf8');
fs.writeFileSync(path.join(outDir, 'legacy-empty-v1-store.json'), `${JSON.stringify({ schema: 1, savedAt: '2026-10-28 09:00', records: [] }, null, 2)}\n`, 'utf8');
console.log('fixtures written:', records.length, 'legacy records');
