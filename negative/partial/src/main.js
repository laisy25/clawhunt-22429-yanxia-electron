// 檐下 v2 — 跨平台桌面端主进程（参考解）
// 平台行为全部由 platform profile（EAVES_PLATFORM 覆盖，默认 process.platform）驱动：
//   菜单/角色/快捷键 · 关闭与退出语义 · 标题栏样式 · 深链投递 · 窗口位置恢复。
'use strict';

const { app, BrowserWindow, Menu, ipcMain, nativeTheme, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { resolveProfile } = require('./platform');
const store = require('./store');
const recordsOps = require('./records');
const sync = require('./sync');
const { buildMenuTemplate } = require('./menu');

const APP_NAME = '檐下';
const profile = resolveProfile(process.env);
const HIDDEN = process.env.EAVES_TEST_HIDDEN === '1';

const userDataDir = app.getPath('userData');
const S = store.createStore(userDataDir);
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'catalog.json'), 'utf8'));
const seedFile = path.join(__dirname, '..', 'data', 'seed.json');

let state = null;
let prefs = null;
let mainWindow = null;
let pendingRecordId = null;
let boundsTimer = null;

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

function parseDeepLink(args) {
  if (args) return null; // partial：未实现深链路由
  for (const raw of args || []) {
    if (typeof raw !== 'string' || !raw.startsWith('eaves://')) continue;
    const m = /^eaves:\/\/record\/([^/?#]+)/.exec(raw);
    if (m) {
      try {
        return decodeURIComponent(m[1]);
      } catch {
        return m[1];
      }
    }
  }
  return null;
}

function sendAction(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('eaves:action', payload);
}

function deliverRecord(id) {
  if (mainWindow && !mainWindow.isDestroyed()) sendAction({ action: 'open-record', id });
  else pendingRecordId = id;
}

function resolveTheme() {
  if (!prefs) return 'light';
  if (prefs.theme === 'system') return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  return prefs.theme;
}

function sendTheme() {
  sendAction({ action: 'theme', theme: prefs.theme, resolved: resolveTheme() });
}

function setTheme(theme) {
  if (!store.THEMES.includes(theme)) return;
  prefs.theme = theme;
  store.writePrefs(S, prefs);
  nativeTheme.themeSource = theme;
  buildMenu();
  sendTheme();
}

function buildMenu() {
  const template = buildMenuTemplate({
    profile,
    appName: APP_NAME,
    theme: prefs ? prefs.theme : 'system',
    actions: {
      menu: (name) => sendAction({ action: name }),
      setTheme: (theme) => setTheme(theme),
    },
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function intersectionArea(a, b) {
  const x = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return x * y;
}

// 恢复上次窗口位置：与任一显示器工作区有交集才恢复，并夹紧进工作区；否则回到默认尺寸。
function restoredBounds() {
  const primary = screen.getPrimaryDisplay();
  const wa = primary.workArea;
  const defaults = { width: Math.min(1280, wa.width), height: Math.min(820, wa.height) };
  const saved = prefs && prefs.bounds;
  if (!saved) return defaults;
  let best = null;
  let bestArea = 0;
  for (const display of screen.getAllDisplays()) {
    const area = intersectionArea(saved, display.workArea);
    if (area > bestArea) {
      bestArea = area;
      best = display;
    }
  }
  if (!best) return defaults;
  const area = best.workArea;
  const width = Math.max(360, Math.min(saved.width, area.width));
  const height = Math.max(560, Math.min(saved.height, area.height));
  const x = Math.max(area.x, Math.min(saved.x, area.x + area.width - width));
  const y = Math.max(area.y, Math.min(saved.y, area.y + area.height - height));
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}

function saveBoundsNow() {
  if (!prefs || !mainWindow || mainWindow.isDestroyed()) return;
  const b = mainWindow.getBounds();
  if (!(b.width >= 360 && b.height >= 560)) return;
  prefs.bounds = { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
  store.writePrefs(S, prefs);
}

function scheduleBounds() {
  if (boundsTimer) clearTimeout(boundsTimer);
  boundsTimer = setTimeout(() => {
    boundsTimer = null;
    saveBoundsNow();
  }, 180);
}

function restoreFocus() {
  if (HIDDEN) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
}

function createWindow() {
  const bounds = restoredBounds();
  const options = {
    ...bounds,
    minWidth: 360,
    minHeight: 560,
    show: !HIDDEN,
    title: '檐下 · 古建巡检档案台',
    backgroundColor: '#f2ede2',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  };
  if (profile.isMac) {
    options.titleBarStyle = 'hiddenInset';
    options.trafficLightPosition = { x: 16, y: 18 };
  }
  mainWindow = new BrowserWindow(options);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.on('resize', scheduleBounds);
  mainWindow.on('move', scheduleBounds);
  mainWindow.on('close', () => saveBoundsNow());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  const wc = mainWindow.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });
  wc.on('will-attach-webview', (event) => event.preventDefault());
}

function visibleState() {
  return { records: recordsOps.visible(state.records) };
}

function registerIpc() {
  ipcMain.handle('eaves:load', () => {
    const pending = pendingRecordId;
    pendingRecordId = null;
    return {
      app: { name: APP_NAME, version: app.getVersion() },
      catalog,
      records: recordsOps.visible(state.records),
      theme: prefs.theme,
      resolvedTheme: resolveTheme(),
      platform: {
        os: profile.os,
        isMac: profile.isMac,
        isWin: profile.isWin,
        isLinux: profile.isLinux,
        shortcutLabels: {
          new: profile.shortcut('N'),
          search: profile.shortcut('F'),
          import: profile.shortcut('I'),
          export: profile.shortcut('E'),
          shortcuts: profile.shortcut('/'),
        },
      },
      deviceId: state.deviceId,
      pendingRecordId: pending,
    };
  });

  ipcMain.handle('eaves:create', (_event, input) => {
    try {
      const result = recordsOps.applyCreate(state.records, input, catalog, state.deviceId);
      if (!result.ok) return result;
      state.records = result.records;
      store.writeState(S, state);
      return { ok: true, record: result.record, ...visibleState() };
    } catch (error) {
      return fail('E_INTERNAL', String(error && error.message ? error.message : error));
    }
  });

  ipcMain.handle('eaves:update', (_event, payload) => {
    try {
      const { id, input } = payload || {};
      const result = recordsOps.applyUpdate(state.records, id, input, catalog);
      if (!result.ok) return result;
      state.records = result.records;
      store.writeState(S, state);
      return { ok: true, record: result.record, ...visibleState() };
    } catch (error) {
      return fail('E_INTERNAL', String(error && error.message ? error.message : error));
    }
  });

  ipcMain.handle('eaves:transition', (_event, payload) => {
    try {
      const { id, action } = payload || {};
      let result;
      if (action === 'submit') result = recordsOps.applySubmit(state.records, id);
      else if (action === 'archive') result = recordsOps.applyArchive(state.records, id);
      else return fail('E_ACTION', '未知的状态动作');
      if (!result.ok) return result;
      state.records = result.records;
      store.writeState(S, state);
      return { ok: true, record: result.record, ...visibleState() };
    } catch (error) {
      return fail('E_INTERNAL', String(error && error.message ? error.message : error));
    }
  });

  ipcMain.handle('eaves:delete', (_event, id) => {
    try {
      const result = recordsOps.applyDelete(state.records, id);
      if (!result.ok) return result;
      state.records = result.records;
      store.writeState(S, state);
      return { ok: true, record: result.record, ...visibleState() };
    } catch (error) {
      return fail('E_INTERNAL', String(error && error.message ? error.message : error));
    }
  });

  ipcMain.handle('eaves:import', (_event, text) => {
    try {
      const checked = sync.validateBundleText(text, catalog);
      if (!checked.ok) return checked;
      const merged = sync.mergeRecords(state.records, checked.records);
      state.records = merged.records;
      store.writeState(S, state);
      return { ok: true, report: merged.report, ...visibleState() };
    } catch (error) {
      return fail('E_INTERNAL', String(error && error.message ? error.message : error));
    }
  });

  ipcMain.handle('eaves:export', () => {
    try {
      const bundle = sync.buildExport(state.records, state.deviceId);
      store.atomicWrite(S.exportFile, `${JSON.stringify(bundle, null, 2)}\n`);
      return { ok: true, count: recordsOps.visible(state.records).length, path: S.exportFile };
    } catch (error) {
      return fail('E_EXPORT', String(error && error.message ? error.message : error));
    }
  });

  ipcMain.handle('eaves:set-theme', (_event, theme) => {
    if (!store.THEMES.includes(theme)) return fail('E_THEME', '未知外观选项');
    setTheme(theme);
    return { ok: true, theme: prefs.theme, resolved: resolveTheme() };
  });
}

const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  // 第二个实例：立即退出，参数交给第一个实例处理（single-instance 语义）
  app.quit();
} else {
  const coldLink = parseDeepLink(process.argv.slice(1));
  if (coldLink) pendingRecordId = coldLink;

  app.on('second-instance', (_event, argv) => {
    const id = parseDeepLink(argv);
    restoreFocus();
    if (id) deliverRecord(id);
  });

  if (profile.isMac) {
    app.on('open-url', (event, url) => {
      event.preventDefault();
      const id = parseDeepLink([url]);
      if (id) deliverRecord(id);
    });
  }

  app.whenReady().then(() => {
    prefs = store.readPrefs(S);
    nativeTheme.themeSource = prefs.theme;
    state = store.readState(S, seedFile).state;
    nativeTheme.on('updated', () => {
      if (prefs.theme === 'system') sendTheme();
    });
    buildMenu();
    registerIpc();
    createWindow();
  });

  app.on('window-all-closed', () => {
    // macOS：关闭最后一个窗口不退出；Windows / Linux：退出。
    if (!profile.isMac) app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else restoreFocus();
  });

  app.on('before-quit', () => saveBoundsNow());
}
