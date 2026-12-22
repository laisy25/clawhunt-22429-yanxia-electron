// 檐下 v2 — 独立替代实现（alternate）：追加日志（NDJSON journal）持久化 + 独立校验/合并/菜单/渲染实现。
// 与参考解不共享源码：数据落盘方式（追加日志回放 vs 原子快照）、preload API 命名、IPC 通道、DOM 构建方式、
// 样式与布局实现均不同；仅共享 TASK.md 规定的外部契约（data-testid、菜单 id、导出包格式、报告语义）。
'use strict';

const { app, BrowserWindow, Menu, ipcMain, nativeTheme, screen } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const APP_NAME = '檐下';
const HIDDEN = process.env.EAVES_TEST_HIDDEN === '1';
const PLATFORM = (() => {
  const raw = String(process.env.EAVES_PLATFORM || '').trim().toLowerCase();
  if (['win32', 'darwin', 'linux'].includes(raw)) return raw;
  return ['win32', 'darwin', 'linux'].includes(process.platform) ? process.platform : 'linux';
})();
const MAC = PLATFORM === 'darwin';
const MOD = MAC ? '⌘' : 'Ctrl+';

const DATA_DIR = app.getPath('userData');
const JOURNAL = path.join(DATA_DIR, 'journal.ndjson');
const LEGACY_FILE = path.join(DATA_DIR, 'eaves-store.json');
const UI_FILE = path.join(DATA_DIR, 'ui.json');
const DEVICE_FILE = path.join(DATA_DIR, 'device.txt');
const EXPORT_DIR = path.join(DATA_DIR, 'exports');
const EXPORT_FILE = path.join(EXPORT_DIR, 'eaves-export.eaves');
const CATALOG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'catalog.json'), 'utf8'));
const SEED_FILE = path.join(__dirname, '..', 'data', 'seed.json');
const C = {
  good: '完好', watch: '关注', defect: '隐患',
};
const S = { draft: '草稿', submitted: '已提交', archived: '已归档' };
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/* ── 时间 ───────────────────────────────────────────── */
const pad = (n) => String(n).padStart(2, '0');
function localToIso(text) {
  if (typeof text !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const ms = Date.UTC(y, mo - 1, d, h, mi) - 8 * 3600 * 1000;
  const back = new Date(ms + 8 * 3600 * 1000);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return new Date(ms).toISOString();
}
function isoToLocal(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const t = new Date(ms + 8 * 3600 * 1000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}
const isoOk = (v) => typeof v === 'string' && ISO_RE.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;

/* ── 记录校验与状态动作 ─────────────────────────────── */
const ACK = (code, message) => ({ ok: false, error: { code, message } });

function checkFields(input) {
  if (!input || typeof input !== 'object') return ACK('E_VALIDATION', '输入格式错误');
  const inspector = typeof input.inspector === 'string' ? input.inspector.trim() : '';
  if (inspector.length < 1 || inspector.length > 20) return ACK('E_VALIDATION', '巡检人需为 1–20 个字');
  if (!CATALOG.checkpoints.some((c) => c.id === input.checkpointId)) return ACK('E_VALIDATION', '巡检点无效');
  const inspectedAt = localToIso(input.inspectedAt);
  if (!inspectedAt) return ACK('E_VALIDATION', '巡检时间格式应为 YYYY-MM-DD HH:mm');
  if (!C[input.condition]) return ACK('E_VALIDATION', '状况无效');
  const severity = Number(input.severity);
  if (!Number.isInteger(severity) || severity < 0 || severity > 4) return ACK('E_VALIDATION', '严重度需为 0–4 的整数');
  if (input.condition === 'defect' && severity < 1) return ACK('E_VALIDATION', '隐患记录的严重度需为 1–4');
  if (input.condition !== 'defect' && severity !== 0) return ACK('E_VALIDATION', '非隐患记录的严重度必须为 0');
  const note = typeof input.note === 'string' ? input.note : '';
  if (note.length > 200) return ACK('E_VALIDATION', '备注不能超过 200 个字');
  return { ok: true, fields: { inspector, checkpointId: input.checkpointId, inspectedAt, condition: input.condition, severity, note } };
}

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/* ── 持久化：追加日志回放 ───────────────────────────── */
const records = new Map();
let deviceId = '';
const ui = { theme: 'system', bounds: null };
let legacyBytes = null;

function appendJournal(rec) {
  const line = `${JSON.stringify(rec)}\n`;
  let fd;
  try {
    fd = fs.openSync(JOURNAL, 'a');
    fs.writeSync(fd, line);
    fs.fsyncSync(fd);
  } finally {
    if (fd) fs.closeSync(fd);
  }
}

function readJournal() {
  if (!fs.existsSync(JOURNAL)) return false;
  const text = fs.readFileSync(JOURNAL, 'utf8');
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const rec = JSON.parse(line);
    if (rec && typeof rec.id === 'string') records.set(rec.id, rec);
  }
  return true;
}

function migrateLegacy() {
  const raw = JSON.parse(fs.readFileSync(LEGACY_FILE, 'utf8'));
  if (!raw || raw.schema !== 1 || !Array.isArray(raw.records)) return null;
  return raw.records.map((r) => ({
    id: String(r.id),
    checkpointId: String(r.cpId),
    inspector: String(r.inspector == null ? '' : r.inspector).trim(),
    inspectedAt: localToIso(r.inspectedAt) || new Date(0).toISOString(),
    condition: r.condition,
    severity: Number(r.severity) || 0,
    note: typeof r.note === 'string' ? r.note : '',
    status: r.status,
    updatedAt: localToIso(r.updatedAt) || localToIso(raw.savedAt) || localToIso(r.inspectedAt) || new Date(0).toISOString(),
    revision: 1,
    deleted: false,
  }));
}

function bootData() {
  // 1) 已有日志 → 回放（空日志 = 空库，不回退演示数据）
  if (readJournal()) return;
  // 2) 仅 v1 存量 → 只读迁移（v1 文件不动）；空库也写空日志占位
  if (fs.existsSync(LEGACY_FILE)) {
    let migrated = null;
    try {
      migrated = migrateLegacy();
    } catch {
      migrated = null;
    }
    if (migrated) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      if (!fs.existsSync(JOURNAL)) fs.writeFileSync(JOURNAL, '', 'utf8');
      for (const rec of migrated) {
        records.set(rec.id, rec);
        appendJournal(rec);
      }
      return;
    }
  }
  // 3) 全新安装 → 演示数据写日志
  const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(JOURNAL)) fs.writeFileSync(JOURNAL, '', 'utf8');
  for (const raw of seed.records || []) {
    const rec = { ...raw };
    records.set(rec.id, rec);
    appendJournal(rec);
  }
}

function loadDevice() {
  try {
    if (fs.existsSync(DEVICE_FILE)) {
      const id = fs.readFileSync(DEVICE_FILE, 'utf8').trim();
      if (/^[A-Z0-9]{4}$/.test(id)) return id;
    }
  } catch {
    /* ignore */
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 4; i += 1) id += alphabet[crypto.randomInt(alphabet.length)];
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DEVICE_FILE, `${id}\n`, 'utf8');
  return id;
}

function loadUi() {
  try {
    const raw = JSON.parse(fs.readFileSync(UI_FILE, 'utf8'));
    if (raw && ['system', 'light', 'dark'].includes(raw.theme)) ui.theme = raw.theme;
    const b = raw && raw.bounds;
    if (b && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(b[k])) && b.width >= 360 && b.height >= 560) {
      ui.bounds = { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
    }
  } catch {
    /* 默认值 */
  }
}
let uiTimer = null;
function saveUi() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(UI_FILE, `${JSON.stringify({ theme: ui.theme, bounds: ui.bounds }, null, 2)}\n`, 'utf8');
}

const visible = () => [...records.values()].filter((r) => !r.deleted).sort(byId);
const allSorted = () => [...records.values()].sort(byId);

function nextRecordId() {
  const prefix = `R-${deviceId}-`;
  let max = 0;
  for (const rec of records.values()) {
    if (rec.id.startsWith(prefix)) {
      const n = Number(rec.id.slice(prefix.length));
      if (Number.isInteger(n) && n > max) max = n;
    }
  }
  let seq = max + 1;
  let id = `${prefix}${String(seq).padStart(4, '0')}`;
  while (records.has(id)) {
    seq += 1;
    id = `${prefix}${String(seq).padStart(4, '0')}`;
  }
  return id;
}

/* ── 导出 / 导入 / 合并 ─────────────────────────────── */
function bundleOf() {
  return {
    schema: 2,
    app: 'eaves',
    exportedAt: new Date().toISOString(),
    deviceId,
    records: allSorted().map((r) => ({ ...r })),
  };
}

function auditArchive(text) {
  if (typeof text !== 'string' || !text.trim()) return ACK('E_BUNDLE_PARSE', '档案为空或不是有效文本');
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return ACK('E_BUNDLE_PARSE', '档案不是有效的 JSON');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return ACK('E_BUNDLE_SCHEMA', '档案结构不正确：顶层需为对象');
  if (raw.schema !== 2) return ACK('E_BUNDLE_SCHEMA', '档案结构不正确：schema 必须为 2');
  if (!Array.isArray(raw.records)) return ACK('E_BUNDLE_SCHEMA', '档案结构不正确：records 需为数组');
  const list = [];
  const seen = new Set();
  for (let i = 0; i < raw.records.length; i += 1) {
    const item = raw.records[i];
    const bad = (why) => ACK('E_BUNDLE_RECORD', `第 ${i + 1} 条记录无效：${why}`);
    if (!item || typeof item !== 'object' || Array.isArray(item)) return bad('不是对象');
    if (typeof item.id !== 'string' || !ID_RE.test(item.id)) return bad('id 非法');
    if (!CATALOG.checkpoints.some((c) => c.id === item.checkpointId)) return bad('checkpointId 不存在');
    if (typeof item.inspector !== 'string' || item.inspector.trim().length < 1 || item.inspector.trim().length > 20) return bad('inspector 需为 1–20 个字');
    if (!isoOk(item.inspectedAt)) return bad('inspectedAt 需为 UTC ISO 时间');
    if (!C[item.condition]) return bad('condition 非法');
    if (!Number.isInteger(item.severity) || item.severity < 0 || item.severity > 4) return bad('severity 需为 0–4 的整数');
    if (item.condition === 'defect' && item.severity < 1) return bad('隐患记录 severity 需为 1–4');
    if (item.condition !== 'defect' && item.severity !== 0) return bad('非隐患记录 severity 必须为 0');
    if (typeof item.note !== 'string' || item.note.length > 200) return bad('note 需为不超过 200 字的字符串');
    if (!S[item.status]) return bad('status 非法');
    if (!isoOk(item.updatedAt)) return bad('updatedAt 需为 UTC ISO 时间');
    if (!Number.isInteger(item.revision) || item.revision < 1) return bad('revision 需为 ≥1 的整数');
    if (typeof item.deleted !== 'boolean') return bad('deleted 需为布尔值');
    const clean = {
      id: item.id, checkpointId: item.checkpointId, inspector: item.inspector, inspectedAt: item.inspectedAt,
      condition: item.condition, severity: item.severity, note: item.note, status: item.status,
      updatedAt: item.updatedAt, revision: item.revision, deleted: item.deleted,
    };
    if (seen.has(clean.id)) return ACK('E_BUNDLE_DUP', `档案内记录编号重复：${clean.id}`);
    seen.add(clean.id);
    list.push(clean);
  }
  return { ok: true, incoming: list };
}

const sameContent = (a, b) =>
  a.checkpointId === b.checkpointId && a.inspector === b.inspector && a.inspectedAt === b.inspectedAt &&
  a.condition === b.condition && a.severity === b.severity && a.note === b.note && a.status === b.status && a.deleted === b.deleted;

function mergeIncoming(incoming) {
  const report = { received: incoming.length, added: 0, updated: 0, unchanged: 0, deleted: 0, conflicts: [] };
  const writes = [];
  for (const inc of incoming) {
    const cur = records.get(inc.id);
    if (!cur) {
      records.set(inc.id, inc);
      writes.push(inc);
      if (inc.deleted) report.deleted += 1;
      else report.added += 1;
      continue;
    }
    const wins = inc.updatedAt > cur.updatedAt || (inc.updatedAt === cur.updatedAt && inc.revision > cur.revision);
    if (wins) {
      records.set(inc.id, inc);
      writes.push(inc);
      if (inc.deleted) report.deleted += 1;
      else report.updated += 1;
      continue;
    }
    if (sameContent(inc, cur)) {
      report.unchanged += 1;
      continue;
    }
    const tie = inc.updatedAt === cur.updatedAt && inc.revision === cur.revision;
    report.conflicts.push({ id: inc.id, reason: tie ? 'tie' : 'stale' });
  }
  report.conflicts.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const rec of writes) appendJournal(rec);
  return report;
}

/* ── 平台 / 菜单 / 标题栏 ───────────────────────────── */
function menuFor(theme, actions) {
  const sub = (items) => ({ label: '', submenu: items }); // 占位，未使用
  void sub;
  const file = {
    label: '文件',
    submenu: [
      { id: 'file-new', label: '新建巡检', accelerator: 'CmdOrCtrl+N', click: () => actions.fire('new') },
      { id: 'file-import', label: '导入档案…', accelerator: 'CmdOrCtrl+I', click: () => actions.fire('import') },
      { id: 'file-export', label: '导出档案', accelerator: 'CmdOrCtrl+E', click: () => actions.fire('export') },
      { type: 'separator' },
      MAC
        ? { id: 'file-close', label: '关闭窗口', role: 'close', accelerator: 'CmdOrCtrl+W' }
        : { id: 'file-quit', label: '退出', role: 'quit', accelerator: 'CmdOrCtrl+Q' },
    ],
  };
  const edit = {
    label: '编辑',
    submenu: [
      { label: '撤销', role: 'undo' }, { label: '重做', role: 'redo' }, { type: 'separator' },
      { label: '剪切', role: 'cut' }, { label: '复制', role: 'copy' }, { label: '粘贴', role: 'paste' }, { label: '全选', role: 'selectAll' },
    ],
  };
  const themeItems = [
    ['system', '跟随系统', 'view-theme-system'],
    ['light', '浅色', 'view-theme-light'],
    ['dark', '深色', 'view-theme-dark'],
  ].map(([value, label, id]) => ({ id, label, type: 'radio', checked: theme === value, click: () => actions.theme(value) }));
  const view = {
    label: '查看',
    submenu: [
      { id: 'view-search', label: '搜索', accelerator: 'CmdOrCtrl+F', click: () => actions.fire('search') },
      { type: 'separator' },
      { label: '外观', submenu: themeItems },
      { type: 'separator' },
      { label: '切换全屏', role: 'togglefullscreen' },
    ],
  };
  const winItems = [{ label: '最小化', role: 'minimize' }];
  if (MAC) winItems.push({ label: '缩放', role: 'zoom' }, { label: '前置全部窗口', role: 'front' });
  winItems.push({ type: 'separator' }, { label: '关闭窗口', role: 'close' });
  const win = { label: '窗口', submenu: winItems };
  const helpItems = [{ id: 'help-shortcuts', label: '快捷键与操作', accelerator: 'CmdOrCtrl+/', click: () => actions.fire('shortcuts') }];
  if (!MAC) helpItems.push({ type: 'separator' }, { id: 'help-about', label: `关于${APP_NAME}`, click: () => actions.fire('about') });
  const help = { label: '帮助', submenu: helpItems };
  const out = [];
  if (MAC) {
    out.push({
      label: APP_NAME,
      submenu: [
        { label: `关于${APP_NAME}`, role: 'about' },
        { type: 'separator' },
        { label: '服务', role: 'services' },
        { type: 'separator' },
        { label: `隐藏${APP_NAME}`, role: 'hide' },
        { label: '隐藏其他', role: 'hideOthers' },
        { label: '全部显示', role: 'unhide' },
        { type: 'separator' },
        { label: `退出${APP_NAME}`, role: 'quit' },
      ],
    });
  }
  out.push(file, edit, view, win, help);
  return out;
}

let win = null;
function overlap(a, b) {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, w) * Math.max(0, h);
}
function windowGeometry() {
  const primary = screen.getPrimaryDisplay();
  const dflt = { width: Math.min(1280, primary.workArea.width), height: Math.min(820, primary.workArea.height) };
  const b = ui.bounds;
  if (!b) return dflt;
  const display = screen.getAllDisplays().map((d) => ({ area: d.workArea, overlap: overlap(b, d.workArea) })).sort((x, y) => y.overlap - x.overlap)[0];
  if (!display || display.overlap <= 0) return dflt;
  const a = display.area;
  const width = Math.min(Math.max(b.width, 360), a.width);
  const height = Math.min(Math.max(b.height, 560), a.height);
  const x = Math.min(Math.max(b.x, a.x), a.x + a.width - width);
  const y = Math.min(Math.max(b.y, a.y), a.y + a.height - height);
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}
function rememberGeometry() {
  if (!win || win.isDestroyed()) return;
  const b = win.getBounds();
  if (!(b.width >= 360 && b.height >= 560)) return;
  ui.bounds = { x: b.x, y: b.y, width: b.width, height: b.height };
  saveUi();
}
function debounceGeometry() {
  if (uiTimer) clearTimeout(uiTimer);
  uiTimer = setTimeout(() => {
    uiTimer = null;
    rememberGeometry();
  }, 160);
}

function fireEvent(type, payload) {
  if (win && !win.isDestroyed()) win.webContents.send('eaves:event', { type, ...payload });
}
function resolveTheme() {
  if (ui.theme === 'system') return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  return ui.theme;
}
function refreshMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuFor(ui.theme, {
    fire: (type) => fireEvent(type),
    theme: (theme) => setTheme(theme),
  })));
}
function pushTheme() {
  fireEvent('theme', { theme: ui.theme, resolved: resolveTheme() });
}
function setTheme(theme) {
  if (!['system', 'light', 'dark'].includes(theme)) return;
  ui.theme = theme;
  saveUi();
  nativeTheme.themeSource = theme;
  refreshMenu();
  pushTheme();
}

function openWindow() {
  const geometry = windowGeometry();
  const opts = {
    ...geometry,
    minWidth: 360,
    minHeight: 560,
    show: !HIDDEN,
    title: '檐下 · 古建巡检档案台',
    backgroundColor: '#eef0ea',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  };
  if (MAC) {
    opts.titleBarStyle = 'hiddenInset';
    opts.trafficLightPosition = { x: 16, y: 18 };
  }
  win = new BrowserWindow(opts);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('resize', debounceGeometry);
  win.on('move', debounceGeometry);
  win.on('close', () => rememberGeometry());
  win.on('closed', () => {
    win = null;
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) e.preventDefault();
  });
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());
}

function focusWindow() {
  if (HIDDEN) return;
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
}

function recordIdFromArgs(args) {
  for (const arg of args || []) {
    if (typeof arg !== 'string' || !arg.startsWith('eaves://record/')) continue;
    const rest = arg.slice('eaves://record/'.length);
    return decodeURIComponent(rest.split(/[/?#]/)[0]);
  }
  return null;
}

let queuedLink = null;
function routeLink(id) {
  if (!id) return;
  if (win && !win.isDestroyed()) fireEvent('open-record', { id });
  else queuedLink = id;
}

/* ── 业务动作（主进程为权威） ───────────────────────── */
function visiblePayload(extra) {
  return { ok: true, ...extra, records: visible() };
}

function registerIpc() {
  ipcMain.handle('eaves:boot', () => {
    const pending = queuedLink;
    queuedLink = null;
    return {
      app: { name: APP_NAME, version: app.getVersion() },
      catalog: CATALOG,
      records: visible(),
      theme: ui.theme,
      resolvedTheme: resolveTheme(),
      platform: { os: PLATFORM, isMac: MAC, isWin: PLATFORM === 'win32', isLinux: PLATFORM === 'linux', shortcuts: { new: `${MOD}N`, search: `${MOD}F`, import: `${MOD}I`, export: `${MOD}E`, help: `${MOD}/` } },
      deviceId,
      pendingRecordId: pending,
    };
  });

  ipcMain.handle('eaves:new', (_e, input) => {
    try {
      const checked = checkFields(input);
      if (!checked.ok) return checked;
      const record = { id: nextRecordId(), ...checked.fields, status: 'draft', updatedAt: new Date().toISOString(), revision: 1, deleted: false };
      records.set(record.id, record);
      appendJournal(record);
      return visiblePayload({ record });
    } catch (error) {
      return ACK('E_INTERNAL', String(error && error.message ? error.message : error));
    }
  });

  ipcMain.handle('eaves:update', (_e, payload) => {
    try {
      const { id, input } = payload || {};
      const cur = records.get(id);
      if (!cur || cur.deleted) return ACK('E_NOT_FOUND', '记录不存在');
      if (cur.status !== 'draft') return ACK('E_STATE', '仅草稿状态的记录可以编辑');
      const checked = checkFields(input);
      if (!checked.ok) return checked;
      const next = { ...cur, ...checked.fields, updatedAt: new Date().toISOString(), revision: cur.revision + 1 };
      records.set(id, next);
      appendJournal(next);
      return visiblePayload({ record: next });
    } catch (error) {
      return ACK('E_INTERNAL', String(error && error.message ? error.message : error));
    }
  });

  ipcMain.handle('eaves:move', (_e, payload) => {
    try {
      const { id, action } = payload || {};
      const cur = records.get(id);
      if (!cur || cur.deleted) return ACK('E_NOT_FOUND', '记录不存在');
      let next = null;
      if (action === 'submit') {
        if (cur.status !== 'draft') return ACK('E_STATE', '仅草稿状态的记录可以提交');
        if (cur.condition === 'defect' && cur.note.trim().length < 8) return ACK('E_SUBMIT_NOTE', '提交失败：隐患记录备注至少 8 个字');
        next = { ...cur, status: 'submitted' };
      } else if (action === 'archive') {
        if (cur.status !== 'submitted') return ACK('E_STATE', '仅已提交的记录可以归档');
        next = { ...cur, status: 'archived' };
      } else {
        return ACK('E_ACTION', '未知的状态动作');
      }
      next = { ...next, updatedAt: new Date().toISOString(), revision: cur.revision + 1 };
      records.set(id, next);
      appendJournal(next);
      return visiblePayload({ record: next });
    } catch (error) {
      return ACK('E_INTERNAL', String(error && error.message ? error.message : error));
    }
  });

  ipcMain.handle('eaves:remove', (_e, id) => {
    try {
      const cur = records.get(id);
      if (!cur || cur.deleted) return ACK('E_NOT_FOUND', '记录不存在');
      if (cur.status !== 'draft') return ACK('E_STATE', '仅草稿状态的记录可以删除');
      const next = { ...cur, deleted: true, updatedAt: new Date().toISOString(), revision: cur.revision + 1 };
      records.set(id, next);
      appendJournal(next);
      return visiblePayload({ record: next });
    } catch (error) {
      return ACK('E_INTERNAL', String(error && error.message ? error.message : error));
    }
  });

  ipcMain.handle('eaves:import', (_e, text) => {
    try {
      const audit = auditArchive(text);
      if (!audit.ok) return audit;
      const report = mergeIncoming(audit.incoming);
      return visiblePayload({ report });
    } catch (error) {
      return ACK('E_INTERNAL', String(error && error.message ? error.message : error));
    }
  });

  ipcMain.handle('eaves:export', () => {
    try {
      fs.mkdirSync(EXPORT_DIR, { recursive: true });
      const tmp = `${EXPORT_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, `${JSON.stringify(bundleOf(), null, 2)}\n`, 'utf8');
      fs.renameSync(tmp, EXPORT_FILE);
      return { ok: true, count: visible().length, path: EXPORT_FILE };
    } catch (error) {
      return ACK('E_EXPORT', String(error && error.message ? error.message : error));
    }
  });

  ipcMain.handle('eaves:theme', (_e, theme) => {
    if (!['system', 'light', 'dark'].includes(theme)) return ACK('E_THEME', '未知外观选项');
    setTheme(theme);
    return { ok: true, theme: ui.theme, resolved: resolveTheme() };
  });
}

/* ── 应用生命周期 ───────────────────────────────────── */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  const cold = recordIdFromArgs(process.argv.slice(1));
  if (cold) queuedLink = cold;

  app.on('second-instance', (_event, argv) => {
    focusWindow();
    routeLink(recordIdFromArgs(argv));
  });
  if (MAC) {
    app.on('open-url', (event, url) => {
      event.preventDefault();
      routeLink(recordIdFromArgs([url]));
    });
  }

  app.whenReady().then(() => {
    loadUi();
    nativeTheme.themeSource = ui.theme;
    deviceId = loadDevice();
    bootData();
    nativeTheme.on('updated', () => {
      if (ui.theme === 'system') pushTheme();
    });
    refreshMenu();
    registerIpc();
    openWindow();
  });

  app.on('window-all-closed', () => {
    if (!MAC) app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openWindow();
    else focusWindow();
  });

  app.on('before-quit', () => rememberGeometry());
}
