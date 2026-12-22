// 启动檐下桌面端（本机/验收环境用）：
//   node scripts/launch.mjs [--data-dir <用户数据目录>] [--platform win32|darwin|linux] [--sandbox] [appDir]
// 说明：
//   - 本机验收环境（Windows 受限桌面）需要 --no-sandbox 与 --disable-gpu；普通桌面可传 --sandbox 走默认沙箱。
//   - 若父进程带 ELECTRON_RUN_AS_NODE=1（某些 Agent/IDE 宿主会注入），必须清掉，否则 Electron 会以 Node 模式运行。
//   - --data-dir 建议指向仓库内目录（本机 AppData 下的 Chromium 配置会触发 Electron 崩溃）；普通机器可省略。
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');

const argv = process.argv.slice(2);
let appDir = null;
let dataDir = null;
let platform = null;
let useSandbox = false;
let passthrough = [];
for (let i = 0; i < argv.length; i += 1) {
  const a = argv[i];
  if (a === '--data-dir') { dataDir = argv[i + 1]; i += 1; }
  else if (a === '--platform') { platform = argv[i + 1]; i += 1; }
  else if (a === '--sandbox') { useSandbox = true; }
  else if (a === '--') { passthrough = argv.slice(i + 1); break; }
  else if (!a.startsWith('--')) { appDir = a; }
  else { passthrough.push(a); }
}
appDir = appDir ? path.resolve(process.cwd(), appDir) : path.join(repoRoot, 'solution');
if (!fs.existsSync(path.join(appDir, 'package.json'))) {
  console.error(`找不到应用目录：${appDir}`);
  process.exit(2);
}

const electronPath = require('electron');
const args = [];
if (!useSandbox) args.push('--no-sandbox', '--disable-gpu');
if (dataDir) {
  const abs = path.resolve(process.cwd(), dataDir);
  fs.mkdirSync(abs, { recursive: true });
  args.push(`--user-data-dir=${abs}`);
}
args.push(appDir, ...passthrough);

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
if (platform) env.EAVES_PLATFORM = platform;

const child = spawn(electronPath, args, { cwd: repoRoot, env, stdio: 'inherit', windowsHide: false });
child.on('exit', (code) => process.exit(code == null ? 0 : code));
