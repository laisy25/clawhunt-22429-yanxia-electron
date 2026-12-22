// 记录校验与状态流转（主进程为唯一权威；渲染进程只做即时提示）。
// 规则见 TASK.md §2.2 / §2.3。
'use strict';

const { localToIso, nowIso } = require('./time');

const CONDITIONS = ['good', 'watch', 'defect'];
const STATUSES = ['draft', 'submitted', 'archived'];
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;
const NOTE_MAX = 200;
const DEFECT_NOTE_MIN = 8;

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

function sortById(records) {
  return [...records].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// 校验表单输入（新记录与编辑共用）；返回 { ok, value } 或 { ok:false, error }
function validateInput(input, catalog) {
  if (!input || typeof input !== 'object') return fail('E_VALIDATION', '输入格式错误');
  const inspector = typeof input.inspector === 'string' ? input.inspector.trim() : '';
  if (inspector.length < 1 || inspector.length > 20) return fail('E_VALIDATION', '请填写巡检人（1–20 个字）');
  const cp = catalog.checkpoints.find((c) => c.id === input.checkpointId);
  if (!cp) return fail('E_VALIDATION', '请选择有效的巡检点');
  const inspectedAt = localToIso(typeof input.inspectedAt === 'string' ? input.inspectedAt : '');
  if (!inspectedAt) return fail('E_VALIDATION', '巡检时间格式应为 YYYY-MM-DD HH:mm');
  if (!CONDITIONS.includes(input.condition)) return fail('E_VALIDATION', '请选择有效的状况');
  const severity = Number(input.severity);
  if (!Number.isInteger(severity) || severity < 0 || severity > 4) return fail('E_VALIDATION', '严重度需为 0–4 的整数');
  if (input.condition === 'defect' && severity < 1) return fail('E_VALIDATION', '隐患记录的严重度需为 1–4');
  if (input.condition !== 'defect' && severity !== 0) return fail('E_VALIDATION', '非隐患记录的严重度必须为 0');
  const note = typeof input.note === 'string' ? input.note : '';
  if (note.length > NOTE_MAX) return fail('E_VALIDATION', '备注不能超过 200 个字');
  return {
    ok: true,
    value: { inspector, checkpointId: cp.id, inspectedAt, condition: input.condition, severity, note },
  };
}

function nextId(records, deviceId) {
  const prefix = `R-${deviceId}-`;
  let max = 0;
  for (const r of records) {
    if (typeof r.id === 'string' && r.id.startsWith(prefix)) {
      const n = Number(r.id.slice(prefix.length));
      if (Number.isInteger(n) && n > max) max = n;
    }
  }
  let seq = max + 1;
  let id = `${prefix}${String(seq).padStart(4, '0')}`;
  while (records.some((r) => r.id === id)) {
    seq += 1;
    id = `${prefix}${String(seq).padStart(4, '0')}`;
  }
  return id;
}

function applyCreate(records, input, catalog, deviceId, now) {
  const checked = validateInput(input, catalog);
  if (!checked.ok) return checked;
  const record = {
    id: nextId(records, deviceId),
    ...checked.value,
    status: 'draft',
    updatedAt: now || nowIso(),
    revision: 1,
    deleted: false,
  };
  return { ok: true, record, records: sortById([...records, record]) };
}

function applyUpdate(records, id, input, catalog, now) {
  const current = records.find((r) => r.id === id);
  if (!current || current.deleted) return fail('E_NOT_FOUND', '记录不存在');
  if (current.status !== 'draft') return fail('E_STATE', '仅草稿状态的记录可以编辑');
  const checked = validateInput(input, catalog);
  if (!checked.ok) return checked;
  const next = { ...current, ...checked.value, updatedAt: now || nowIso(), revision: current.revision + 1 };
  return { ok: true, record: next, records: sortById(records.map((r) => (r.id === id ? next : r))) };
}

function applySubmit(records, id, now) {
  const current = records.find((r) => r.id === id);
  if (!current || current.deleted) return fail('E_NOT_FOUND', '记录不存在');
  if (current.status !== 'draft') return fail('E_STATE', '仅草稿状态的记录可以提交');
  if (current.condition === 'defect' && current.note.trim().length < DEFECT_NOTE_MIN) {
    return fail('E_SUBMIT_NOTE', '提交失败：隐患记录备注至少 8 个字');
  }
  const next = { ...current, status: 'submitted', updatedAt: now || nowIso(), revision: current.revision + 1 };
  return { ok: true, record: next, records: sortById(records.map((r) => (r.id === id ? next : r))) };
}

function applyArchive(records, id, now) {
  const current = records.find((r) => r.id === id);
  if (!current || current.deleted) return fail('E_NOT_FOUND', '记录不存在');
  if (current.status !== 'submitted') return fail('E_STATE', '仅已提交的记录可以归档');
  const next = { ...current, status: 'archived', updatedAt: now || nowIso(), revision: current.revision + 1 };
  return { ok: true, record: next, records: sortById(records.map((r) => (r.id === id ? next : r))) };
}

// v2 删除 = 墓碑（deleted:true），保留在存储与导出中，供跨设备合并传播。
function applyDelete(records, id, now) {
  const current = records.find((r) => r.id === id);
  if (!current || current.deleted) return fail('E_NOT_FOUND', '记录不存在');
  if (current.status !== 'draft') return fail('E_STATE', '仅草稿状态的记录可以删除');
  const next = { ...current, deleted: true, updatedAt: now || nowIso(), revision: current.revision + 1 };
  return { ok: true, record: next, records: sortById(records.map((r) => (r.id === id ? next : r))) };
}

function visible(records) {
  return sortById(records.filter((r) => !r.deleted));
}

module.exports = {
  CONDITIONS,
  STATUSES,
  ID_RE,
  NOTE_MAX,
  DEFECT_NOTE_MIN,
  sortById,
  validateInput,
  applyCreate,
  applyUpdate,
  applySubmit,
  applyArchive,
  applyDelete,
  visible,
};
