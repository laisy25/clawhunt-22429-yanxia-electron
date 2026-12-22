// 导出/导入/合并（v2 的数据交换契约，见 TASK.md §2.5）。
// 合并规则：按 (updatedAt, revision) 比较新旧；新者胜；非新者内容相同 → unchanged，
// 内容不同 → 保留本地并记入 conflicts（reason: tie | stale）。
'use strict';

const { isIsoUtc, nowIso } = require('./time');
const { ID_RE, CONDITIONS, STATUSES, NOTE_MAX, sortById } = require('./records');

const DATA_FIELDS = ['checkpointId', 'inspector', 'inspectedAt', 'condition', 'severity', 'note', 'status', 'deleted'];
const RECORD_FIELDS = ['id', ...DATA_FIELDS, 'updatedAt', 'revision'];
const APP_ID = 'eaves';
const BUNDLE_SCHEMA = 2;

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

function pickRecord(record) {
  const out = {};
  for (const key of RECORD_FIELDS) out[key] = record[key];
  return out;
}

function validateBundleRecord(raw, index, catalog) {
  const where = `第 ${index + 1} 条记录无效：`;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('E_BUNDLE_RECORD', `${where}不是对象`);
  if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) return fail('E_BUNDLE_RECORD', `${where}id 非法`);
  if (!catalog.checkpoints.some((c) => c.id === raw.checkpointId)) return fail('E_BUNDLE_RECORD', `${where}checkpointId 不存在`);
  if (typeof raw.inspector !== 'string' || raw.inspector.trim().length < 1 || raw.inspector.trim().length > 20) {
    return fail('E_BUNDLE_RECORD', `${where}inspector 需为 1–20 个字`);
  }
  if (!isIsoUtc(raw.inspectedAt)) return fail('E_BUNDLE_RECORD', `${where}inspectedAt 需为 UTC ISO 时间`);
  if (!CONDITIONS.includes(raw.condition)) return fail('E_BUNDLE_RECORD', `${where}condition 非法`);
  if (!Number.isInteger(raw.severity) || raw.severity < 0 || raw.severity > 4) return fail('E_BUNDLE_RECORD', `${where}severity 需为 0–4 的整数`);
  if (raw.condition === 'defect' && raw.severity < 1) return fail('E_BUNDLE_RECORD', `${where}隐患记录 severity 需为 1–4`);
  if (raw.condition !== 'defect' && raw.severity !== 0) return fail('E_BUNDLE_RECORD', `${where}非隐患记录 severity 必须为 0`);
  if (typeof raw.note !== 'string' || raw.note.length > NOTE_MAX) return fail('E_BUNDLE_RECORD', `${where}note 需为不超过 200 字的字符串`);
  if (!STATUSES.includes(raw.status)) return fail('E_BUNDLE_RECORD', `${where}status 非法`);
  if (!isIsoUtc(raw.updatedAt)) return fail('E_BUNDLE_RECORD', `${where}updatedAt 需为 UTC ISO 时间`);
  if (!Number.isInteger(raw.revision) || raw.revision < 1) return fail('E_BUNDLE_RECORD', `${where}revision 需为 ≥1 的整数`);
  if (typeof raw.deleted !== 'boolean') return fail('E_BUNDLE_RECORD', `${where}deleted 需为布尔值`);
  return { ok: true, record: pickRecord(raw) };
}

// 校验整个导入包；全部合法才返回 records（全有或全无）
function validateBundleText(text, catalog) {
  if (typeof text !== 'string' || text.trim() === '') return fail('E_BUNDLE_PARSE', '档案为空或不是有效文本');
  let bundle;
  try {
    bundle = JSON.parse(text);
  } catch {
    return fail('E_BUNDLE_PARSE', '档案不是有效的 JSON');
  }
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) return fail('E_BUNDLE_SCHEMA', '档案结构不正确：顶层需为对象');
  if (bundle.schema !== BUNDLE_SCHEMA) return fail('E_BUNDLE_SCHEMA', `档案结构不正确：schema 必须为 ${BUNDLE_SCHEMA}`);
  if (!Array.isArray(bundle.records)) return fail('E_BUNDLE_SCHEMA', '档案结构不正确：records 需为数组');
  const cleaned = [];
  const seen = new Set();
  for (let i = 0; i < bundle.records.length; i += 1) {
    const checked = validateBundleRecord(bundle.records[i], i, catalog);
    if (!checked.ok) return checked;
    cleaned.push(checked.record);
  }
  for (const record of cleaned) {
    if (seen.has(record.id)) return fail('E_BUNDLE_DUP', `档案内记录编号重复：${record.id}`);
    seen.add(record.id);
  }
  return { ok: true, records: cleaned };
}

function dataEqual(a, b) {
  for (const field of DATA_FIELDS) {
    if (a[field] !== b[field]) return false;
  }
  return true;
}

// 合并：返回新的记录集合（含墓碑）与导入报告
function mergeRecords(localRecords, incoming, now) {
  const map = new Map(localRecords.map((r) => [r.id, { ...r }]));
  const report = { received: incoming.length, added: 0, updated: 0, unchanged: 0, deleted: 0, conflicts: [] };
  for (const raw of incoming) {
    const incomingRecord = pickRecord(raw);
    const local = map.get(incomingRecord.id);
    if (!local) {
      map.set(incomingRecord.id, incomingRecord);
      if (incomingRecord.deleted) report.deleted += 1;
      else report.added += 1;
      continue;
    }
    const newer =
      incomingRecord.updatedAt > local.updatedAt ||
      (incomingRecord.updatedAt === local.updatedAt && incomingRecord.revision > local.revision);
    if (newer) {
      map.set(incomingRecord.id, incomingRecord);
      if (incomingRecord.deleted) report.deleted += 1;
      else report.updated += 1;
      continue;
    }
    if (dataEqual(incomingRecord, local)) {
      report.unchanged += 1;
      continue;
    }
    const tie = incomingRecord.updatedAt === local.updatedAt && incomingRecord.revision === local.revision;
    report.conflicts.push({ id: incomingRecord.id, reason: tie ? 'tie' : 'stale' });
  }
  report.conflicts.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { records: sortById([...map.values()]), report };
}

function buildExport(records, deviceId, exportedAt) {
  return {
    schema: BUNDLE_SCHEMA,
    app: APP_ID,
    exportedAt: exportedAt || nowIso(),
    deviceId,
    records: sortById(records).map(pickRecord),
  };
}

module.exports = {
  DATA_FIELDS,
  RECORD_FIELDS,
  APP_ID,
  BUNDLE_SCHEMA,
  pickRecord,
  validateBundleRecord,
  validateBundleText,
  mergeRecords,
  buildExport,
};
