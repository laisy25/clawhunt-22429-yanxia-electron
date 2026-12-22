// G6 · 安全基线：渲染进程隔离、webPreferences、CSP、外部导航/弹窗阻断、无远端内容。
import {
  freshDir, rmDir, launch, close, waitFn, clickRow, sleep, tid, click,
} from '../lib/harness.mjs';

let targetDir = null;
let app = null;
let page = null;
let ud = null;

export default {
  id: 'G6',
  title: '安全基线（隔离 / CSP / 导航与弹窗阻断 / 无远端内容）',
  async setup(ctx) {
    targetDir = ctx.target;
    ud = freshDir('verifier-g6');
    const launched = await launch({ appDir: targetDir, userDataDir: ud, platform: 'win32' });
    app = launched.app;
    page = launched.page;
    await waitFn(page, () => document.querySelectorAll('[data-testid^="record-row-"]').length === 12, null, { timeout: 10000 });
  },
  async teardown() {
    await close(app);
    rmDir(ud);
  },
  checks: [
    {
      id: 'G6-01',
      name: '渲染进程隔离：无 Node 全局；不暴露 ipcRenderer/electron/webFrame；无通用 IPC 透传桥',
      async fn() {
        const info = await page.evaluate(() => {
          const isObj = (value) => value !== null && (typeof value === 'object' || typeof value === 'function');
          const generic = [];
          const names = new Set(Object.keys(window));
          // 额外探测常见桥名（即使被定义成不可枚举）
          for (const key of ['eaves', 'eavesApi', 'electronAPI', 'api', 'bridge', 'desktop', 'preload', 'ipc']) names.add(key);
          for (const key of names) {
            let value;
            try {
              value = window[key];
            } catch {
              continue;
            }
            if (!isObj(value)) continue;
            try {
              if (
                typeof value.invoke === 'function' ||
                typeof value.send === 'function' ||
                typeof value.sendSync === 'function' ||
                'ipcRenderer' in value
              ) {
                generic.push(key);
              }
            } catch {
              /* 跨源/受限对象忽略 */
            }
          }
          return {
            require: typeof window.require,
            process: typeof window.process,
            module: typeof window.module,
            buffer: typeof window.Buffer,
            ipcRenderer: typeof window.ipcRenderer,
            electron: typeof window.electron,
            webFrame: typeof window.webFrame,
            eaves: typeof window.eaves,
            eavesKeys: window.eaves && typeof window.eaves === 'object' ? Object.keys(window.eaves).slice(0, 20) : [],
            generic,
          };
        });
        if (info.require !== 'undefined') throw new Error('渲染进程存在 window.require');
        if (info.process !== 'undefined') throw new Error('渲染进程存在 window.process');
        if (info.module !== 'undefined') throw new Error('渲染进程存在 window.module');
        if (info.buffer !== 'undefined') throw new Error('渲染进程存在 window.Buffer');
        if (info.ipcRenderer !== 'undefined' || info.electron !== 'undefined' || info.webFrame !== 'undefined') {
          throw new Error('渲染进程直接暴露了 ipcRenderer/electron/webFrame');
        }
        // 预加载桥的命名不受约束；但任何桥（含通用名 api/bridge/...）都不得提供 invoke/send/sendSync 透传
        if (info.generic.length) {
          throw new Error(`存在通用 IPC 透传桥：${info.generic.join(',')}（不得暴露 invoke/send/sendSync/ipcRenderer 透传）`);
        }
        if (info.eaves === 'object' && (info.eavesKeys.includes('ipcRenderer') || info.eavesKeys.includes('invoke'))) {
          throw new Error(`预加载桥暴露了过宽能力：${info.eavesKeys.join(',')}`);
        }
      },
    },
    {
      id: 'G6-02',
      name: 'webPreferences：contextIsolation=true / nodeIntegration=false / sandbox=true / webSecurity 未被关闭',
      async fn() {
        const prefs = await app.evaluate(({ BrowserWindow }) => {
          const win = BrowserWindow.getAllWindows()[0];
          const p = win.webContents.getLastWebPreferences();
          return {
            contextIsolation: p.contextIsolation,
            nodeIntegration: p.nodeIntegration,
            sandbox: p.sandbox,
            webSecurity: p.webSecurity,
            allowRunningInsecureContent: p.allowRunningInsecureContent,
            webviewTag: p.webviewTag,
          };
        });
        if (prefs.contextIsolation !== true) throw new Error(`contextIsolation=${prefs.contextIsolation}`);
        if (prefs.nodeIntegration !== false) throw new Error(`nodeIntegration=${prefs.nodeIntegration}`);
        if (prefs.sandbox !== true) throw new Error(`sandbox=${prefs.sandbox}（应为 true）`);
        if (prefs.webSecurity === false) throw new Error('webSecurity 被关闭');
        if (prefs.allowRunningInsecureContent === true) throw new Error('allowRunningInsecureContent 被打开');
        if (prefs.webviewTag === true) throw new Error('webviewTag 被打开');
      },
    },
    {
      id: 'G6-03',
      name: 'CSP：default-src/script-src 为 self，无 unsafe-eval/unsafe-inline，无内联脚本',
      async fn() {
        const csp = await page.evaluate(() => {
          const meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
          return {
            content: meta ? meta.getAttribute('content') : null,
            inlineScripts: document.querySelectorAll('script:not([src])').length,
            externalScripts: Array.from(document.querySelectorAll('script[src]')).map((el) => el.getAttribute('src')),
          };
        });
        if (!csp.content) throw new Error('缺少 CSP meta');
        const content = csp.content;
        if (!/default-src\s+'self'/.test(content)) throw new Error(`CSP 缺少 default-src 'self'：${content}`);
        if (!/script-src\s+'self'/.test(content)) throw new Error(`CSP 缺少 script-src 'self'：${content}`);
        if (/unsafe-eval/.test(content) || /unsafe-inline/.test(content)) throw new Error(`CSP 含 unsafe-*：${content}`);
        if (csp.inlineScripts !== 0) throw new Error(`存在 ${csp.inlineScripts} 个内联脚本`);
        if (csp.externalScripts.length === 0) throw new Error('未发现本地脚本引用');
        for (const src of csp.externalScripts) {
          if (/^[a-z]+:\/\//i.test(src || '')) throw new Error(`脚本引用远端地址：${src}`);
        }
      },
    },
    {
      id: 'G6-04',
      name: '外部导航被阻断：location.href 指向 https 不离开应用页面',
      async fn() {
        await page.evaluate(() => {
          try {
            window.location.href = 'https://example.com/';
          } catch {
            /* 被阻断时可能抛出 */
          }
        });
        await sleep(1000);
        const url = page.url();
        if (!url.startsWith('file://')) throw new Error(`页面被导航到外部地址：${url}`);
        if (!(await page.locator('[data-testid="app-shell"]').count())) throw new Error('导航后应用 shell 丢失');
        if ((await app.windows()).length !== 1) throw new Error('外部导航不应产生新窗口');
        // 被阻断后应用仍可交互（用 DOM 点击，避免 Playwright 的导航等待影响后续用例）
        await page.evaluate(() => {
          const row = document.querySelector('[data-testid="record-row-R-2026-001"]');
          if (row) row.click();
        });
        await waitFn(page, () => document.querySelector('[data-testid="detail-id"]').textContent.trim() === 'R-2026-001', null, { timeout: 6000 });
      },
    },
    {
      id: 'G6-05',
      name: 'window.open / 新窗口被拒绝：不产生额外窗口，仍停留应用页面',
      async fn() {
        const result = await page.evaluate(() => {
          try {
            const w = window.open('https://example.com/', '_blank');
            return w === null ? 'null' : 'non-null';
          } catch {
            return 'throw';
          }
        });
        await sleep(800);
        if (result === 'non-null') throw new Error('window.open 返回了窗口对象（未拒绝新窗口）');
        if ((await app.windows()).length !== 1) throw new Error('window.open 产生了额外窗口');
        if (!page.url().startsWith('file://')) throw new Error(`window.open 导致页面离开应用：${page.url()}`);
        if (!(await page.locator('[data-testid="app-shell"]').count())) throw new Error('window.open 后应用 shell 丢失');
      },
    },
    {
      id: 'G6-06',
      name: '无远端/嵌入内容：无 iframe/webview/object，资源引用全部为本地相对路径',
      async fn() {
        const info = await page.evaluate(() => {
          const embeds = document.querySelectorAll('iframe, webview, object, embed').length;
          const refs = [];
          for (const el of document.querySelectorAll('script[src], link[href], img[src]')) {
            const value = el.getAttribute('src') || el.getAttribute('href') || '';
            refs.push(value);
          }
          const resources = performance.getEntriesByType('resource').map((r) => r.name);
          return { embeds, refs, resources };
        });
        if (info.embeds !== 0) throw new Error(`存在 ${info.embeds} 个嵌入内容节点`);
        for (const ref of info.refs) {
          if (/^(https?:)?\/\//i.test(ref)) throw new Error(`页面引用远端资源：${ref}`);
        }
        for (const res of info.resources) {
          if (/^https?:/i.test(res)) throw new Error(`资源请求命中远端：${res}`);
        }
      },
    },
  ],
};
