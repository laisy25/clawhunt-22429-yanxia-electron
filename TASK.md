# 檐下 YANXIA · 古建巡检档案台 —— Electron 桌面端 · 跨端适配题（v1 → v2）

> 交付物类型：一道可判分的编程题（任务说明 + 初始 workspace + 参考解 + 黑盒 verifier）。
> 题面对象：解题工程师（拿到 `task/workspace/` 与本文件）；`solution/`、`alternate/`、`negative/`、`verifier/` 由验收方持有。
> 场景与数据均为虚构（古城保护研究所 · 6 处建筑 / 14 个巡检点 / 12 条演示记录），不含真实生产数据、个人信息或凭证。

## 0. 一句话需求

把只面向 Windows、固定宽屏、无数据迁移/导入导出能力的 Electron 桌面端「檐下 v1」，改造成 **Windows / macOS / Linux 三平台可用的 v2 桌面端**：平台化菜单与生命周期、三档响应式布局、v1 存量只读迁移、跨设备导出/导入合并（墓碑 + 冲突裁决）、单实例与 `eaves://` 深链、安全基线，并保持 v1 既有功能与 10 项回归全部通过。

## 1. 现状：v1（`task/workspace/`，可直接启动）

### 1.1 运行与测试

```bash
npm install                      # 仓库根目录；Electron 45.8.2 + playwright-core 1.66.1 已锁定
npm run start                    # 启动 v1（Windows 受限桌面请加：-- --data-dir .tmp/ud）
npm run test:v1                  # v1 既有 10 项回归（Playwright 驱动隐藏窗口，约 12s）
```

- 启动脚本 `scripts/launch.mjs` 会清理 `ELECTRON_RUN_AS_NODE`（某些宿主会注入，导致 Electron 以 Node 模式运行），并在受限桌面上自动追加 `--no-sandbox --disable-gpu`；可用 `--data-dir <dir>` 指定 user-data-dir（即 `app.getPath('userData')`）、`--platform win32|darwin|linux` 注入平台画像。普通桌面加 `--sandbox` 可走默认沙箱。
- 数据目录 = `app.getPath('userData')`；v1 读写 `<userData>/eaves-store.json`。
- 测试钩子：`EAVES_TEST_HIDDEN=1` 时窗口以 `show:false` 创建（无人值守验收用；不得因此改变应用行为，也不得在隐藏模式下调用 `show()`）。

### 1.2 固定目录数据（v2 不得改动）

**6 处建筑**：`S-01 望江楼`（省级文保）、`S-02 文庙大成殿`（全国重点文保）、`S-03 盐运司旧址`（省级文保）、`S-04 钟楼`（全国重点文保）、`S-05 青石巷 12 号民居`（市级文保）、`S-06 石拱桥`（市级文保）。

**14 个巡检点**（`data/catalog.json`）：

| 巡检点 | 建筑 | 部位 | 巡检点 | 建筑 | 部位 |
| --- | --- | --- | --- | --- | --- |
| CP-01 | S-01 望江楼 | 屋面 | CP-08 | S-03 盐运司旧址 | 门窗 |
| CP-02 | S-01 望江楼 | 梁架 | CP-09 | S-03 盐运司旧址 | 排水 |
| CP-03 | S-01 望江楼 | 台基 | CP-10 | S-04 钟楼 | 梁架 |
| CP-04 | S-02 文庙大成殿 | 屋面 | CP-11 | S-04 钟楼 | 台基 |
| CP-05 | S-02 文庙大成殿 | 梁架 | CP-12 | S-05 青石巷 12 号民居 | 墙体 |
| CP-06 | S-02 文庙大成殿 | 墙体 | CP-13 | S-05 青石巷 12 号民居 | 屋面 |
| CP-07 | S-03 盐运司旧址 | 墙体 | CP-14 | S-06 石拱桥 | 桥面与石构 |

**演示数据 12 条**（`data/seed.json`，ID `R-2026-001`…`R-2026-012`）：首次启动（无任何数据文件）时写入；`R-2026-001/002/003/008/010/011/012` 已提交，`R-2026-004/007` 已归档，`R-2026-005/006/009` 草稿；隐患 4 条（003/006/008/012）。统计：全部 12 / 隐患 4 / 草稿 3 / 已提交 7。演示记录写入 v2 时固定 `revision=1`、`deleted=false`，`inspectedAt`/`updatedAt` 为 v1 本地时间换算后的 UTC 值（不随启动时间变化）；v1→v2 迁移结果与之一致。

### 1.3 v1 数据文件（schema 1，`<userData>/eaves-store.json`）

```json
{
  "schema": 1,
  "savedAt": "2026-11-24 11:42",
  "records": [
    { "id": "R-2026-001", "cpId": "CP-01", "inspector": "沈砚秋",
      "inspectedAt": "2026-11-03 09:30", "condition": "good", "severity": 0,
      "note": "屋面瓦件整体完整，西侧檐口有少量杂草。", "status": "submitted",
      "updatedAt": "2026-11-03 10:10" }
  ]
}
```

- 时间：`YYYY-MM-DD HH:mm`，**东八区本地时间，无时区后缀**（v1 缺陷之一）。
- 记录字段：`id`、`cpId`（巡检点）、`inspector`（巡检人）、`inspectedAt`（巡检时间）、`condition`（`good|watch|defect`）、`severity`（0–4）、`note`（备注）、`status`（`draft|submitted|archived`）、`updatedAt`。

### 1.4 v1 业务规则（v2 必须保留）

- **状况/严重度**：`good` / `watch` 的 `severity` 必须为 `0`；`defect` 的 `severity` 必须为 `1–4`。`inspector` 去首尾空白后 1–20 字；`note` 0–200 字（不裁剪）。
- **状态机**：`draft → submitted → archived`，不可回退。
  - 仅 `draft` 可编辑、可删除、可提交；
  - 仅 `submitted` 可归档；`archived` 只读（编辑/提交/归档/删除均不可用）；
  - 提交前校验：`defect` 记录的 `note.trim()` 必须 ≥ 8 字，否则提交失败并保持 `draft`。
- **排序**：按 `inspectedAt` 倒序，相同则按 `id` 升序。
- **筛选与搜索**：`site`（`all` 或 S-01…S-06）、`condition`、`status` 三筛选可叠加；搜索对 `id`、`inspector`、`note`、巡检点名、建筑名做大小写不敏感子串匹配。**统计（总/隐患/草稿/已提交）始终基于全部记录，不受筛选影响**；`result-count` 为当前筛选结果数。
- **表单校验**：失败时弹层不关闭，`form-error` 可见且文案说明原因，不落库。
- **提示**：`toast` 用于保存/提交/归档/删除/导出/校验失败等结果；`form-error` 用于表单校验；`import-error` 用于导入错误。
- 无外部依赖、无网络请求；所有数据在本地。

### 1.5 v1 页面与稳定测试钩子

v1 采用「顶栏 + 筛选栏 + 列表 + 详情」两栏布局（`minWidth:1120`），v2 必须继续提供下列 `data-testid` 与可读文案（可增不可改；`record-row-<id>` 必须是可点击按钮）：

| 区域 | data-testid | 说明 |
| --- | --- | --- |
| 根 | `app-shell` | 根容器；`<html>` 上挂 `data-platform` / `data-theme` / `data-layout` |
| 顶栏 | `titlebar`、`search-input`、`new-btn`、`import-btn`、`export-btn`、`theme-toggle`、`shortcuts-btn` | `import-btn` / `export-btn` / `theme-toggle` / `shortcuts-btn` 为 v2 新增 |
| 筛选 | `filter-bar`、`site-select`、`condition-select`、`status-select`、`result-count`、`stats`、`stat-total`、`stat-defect`、`stat-draft`、`stat-submitted` | `stat-*` 仅数字文本；`site-select` 值 `all` 或 `S-0x` |
| 列表 | `list-view`、`record-list`、`list-empty`、`record-row-<id>` | 行按钮标题含建筑、巡检点、巡检人、时间、备注摘要、状况、状态（可读文本）；行按钮带 `data-record-id="<id>"`（v1 既有，v2 保留） |
| 详情 | `detail-panel`、`back-btn`（v2）、`detail-id`、`detail-checkpoint`（`建筑名 · 部位`）、`detail-site`、`detail-inspector`、`detail-time`（东八区 `YYYY-MM-DD HH:mm`）、`detail-condition`（完好/关注/隐患）、`detail-severity`（数字）、`detail-note`（空备注显示 `—`）、`detail-status`（草稿/已提交/已归档）、`edit-btn`、`submit-btn`、`archive-btn`、`delete-btn` | 选中记录后 `detail-panel` 可见；未选中时不可见（`hidden`） |
| 记录弹层 | `record-dialog`（`role="dialog" aria-modal="true"`，`aria-labelledby` 指向标题）、`input-inspector`、`input-checkpoint`、`input-time`、`input-condition`、`input-severity`、`input-note`、`form-error`（`role="alert"`）、`dialog-save`、`dialog-cancel` | 弹层是普通元素 + `hidden` 切换；`input-time` 为文本 `YYYY-MM-DD HH:mm`（东八区） |
| 导入 | `import-panel`（dialog）、`import-pick`、`import-input`（`<input type="file" accept=".eaves,.json,application/json">`，可隐藏）、`import-filename`、`import-error`（`role="alert"`）、`import-report`、`import-received`、`import-added`、`import-updated`、`import-unchanged`、`import-deleted`、`import-conflicts`、`conflict-list`、`conflict-none`、`import-close` | 冲突项：`data-testid="conflict-item-<id>"` 且 `data-reason="tie|stale"` |
| 快捷键 | `shortcuts-dialog`（dialog）、`shortcut-new`、`shortcut-search`、`shortcut-import`、`shortcut-export`、`shortcut-help`、`shortcut-esc`、`shortcuts-close` | 键帽文本按平台 |
| 关于 | `about-dialog`（dialog）、`about-version`、`about-platform`、`about-close` | `about-platform`：`macOS` / `Windows` / `Linux` |
| 提示 | `toast`（`role="status" aria-live="polite"`） | 显示约 4 秒后隐藏 |

按钮可用性：`edit-btn` / `delete-btn` / `submit-btn` 仅 `draft` 可用；`archive-btn` 仅 `submitted` 可用；用 `disabled` 属性表达。标题/实体文案：`完好/关注/隐患`、`草稿/已提交/已归档`、`文庙大成殿 · 屋面` 形式。

### 1.6 v1 已知缺陷（即 v2 要解决的问题）

1. 菜单写死 Windows 习惯：`Ctrl+N` 字面量、无应用菜单、无 `role` 退出语义；`window-all-closed` 一律退出（macOS 不符合惯例）。
2. 窗口 `minWidth:1120`、单栏固定宽屏；无窄窗布局、无触控尺寸、无返回路径。
3. 无 v1 迁移（v2 数据模型改变后必须处理存量 `eaves-store.json`）。
4. 无导出/导入/合并；跨设备只能手工拷贝整个文件。
5. 无 `requestSingleInstanceLock`、无 `eaves://` 深链、无 `open-url`。
6. 无主题；`sandbox:false`、无 CSP、未拦截外部导航与 `window.open`。
7. `v1` 使用 `Ctrl+` 字面量快捷文案与 Windows 本地时间字符串；无窗口位置恢复。

## 2. v2 要求

### 2.0 测试钩子与运行边界

- **平台画像**：`EAVES_PLATFORM=win32|darwin|linux` 覆盖平台判断；**未设置或非法时回退 `process.platform`**（非法值不报错）。所有平台相关行为（菜单、关闭语义、标题栏、快捷键文案、深链投递）必须由该画像驱动，而不是直接读 `process.platform`；验收会在 Windows 上用 `darwin` / `linux` 画像验证 macOS/Linux 行为。
- **隐藏窗口**：`EAVES_TEST_HIDDEN=1` 时 `show:false`；不得调用 `show()`/`focus()` 让窗口可见（`second-instance` 的恢复聚焦在隐藏模式下跳过）。
- **数据目录**：一律使用 `app.getPath('userData')`（验收通过 `--user-data-dir=<临时目录>` 隔离）。
- 不得读取 `EAVES_*` 之外的非约定环境变量改变业务语义；不得联网；不得依赖全局安装的包。
- 保留 `scripts/launch.mjs` 的启动方式（`node scripts/launch.mjs <appDir> [--data-dir] [--platform] [--sandbox]`）。

### 2.1 平台适配（三平台）

**菜单**（`Menu.setApplicationMenu`；自定义项必须带下表 `id`；快捷键字符串用 `CmdOrCtrl+…`；标准项用 `role`）：

| 顶层菜单 | 平台 | 项（id / role / 加速键） |
| --- | --- | --- |
| 应用菜单（label = `檐下`） | 仅 darwin | `role: about`（关于檐下）、`role: services`、`role: hide`、`role: hideOthers`、`role: unhide`、`role: quit` |
| 文件 | 全部 | `file-new` 新建巡检 `CmdOrCtrl+N`；`file-import` 导入档案… `CmdOrCtrl+I`；`file-export` 导出档案 `CmdOrCtrl+E`；分隔线；darwin：`file-close` `role: close` 关闭窗口 `CmdOrCtrl+W`；win32/linux：`file-quit` `role: quit` 退出 `CmdOrCtrl+Q` |
| 编辑 | 全部 | roles：`undo`、`redo`、`cut`、`copy`、`paste`、`selectAll`（中文标签 撤销/重做/剪切/复制/粘贴/全选） |
| 查看 | 全部 | `view-search` 搜索 `CmdOrCtrl+F`；`外观` 子菜单（radio）：`view-theme-system` 跟随系统、`view-theme-light` 浅色、`view-theme-dark` 深色；`togglefullscreen` |
| 窗口 | 全部 | `role: minimize`；darwin 追加 `role: zoom`、`role: front`；分隔线；`role: close` |
| 帮助 | 全部 | `help-shortcuts` 快捷键与操作 `CmdOrCtrl+/`；win32/linux 追加分隔线与 `help-about` 关于檐下；darwin 不放 about |

- 顶层顺序：darwin `[檐下, 文件, 编辑, 查看, 窗口, 帮助]`；win32/linux `[文件, 编辑, 查看, 窗口, 帮助]`。
- 菜单动作：新建→打开新建弹层；导入→打开导入面板；导出→执行导出并 toast；搜索→聚焦 `search-input`；快捷键→打开快捷键弹层；关于→打开关于弹层（win/linux）；外观三项→切换主题并同步 radio 选中态。
- 标准项 `role` 的运行时值为小写（如 `selectall`），验收按小写比较。

**关闭 / 退出 / 激活**：
- darwin：关闭最后一个窗口**不退出**；`app.on('activate')` 且无窗口时重建窗口（隐藏模式下仍 `show:false`）。
- win32/linux：关闭最后一个窗口即 `app.quit()`。
- 单实例：`app.requestSingleInstanceLock()`；未拿到锁的第二实例立即退出（退出码 0，`argv` 交给第一实例）。

**标题栏**：
- darwin：`titleBarStyle: 'hiddenInset'`，`[data-testid="titlebar"]` 左侧安全区 ≥ 70px（为红绿灯让位，`padding-left: 78px` 量级）。
- win32/linux：默认窗口框架，`titlebar` 左侧内边距 ≤ 28px。
- `<html data-platform="…">` 与画像一致。

**快捷键说明**：`shortcut-*` 文本：darwin `⌘N`、`⌘F`、`⌘I`、`⌘E`、`⌘/`；win32/linux `Ctrl+N`、`Ctrl+F`、`Ctrl+I`、`Ctrl+E`、`Ctrl+/`；`shortcut-esc` 恒为 `Esc`。

**外观（主题）**：
- 偏好 `system | light | dark`，默认 `system`；`nativeTheme.themeSource` 与偏好一致；`<html data-theme>` 为**解析后的** `light|dark`（`system` 时跟随 `nativeTheme.shouldUseDarkColors`）。
- 菜单三项为 radio，选中态与偏好一致；切换后 `data-theme`、`nativeTheme.themeSource`、radio 选中态同步；偏好跨重启保留。
- `theme-toggle` 按钮循环 `system → light → dark → system`。

**窗口位置恢复**：
- `minWidth: 360`、`minHeight: 560`；首次默认 `min(1280, 工作区宽) × min(820, 工作区高)`。
- 尺寸/位置变化后持久化；重启恢复（误差 ≤ 10px）。
- 保存的位置若与任何显示器工作区**无交集**（如离屏 `30000,30000`），重启时不得落在屏外：回到默认尺寸或夹回某个工作区，且窗口完整可见；尺寸不得超过工作区。

**深链**：`eaves://record/<id>`。
- 冷启动：命令行带该 URL（win32/linux 与 darwin 通用）→ 启动后定位并显示该记录详情。
- 运行中（win32/linux）：第二实例命令行带 URL → 第一实例接收 `second-instance` 的 `argv` 并定位记录。
- 运行中（darwin）：`open-url` 事件（需 `event.preventDefault()`）→ 定位记录；深链处理在 darwin 画像下必须注册。
- 未知/不存在的 `id`：不切换当前详情，toast 提示 `未找到记录 <id>`；已在详情页时保持原详情可见。
- 深链定位为「选中记录」：列表高亮、`detail-panel` 可见、`detail-id` 等于目标 id。

### 2.2 v2 数据模型与规则

- **v2 记录**（11 字段，导出/导入严格使用该字段集）：
  `id`、`checkpointId`（CP-01…CP-14）、`inspector`、`inspectedAt`（UTC ISO `YYYY-MM-DDTHH:mm:ss.sssZ`）、`condition`、`severity`、`note`、`status`、`updatedAt`（UTC ISO 毫秒）、`revision`（≥1 整数）、`deleted`（布尔）。
- **时间**：存储/传输统一 UTC ISO 毫秒；界面一律按**东八区（UTC+8，无夏令时）**显示 `YYYY-MM-DD HH:mm`；表单输入 `YYYY-MM-DD HH:mm` 按东八区解释。往返无损（如 `2026-11-03 09:30` ↔ `2026-11-03T01:30:00.000Z`）。
- **新记录 ID**：`R-<deviceId>-<4 位序号>`，`deviceId` 为 4 位 `[A-Z0-9]`、首次启动生成并持久化；序号从 `0001` 起按本地已有同前缀 ID 递增并跳过占用。导入记录保留原 ID。示例：`deviceId=K7Q2` 的第一条新记录为 `R-K7Q2-0001`。
- 新建：`status='draft'`、`revision=1`、`deleted=false`、`updatedAt=now`。
- 编辑：仅 `draft`；`revision+1`、`updatedAt=now`。
- 提交/归档：仅合法前置状态；成功后 `revision+1`、`updatedAt=now`；提交失败（隐患短备注）不改任何字段，toast 提示含「至少 8 个字」。
- **删除 = 墓碑**：仅 `draft` 可删；置 `deleted=true`、`revision+1`、`updatedAt=now`；记录从列表/统计/详情中消失，但保留在存储与导出包中供合并传播。
- 校验失败不落库；错误文案见 §2.8。

### 2.3 v1 存量迁移

- **触发条件**：`<userData>/eaves-store.json`（schema 1）存在，且 v2 自身数据尚不存在（首次以 v2 启动）。v2 内部存储格式自定（不得写回 `eaves-store.json`）。
- **映射**：`cpId → checkpointId`；`inspectedAt`/`updatedAt` 由东八区本地时间转 UTC ISO（`updatedAt` 缺失时用 `savedAt`）；补 `revision=1`、`deleted=false`；其余字段原样保留。
- **不混入演示数据**：存在 v1 存量时只迁移存量记录（哪怕是空数组 → 启动为空库，`result-count` 为 0、显示空状态）；仅当 v1 与 v2 都不存在时才写入 12 条演示数据。
- **只读**：迁移前后 `eaves-store.json` 字节不变（不得重写/删除/格式化）。
- **一次性**：v2 数据存在后，v1 文件的任何变化（追加/修改）不再导入。
- 重启幂等：不重复导入、不产生重复记录、不覆盖 v2 新建/编辑的数据。

### 2.4 导出 / 导入 / 合并

**导出**（`export-btn` 或菜单 `file-export`）：写 `<userData>/exports/eaves-export.eaves`（目录不存在则创建；写临时文件后原子改名），UTF-8 JSON：

```json
{ "schema": 2, "app": "eaves", "exportedAt": "<UTC ISO>", "deviceId": "K7Q2",
  "records": [ { "id": "R-2026-001", "checkpointId": "CP-01", "inspector": "沈砚秋",
    "inspectedAt": "2026-11-03T01:30:00.000Z", "condition": "good", "severity": 0,
    "note": "…", "status": "submitted", "updatedAt": "2026-11-03T02:10:00.000Z",
    "revision": 1, "deleted": false } ] }
```

- `records` 为**全部存储记录（含墓碑）**，按 `id` 升序；每条严格 11 字段。
- 成功后 toast 含 `已导出 N 条记录`（N = 非删除记录数）。

**导入面板**（`import-btn` / 菜单 `file-import`）：打开 `import-panel`，`import-pick` 触发隐藏 `import-input`；选择文件后读取文本并交给主进程校验/合并（不在渲染层直接改数据）。同一文件可重复选择。

**包校验**（全部通过才合并；错误码显示在 `import-error`，文案含错误码）：

| 错误码 | 触发 |
| --- | --- |
| `E_BUNDLE_PARSE` | 空文本 / 非 JSON |
| `E_BUNDLE_SCHEMA` | 顶层非对象 / `schema !== 2` / `records` 非数组 |
| `E_BUNDLE_RECORD` | 第 N 条记录字段非法：`id` 非法（`^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$`）；`checkpointId` 不在目录；`inspector` 去空白后 1–20 字；`inspectedAt`/`updatedAt` 非 UTC ISO 毫秒；`condition` 非法；`severity` 非 0–4 整数或与 `condition` 不匹配；`note` 非字符串或 >200 字；`status` 非法；`revision` 非 ≥1 整数；`deleted` 非布尔 |
| `E_BUNDLE_DUP` | 同包内 `id` 重复 |

- 校验顺序：解析 → 结构 → 逐条记录 → 重复 ID。错误文案含 `第 N 条记录`（N 从 1 起）或重复的 id。
- **全有或全无**：任一错误 → 整包拒绝，存储零变化；成功 → 显示 `import-report`（错误时隐藏 report）。

**合并规则**（对包内每条记录 `b`，与本地 `l` 比较；本地含墓碑）：

1. 本地无该 `id`：写入 `b`；`b.deleted=true` 计 `deleted`，否则计 `added`（未知 id 的墓碑也要保留，防止旧副本复活）。
2. 本地有：`b` 更新于本地 ⇔ `b.updatedAt > l.updatedAt` 或（`updatedAt` 相等且 `b.revision > l.revision`）。更新时写入 `b`；`b.deleted=true` 计 `deleted`，否则计 `updated`。
3. `b` 不新于本地：若数据字段完全一致（`checkpointId/inspector/inspectedAt/condition/severity/note/status/deleted`）→ 计 `unchanged`；否则**保留本地**并计冲突 `{id, reason}`：`updatedAt` 与 `revision` 都相等 → `tie`，否则 → `stale`。
4. 冲突按 `id` 升序；`import-conflicts` 为冲突条数；`conflict-list` 为 `conflict-item-<id>`（带 `data-reason`），无冲突时显示 `conflict-none`。
5. 报告字段：`received`（包内条数）、`added`、`updated`、`unchanged`、`deleted`、`conflicts`。
6. 幂等：同一包再次导入 → `added/updated/deleted` 为 0，`unchanged` 与冲突按规则重复，记录集合逐字节不变。
7. 墓碑：更新的墓碑删除本地活记录；旧活副本不能复活墓碑（记 `stale` 冲突、保留墓碑）；**更新的活记录可以覆盖墓碑**（按 `updated` 计数并重新可见）。

**合并后刷新**：列表、统计、`result-count`、当前详情（若选中记录被删则关闭详情）立即更新；导出包包含新合并结果与墓碑。

### 2.5 界面：三档响应式、无障碍、交互与性能

- **断点**（按窗口内容宽度 `window.innerWidth`）：`wide ≥ 1180`；`medium 821–1179`；`compact ≤ 820`。`<html data-layout>` 随窗口尺寸实时更新（`wide|medium|compact`）。
- **宽屏**：列表与详情左右并排（详情在列表右侧，宽度约 400–430px）；选中记录后两者同时可见；不显示 `back-btn`。
- **中档**：详情为右侧固定抽屉（`position: fixed`，贴右边缘，宽 ≤ 470px），覆盖在列表之上；列表仍可见；显示 `back-btn`；点击 `back-btn` 关闭详情（`detail-panel` 隐藏）。
- **紧凑**：单栏；未选中时仅列表；选中后 `list-view` 隐藏、详情全宽全高（`position: fixed; inset: 0` 量级）并显示 `back-btn`；点击返回后恢复列表。
- **窄窗 360 级**（窗口宽约 376、内容宽约 360）：无横向溢出（`documentElement.scrollWidth ≤ innerWidth + 1`）；顶栏主要控件（`new-btn`、`import-btn`、`export-btn`、`theme-toggle`、`shortcuts-btn`）、`back-btn`、记录行高度均 ≥ 44px，且控件不超出视口。
- **对话框与焦点**：`record-dialog` 打开后焦点落在 `input-inspector`；Tab / Shift+Tab 在弹层内循环（不逃出）；Esc 关闭弹层并**回到触发元素**（点击打开 → 回到该按钮；菜单打开 → 回到对应工具栏按钮：新建/导入/快捷键；`import-panel` 回到 `import-btn`）。`import-error`/`form-error` 为 `role="alert"`；`toast` 为 `role="status" aria-live="polite"`。
- **无障碍**：`search-input`、`theme-toggle`、`shortcuts-btn`、`detail-panel`、`stats` 有可读名称（`aria-label`、`aria-labelledby` 指向文本或 `label` 关联均可）；记录行文本含建筑名等可读信息；`record-dialog`/`import-panel` 具 `role="dialog"`、`aria-modal="true"`、`aria-labelledby` 指向非空标题；6 个表单项均有 `<label for>` 关联。
- **减少动效**：`prefers-reduced-motion: reduce` 下过渡/动画时长 ≤ 0.05s。
- **交互性能**（隐藏窗口、参考机）：点选记录 → 详情显示 ≤ 800ms；切换站点筛选 → 列表更新 ≤ 600ms。
- **修正动画/兼容**：不得使用外链字体/图片/脚本；离线可用。

### 2.6 安全基线

- `webPreferences`：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webSecurity` 不关闭、`allowRunningInsecureContent` 不开启、`webviewTag` 不开启。
- 渲染进程：`window.require` / `window.process` / `window.module` / `window.Buffer` 均为 `undefined`；不暴露 `ipcRenderer` / `electron` / `webFrame`；仅通过 contextBridge 暴露窄 API（**不得提供通用 `invoke(channel, …)` / `send` / `sendSync` IPC 透传**；预加载桥的命名与业务方法名不限）。
- CSP：页面 `<meta http-equiv="Content-Security-Policy">` 含 `default-src 'self'` 与 `script-src 'self'`，不含 `unsafe-eval` / `unsafe-inline`；无内联 `<script>`。
- 外部导航与弹窗：`location.href='https://…'` 不离开应用页面（`file://`）；`window.open` 不产生新窗口；不得使用 iframe/webview/object/embed；页面引用的 `script/link/img` 均为本地相对路径。
- 应用不得加载任何远端资源。

### 2.7 错误文案（最小约束）

- 表单：缺/超长巡检人 → 含 `巡检人`；隐患严重度不在 1–4 → 含 `严重度`；非隐患严重度非 0 → 含 `严重度`；时间格式错 → 含 `YYYY-MM-DD HH:mm`。
- 提交失败（隐患短备注）：toast 含 `至少 8 个字`；状态保持草稿。
- 删除成功：toast 含 `已删除`；导出成功：toast 含 `已导出` 与条数。
- 导入错误：`import-error` 文案含 `E_BUNDLE_*` 错误码。
- 未知深链：toast 含 `未找到` 与记录 id。

### 2.8 验收方式

- 验收方用黑盒 verifier 驱动**隐藏窗口**（`EAVES_TEST_HIDDEN=1`、`--user-data-dir=<临时目录>`、`EAVES_PLATFORM=…`）操作界面、菜单、导出包与进程生命周期；共 7 组 62 项（G1 回归 10 / G2 平台 13 / G3 迁移 8 / G4 同步 11 / G5 交互 10 / G6 安全 6 / G7 单实例与深链 4）；**62/62 才 `RESOLVED: true`**。
- 隐藏夹具（v1 存量 18 条 `R-7-001…018`、导入包 `R-Z9Q8-*` 与冲突/墓碑场景）与演示数据完全独立；硬编码演示数据、伪造报告或跳过校验不会通过。
- 不同正确实现均可通过：参考解 `solution/` 与独立替代实现 `alternate/` 使用不同持久化（原子快照 vs 追加日志回放）、不同 preload/API 命名、不同 DOM 构建与样式，均须 62/62。
- 负例（`negative/partial`、`negative/hack`、`negative/empty`）与 v1 初始 workspace 必须不通过；验收另核对 v1 10 项回归在 v2 下全绿。
- 允许对 UI 做任何不破坏 §1.5 钩子与 §2 契约的改动；不得修改 `verifier/`、`task/workspace/tests/` 的既有断言或 `data/catalog.json` 目录/演示记录 ID。

## 3. 交付清单（解题者）

1. 在 `task/workspace/`（或复制为你的提交目录）中完成 v2；保持 `package.json` 的 `main` 与启动方式。
2. 保持 `npm run test:v1` 10 项全绿（可在你的实现上运行；不得删改既有断言）。
3. 自测：`npm run test:v1`；提交前建议 `npm run start -- --data-dir .tmp/ud --platform darwin` 人工走查菜单/关闭/深链。
4. 评测方将用 `node verifier/run_verifier.mjs --target <你的应用目录>` 判定（verifier 与隐藏夹具不随题面发放；本仓库中的 `verifier/` 仅供验收方复核）。
5. 提交物不含真实数据/凭证；所有新增素材须原创或兼容 MIT。

## 4. 环境与边界（不含）

- 不含：真实账号/登录/云同步/服务器；自动更新与代码签名/公证；系统托盘常驻与开机自启；系统级协议注册（Windows 注册表/macOS Info.plist 安装包）；真实 mac/Linux 宿主内核差异（在 Windows 上以 `EAVES_PLATFORM` 画像验证行为，**真机走查**另计）；打印/PDF、图片上传、OCR；多窗口协同/多用户；国际化；PWA/移动端。
- verifier 运行环境：Windows 11 + Node ≥ 24 + 仓库根 `npm install` 后的 `electron@45.8.2` / `playwright-core@1.66.1`；无 Docker/CI/云账号要求。受限桌面（本机）以 `--no-sandbox --disable-gpu` 启动，且 user-data-dir 放在仓库 `.tmp/` 下；普通桌面无需这些开关（`--sandbox` 可强制走默认沙箱）。
- 参考解与替代实现均在 `npm install` 后可独立启动；`ELECTRON_RUN_AS_NODE` 由 `scripts/launch.mjs` 与 verifier 自动清理。
