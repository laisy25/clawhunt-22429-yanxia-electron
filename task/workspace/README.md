# 檐下 v1 · 初始 workspace（task/workspace）

这是「檐下 · 古建巡检档案台」的 **v1 桌面端**：仅 Windows、固定宽屏（`minWidth: 1120`）、无导入导出、无迁移、无深链。你的任务是在保留 v1 功能与 10 项回归的前提下，把它改造成跨平台 v2（见仓库根 `TASK.md`）。

## 运行

```bash
# 在仓库根目录先 npm install（Electron 45.8.2 + playwright-core 1.66.1 已锁定）
npm run start                                   # 启动 v1（= node scripts/launch.mjs task/workspace）
npm run start:solution                          # 启动参考解 v2
node scripts/launch.mjs task/workspace --data-dir .tmp/ud-v1   # 本机验收环境：数据目录放仓库内
npm run test:v1                                 # 跑本目录 10 项回归（隐藏窗口，约 12s）
```

- 本机受限桌面需要 `--no-sandbox --disable-gpu`（`scripts/launch.mjs` 默认已加）；普通桌面加 `--sandbox` 可走默认沙箱。
- 宿主若注入 `ELECTRON_RUN_AS_NODE=1`，启动脚本与测试会清掉它。
- 本机 AppData 下的 Chromium 配置会触发 Electron 崩溃，**测试/验收的 user-data-dir 一律放在仓库 `.tmp/` 下**；`--data-dir <dir>` 可显式指定。

## 数据

- 数据目录 = `app.getPath('userData')`；v1 读写 `<userData>/eaves-store.json`（schema 1）。
- 首次启动（无数据文件）写入 `data/seed.json` 的 12 条演示记录（`R-2026-001…012`）；目录 `data/catalog.json` 固定为 6 处建筑 / 14 个巡检点（v2 不得改动）。
- v1 时间字段为东八区本地时间 `YYYY-MM-DD HH:mm`（无时区），v2 需迁移为 UTC ISO 毫秒（见 `TASK.md` §2.3）。

## v1 功能与 10 项回归

列表（按巡检时间倒序）、站点/状况/状态筛选、关键词搜索、统计、新建/编辑草稿、隐患提交规则（备注 ≥ 8 字）、提交/归档、删除草稿、重启持久化。`tests/v1.test.mjs` 用 10 个场景覆盖这些行为，v2 必须保持全绿（`data-testid` 契约见 `TASK.md` §1.5）。

## 已知缺陷（v2 要修）

- 仅 Windows：`Ctrl+N` 字面量、无应用菜单/role、关闭最后窗口一律退出、无 `titleBarStyle` 适配、无 `EAVES_PLATFORM` 画像。
- 固定宽屏：`minWidth: 1120`，无中/紧凑布局、无 44px 触控、无返回路径。
- 数据：无 v1 迁移（v2 模型变化后旧数据无法读）、无导出/导入/合并、无墓碑/冲突、无设备号。
- 生命周期：无单实例锁、无 `eaves://` 深链、无窗口位置恢复、无主题偏好。
- 安全：`sandbox:false`、无 CSP、未拦截外部导航与 `window.open`。

## 测试钩子

- `EAVES_TEST_HIDDEN=1`：窗口以 `show:false` 创建（自动化验收用；正常使用不设）。v1 的 10 项回归与 v2 verifier 都依赖它。
- `--user-data-dir`：隔离数据目录（由测试/验收传入）。`EAVES_PLATFORM` 为 v2 新增（v1 忽略）。

## 目录

```
task/workspace/
  package.json          main=src/main.js；test=node --test tests/v1.test.mjs
  data/catalog.json     6 建筑 / 14 巡检点（固定）
  data/seed.json        v1 格式演示数据 12 条
  src/main.js           v1 主进程（Windows-only 行为集中在此）
  src/preload.js        contextBridge（load/save/onAction）
  src/renderer/         index.html / app.js / styles.css（原生 JS，无框架）
  tests/helpers.mjs     Playwright Electron 驱动（隐藏窗口、仓库内 .tmp 数据目录）
  tests/v1.test.mjs     10 项既有回归
```
