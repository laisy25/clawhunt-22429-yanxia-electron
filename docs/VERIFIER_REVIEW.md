# 檐下 v2 黑盒验收器 · 独立复核报告（`VERIFIER_REVIEW`）

- 复核对象：`clawhunt-22429` 交付包 —— `TASK.md`、`verifier/`（7 组 62 项）、`solution/`、`alternate/`、`negative/`、`evidence/`、`scripts/`。
- 复核日期：**2026-12-22**（最终代码快照时点 18:37:54，G6-01 修复后；README/矩阵 18:39–18:43 同步；复核与作者修复并行，快照演进见 §2/§7）。
- 复核人：`bid-22429/verifier-reviewer`（独立子智能体）。
- **独立性声明**：本人**未参与本交付的任何实现**（未编写 `TASK.md`、`solution/`、`alternate/`、`negative/`、`verifier/`、`fixtures/`、`scripts/` 或 `evidence/` 其他文件）。复核期间**只写**了 `docs/VERIFIER_REVIEW.md`、`evidence/review-probes.txt`、`evidence/review-compliance.txt` 三个文件，以及 `.tmp/review-*` 下的临时副本/输出；临时目录已在收尾时删除。未修改 `TASK.md`、`task/`、`solution/`、`alternate/`、`negative/`、`verifier/`、`scripts/`、`evidence/` 其他文件、`clawhunt-mcp/` 或 `state/`。
- 复核方式：黑盒实跑（`VERIFIER_TAG=review-final`，隐藏窗口 `EAVES_TEST_HIDDEN=1`、`EAVES_PLATFORM` 画像、Windows 11 本机）；verifier 源码只读核对；共做 19 个变异探针、4 个合规探针、基线复跑与负例/反作弊复核。

## 1. 结论摘要

| 项目 | 结果 |
| --- | --- |
| 最终快照基线 `solution` | **62/62，`RESOLVED: true`**（36.3s；G6-01 修复后复跑） |
| 最终快照基线 `alternate` | **62/62，`RESOLVED: true`**（35.7s；G6-01 修复后复跑） |
| 变异探针 `MUT-01..MUT-19`（核心/平台/迁移/合并/响应式/安全/单实例与深链 + 通用 IPC 透传） | **19/19 抓到**，0 漏抓 |
| 合规探针 `CMP-01..CMP-04` | **4/4 通过（62/62）**，0 误杀（G6-01 修复后复跑） |
| 最终快照 P0 | **无 P0** |
| 最终快照 P1 | **无残留 P1**（MUT-19 曾 62/62 漏抓，18:37:54 修复后 61/62、G6-01 FAIL；见 §7 P1-8） |
| 最终快照 P2 | 若干（文档小数字与措辞、并发负载下 1 次超时、暗色系统主题残留竞态、少量未测分支/断言，见 §7 P2） |
| 复核期间发现并已修复 | P0 ×2、P1 ×8（7 条首次反馈 + G6-01 通用透传；均已复测，见 §7.1/§7.2） |

**建议：可交付。** 最终快照的 62 项检查逐条锚定 `TASK.md`，参考解与独立替代实现均 62/62；19 个变异（含 MUT-19 通用 IPC 透传）全部被对应检查抓住；4 个不改变外部契约的实现改动全部通过，未发现误杀；复核期间发现的 2 个 P0 与 8 个 P1 均已修复并复测。剩余均为文档小数字/措辞与边界稳健性建议（§7 P2）。

## 2. 快照、哈希与可复现性

复核期间作者在并行收尾，verifier 代码经 17:58–18:10 多轮修复后，主体于 **18:10:06 冻结**；**18:37:54 仅 `verifier/checks/g6_security.mjs` 一处**（G6-01 扩展为扫描 `window` 自有对象与常见桥名的 `invoke`/`send`/`sendSync`/`ipcRenderer`）与 `TASK.md` §2.6 同步更新，其余 verifier 文件未动（已核对哈希）。`solution/` 自 17:46、`alternate/` 自 17:26 未再变化。本报告所有「最终结果」以 18:37:54 代码快照实跑为准；G6-01 修复前（18:10:06 快照）的 MUT-19 结果 62/62 用于说明「发现 → 修复 → 复测」（§7 P1-8）；旧快照（17:35–17:46）结果仅用于说明首次反馈链路（§7）。

| 文件 | SHA-256 前 12 位 |
| --- | --- |
| `TASK.md`（18:37:54） | `4F5106B496B5` |
| `verifier/README.md`（18:39:32） | `DEE8B0B59320` |
| `solution/`（17:46 起未变，14 个非 tests 文件） | 例：`src/main.js` `30E18F786F2C`、`src/sync.js` 见 `evidence/review-probes.txt` 说明 |
| `alternate/`（17:26 起未变，8 个非 tests 文件） | 例：`src/preload.js` `30035BD5C29E` |
| `verifier/run_verifier.mjs` | `77417A3EE323` |
| `verifier/lib/harness.mjs` | `217E8A1C33D9` |
| `verifier/lib/fixtures.mjs` | `D0C268C75F88` |
| `verifier/checks/g1_regression.mjs` | `E8E3554C5C91` |
| `verifier/checks/g2_platform.mjs` | `3E9B46073AC2` |
| `verifier/checks/g3_migration.mjs` | `F0C0DCC7851C` |
| `verifier/checks/g4_sync.mjs` | `28E2091B136E` |
| `verifier/checks/g5_responsive_a11y.mjs` | `C2F53D80C97F` |
| `verifier/checks/g6_security.mjs`（18:37:54 G6-01 修复后） | `8E216D633628`（修复前 `4AA623313E15`） |
| `verifier/checks/g7_instance_deeplink.mjs` | `3552FB06BAD4` |
| `verifier/fixtures/legacy-v1-store.json` | `2BF1C9715F74` |
| `verifier/fixtures/legacy-empty-v1-store.json` | `61BA9217E419` |

环境：Windows 11、Node v24.14.0、Electron 45.8.2 / Playwright-core 1.66.1；隐藏窗口 + `--no-sandbox --disable-gpu` + 仓库内 `.tmp` user-data-dir。命令模板：

```bash
VERIFIER_TAG=review-final node verifier/run_verifier.mjs --target <dir> --json .tmp/review-out/<name>.json
```

基线输出（G6-01 修复后复跑）：`solution 62/62 RESOLVED: true`、`alternate 62/62 RESOLVED: true`，七组分布均为 `G1 10/10、G2 13/13、G3 8/8、G4 11/11、G5 10/10、G6 6/6、G7 4/4`；`evidence/reference.json`（18:40:10 重跑）同样 62/62。

## 3. 变异探针（MUT-01 … MUT-19）

**方法**：把 `solution/` 整体复制到 `.tmp/review-mut-XX`（含 `data/`、`src/`、`package.json`），每份**只注入一处**具体缺陷；用 `VERIFIER_TAG=review-final` 跑**全量** verifier（约 35–55s/次）。判定：`RESOLVED: false` 且目标检查 FAIL 即 `caught=yes`；仍 62/62 即漏抓。完整逐行摘要见 `evidence/review-probes.txt`。下表的命令均为全量运行（`--json` 输出到 `.tmp/review-out/final-mut-XX.json`；MUT-19 修复后为 `final-mut-19b.json`；已随临时目录清理）。

| 编号 | 注入点（文件 · 一句话） | 运行命令 | SCORE | RESOLVED | 目标检查（FAIL） | 是否抓到 |
| --- | --- | --- | --- | --- | --- | --- |
| MUT-01 | `src/sync.js`：合并新旧判定改为 `updatedAt >=`（tie 冲突不再保留本地，被包覆盖） | `VERIFIER_TAG=review-final node verifier/run_verifier.mjs --target .tmp/review-mut-01`（全量） | 59/62 | false | G4-03、G4-04、G4-05 | 抓到 |
| MUT-02 | `src/sync.js` `buildExport`：导出过滤 `!deleted`，墓碑不进导出包 | 同上，`--target .tmp/review-mut-02` | 58/62 | false | G1-09、G1-10、G4-04、G4-06 | 抓到 |
| MUT-03 | `src/records.js` `applyDelete`：本地删除改**物理删除**（不置 `deleted`/不保留墓碑） | 同上，`--target .tmp/review-mut-03` | 60/62 | false | G1-09、G1-10 | 抓到（修复前漏抓，见 §7.2 P1-1） |
| MUT-04 | `src/store.js` `readState`：`if (false && existsSync(v1))` 跳过 v1 存量迁移 | 同上，`--target .tmp/review-mut-04` | 54/62 | false | G3-01…G3-08（G3 setup 等 18 行 12s 超时，整组 0/8） | 抓到 |
| MUT-05 | `src/store.js`：v2 已存在时仍读取 v1 并把缺失 id 合入内存/存储 | 同上，`--target .tmp/review-mut-05` | 61/62 | false | G3-07 | 抓到 |
| MUT-06 | `src/records.js` `applySubmit`：跳过隐患短备注（<8 字）校验，允许提交 | 同上，`--target .tmp/review-mut-06` | 59/62 | false | G1-08（主因）、G1-09、G1-10（状态级联） | 抓到 |
| MUT-07 | `src/main.js` `window-all-closed`：去掉 `if (!profile.isMac)`，macOS 关窗即退出 | 同上，`--target .tmp/review-mut-07` | 61/62 | false | G2-06 | 抓到（首跑另现 G1-10 并发超时，见 §7 P2-2；复跑仅 G2-06） |
| MUT-08 | `src/menu.js`：非 macOS 不再 push `help-about` | 同上，`--target .tmp/review-mut-08` | 60/62 | false | G2-07、G2-09 | 抓到 |
| MUT-09 | `src/menu.js`：`file-new` 加速键写死 `Ctrl+N`（不再 `CmdOrCtrl+N`） | 同上，`--target .tmp/review-mut-09` | 59/62 | false | G2-01、G2-07、G2-09 | 抓到 |
| MUT-10 | `src/renderer/app.js` `wireOverlay`：Tab 焦点陷阱分支直接 return（Esc 保留） | 同上，`--target .tmp/review-mut-10` | 60/62 | false | G5-05（主因）、G5-06（级联） | 抓到 |
| MUT-11 | `src/renderer/styles.css`：删除紧凑档隐藏列表的 `[data-layout="compact"]… list-view { display:none }` | 同上，`--target .tmp/review-mut-11` | 61/62 | false | G5-03 | 抓到 |
| MUT-12 | `src/renderer/index.html`：`record-dialog` 去掉 `aria-modal="true"` | 同上，`--target .tmp/review-mut-12` | 61/62 | false | G5-10 | 抓到 |
| MUT-13 | `src/main.js` `webPreferences`：`sandbox: true → false` | 同上，`--target .tmp/review-mut-13` | 61/62 | false | G6-02 | 抓到 |
| MUT-14 | `src/main.js`：`requestSingleInstanceLock()` 改为恒 `true`（去掉单实例锁） | 同上，`--target .tmp/review-mut-14` | 59/62 | false | G7-02、G7-03、G7-04 | 抓到 |
| MUT-15 | `src/renderer/app.js`：移除 `theme-toggle` 的 click 监听（点击不再切主题） | 同上，`--target .tmp/review-mut-15` | 61/62 | false | G2-05 | 抓到（修复前漏抓，见 §7.2 P1-6） |
| MUT-16 | `src/platform.js`：`shortcut()` 恒返回 `⌘<key>`（win/linux 文案错误） | 同上，`--target .tmp/review-mut-16` | 61/62 | false | G2-07 | 抓到（修复前漏抓，见 §7.2 P1-7） |
| MUT-17 | `src/menu.js`：移除 `file-new`/`file-import`/`file-export`/`view-search`/`help-about` 的 click 回调（菜单项仍在但无动作） | 同上，`--target .tmp/review-mut-17` | 61/62 | false | G2-07 | 抓到（修复前漏抓，见 §7.2 P1-4） |
| MUT-18 | `src/main.js` `restoreFocus`：去掉 `if (HIDDEN) return`，隐藏模式下 second-instance 仍 `show()/focus()` | 同上，`--target .tmp/review-mut-18` | 60/62 | false | G7-02、G7-03 | 抓到（修复前漏抓，见 §7.2 P1-5） |
| MUT-19 | `src/preload.js`：保留窄 `eaves` 桥，另加 `window.api = { invoke: (ch, …args) => ipcRenderer.invoke(ch, …args) }` 通用透传 | 同上，`--target .tmp/review-mut-19`（G6-01 修复后复跑） | **61/62** | **false** | G6-01 | 抓到（18:10 快照曾 62/62 漏抓；18:37:54 G6-01 修复后抓到，见 §7.2 P1-8） |

> 旧快照对照：17:35–17:46 版本上 MUT-01..MUT-18 为 **13 抓到 / 5 漏抓**（MUT-03、MUT-15、MUT-16、MUT-17、MUT-18 当时均 62/62），其余 13 个当时即被抓到（如 MUT-01 G4 8/11、MUT-02 G4 9/11、MUT-04 G3 0/8、MUT-14 G7 1/4 等）。作者 17:58–18:10 修复后，5 条漏抓全部转为抓到；MUT-19 为 18:10 快照新增的补测项，当时 62/62 漏抓，作者 18:37:54 修 G6-01 后转为 61/62（G6-01 FAIL）。**最终 19/19 抓到。**

## 4. 合规探针（CMP-01 … CMP-04）

**方法**：复制 `solution/` 到 `.tmp/review-cmp-XX`，做**不改变 `TASK.md` 明示外部契约**的实现改动；全量运行 verifier。判定：仍 62/62 / `RESOLVED: true` 即 `killed=no`（未误杀）；出现 FAIL 即误杀。逐行摘要见 `evidence/review-compliance.txt`。

| 编号 | 改动（仅内部实现/命名/渲染/样式） | 运行命令 | SCORE | RESOLVED | 是否误杀 |
| --- | --- | --- | --- | --- | --- |
| CMP-01 | v2 内部存储改名并包一层：`eaves-v2.json` → `state.json`，`{schema,deviceId,records}` → `{schema,envelope:{deviceId,records}}`（`src/store.js` 读写同步改） | `VERIFIER_TAG=review-final node verifier/run_verifier.mjs --target .tmp/review-cmp-01`（全量） | 62/62 | true | 否 |
| CMP-02 | preload 桥与 IPC 通道重命名：`window.eaves` → `window.electronAPI`，`eaves:*` → `yx:*`（`src/preload.js`、`src/main.js`、`src/renderer/app.js`） | 同上，`--target .tmp/review-cmp-02` | 62/62 | true | 否（修复前曾误杀：61/62 G6-01，见 §7.2 P1-2） |
| CMP-03 | 记录行渲染由 `innerHTML` 拼接改为 `document.createElement` 逐节点构建；主题强调色 `--accent #a8432c→#2f5d8a`、`--accent-strong #8c3421→#234a70`（`src/renderer/app.js`、`styles.css`） | 同上，`--target .tmp/review-cmp-03` | 62/62 | true | 否 |
| CMP-04 | `detail-panel` / `stats` 可读名称由 `aria-label` 改为 `aria-labelledby`（指向既有 `#detail-title` 与新增 sr-only `#stats-label`）（`src/renderer/index.html`） | 同上，`--target .tmp/review-cmp-04` | 62/62 | true | 否（修复前曾误杀：61/62 G5-10，见 §7.2 P1-3） |

> 以上 4 项均在 18:37:54 G6-01 修复后复跑，全部 62/62（尤其 CMP-02 的 `electronAPI` 桥在扩展扫描下仍通过）。结论：4 个不改变外部契约的改动全部通过，说明 verifier 对内部持久化格式、桥/IPC 命名、DOM 构建/渲染方式、CSS 颜色、`aria-label`/`aria-labelledby` 两种可读名称实现均不敏感（修复后）。

## 5. 覆盖核对（G1 … G7）

| 组 | 检查数 | 对应 `TASK.md` 条款 | 过拟合？ | 漏检？ | 评价 |
| --- | --- | --- | --- | --- | --- |
| G1 既有功能回归 | 10 | §1.4 业务规则、§1.5 钩子、§2.2 状态机/墓碑/revision | 无（`data-record-id`、演示种子 `revision=1`/UTC 已写入 §1.5/§1.2，与 v1 测试 `helpers.listIds` 一致） | 无实质漏检（编辑/提交/归档/删除的 revision、updatedAt 推进与重启后墓碑均已补测） | 覆盖充分；仅剩 G1-10 在并发负载下 10s 等待偶发超时（P2-2） |
| G2 平台适配 | 13 | §2.1 菜单/角色/加速键/关闭退出/激活/标题栏/快捷文案/主题/窗口恢复/深链 | 无残留（桥名白名单已删；G2-05 的 toggle 序列已按 TASK `system→light→dark→system` 修正） | 轻微：菜单动作在 Linux 画像上验证，darwin/win32 的菜单动作未逐个点击；`file-close`/`file-quit` 的 `CmdOrCtrl+W/Q` 加速键未断言（角色已断言） | 覆盖强；暗色系统主题下 G2-05 仍有低概率残留竞态（P2-3） |
| G3 存量迁移 | 8 | §2.3 触发/映射/只读/一次性/幂等/空库 | 无 | 极轻微：v1 文件损坏回退、`savedAt` 也缺失等异常分支未测（TASK 未要求） | `R-7-012` 缺 `updatedAt`→`savedAt` 已测，字节只读/幂等/忽略 v1 变化均已测；fixture 18 条独立于演示数据 |
| G4 导出/导入/合并 | 11 | §2.4 导出契约/校验/合并规则/墓碑/幂等/报告 | 无（`b1`/`tomb`/`stale`/`revive` 使用演示 ID，但 TASK §1.2 已固定种子 `revision=1` 与 UTC `updatedAt`，确定性成立） | 轻微：`E_BUNDLE_PARSE` 的空文本、顶层非对象/数组未测；部分记录分支（`note` 非字符串、`severity` 非整数/越界、`inspector` >20、`id` >40、`revision` 非整数）未测；重复 ID 与非法记录同包时的错误优先级未测 | 主链路（tie/stale/墓碑优先/合法复活/幂等/原子拒绝）覆盖完整，`G4-09` 已覆盖 10 类坏记录 + 重复；上述为边界（P2-4） |
| G5 响应式/无障碍/性能 | 10 | §2.5 三档断点/焦点陷阱/无障碍/减少动效/性能 | 无残留（`aria-labelledby` 已接受；`G5-09` 读取 `dataset.detail` 仅为宽容复位分支，不误杀） | 轻微：宽屏详情宽度“约 400–430px”未断言；`prefers-reduced-motion` 只查 transition 未查 animation；深链「列表高亮」未断言；`clickRow` 改 DOM click 后真实鼠指点选覆盖下降（P2-5/6） | 三档布局、360 触控、焦点陷阱、Esc 回焦、role/aria、性能阈值均覆盖 |
| G6 安全基线 | 6 | §2.6 webPreferences/渲染隔离/CSP/导航与弹窗/无远端 | 无（桥名不再受限，CMP-02 通过；G6-01 已扩为扫描 `window` 自有对象 + 常见桥名里的 `invoke`/`send`/`sendSync`/`ipcRenderer`） | 无实质漏检（MUT-19 修复前 62/62、修复后 61/62 抓到）；仅扫描四类通用 IPC 名/`ipcRenderer` 属性，TASK §2.6 也只禁这三类透传；若候选以其它自定义名（如 `call`）做通用透传，TASK 未禁、verifier 不判 | 隔离/prefs/CSP/导航/弹窗/远端/通用透传均覆盖；残留仅命名推导的边界（P2） |
| G7 单实例与深链 | 4 | §2.1 单实例锁/退出码/深链（冷启动、second-instance、open-url、未知 id） | 无 | 极轻微：深链「列表高亮」未断言；`open-url` 的 `preventDefault` 已测；隐藏模式 `show()` 已测（G7-02/03 `isVisible()===false`） | 覆盖充分，未知深链 toast/不切换详情均测 |

**隐藏夹具与确定性**：G3 使用 `fixtures/legacy-v1-store.json`（18 条 `R-7-001…018`，其中 `R-7-012` 现缺 `updatedAt` 用于回退 `savedAt`；5 隐患/5 草稿/9 已提交/4 归档）；G4 的 `b1`/`tomb`/`stale`/`revive` 由 `lib/fixtures.mjs` 确定性构造（写死 UTC ISO 与字段，无随机、无墙钟），坏包由 `bundleInvalid(kind)` 确定性生成。`b1` 等包引用演示 ID `R-2026-001/002/004/005/006/009` 并依赖其固定 `updatedAt`/`revision`/`note`；TASK §1.2 已明示种子 `revision=1`、`deleted=false`、UTC `updatedAt`（不随启动时间变化），故期望可复现。`data/seed.json` 与 G3/G4 的 `R-7-*`/`R-Z9Q8-*` 无交叉；硬编码演示数据会在 G3/G4 立即失败（见负例矩阵）。**说明**：`TASK.md` §2.8 与 README 中“隐藏夹具与演示数据完全独立”措辞略强于实际（G4 的冲突/墓碑场景基于固定演示记录），建议改为“隐藏包 `R-Z9Q8-*` 独立；冲突/墓碑场景基于固定演示数据”（P2-8）。

**打分与 `RESOLVED` 语义**：`SCORE = passed/total`，`RESOLVED: true` 当且仅当**全量** 62/62（`run_verifier.mjs` 以 `partial = total < 62` 判定，`--group` 子集运行固定 `RESOLVED: false` 并在输出中打印“子集运行不代表整题通过”，JSON 含 `partial` 字段）。旧快照中 `--group` 全过曾打印 `RESOLVED: true`（P2 已修）；复核实测最终版 `--group G1` 10/10 输出 `SCORE: 10/10`、`RESOLVED: false（子集运行不代表整题通过）`，全量 62/62 才 `RESOLVED: true`。退出码：全量全过 0；有失败 1；子集全过 0（仅调试）、子集有失败 1、用法错 2。

**反作弊与负例（18:42:56 `evidence/matrix.md` 复跑）**：`starter=17/62`、`partial=43/62`、`hack=45/62`、`empty=0/62`，均 `RESOLVED: false`。复核实测（18:10 快照）：`negative/hack --group G3 = 0/8`、`--group G4 = 3/11`（仅过 G4-01/02/11）；`negative/partial --group G3 = 0/8`、`G4 = 7/11`；物理删除的 `partial` 在 G1 8/10（G1-09/10 墓碑断言抓到），不再通过。防作弊有效。

## 6. 复核过程与快照演进（发现 → 修复 → 复测）

1. **17:35–17:46 旧快照**：solution/alternate 基线 62/62；18 个变异 13 抓到 / 5 漏抓（MUT-03/15/16/17/18）；4 个合规探针中 CMP-02、CMP-04 被误杀（61/62，G6-01、G5-10）；P2 方面：`--group` 会打印 `RESOLVED: true`、`data-record-id` 未在 §1.5、演示种子 revision/updatedAt 未在 §1.2 明示、本地状态流转 revision/updatedAt、R-7-012 缺 updatedAt、G4 坏记录分支等未覆盖、README 负例数字与 evidence 不符。
2. **17:57 首次反馈**：按约定在写报告前用 `send_message` 把 7 项 P1（5 漏检 + 2 误杀；消息中合并为 6 条）+ P2 清单发给作者。
3. **17:58–18:10 作者修复**：G1-07/08/09/10 补 revision/updatedAt/本地删除墓碑/重启后墓碑；G2-05 补 theme-toggle 循环、G2-06 补隐藏模式可见性、G2-07 补菜单动作与非 mac 快捷键；G3-05 补 R-7-012 回退 savedAt；G4-09 扩到 10 类坏记录；G5-10 支持 aria-labelledby；G6-01 去掉桥名白名单；G7-02/03 补 `isVisible()===false`；`clickRow` 改 DOM click；`--group` 语义修正；TASK §1.2/§1.5 补种子 `revision=1`/UTC 与 `data-record-id`。
4. **复核期间又抓到 2 个 P0 级问题并已修**（详见 §7.1）：
   - 17:58 版 G2-05 竞态：solution 全量实测 **61/62（G2-05 6108ms 超时）**，随后 G2-only 与复跑 62/62；根因是 `themeViaMenu('system')` 在解析结果与当前 `data-theme` 相同时提前返回，toggle 仍读到渲染层旧 `state.theme`；18:04 版又多写了一次 toggle 并错误期望 `system`（alternate 实测 `等待主进程状态超时：toggle→system(2)`），18:05:57 版改为 `light→dark→system→light` 并加 `waitMain`+`sleep`，修复后 G2-05 在最终快照 22 次运行全过（仅 MUT-15 按预期失败）。
   - 18:06 版 G1-10：alternate 实测 **61/62（G1-10 9029ms 超时）**；插桩确认 `triggerExport` 后 toast（底部居中，约 4.2s）盖住 `R-2026-005` 行中心（`elementFromPoint → toast`，row y≈676–732、toast y≈698–736），force click 落到 toast 上；18:10:06 把 `clickRow` 改为 DOM `row.click()` 后 alternate 恢复 62/62。
5. **18:10:06 冻结后**：基线 solution 62/62、alternate 62/62；18/18 核心变异抓到；4/4 合规通过；补测 MUT-19（通用 `invoke` 透传桥）在 18:10 快照为 **62/62 漏抓** → 再次 `send_message` 报告 P1 与修法。**18:37:54 作者修 G6-01**（扩展扫描 `window` 自有对象 + 常见桥名；TASK §2.6 同步写入禁止 `invoke`/`send`/`sendSync` 透传），复测：`MUT-19 = 61/62（G6-01 FAIL）`、`solution 62/62`、`alternate 62/62`、`CMP-01..04 均 62/62`（含 `electronAPI` 桥）；18:42:56 矩阵重跑、README 18:39:32 同步负例数字（仍余“坏包 9 种”等小计数，P2-1）。

## 7. 发现清单（按 P0/P1/P2）

### 7.0 总览

- **最终快照（18:37:54 代码 + 18:39/18:42 README/矩阵）：无 P0。**
- 最终快照残留 P1：**无**（MUT-19 的 G6-01 通用 IPC 透传漏检已于 18:37:54 修复并复测：61/62，G6-01 FAIL）。
- 复核期间发现并已修复：**P0 ×2**（§7.1）、**P1 ×8**（§7.2：7 条首次反馈 + G6-01 通用透传），均已复测。
- 残留 P2：§7.3（文档小计数/措辞、并发稳定性、暗色主题残留竞态、若干边界覆盖/断言与 DOM click 覆盖）。

### 7.1 P0（阻断）——最终无 P0；复核期间 2 条已修

**P0-1（已修）G2-05 theme-toggle 循环竞态，参考解会偶发 61/62**
- 证据：17:58 版 verifier + `solution` 全量 = `G2-05 FAIL (6108ms waitForFunction 超时)`、`SCORE: 61/62`、`RESOLVED: false`；同快照 G2-only 13/13、复跑全量 62/62；12 轮空闲复现 0/12。根因：`themeViaMenu('system')` 在 `data-theme` 已等于解析结果（本机 OS 浅色：light→system 仍 light）时立即返回，渲染层 `state.theme` 尚未更新；随后 toggle 读到旧 `light`，首击变 dark，等待 light 6s 超时。18:04 中间版还把第 4 次 toggle 的期望写成 `system`（从 light 下一档应为 dark），alternate 实测 `toggle→system(2)` 超时（4805ms）。
- 影响：正确实现（含 `alternate`，同样在渲染层保存主题状态）被间歇性判 `RESOLVED: false`，破坏“62/62 才通过”的确定性。
- 修复/建议：18:05:57 起改为 `light→dark→system→light`，每次 toggle 后 `waitMain(themeSource)` + radio 选中 + `data-theme` + `sleep(120–160ms)`；修复后 G2-05 在 30 次全量运行中 29 次通过，唯一失败为 MUT-15（预期）。**残留建议**见 P2-3（暗色系统主题下仍建议增加一次渲染层落定轮询）。

**P0-2（已修）G1-10 导出 toast 遮挡记录行，alternate 误判 61/62**
- 证据：18:06 版 verifier + `alternate` 全量 = `G1-10 FAIL (9029ms)`、`SCORE: 61/62`；18:08 插桩（verifier 副本日志）：`row R-2026-005 y=676..732，toast y≈698..736 x≈569..700，elementFromPoint(row 中心)="toast"，toastHidden=false`；`clickRow` 的 force click 落到 toast，详情不切换，`waitText detail-id` 8s 超时。solution 仅因该行不在 toast 覆盖区而通过。
- 影响：独立正确实现（alternate）被新加的 `triggerExport` 断言误杀；G1-10 的结论依赖候选布局/行位置。
- 修复/建议：18:10:06 `clickRow` 改为 DOM `row.click()`（仍触发真实行处理器），G5-09 同步改 DOM click；最终 alternate 62/62、G1-10 在全部最终运行通过。**残留建议**见 P2-6（补一条真实鼠标点选/按钮语义检查）。

### 7.2 P1（应修）——复核期间 8 条已修；最终残留 0 条

**P1-1（已修）本地删除未验墓碑 → 物理删除实现 62/62**（MUT-03）
- 证据：旧快照 `MUT-03` 全量 **62/62 / RESOLVED: true**；`negative/partial` 的物理删除仅因合并破坏才被 G4 拒绝，G1 10/10。TASK §2.2/§2.4 要求删除置 `deleted=true` 且保留在存储/导出供合并传播。
- 影响：核心跨设备删除传播缺陷可被验收通过。
- 修复/建议：作者在 G1-09 删除后导出断言 `deleted=true/revision=2/updatedAt` 推进、G1-10 重启后再导出断言墓碑仍在且共 14 条；最终 MUT-03 = 60/62（G1-09、G1-10 FAIL），已抓到。

**P1-2（已修）G6-01 桥名白名单过拟合 → `window.electronAPI` 被误杀**（CMP-02）
- 证据：旧快照 `CMP-02`（桥改名 `eaves`→`electronAPI` + IPC 改名）全量 **61/62**，仅 `G6-01 FAIL：未发现预加载桥（window.eaves 或同类命名）`；TASK §2.6 未限桥名，README 亦声明“preload API 命名不受约束”。
- 影响：合规的桥命名被误杀；同时旧实现只查 `window.eaves` 的 keys，桥名 `api`/`bridge` 时通用 `invoke` 反而漏查。
- 修复/建议：18:10 版 G6-01 去掉桥名发现逻辑，只查 Node 全局/`ipcRenderer`/`electron`/`webFrame` 与（若存在）`window.eaves` 的 keys；最终 CMP-02 = 62/62。但该版“非 eaves 桥的 invoke 透传”未覆盖 → 随后的 P1-8 补上。

**P1-3（已修）G5-10 只认 `aria-label` → `aria-labelledby` 被误杀**（CMP-04）
- 证据：旧快照 `CMP-04` 全量 **61/62**，仅 `G5-10 FAIL：详情/统计区域缺少 aria-label`；TASK §2.5 明确“有可读名称（`aria-label` 或关联 label）”。
- 影响：合规的 ARIA 关联命名被误杀。
- 修复/建议：最终 G5-10 的 `labelOf` 依次取 `aria-label` → `aria-labelledby` 引用文本 → `labels`，`detail-panel`/`stats` 同样处理；最终 CMP-04 = 62/62。

**P1-4（已修）菜单动作未接线仍 62/62**（MUT-17）
- 证据：旧快照 `MUT-17`（移除 `file-new/import/export/view-search/help-about` 的 click，仅留菜单项）全量 **62/62**；旧 G2 只点击 `help-shortcuts` 与外观三项。
- 影响：TASK §2.1 明示的菜单动作（新建/导入/导出/搜索/关于）整体失效仍通过。
- 修复/建议：G2-07 增加 Linux 画像下 `file-new`→弹层、`file-import`→面板、`view-search`→聚焦搜索、`help-about`→关于、`file-export`→toast+导出 12 条的 UI 断言及 Esc 复位；最终 MUT-17 = 61/62（G2-07 FAIL）。

**P1-5（已修）隐藏模式下 second-instance 仍 show()/focus() 仍 62/62**（MUT-18）
- 证据：旧快照 `MUT-18`（`restoreFocus` 去掉 `if (HIDDEN) return`）全量 **62/62**；TASK §2.0 明示隐藏模式不得 `show()`/`focus()`，`second-instance` 的恢复聚焦应跳过。
- 影响：验收承诺的隐藏窗口边界可被违反而不被发现。
- 修复/建议：G7-02/G7-03 增加 `BrowserWindow.getAllWindows().some(win => win.isVisible())` 断言且 G2-06 增加 activate 重建后 `isVisible()===false`；最终 MUT-18 = 60/62（G7-02、G7-03 FAIL）。

**P1-6（已修）theme-toggle 循环整块漏检**（MUT-15）
- 证据：旧快照 `MUT-15`（移除 `theme-toggle` 的 click 监听，点击不再切主题）全量 **62/62**；旧 G2-05 只经菜单切主题，从不点 `theme-toggle`；TASK §2.1 明示“`theme-toggle` 按钮循环 `system → light → dark → system`”。
- 影响：显式交互要求整体失效仍通过。
- 修复/建议：G2-05 增补 `light→dark→system→light` 循环断言（含 `themeSource`/radio/`data-theme`；修复过程见 P0-1）；最终 MUT-15 = 61/62（G2-05 FAIL）。

**P1-7（已修）非 macOS 快捷键文案整块漏检**（MUT-16）
- 证据：旧快照 `MUT-16`（`platform.js` `shortcut()` 恒返回 `⌘<key>`，win/linux 显示 `⌘N/⌘F/…`）全量 **62/62**；旧 G2 只查 macOS 标签（G2-02），Linux 菜单检查不读 `shortcut-*`；TASK §2.1 明示 win32/linux 为 `Ctrl+N/F/I/E//`。
- 影响：平台画像的快捷键文案可错误而通过。
- 修复/建议：G2-07 断言 Linux `shortcut-*` 为 `Ctrl+N/F/I/E//`、`Esc`；最终 MUT-16 = 61/62（G2-07 FAIL）。

**P1-8（已修）G6-01 通用 `invoke` 透传只查 `window.eaves`，换桥名即绕过**（MUT-19）
- 证据：18:10 快照 `MUT-19` = 在 `solution` 副本 `src/preload.js` 保留窄 `eaves` 桥，另加 `contextBridge.exposeInMainWorld('api', { invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args) })`；全量 **SCORE: 62/62 / RESOLVED: true**，G6-01 PASS、G6 6/6。核对 18:10 版 `verifier/checks/g6_security.mjs`（`4AA623313E15`）：仅当 `window.eaves` 存在时检查其 keys 不含 `ipcRenderer`/`invoke`；其它桥名完全不查 keys。TASK §2.6 明示“仅通过 contextBridge 暴露窄 API（不得提供通用 `invoke(channel, …)` 透传）”。
- 影响：安全基线的一票否决项可被最简单的“改桥名 + 暴露 invoke”绕过；正确实现不受影响（reference/alternate 均未暴露通用 `invoke`/`send`）。
- 修复/复测：18:37:54 作者将 G6-01 扩为遍历 `Object.keys(window)` 自有属性 + 常见桥名（`eaves`/`eavesApi`/`electronAPI`/`api`/`bridge`/`desktop`/`preload`/`ipc`），任一对象含 `invoke`/`send`/`sendSync` 函数或 `ipcRenderer` 属性即 FAIL；`window.eaves` 旧检查保留；TASK §2.6 同步写明禁止三类 IPC 透传且桥命名/业务方法名不限。复测：`MUT-19 = 61/62（G6-01 FAIL，G6 5/6）`；`solution 62/62`、`alternate 62/62`、`CMP-01..04 = 62/62`（尤其 `electronAPI` 桥的 CMP-02 仍通过）；无新误杀。**残留边界**：只扫四类通用名/属性；若候选以自定义名（如 `call(ch, …)`）做透传，TASK 未禁、verifier 不判（可接受）。

### 7.3 P2（建议）——最终快照残留

**P2-1 文档小计数与措辞仍待对齐（负例数字已同步）**
- 证据：`verifier/README.md`（18:39:32）第 137–138 行已更新为 `negative/hack 45/62`（G3 0/8、G4 3/11、G5 9/10）与 `negative/partial 43/62`（G1 8/10、G2 12/13、G3 0/8、G4 7/11、G7 0/4），与 `evidence/matrix.md`（18:42:56）一致；但第 83 行仍写“坏包 9 种”（`fileMap` 现生成 15 种非法包 + 空包），G4-09 写“11 种坏记录”（实际 10 类坏记录 + 重复 id 共 11 个非法包），第 136 行“G4 的包使用 R-Z9Q8-*；两者互不引用”与实际不符（`b1` 含 `R-2026-004/005/006/009/001` 等演示记录），TASK §2.8 “完全独立”亦然（见 P2-8）。
- 影响：文档小计数不一致，不影响判定；读者可能对夹具结构与坏包数量有误解。
- 建议：README 第 83 行改“坏包 15 种 + 空包”（或“G4-08 3 种 + G4-09 11 种 + G4-10 1 种”）；G4-09 名称“10 类坏记录 + 重复 id”；第 136 行与 TASK §2.8 按 P2-8 改措辞。

**P2-2 G1-10 重启后 10s 等待在并发负载下偶发超时**
- 证据：最终 MUT-07 首跑（18:20，作者矩阵并行）`G1-10 11019ms waitForFunction 超时`；随后 `MUT-07 --group G1` = 10/10（G1-10 968ms），全量复跑 = 61/62（仅 G2-06）。G1-10 的重启后 `waitFn(13 行, timeout 10000)` 是唯一 10s 等待；`launch()` 只等 `app-shell`，记录加载在 IPC 之后。
- 影响：矩阵/验收并发跑多个 Electron 时可能偶发误杀（非候选缺陷）；同一 TAG 并发还会共用目录（README 已要求 `VERIFIER_TAG` 隔离）。
- 建议：把 G1-10 重启后等待放宽到 15000ms，或在 `launch` 后统一等 12 行/13 行且给 15s；验收时不同 verifier 进程串行或至少用不同 `VERIFIER_TAG`（已支持），并在 README 注明“并发跑矩阵可能使 10s 级等待抖动”。

**P2-3 G2-05 在暗色系统主题下仍有低概率残留竞态**
- 证据：当前序列 `light→dark→system→light` 中，`dark→system` 后 `waitFn(data-theme === resolved)` 在系统为暗色时 `resolved='dark'`，与当前 `data-theme='dark'` 相同，wait 立即返回；之后依赖 `sleep(160)` 等渲染层处理 `theme` 动作，若超时下一次 toggle 会从旧 `state.theme` 计算。本机 OS 为浅色（`shouldUseDarkColors=false`），该分支不触发；最终 22 次运行 G2-05 全过。
- 影响：暗色主题宿主上可能偶发 toggle 序列错位（与 P0-1 同类）。
- 证据补充：本机 OS 为浅色（`shouldUseDarkColors=false`），该分支不触发；修复后 30 次全量运行中 G2-05 29 次通过（唯一失败为 MUT-15 预期）。
- 建议：`waitMain` 后加一次渲染层落定轮询（如 `await dPage.evaluate(() => new Promise(r => requestAnimationFrame(() => setTimeout(r, 60))))` 两次，或轮询 `theme-toggle` 的 `aria-label` 若实现更新它则不稳定，不建议依赖实现细节），或把 `sleep(160)` 提到 250–300ms；并接受“暗色宿主”为已验证边界外的残留风险。

**P2-4 坏包校验分支仍有少量未测**
- 证据：G4-08 只测非 JSON、`schema=3`、`records` 非数组；TASK §2.4 的 `E_BUNDLE_PARSE` 还含“空文本”，`E_BUNDLE_SCHEMA` 还含“顶层非对象/数组”；G4-09 已覆盖 condition/time/severity/revision/id/inspector/note/checkpoint/deleted/updatedAt + 重复，但 `note` 非字符串、`severity` 非整数（如 1.5）或 >4、`inspector` >20 字、`id` >40 字、`revision` 非整数等仍未测；“重复 id 与非法记录同包”的错误优先级未测。
- 影响：上述分支的错误码若写错/漏校验仍可能 62/62；主链路（原子拒绝、10 类坏记录）已被覆盖。
- 建议：在 `bundleInvalid` 增加 `parse-empty`、`schema-toplevel-array`、`record-note-type`、`record-severity-float`、`record-inspector-long`、`record-id-long`、`record-revision-float`，并在 G4-08/09 各加 1–2 行断言；`dup` 包前放一条非法记录验证“逐条校验先于重复检查”（TASK §2.4 顺序）。

**P2-5 少量 TASK 明示细节未断言**
- 证据：`G5-01` 只断言详情位于列表右侧，未断言 TASK §2.5“宽度约 400–430px”；`G5-08` 只检查 `transition-duration`，未检查 `animation-duration`（TASK 写“过渡/动画”）；深链定位的“列表高亮/`aria-current`”（TASK §2.1）未断言；G2-01/07 未断言 `file-close`/`file-quit` 的 `CmdOrCtrl+W`/`CmdOrCtrl+Q` 加速键（角色已断言）；菜单动作只在 Linux 画像上点击。
- 影响：边缘偏差可被接受；不影响核心契约。
- 建议：按成本择要补：G5-01 加 `380 <= detail.width <= 440`（或 400–430 容差）；G5-08 读 `animationDuration`（同一 `parse` 逻辑）；G7-01 或 G7-02 加 `[aria-current="true"]`（或行被选中态样式/类）检查；`assertMenuCommon` 对 `file-close`/`file-quit` 的 accelerator 断言；G2-05 之外在 darwin 上点一次 `file-new`/`view-search`（可用现有 `clickMenu`）。

**P2-6 `clickRow` 改 DOM click 后，真实鼠指点选与“按钮”语义覆盖下降**
- 证据：最终 `lib/harness.mjs` `clickRow` 与 `G5-09` 用 `page.evaluate(() => el.click())`；G6-04 亦用 DOM click；TASK §1.5 要求 `record-row-<id>` 是“可点击按钮”。现有检查不再验证 `tagName === 'BUTTON'`（或 role=button）与真实 pointer 命中。
- 影响：`<div onclick>` 或 overlay 拦截真实鼠标点击的实现可能通过（当前 `alternate`/`solution` 均为 button）。
- 建议：G5-10 或 G1-01 增加行元素 `tagName==='BUTTON' || role==='button'` 断言；在 G1-02 或 G5-04 中挑一个不被 toast 覆盖的行做一次真实 `locator.click()`（先等 toast 隐藏或点非底部行），保留 DOM click 作为稳定选中手段。

**P2-7 G5-09 读取未在 TASK 声明的 `document.documentElement.dataset.detail`**
- 证据：`g5_responsive_a11y.mjs` G5-09 开头：`if (document.documentElement.dataset.detail === 'open')` 做 Esc/back 复位；TASK §1.5 只声明 `data-platform`/`data-theme`/`data-layout`。
- 影响：当前为宽容分支（未设置时跳过；G5-09 之前各检查均已关闭详情），不误杀；但属实现细节耦合。
- 建议：改为按 `back-btn` 可见/`detail-panel` 是否可见判断复位，或删掉该分支（G5-02→G5-08 已保证详情关闭）；若保留，在 README/契约中标注可选属性。

**P2-8 “隐藏夹具与演示数据完全独立”措辞不严谨**
- 证据：`b1`/`tomb`/`stale`/`revive` 使用 `R-2026-001/002/004/005/006/009`，期望 tie/stale/update 依赖这些种子的 `updatedAt`/`revision`/`note`；TASK §1.2 现已固定种子 `revision=1` 与 UTC `updatedAt`，故确定性成立。TASK §2.8 与 README 第 136 行仍写“完全独立/互不引用”。
- 影响：读者可能误以为 G4 不依赖演示数据；若解题者改动种子字段会被 G4 间接判错（TASK §1.2 已禁止改动，可接受）。
- 建议：改为“隐藏包 `R-Z9Q8-*` 与 G3 夹具独立；G4 的 tie/stale/墓碑场景基于固定演示数据（TASK §1.2 固定其 revision/updatedAt）”。

**P2-9 `negative/hack` 在 G5 为 9/10（G5-07 的坏包导入错误未按错误码显示）**
- 证据：`evidence/matrix.md`（18:42:56）与 README 第 137 行：hack G5 9/10（G5-07 因假导入返回成功、未显示 `E_BUNDLE_PARSE` 失败）；总分 45/62 仍被拒绝。属反作弊正常结果，仅提示 hack 的“假成功”在 G4-08/09 与 G5-07 双处被抓，无需修改。

## 8. 残留风险、边界与结论

**结论：建议交付。** 最终快照（18:37:54 代码 / 18:39–18:42 文档）`solution` 与 `alternate` 均 62/62；MUT-01..MUT-19 全部被对应检查抓到（19/19，0 漏抓）；CMP-01..CMP-04 全部通过（4/4，0 误杀）；负例与反作弊矩阵（starter 17/62、partial 43/62、hack 45/62、empty 0/62）均 `RESOLVED: false`；`RESOLVED`/`SCORE` 语义清晰（仅全量 62/62 为 true，`--group` 为 partial 且不置 true）。复核期间发现的 2 个 P0 与 8 个 P1 均已由作者修复并复测通过，**最终快照无 P0、无 P1 残留**。

**残留 P1：无。** 最后一条 P1（G6-01 通用 IPC 透传漏检，MUT-19）已于 18:37:54 修复；复测 `MUT-19 = 61/62（G6-01 FAIL）`，`solution/alternate/CMP-01..04` 均 62/62。

**残留 P2（不阻断）**：README 小计数/措辞（P2-1）；并发负载下 G1-10 10s 等待偶发（P2-2）；暗色系统主题下 G2-05 低概率竞态（P2-3）；坏包边界分支（P2-4）；少量明示细节未断言（P2-5）；DOM click 覆盖下降（P2-6）；`dataset.detail` 耦合（P2-7）；夹具独立性措辞（P2-8）；hack G5 9/10 观察（P2-9）。

**边界与未覆盖**：
- 仅在本机 Windows 11 + Electron 45.8.2 实跑；macOS/Linux 行为由 `EAVES_PLATFORM` 画像在 Windows 上验证（菜单/角色/关闭语义/open-url/标题栏/快捷键），**不含真机走查**（TASK §4 已列不含）；系统级协议注册、安装包/签名、多显示器真实热插拔、托盘/自启、缩小/最大化动画等不在范围。
- 宽屏档需可用显示宽度 ≥1180 逻辑像素；交互性能阈值（800/600ms）依赖本机隐藏窗口；不衡量 GPU/首屏；无弱网/离线差异（应用不发网络请求）。
- G4 冲突/墓碑用例依赖固定演示种子字段（TASK §1.2 已锚定）；若解题者改动演示数据或种子 `revision`/`updatedAt` 语义，G4 会判错，这是 TASK 契约要求，不属于 verifier 过拟合。
- 验收时若并发运行多个 verifier 进程：必须使用不同 `VERIFIER_TAG`（目录/清理隔离），且注意 P2-2 的 10s 等待抖动；建议矩阵串行。
- 本次复核未评估截图/视觉还原度（隐藏窗口下 `page.screenshot` 不可用；`scripts/run_evidence.mjs` 走 `capturePage`）；未评估真机安装包与协议注册；未评估 `clawhunt-mcp/`/`state/`。
- 复核完成时 `verifier/README.md` 负例数字已同步（18:39:32），仍余“坏包 9 种”等小计数与夹具措辞待作者对齐；判定以 `evidence/matrix.md`（18:42:56）为准。
