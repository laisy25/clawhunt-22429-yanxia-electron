# verifier —— 檐下 v2 黑盒验收器（7 组 62 项）

`verifier/` 只通过**外部可观察行为**判定候选实现：界面（`data-testid` 契约）、应用菜单（`Menu.getApplicationMenu()`）、导出包（`<userData>/exports/eaves-export.eaves`）、进程生命周期（退出/单实例/深链）、`webPreferences` 与渲染进程隔离。**不读取候选源码、不调用候选内部模块、不依赖候选自测**。隐藏夹具与演示数据（`R-2026-001…012`）完全独立。

## 运行

```bash
# 仓库根目录；先 npm install（Electron 45.8.2 + playwright-core 1.66.1）
node verifier/run_verifier.mjs --target solution                 # 参考解 → 62/62 RESOLVED: true
node verifier/run_verifier.mjs --target alternate --json evidence/alternate.json
node verifier/run_verifier.mjs --target task/workspace           # 未改造 v1 → 不通过
node verifier/run_verifier.mjs --group G4 --target solution      # 只跑某组（调试）
node scripts/run_matrix.mjs                                      # 全矩阵 → evidence/matrix.md
```

- 退出码：`0` = 全量 62/62 通过（或 `--group` 子集全过，仅调试）；`1` = 有失败；`2` = 用法/目标错误。
- `--group Gx` 只跑子集（调试用）：汇总打印 `GROUP: x/y` 且 `RESOLVED: false（子集运行不代表整题通过）`；**只有全量 62/62 才会 `RESOLVED: true` 且 exit 0**。
- 输出：逐项 `PASS/FAIL <id> <name> (<ms>)`；末尾 `SCORE: n/62` 与 `RESOLVED: true|false`；`--json` 落盘结构化报告（含 `partial`/`resolved`/逐项 `error`）。`FAIL` 打印断言信息（`--verbose` 附调用栈尾部）。
- 运行环境：Windows 11（已验证）/ 其他桌面平台（默认平台跟随宿主 `EAVES_PLATFORM` 回退逻辑，宽屏档需可用显示宽度 ≥ 1180 逻辑像素）。隐藏窗口启动：`EAVES_TEST_HIDDEN=1`、`--no-sandbox --disable-gpu`、`--user-data-dir=<仓库 .tmp/verifier-*>`（本机 AppData 下的 Chromium 配置会触发 Electron 崩溃；普通桌面无此限制）。
- 每次运行结束清理 `.tmp/verifier-*`；`--keep` 保留现场。并行运行时用 `VERIFIER_TAG=<tag> node verifier/run_verifier.mjs …` 隔离临时目录与清理范围（`.tmp/verifier-<tag>-*`）。
- 单检查上限 45s；等待类断言 5–12s；全量参考解约 35–40s（本机实测 36.4s；替代实现 35.7s）。

## 判定语义

- **`RESOLVED: true` 当且仅当全量 62/62 全部 PASS**（不做加权/部分分；部分分仅用于诊断与负例矩阵）。
- 每项检查独立抛错；同组内检查按序执行（G1/G3/G4/G5/G7 依赖同一次启动的连续状态，模拟真实使用轨迹；G2 的窗口/主题/平台场景各自独立启动）。
- 候选实现的内部持久化格式、preload API 命名、IPC 通道名、DOM 结构、CSS 类名、渲染方式均**不受约束**；只约束 `TASK.md` 明示的钩子与行为。`solution/` 与 `alternate/` 用两套完全不同的实现（原子快照 + innerHTML 渲染 vs 追加日志回放 + DOM API 渲染）验证「不同正确实现均通过」。
- 隐藏窗口下 Playwright 的鼠标/稳定性等待受 rAF 节流影响：可点控件用「显式可见等待 + force 点击 + 50ms 轮询」，行选中用 DOM `click()` 触发真实行处理器（避免 toast 等固定层盖住鼠标坐标）；行是否为按钮/可读名称由 G5-10 与结构断言覆盖。
- 时间/状态断言不依赖墙钟：`revision`/`updatedAt` 只验「严格推进/等于期望值」；导入包与夹具的时间全部写死为 UTC ISO。

## 分组与检查（62）

### G1 · v1 既有功能回归（10）

| ID | 检查 | 断言要点 |
| --- | --- | --- |
| G1-01 | 初始加载 | 12 条演示记录、`inspectedAt` 倒序（012→001）、`result-count=12`、统计 12/4/3/7、未选中时详情不可见 |
| G1-02 | 站点筛选 | S-01 → 3 条（001/002/012），统计不变；恢复 all → 12 |
| G1-03 | 状况+状态筛选 | `defect` → 4 条（003/006/008/012）；叠加 `draft` → 仅 006 |
| G1-04 | 搜索 | 「顾青梧」→ 2 条（003/004）；「椽头」→ 1 条（003） |
| G1-05 | 新建草稿 | 通过弹层新建；编号匹配 `^R-[A-Za-z0-9]+-\d+$`；详情回显巡检点/时间/备注/草稿；统计 13/4/4/7；可行编辑/提交 |
| G1-06 | 表单校验 | 缺巡检人 → `form-error` 含「巡检人」且弹层不关；隐患严重度 0 → 含「严重度」；取消后不落库 |
| G1-07 | 编辑与只读 | 编辑 R-2026-005 备注生效，导出断言 `revision=2`、`updatedAt` 推进；R-2026-003（已提交）edit/delete/submit 禁用、archive 可用 |
| G1-08 | 提交规则 | 新建隐患短备注提交 → toast 含「至少 8 个字」且保持草稿；补足后提交成功（revision 1→2→3）；R-2026-006 提交（revision 1→2）；统计 14/5/3/9 |
| G1-09 | 归档与删除 | R-2026-008 归档 → 全部按钮禁用、`revision=2`、`updatedAt` 推进；归档记录不可删；删除草稿 R-2026-009 → 消失、详情关闭、统计 13/5/2/8；**导出断言墓碑保留**（`deleted=true`、`revision=2`、`updatedAt` 推进） |
| G1-10 | 重启持久化 | 关闭后重开：列表/顺序/统计一致；编辑、新建、提交、归档、删除全部保留；导出 14 条（13 可见 + 1 墓碑），R-2026-005/008 的 revision 与内容保留 |

### G2 · 平台适配（13）

| ID | 检查 | 断言要点 |
| --- | --- | --- |
| G2-01 | macOS 菜单结构 | 顶层 `[檐下, 文件, 编辑, 查看, 窗口, 帮助]`；应用菜单 roles（about/services/hide/hideOthers/unhide/quit）；`file-close`=role close；无 `file-quit`；编辑 6 roles；窗口含 zoom；帮助无 about；加速键 `CmdOrCtrl+N/I/E/F//`；主题三项 radio |
| G2-02 | macOS 快捷键说明 | `shortcut-*` = `⌘N/⌘F/⌘I/⌘E/⌘/`、`Esc`；Esc 关闭后焦点回 `shortcuts-btn`（菜单触发回退） |
| G2-03 | macOS open-url 深链 | `app.emit('open-url', …, 'eaves://record/R-2026-003')` → `preventDefault` 被调用；详情定位 003（文庙大成殿 · 屋面） |
| G2-04 | macOS 标题栏 | `data-platform=darwin`；`titlebar` 计算 `padding-left ≥ 70px` |
| G2-05 | 外观菜单 + toggle | 深色/浅色/跟随系统 → `nativeTheme.themeSource`、`data-theme`、radio 同步；`system` 解析符合 `shouldUseDarkColors`；**`theme-toggle` 循环** light→dark→system→light（每步校验 themeSource、radio、`data-theme`；主进程确认 + 150ms 落定，避免渲染层事件竞态） |
| G2-06 | macOS 关闭/激活 | 关闭窗口后进程存活且窗口数 0；`activate` 重建窗口、数据仍在（12 行）；隐藏模式下重建窗口 `isVisible()===false` |
| G2-07 | Linux 菜单/动作/快捷键 | 无应用菜单；`file-quit`=role quit；无 `file-close`；`help-about` 存在；`data-platform=linux`；标题栏内边距 ≤28px；**菜单动作落 UI**（`file-new`→弹层、`file-import`→面板、`view-search`→聚焦搜索、`help-about`→关于、`file-export`→toast+导出 12 条）；`shortcut-*` 为 `Ctrl+N/F/I/E//`、`Esc` |
| G2-08 | Linux 关闭退出 | 关闭最后一个窗口 → 进程 9s 内退出 |
| G2-09 | 默认平台回退 | 不设 `EAVES_PLATFORM` → `data-platform` = 宿主平台；菜单/标题栏匹配宿主 |
| G2-10 | 非 macOS 关闭退出 | 宿主非 macOS 时关闭最后窗口即退出（宿主为 macOS 时跳过，由 G2-06 覆盖） |
| G2-11 | 窗口尺寸恢复 | 设 980×660 级别 → 退出 → 重启：宽高误差 ≤10px，宽度未回默认值 |
| G2-12 | 离屏窗口夹回 | 设 `{x:30000,y:30000,900×600}` → 退出 → 重启：完整落在某显示器工作区内（容差 16px），尺寸合法 |
| G2-13 | 主题跨重启 | 菜单切深色 → 退出 → 重启：`data-theme=dark`、`themeSource=dark`、radio `view-theme-dark` 选中 |

### G3 · v1 存量迁移（8）

隐藏夹具：`fixtures/legacy-v1-store.json`（18 条 `R-7-001…018`，5 隐患 / 5 草稿 / 9 已提交 / 4 归档；含跨日、边界时刻）。测试把夹具原样拷入新 userData 的 `eaves-store.json` 后启动。

| ID | 检查 | 断言要点 |
| --- | --- | --- |
| G3-01 | 迁移可见性 | 18 条全部可见、集合为 `R-7-001…018`、倒序（018 首/001 尾）、无演示记录 `R-2026-*` |
| G3-02 | 字段与时间回显 | R-7-003：`文庙大成殿 · 屋面`、祁连、`2026-10-05 14:00`、隐患、3、已提交、备注；R-7-001：`2026-10-02 08:05`、完好 |
| G3-03 | 迁移统计 | 18 / 隐患 5 / 草稿 5 / 已提交 9；归档 004 可见 |
| G3-04 | v1 文件只读 | 启动/迁移/新建后 `eaves-store.json` 字节与夹具一致 |
| G3-05 | UTC 归一化与导出 | 导出 18 条；R-7-003 `checkpointId=CP-04`、`inspectedAt=2026-10-05T06:00:00.000Z`、`updatedAt=2026-10-05T06:45:00.000Z`、`revision=1`、`deleted=false`；**R-7-012 缺 `updatedAt` → 回退 `savedAt`**（`2026-10-28T01:00:00.000Z`）；全部时间符合 UTC ISO 毫秒 |
| G3-06 | 新建 + 重启幂等 | 迁移后新建（统计 19/5/6/9）→ 退出 → 重开：仍 19 条、集合 = 18 迁移 + 新记录、无演示；v1 文件仍未改 |
| G3-07 | v2 存在后忽略 v1 | 退出后向 v1 追加 `R-7-999` → 重开：仍 19 条、无 999、无演示 |
| G3-08 | 空 v1 库 | 空 `records: []` 的 v1 → 启动为 0 条、空状态可见、统计全 0（不写演示数据） |

### G4 · 导出 / 导入 / 合并（11）

隐藏导入包（`lib/fixtures.mjs` 确定性构造）：`b1`（8 条：2 新增、1 更新、1 未变、2 删除、tie+stale 冲突各 1、未知墓碑 1）、`tomb-002`、`stale-002`、`revive-002`、坏包 9 种、空包。

| ID | 检查 | 断言要点 |
| --- | --- | --- |
| G4-01 | 导出契约 | `schema=2`、`app=eaves`、`exportedAt` UTC ISO、`deviceId` `^[A-Z0-9]{4}$`、12 条、按 id 升序、每条严格 11 字段、`R-2026-001` 时间/字段；toast 含「已导出」「12」 |
| G4-02 | 设备号编号 | 新记录 id 严格 `R-<deviceId>-0001`；导出 13 条含该记录；`inspectedAt` UTC；`deviceId` 稳定 |
| G4-03 | 首次合并报告 | 8 条包 → `received=8, added=2, updated=1, unchanged=1, deleted=2, conflicts=2`；冲突明细 `R-2026-005:tie`、`R-2026-006:stale`；统计 14/4/4/8、14 行 |
| G4-04 | 合并落 UI/导出 | 新增可见；R-2026-009 隐藏；R-2026-001 更新生效；005/006 保留本地；导入记录详情（巡检点/时间/状态）；导出 16 条（14 可见 + 2 墓碑）；墓碑/更新字段正确 |
| G4-05 | 幂等 | 再导 `b1`：`added/updated/deleted=0`、`unchanged=6`、冲突仍 2；记录快照逐字节不变 |
| G4-06 | 墓碑优先 | 导 `tomb-002` → `deleted=1`、002 行消失、统计 13/4/4/7、导出墓碑 revision 2；再导旧活副本 `stale-002` → 仅 1 条 stale 冲突、不复活、墓碑不变、13 行 |
| G4-07 | 合法复活 | 导 `revive-002`（updatedAt 更晚、revision 3）→ `updated=1`、002 回归（已提交/新备注）、导出 revision 3/deleted false、统计 14/4/4/8 |
| G4-08 | 坏包：解析/结构 | 非 JSON → `E_BUNDLE_PARSE`；schema=3、records 非数组 → `E_BUNDLE_SCHEMA`；均不显示 report、数据不变、仍 14 行 |
| G4-09 | 坏包：记录/重复 | 11 种坏记录 → `E_BUNDLE_RECORD`：condition 非法、时间非 UTC ISO、隐患 severity 0、revision 0、id 非法、inspector 空白、note 超 200 字、checkpointId 不存在、deleted 非布尔、updatedAt 非 UTC ISO；重复 id → `E_BUNDLE_DUP`；数据不变 |
| G4-10 | 全有或全无 | 同包含 1 合法 + 1 非法 → 报 `E_BUNDLE_RECORD`，合法记录不落库、数据不变 |
| G4-11 | 空包 | `records: []` → 合法成功，报告计数全 0，`conflict-none` 可见，数据不变 |

### G5 · 响应式 / 无障碍 / 交互性能（10）

| ID | 检查 | 断言要点 |
| --- | --- | --- |
| G5-01 | 最小尺寸 + 宽屏 | `getMinimumSize()` ≤ 360×560；≥1180 宽时 `data-layout=wide`；选记录后详情与列表同时可见、无 `back-btn`；详情位于列表右侧 |
| G5-02 | 中档抽屉 | 821–1179：`detail-panel` 为 `position:fixed` 右侧抽屉（宽 ≤470、贴右）、列表仍可见、`back-btn` 可见；`back-btn` 关闭后详情隐藏、列表可见 |
| G5-03 | 紧凑单栏 | ≤820：选记录后 `list-view` 不可见、详情占满宽高、`back-btn` 可见；返回后列表与行恢复 |
| G5-04 | 360 窄窗 | 内容宽 320–380：无横向溢出；`new/import/export/theme/shortcuts` 按钮与 `back-btn` 高度 ≥44px 且不出界；记录行高 ≥44px |
| G5-05 | 焦点陷阱 | 新建 → 焦点在 `input-inspector`；Tab×11 与 Shift+Tab×2 焦点不逃出弹层；Esc 关闭 → 焦点回 `new-btn`；无残留 form-error |
| G5-06 | 校验无障碍 | 隐患 severity 0 → `form-error` `role=alert`、含「严重度」、弹层不关、焦点仍在弹层；取消后统计不变 |
| G5-07 | 导入错误 + toast | 坏包 → `import-error` `role=alert` 含 `E_BUNDLE_PARSE`；Esc 关闭面板 → 焦点回 `import-btn`；导出 toast `role=status`/`aria-live=polite` 含「已导出」「12」；导出文件 12 条 |
| G5-08 | 减少动效 | `emulateMedia({reducedMotion:'reduce'})` 下记录行与 toast 的 `transition-duration ≤ 0.05s` |
| G5-09 | 交互性能 | 点选记录 → 详情显示 ≤800ms；切站点筛选 → 结果更新 ≤600ms；筛选掉选中记录后详情关闭 |
| G5-10 | 可读名称 | 搜索/主题/快捷键按钮有可读名称；行文本含建筑名；对话框 dialog/aria-modal/labelledby 标题非空；6 个表单项均有 label；详情/统计有可读名称（`aria-label`、`aria-labelledby` 指向文本或 `label` 关联均可） |

### G6 · 安全基线（6）

| ID | 检查 | 断言要点 |
| --- | --- | --- |
| G6-01 | 渲染进程隔离 | `window.require/process/module/Buffer/ipcRenderer/electron/webFrame` 均 undefined；预加载桥**命名与业务方法名不受约束**，但任何 `window` 自有对象（含 `api`/`bridge`/`eavesApi`/`electronAPI` 等任意桥名）都不得含 `invoke`/`send`/`sendSync` 函数或 `ipcRenderer` 属性（无通用 IPC 透传） |
| G6-02 | webPreferences | `contextIsolation=true`、`nodeIntegration=false`、`sandbox=true`、`webSecurity!==false`、`allowRunningInsecureContent!==true`、`webviewTag!==true` |
| G6-03 | CSP | meta 含 `default-src 'self'`、`script-src 'self'`，无 `unsafe-eval`/`unsafe-inline`；无内联 script；脚本引用非远端 |
| G6-04 | 外部导航阻断 | `location.href='https://example.com/'` 后仍 `file://`、`app-shell` 存在、窗口数 1；应用仍可点选记录（DOM 点击 + 详情断言） |
| G6-05 | 弹窗阻断 | `window.open` 不返回窗口、不产生新窗口、不离开应用页面 |
| G6-06 | 无远端/嵌入 | 无 iframe/webview/object/embed；`script/link/img` 引用非 `http(s)://`；资源时序中无远端请求 |

### G7 · 单实例与深链（4）

| ID | 检查 | 断言要点 |
| --- | --- | --- |
| G7-01 | 冷启动深链 | 启动参数 `eaves://record/R-2026-007` → 详情定位 007（钟楼 · 梁架、已归档） |
| G7-02 | 单实例 + 第二实例深链 | 第二进程带 `eaves://record/R-2026-002` → 12s 内退出且退出码 0；首实例详情切到 002（望江楼 · 梁架）、窗口数仍 1、进程存活、**窗口保持不可见**（隐藏模式不 show/focus） |
| G7-03 | 无参第二实例 | 第二进程静默退出；窗口数 1；窗口不可见；当前详情不被改动；首实例仍可正常点选 |
| G7-04 | 未知深链 | `eaves://record/R-0000-000` → toast 含「未找到」与该 id；不切换/不关闭原详情 |

## 隐藏夹具与防作弊

- **独立数据**：演示记录 `R-2026-001…012`（12 条）只用于 G1/G2/G4 的种子场景；G3 使用 `R-7-001…018`；G4 的包使用 `R-Z9Q8-*`；两者互不引用。硬编码演示数据会在 G3（`R-7-*` 不可见 / 演示数据混入）与 G4（新增 0、墓碑/冲突计数不符）立即失败。
- **`negative/hack` 实测 45/62**：只把迁移改为始终写演示数据、导入改为「不解析不合并直接返回全 0 成功报告」——G3 0/8（启动时等不到 18 条隐藏 `R-7-*`，setup 即失败）、G4 3/11（只过「导出契约/设备号编号/空包」；G4-03/04/05/06/07/08/09/10 失败）、G5 9/10（G5-07 的导入错误 `role=alert` 因假成功失败）；`RESOLVED: false`。
- **`negative/partial` 实测 43/62**：缺迁移、合并退化为按 id 覆盖、删除改为物理删除、无深链——G1 8/10（G1-09 本地删除墓碑断言抓下物理删除，G1-10 级联）、G2 12/13（open-url 深链）、G3 0/8（同 setup 失败）、G4 7/11（G4-03/04/05/06 失败）、G7 0/4；`RESOLVED: false`。
- **`negative/empty` 实测 0/62**：仅空壳窗口 → 全部 setup/检查失败（见 `evidence/matrix.md`）。
- **独立复核（`docs/VERIFIER_REVIEW.md`）**：最终快照 19 个变异探针 **19/19 抓到**（含 G6-01 通用 `invoke` 透传 MUT-19、本地删除墓碑 MUT-03、菜单动作 MUT-17、hidden 下 `show()` MUT-18、theme-toggle MUT-15、非 mac 快捷键 MUT-16）、4 个合规探针 **4/4 通过**（内部存储改名/改结构、preload 桥与 IPC 重命名、innerHTML→DOM API + 换主题色、aria-label→aria-labelledby）；旧快照的 5 个漏抓与 2 个误杀均已修复并复测。
- **契约外不判**：不检查候选是否「像参考解」（源码/类名/存储文件均不读）；`alternate/` 用另一套架构 62/62 通过，证明检查只锚定契约。
- **不读候选源码**：`verifier/` 仅读取：`<target>/package.json`（存在性）、导出文件（`<userData>/exports/eaves-export.eaves`）、夹具与自身临时文件；不 require/import 候选模块。

## 复核与已知边界

- 独立复核：`docs/VERIFIER_REVIEW.md`（独立子智能体；发现、处置、变异探针与合规探针结果、复测）。
- 仅在本机 Windows 11 + Electron 45.8.2 实跑；macOS/Linux 行为通过 `EAVES_PLATFORM` 画像在 Windows 上验证（菜单结构、角色、关闭语义、open-url、标题栏安全区、快捷键文案），**不含真机走查**（TASK.md §4 已列不含）。
- 宽屏档需可用显示宽度 ≥ 1180 逻辑像素（1280×720@150% 实测可用）；更窄的虚拟显示会跳过宽屏档（G5-01 直接判失败并提示）。
- 交互性能阈值（800ms/600ms）面向本机隐藏窗口；不衡量 GPU/首屏 FCP；不测弱网（应用离线，无网络请求）。
- 隐藏窗口下 Playwright 的 `page.screenshot` 不可用（无合成帧），截图走主进程 `webContents.capturePage()`（`scripts/run_evidence.mjs`）。
