// G2 · 平台适配：菜单/角色/快捷键、关闭与退出语义、标题栏、外观、窗口位置恢复、深链（open-url）。
import {
  freshDir, rmDir, launch, close, waitExit, quitAndWait, waitFn, waitText, text, clickMenu, menuDump,
  topLabels, findMenu, findMenuById, getMenuItem, sleep, click, waitVisible, waitHidden,
} from '../lib/harness.mjs';
import { themeViaMenu, clickRow } from '../lib/flow.mjs';

let targetDir = null;
let dApp = null;
let dPage = null;
let dUd = null;
let bApp = null;
let bPage = null;
let bUd = null;
let b64 = null;

const HOST = ['win32', 'darwin', 'linux'].includes(process.platform) ? process.platform : 'linux';

function findById(dump, id) {
  return findMenuById(dump, id);
}

function roleSet(dump, topLabel) {
  const top = (dump || []).find((item) => item.label === topLabel);
  if (!top || !top.submenu) return [];
  const out = [];
  const walk = (items) => {
    for (const item of items || []) {
      if (item.role) out.push(String(item.role).toLowerCase());
      if (item.submenu) walk(item.submenu);
    }
  };
  walk(top.submenu);
  return out;
}

function assertMenuCommon(dump, os) {
  const isMac = os === 'darwin';
  const labels = topLabels(dump);
  const want = isMac ? ['檐下', '文件', '编辑', '查看', '窗口', '帮助'] : ['文件', '编辑', '查看', '窗口', '帮助'];
  if (JSON.stringify(labels) !== JSON.stringify(want)) {
    throw new Error(`顶层菜单 ${JSON.stringify(labels)}，期望 ${JSON.stringify(want)}`);
  }
  const flat = [];
  const walk = (items, trail) => {
    for (const item of items || []) {
      flat.push({ ...item, trail });
      if (item.submenu) walk(item.submenu, [...trail, item.label]);
    }
  };
  walk(dump, []);
  const get = (id) => flat.find((item) => item.id === id) || null;

  const expectAccel = (id, accel) => {
    const item = get(id);
    if (!item) throw new Error(`缺少菜单项 ${id}`);
    if (item.accelerator !== accel) throw new Error(`菜单项 ${id} 加速键 ${JSON.stringify(item.accelerator)}，期望 ${accel}`);
  };
  expectAccel('file-new', 'CmdOrCtrl+N');
  expectAccel('file-import', 'CmdOrCtrl+I');
  expectAccel('file-export', 'CmdOrCtrl+E');
  expectAccel('view-search', 'CmdOrCtrl+F');
  expectAccel('help-shortcuts', 'CmdOrCtrl+/');

  for (const id of ['view-theme-system', 'view-theme-light', 'view-theme-dark']) {
    const item = get(id);
    if (!item) throw new Error(`缺少菜单项 ${id}`);
    if (item.type !== 'radio') throw new Error(`${id} 应为 radio 类型，实际 ${item.type}`);
  }

  const editRoles = roleSet(dump, '编辑');
  for (const role of ['undo', 'redo', 'cut', 'copy', 'paste', 'selectall']) {
    if (!editRoles.includes(role)) throw new Error(`编辑菜单缺少角色 ${role}（现有 ${editRoles.join(',')}）`);
  }
  const windowRoles = roleSet(dump, '窗口');
  if (!windowRoles.includes('minimize')) throw new Error('窗口菜单缺少 minimize 角色');

  if (isMac) {
    const appMenu = dump[0];
    const appRoles = [];
    const walkApp = (items) => {
      for (const item of items || []) {
        if (item.role) appRoles.push(String(item.role).toLowerCase());
        if (item.submenu) walkApp(item.submenu);
      }
    };
    walkApp(appMenu.submenu);
    for (const role of ['about', 'services', 'hide', 'hideothers', 'unhide', 'quit']) {
      if (!appRoles.includes(role)) throw new Error(`应用菜单缺少角色 ${role}（现有 ${appRoles.join(',')}）`);
    }
    if (!get('file-close') || String(get('file-close').role || '').toLowerCase() !== 'close') throw new Error('macOS 文件菜单应含 role=close 的 file-close');
    if (get('file-quit')) throw new Error('macOS 的退出应放在应用菜单，不应出现在文件菜单');
    if (!windowRoles.includes('zoom')) throw new Error('macOS 窗口菜单应含 zoom 角色');
    if (get('help-about')) throw new Error('macOS 关于项应在应用菜单（role=about），不应出现在帮助菜单');
    if (!get('help-shortcuts')) throw new Error('帮助菜单缺少 help-shortcuts');
    if (get('help-shortcuts').accelerator !== 'CmdOrCtrl+/') throw new Error('help-shortcuts 加速键不符');
  } else {
    if (!get('file-quit') || String(get('file-quit').role || '').toLowerCase() !== 'quit') throw new Error('非 macOS 文件菜单应含 role=quit 的 file-quit');
    if (get('file-close')) throw new Error('非 macOS 不应在文件菜单放 file-close');
    if (!get('help-about')) throw new Error('非 macOS 帮助菜单应含 help-about');
    if (!get('help-shortcuts')) throw new Error('帮助菜单缺少 help-shortcuts');
    const appRoleItem = flat.find((item) => ['about', 'hide', 'hideothers', 'unhide', 'services'].includes(String(item.role || '').toLowerCase()));
    if (appRoleItem) throw new Error(`非 macOS 不应出现应用菜单角色（发现 ${appRoleItem.role}）`);
    if (flat.some((item) => item.id === 'help-shortcuts' && item.label && item.label.length === 0)) throw new Error('help-shortcuts 无标签');
  }
}

export default {
  id: 'G2',
  title: '平台适配：菜单/快捷键/关闭语义/标题栏/外观/窗口恢复/深链',
  async setup(ctx) {
    targetDir = ctx.target;
    dUd = freshDir('verifier-g2-darwin');
    const launched = await launch({ appDir: ctx.target, userDataDir: dUd, platform: 'darwin' });
    dApp = launched.app;
    dPage = launched.page;
    await waitFn(dPage, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 12, null, { timeout: 10000 });
  },
  async teardown() {
    await close(dApp);
    await close(bApp);
    rmDir(dUd);
    rmDir(bUd);
  },
  checks: [
    {
      id: 'G2-01',
      name: 'macOS 菜单结构：应用菜单 + 文件/编辑/查看/窗口/帮助与角色/加速键',
      async fn() {
        const dump = await menuDump(dApp);
        assertMenuCommon(dump, 'darwin');
        if (!findMenu(dump, (item) => item.id === 'file-close' && String(item.role || '').toLowerCase() === 'close')) throw new Error('缺少 file-close');
        const zoom = findMenu(dump, (item) => String(item.role || '').toLowerCase() === 'zoom');
        if (!zoom) throw new Error('缺少 zoom 角色');
      },
    },
    {
      id: 'G2-02',
      name: 'macOS 快捷键说明：⌘N/⌘F/⌘I/⌘E/⌘/ 与 Esc，Esc 关闭后焦点回退',
      async fn() {
        await clickMenu(dApp, 'help-shortcuts');
        await waitVisible(dPage, '[data-testid="shortcuts-dialog"]');
        const got = {};
        for (const key of ['new', 'search', 'import', 'export', 'help', 'esc']) {
          got[key] = await text(dPage, `shortcut-${key}`);
        }
        if (got.new !== '⌘N' || got.search !== '⌘F' || got.import !== '⌘I' || got.export !== '⌘E' || got.help !== '⌘/') {
          throw new Error(`快捷键标签不符：${JSON.stringify(got)}`);
        }
        if (got.esc !== 'Esc') throw new Error('Esc 标签不符');
        await dPage.keyboard.press('Escape');
        await waitHidden(dPage, '[data-testid="shortcuts-dialog"]');
        const active = await dPage.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid'));
        if (active !== 'shortcuts-btn') throw new Error(`菜单打开的弹层关闭后焦点应回退到 shortcuts-btn，实际 ${active}`);
      },
    },
    {
      id: 'G2-03',
      name: 'macOS open-url 深链：事件被 preventDefault，定位到对应记录',
      async fn() {
        const prevented = await dApp.evaluate(({ app }) => {
          let hit = false;
          app.emit('open-url', { preventDefault() { hit = true; } }, 'eaves://record/R-2026-003');
          return hit;
        });
        if (!prevented) throw new Error('open-url 处理未调用 event.preventDefault()');
        await waitText(dPage, 'detail-id', 'R-2026-003');
        if (!(await dPage.locator('[data-testid="detail-panel"]').isVisible())) throw new Error('open-url 后详情面板不可见');
        if ((await text(dPage, 'detail-checkpoint')) !== '文庙大成殿 · 屋面') throw new Error('open-url 定位到的记录内容不符');
      },
    },
    {
      id: 'G2-04',
      name: 'macOS 标题栏：data-platform=darwin，左侧安全区 ≥70px',
      async fn() {
        const info = await dPage.evaluate(() => ({
          platform: document.documentElement.dataset.platform,
          pad: parseFloat(getComputedStyle(document.querySelector('[data-testid="titlebar"]')).paddingLeft),
        }));
        if (info.platform !== 'darwin') throw new Error(`data-platform=${info.platform}，期望 darwin`);
        if (!(info.pad >= 70)) throw new Error(`macOS 标题栏左侧安全区 ${info.pad}px，应 ≥70px`);
      },
    },
    {
      id: 'G2-05',
      name: 'macOS 外观菜单：深色/浅色/跟随系统联动 nativeTheme 与 radio 选中态',
      async fn() {
        await themeViaMenu(dApp, dPage, 'dark');
        let info = await dApp.evaluate(({ nativeTheme }) => ({ source: nativeTheme.themeSource, dark: nativeTheme.shouldUseDarkColors }));
        if (info.source !== 'dark') throw new Error(`点击深色后 themeSource=${info.source}`);
        let item = await getMenuItem(dApp, 'view-theme-dark');
        if (!item || item.checked !== true) throw new Error('view-theme-dark 选中态未更新');
        item = await getMenuItem(dApp, 'view-theme-system');
        if (item && item.checked) throw new Error('切到深色后 view-theme-system 仍为选中');

        await themeViaMenu(dApp, dPage, 'light');
        info = await dApp.evaluate(({ nativeTheme }) => ({ source: nativeTheme.themeSource }));
        if (info.source !== 'light') throw new Error(`点击浅色后 themeSource=${info.source}`);

        const expectedSystem = await themeViaMenu(dApp, dPage, 'system');
        info = await dApp.evaluate(({ nativeTheme }) => ({ source: nativeTheme.themeSource }));
        if (info.source !== 'system') throw new Error(`点击跟随系统后 themeSource=${info.source}`);
        item = await getMenuItem(dApp, 'view-theme-system');
        if (!item || item.checked !== true) throw new Error('跟随系统选中态未更新');
        const current = await dPage.evaluate(() => document.documentElement.dataset.theme);
        if (current !== expectedSystem) throw new Error(`system 解析结果 ${current}，期望 ${expectedSystem}`);
      },
    },
    {
      id: 'G2-06',
      name: 'macOS 关闭窗口不退出；activate 后重建窗口并保留数据',
      async fn() {
        await dApp.evaluate(({ BrowserWindow }) => {
          const win = BrowserWindow.getAllWindows()[0];
          if (win) win.close();
        });
        await sleep(900);
        const wins = await dApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
        if (wins !== 0) throw new Error(`关闭窗口后仍有 ${wins} 个窗口`);
        const alive = await dApp.evaluate(({ app }) => app.isReady());
        if (!alive) throw new Error('macOS 关闭最后一个窗口后应用不应退出');
        const winPromise = dApp.waitForEvent('window', { timeout: 10000 });
        await dApp.evaluate(({ app }) => app.emit('activate'));
        const newPage = await winPromise;
        await newPage.waitForSelector('[data-testid="app-shell"]', { timeout: 15000 });
        await waitFn(newPage, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 12, null, { timeout: 10000 });
        dPage = newPage;
      },
    },
    {
      id: 'G2-07',
      name: 'Linux 菜单结构：无应用菜单，退出在文件菜单，关于在帮助菜单',
      async fn() {
        const ud = freshDir('verifier-g2-linux');
        const launched = await launch({ appDir: targetDir, userDataDir: ud, platform: 'linux' });
        try {
          const dump = await menuDump(launched.app);
          const platform = await launched.page.evaluate(() => document.documentElement.dataset.platform);
          if (platform !== 'linux') throw new Error(`data-platform=${platform}，期望 linux`);
          assertMenuCommon(dump, 'linux');
          const pad = await launched.page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-testid="titlebar"]')).paddingLeft));
          if (!(pad <= 28)) throw new Error(`Linux 标题栏左侧内边距 ${pad}px 应 ≤28px`);
        } finally {
          await close(launched.app);
          rmDir(ud);
        }
      },
    },
    {
      id: 'G2-08',
      name: 'Linux 关闭最后一个窗口即退出',
      async fn() {
        const ud = freshDir('verifier-g2-linux-quit');
        const launched = await launch({ appDir: targetDir, userDataDir: ud, platform: 'linux' });
        try {
          await launched.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
          const exited = await waitExit(launched.app, 9000);
          if (!exited) throw new Error('Linux 关闭窗口后 9s 内未退出');
        } finally {
          try {
            await launched.app.close();
          } catch {
            /* 已退出 */
          }
          rmDir(ud);
        }
      },
    },
    {
      id: 'G2-09',
      name: '未设置 EAVES_PLATFORM 时回退宿主平台，菜单/标题栏随之适配',
      async fn() {
        const ud = freshDir('verifier-g2-host');
        const launched = await launch({ appDir: targetDir, userDataDir: ud });
        try {
          const dump = await menuDump(launched.app);
          const platform = await launched.page.evaluate(() => document.documentElement.dataset.platform);
          if (platform !== HOST) throw new Error(`未设置覆盖时 data-platform=${platform}，期望宿主 ${HOST}`);
          assertMenuCommon(dump, HOST);
          const pad = await launched.page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-testid="titlebar"]')).paddingLeft));
          if (HOST === 'darwin') {
            if (!(pad >= 70)) throw new Error(`darwin 标题栏安全区 ${pad}px 应 ≥70px`);
          } else if (!(pad <= 28)) throw new Error(`非 macOS 标题栏内边距 ${pad}px 应 ≤28px`);
        } finally {
          await close(launched.app);
          rmDir(ud);
        }
      },
    },
    {
      id: 'G2-10',
      name: '非 macOS 宿主：关闭最后一个窗口即退出',
      async fn() {
        if (HOST === 'darwin') {
          // 宿主是 macOS 时该语义相反，交由 G2-06 验证；此处只验证“跟随宿主”的行为
          return;
        }
        const ud = freshDir('verifier-g2-host-quit');
        const launched = await launch({ appDir: targetDir, userDataDir: ud });
        try {
          await launched.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
          const exited = await waitExit(launched.app, 9000);
          if (!exited) throw new Error('关闭最后一个窗口后 9s 内未退出');
        } finally {
          try {
            await launched.app.close();
          } catch {
            /* 已退出 */
          }
          rmDir(ud);
        }
      },
    },
    {
      id: 'G2-11',
      name: '窗口尺寸跨重启恢复（设置 980×660 级别后重启仍保持）',
      async fn() {
        bUd = freshDir('verifier-g2-bounds');
        const launched = await launch({ appDir: targetDir, userDataDir: bUd, platform: 'win32' });
        bApp = launched.app;
        bPage = launched.page;
        await waitFn(bPage, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 12, null, { timeout: 10000 });
        const wa = await bApp.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
        const targetW = Math.max(420, Math.min(980, wa.width - 60));
        const targetH = Math.max(580, Math.min(660, wa.height - 60));
        b64 = { targetW, targetH };
        await bApp.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(size.w, size.h), { w: targetW, h: targetH });
        await sleep(900);
        const before = await bApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
        const exited = await quitAndWait(bApp, 9000);
        if (!exited) throw new Error('退出超时');
        const relaunched = await launch({ appDir: targetDir, userDataDir: bUd, platform: 'win32' });
        bApp = relaunched.app;
        bPage = relaunched.page;
        await waitFn(bPage, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 12, null, { timeout: 10000 });
        await sleep(500);
        const after = await bApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
        if (Math.abs(after.width - before.width) > 10 || Math.abs(after.height - before.height) > 10) {
          throw new Error(`窗口尺寸未恢复：退出前 ${before.width}×${before.height}，重启后 ${after.width}×${after.height}`);
        }
        if (Math.abs(after.width - targetW) > 24) throw new Error(`重启后宽度 ${after.width} 明显偏离设定 ${targetW}`);
      },
    },
    {
      id: 'G2-12',
      name: '窗口位置越界（离屏 30000,30000）重启后被夹回可见工作区',
      async fn() {
        if (!bApp) throw new Error('前置窗口场景未就绪');
        await bApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ x: 30000, y: 30000, width: 900, height: 600 }));
        await sleep(900);
        const exited = await quitAndWait(bApp, 9000);
        if (!exited) throw new Error('退出超时');
        const relaunched = await launch({ appDir: targetDir, userDataDir: bUd, platform: 'win32' });
        bApp = relaunched.app;
        bPage = relaunched.page;
        await waitFn(bPage, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 12, null, { timeout: 10000 });
        await sleep(500);
        const info = await bApp.evaluate(({ BrowserWindow, screen }) => ({
          bounds: BrowserWindow.getAllWindows()[0].getBounds(),
          areas: screen.getAllDisplays().map((d) => d.workArea),
        }));
        const b = info.bounds;
        const fit = info.areas.some(
          (a) => b.x >= a.x - 16 && b.y >= a.y - 16 && b.x + b.width <= a.x + a.width + 16 && b.y + b.height <= a.y + a.height + 16,
        );
        if (!fit) throw new Error(`离屏窗口重启后仍不可见：${JSON.stringify(b)}，工作区 ${JSON.stringify(info.areas)}`);
        if (!(b.width >= 360 && b.height >= 560)) throw new Error(`恢复后尺寸异常：${b.width}×${b.height}`);
      },
    },
    {
      id: 'G2-13',
      name: '外观偏好跨重启保留（菜单切深色 → 重启仍为深色且 radio 选中）',
      async fn() {
        if (!bApp) throw new Error('前置窗口场景未就绪');
        await themeViaMenu(bApp, bPage, 'dark');
        await sleep(400);
        const exited = await quitAndWait(bApp, 9000);
        if (!exited) throw new Error('退出超时');
        const relaunched = await launch({ appDir: targetDir, userDataDir: bUd, platform: 'win32' });
        bApp = relaunched.app;
        bPage = relaunched.page;
        await waitFn(bPage, () => document.documentElement.dataset.theme === 'dark', null, { timeout: 8000 });
        const info = await bApp.evaluate(({ nativeTheme }) => ({ source: nativeTheme.themeSource }));
        if (info.source !== 'dark') throw new Error(`重启后 themeSource=${info.source}，期望 dark`);
        const item = await getMenuItem(bApp, 'view-theme-dark');
        if (!item || item.checked !== true) throw new Error('重启后 view-theme-dark radio 未选中');
        await waitFn(bPage, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 12, null, { timeout: 10000 });
      },
    },
  ],
};

