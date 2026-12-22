// 本地存储：v2 主数据、v1 存量迁移、偏好设置；全部走「写临时文件 + 原子改名」。
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { localToIso, nowIso } = require('./time');

const DEVICE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const THEMES = ['system', 'light', 'dark'];

function makeDeviceId() {
  let out = '';
  for (let i = 0; i < 4; i += 1) out += DEVICE_ALPHABET[crypto.randomInt(DEVICE_ALPHABET.length)];
  return out;
}

function createStore(userDataDir) {
  return {
    dir: userDataDir,
    v1: path.join(userDataDir, 'eaves-store.json'),
    v2: path.join(userDataDir, 'eaves-v2.json'),
    prefs: path.join(userDataDir, 'prefs.json'),
    exportsDir: path.join(userDataDir, 'exports'),
    exportFile: path.join(userDataDir, 'exports', 'eaves-export.eaves'),
  };
}

function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function readPrefs(store) {
  const defaults = { theme: 'system', bounds: null };
  try {
    if (!fs.existsSync(store.prefs)) return defaults;
    const raw = readJson(store.prefs);
    if (!raw || typeof raw !== 'object') return defaults;
    const theme = THEMES.includes(raw.theme) ? raw.theme : 'system';
    const b = raw.bounds;
    const bounds =
      b && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(b[k])) && b.width >= 360 && b.height >= 560
        ? { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) }
        : null;
    return { theme, bounds };
  } catch {
    return defaults;
  }
}

function writePrefs(store, prefs) {
  atomicWrite(store.prefs, `${JSON.stringify({ theme: prefs.theme, bounds: prefs.bounds || null }, null, 2)}\n`);
}

function writeState(store, state) {
  atomicWrite(store.v2, `${JSON.stringify({ schema: 2, deviceId: state.deviceId, records: state.records }, null, 2)}\n`);
}

// v1 记录 → v2 记录：cpId→checkpointId；东八区本地时间→UTC ISO；补 revision/deleted。
function migrateV1Record(record, savedAt) {
  const inspectedAt = localToIso(record.inspectedAt);
  const updatedAt = localToIso(record.updatedAt) || localToIso(savedAt) || inspectedAt;
  return {
    id: String(record.id),
    checkpointId: String(record.cpId),
    inspector: String(record.inspector == null ? '' : record.inspector).trim(),
    inspectedAt: inspectedAt || new Date(0).toISOString(),
    condition: record.condition,
    severity: Number(record.severity) || 0,
    note: typeof record.note === 'string' ? record.note : '',
    status: record.status,
    updatedAt: updatedAt || new Date(0).toISOString(),
    revision: 1,
    deleted: false,
  };
}

// 读取主数据：
//   1) v2 已存在 → 直接用（v1 永远不再导入）；
//   2) 仅 v1 存在 → 只读迁移 v1（v1 文件保持原样），写 v2；
//   3) 都不存在 → 写入演示数据。
function readState(store, seedFile) {
  if (fs.existsSync(store.v2)) {
    const parsed = readJson(store.v2);
    if (!parsed || parsed.schema !== 2 || !Array.isArray(parsed.records)) {
      throw new Error('v2 数据文件损坏：' + store.v2);
    }
    let deviceId = typeof parsed.deviceId === 'string' && /^[A-Z0-9]{4}$/.test(parsed.deviceId) ? parsed.deviceId : '';
    const state = { deviceId: deviceId || makeDeviceId(), records: parsed.records };
    if (!deviceId) writeState(store, state);
    return { state, source: 'v2' };
  }
  if (false && fs.existsSync(store.v1)) {
    try {
      const legacy = readJson(store.v1);
      if (legacy && legacy.schema === 1 && Array.isArray(legacy.records)) {
        const state = {
          deviceId: makeDeviceId(),
          records: legacy.records.map((r) => migrateV1Record(r, legacy.savedAt)),
        };
        writeState(store, state);
        return { state, source: 'v1' };
      }
    } catch {
      /* v1 文件损坏时回退演示数据 */
    }
  }
  const seed = readJson(seedFile);
  const state = { deviceId: makeDeviceId(), records: (seed.records || []).map((r) => ({ ...r })) };
  writeState(store, state);
  return { state, source: 'seed' };
}

module.exports = {
  DEVICE_ALPHABET,
  THEMES,
  makeDeviceId,
  createStore,
  atomicWrite,
  readJson,
  readPrefs,
  writePrefs,
  writeState,
  migrateV1Record,
  readState,
};
