// 檐下 v1 — Windows 桌面端主进程（初始 workspace）
// 说明：v1 只面向 Windows 单平台，直接依赖默认窗口框架、Ctrl 快捷键与
// “关闭最后一个窗口即退出”的行为；v2 需要把它改造成跨平台桌面端。
'use strict';

const { app, BrowserWindow, Menu, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const APP_NAME = '檐下';
const HIDDEN = process.env.EAVES_TEST_HIDDEN === '1';

const userDataDir = app.getPath('userData');
const storeFile = path.join(userDataDir, 'eaves-store.json');
const seedFile = path.join(__dirname, '..', 'data', 'seed.json');
const catalogFile = path.join(__dirname, '..', 'data', 'catalog.json');

function readCatalog() {
  return JSON.parse(fs.readFileSync(catalogFile, 'utf8'));
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

// v1：本地时间字符串（东八区），无时区信息
function formatLocal(date) {
  const t = new Date(date.getTime() + 8 * 3600 * 1000);
  return (
    `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())} ` +
    `${pad2(t.getUTCHours())}:${pad2(t.getUTCMinutes())}`
  );
}

function loadStore() {
  if (fs.existsSync(storeFile)) {
    const raw = fs.readFileSync(storeFile, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.schema === 1 && Array.isArray(parsed.records)) return parsed;
    throw new Error('v1 数据文件损坏：' + storeFile);
  }
  const seed = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.writeFileSync(storeFile, JSON.stringify(seed, null, 2), 'utf8');
  return seed;
}

function saveStore(records) {
  const payload = { schema: 1, savedAt: formatLocal(new Date()), records };
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.writeFileSync(storeFile, JSON.stringify(payload, null, 2), 'utf8');
  return payload.savedAt;
}

let mainWindow = null;
let store = null;

function sendAction(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('eaves:action', action);
  }
}

function buildMenu() {
  // v1：只有 Windows 习惯的菜单；新建用字面量 Ctrl+N
  const template = [
    {
      label: '文件',
      submenu: [
        {
          label: '新建巡检',
          accelerator: 'Ctrl+N',
          click: () => sendAction({ action: 'new' }),
        },
        { type: 'separator' },
        { label: '退出', role: 'quit' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', role: 'undo' },
        { label: '重做', role: 'redo' },
        { type: 'separator' },
        { label: '剪切', role: 'cut' },
        { label: '复制', role: 'copy' },
        { label: '粘贴', role: 'paste' },
        { label: '全选', role: 'selectAll' },
      ],
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '关于檐下',
          click: () => sendAction({ action: 'about' }),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1120,
    minHeight: 700,
    show: !HIDDEN,
    title: '檐下 · 古建巡检档案台',
    backgroundColor: '#f4efe6',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  store = loadStore();
  buildMenu();
  ipcMain.handle('eaves:load', () => ({
    app: { name: APP_NAME, version: app.getVersion() },
    catalog: readCatalog(),
    records: store.records.map((r) => ({ ...r })),
    savedAt: store.savedAt,
  }));
  ipcMain.handle('eaves:save', (_event, records) => {
    if (!Array.isArray(records)) throw new Error('记录列表格式错误');
    const savedAt = saveStore(records);
    return { savedAt };
  });
  createWindow();
});

app.on('window-all-closed', () => {
  // v1：不做平台区分，关掉最后一个窗口就退出
  app.quit();
});
