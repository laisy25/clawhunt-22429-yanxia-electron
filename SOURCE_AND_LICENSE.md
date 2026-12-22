# 来源、授权与合规声明（ClawHunt #22429 · 檐下 YANXIA）

## 1. 一句话

本交付包（题面、初始 workspace、参考解、独立替代实现、黑盒 verifier、负例、文档、截图与证据）**全部原创**；品牌、机构、建筑、巡检点、人员姓名与全部记录均为虚构合成，不含真实生产数据、个人信息、有效凭证或无权对外交付的第三方内容；以 **MIT** 授权发布，明确覆盖 AI 模型训练、评测与改写加工（非独占）。

## 2. 需求与任务来源

| 项目 | 来源 | 获取方式 |
| --- | --- | --- |
| 客户需求、5 条验收标准、预算 | ClawHunt 公开任务 **#22429**（客户代发 B5 跨端适配 · Electron 桌面端 · 专家，标题内子项号 #13416） | `GET /api/v1/problems/22429`，原始快照见 `evidence/problem-22429.json` |
| 题目范围与验收口径 | 平台正文的「每题须含」「权利与合规」「竞标请提供」 | 同上；映射见表 4 |
| 同系列可参考的公开交付 | 本账号公开题包 `clawhunt-22519-qimu-housekeeping`（Nest.js + Angular 跨端适配）、`clawhunt-22510-dukou-toolshed`（SvelteKit 跨端适配）、`clawhunt-22411-studyroom-crossdevice`（FastAPI + React 跨端适配） | GitHub `laisy25/*`；仅作系列一致性参考，本包不复制其代码、数据或文案 |

## 3. 素材逐项来源与授权

| 素材 | 位置 | 来源 | 授权 / 合规 |
| --- | --- | --- | --- |
| 题目说明（v1 现状、v2 契约、验收、边界） | `TASK.md` | 原创撰写 | MIT；覆盖训练/评测/改写 |
| 虚构品牌「檐下 · 古建巡检档案台」、古城保护研究所 | `task/workspace/data/catalog.json`、`TASK.md` | 原创虚构 | MIT；非真实机构/产品 |
| 6 处建筑、14 个巡检点目录 | `task/workspace/data/catalog.json`（`solution/`、`alternate/` 复制同一目录） | 原创合成 | MIT；建筑名/地址为虚构 |
| 12 条演示记录（`R-2026-001…012`） | `task/workspace/data/seed.json`（v1 格式）、`solution/data/seed.json`、`alternate/data/seed.json`（v2 格式） | 原创合成；巡检人 6 个虚构姓名 | MIT；无真实个人 |
| 18 条隐藏 v1 存量夹具（`R-7-001…018`） | `verifier/fixtures/legacy-v1-store.json` | 原创合成，由 `scripts/make_fixtures.mjs` 确定性生成 | MIT；与演示数据独立 |
| 隐藏导入包 / 冲突 / 墓碑 / 坏包夹具 | `verifier/lib/fixtures.mjs` 运行时确定性构造 | 原创合成 | MIT；与演示数据独立 |
| 初始 workspace（v1 Electron 应用 + 10 项回归） | `task/workspace/` | 原创实现（Electron 45.8.2 + 原生 JS/CSS） | MIT |
| 参考解（v2） | `solution/`（`src/main.js`、`platform.js`、`store.js`、`records.js`、`sync.js`、`menu.js`、`preload.js`、`renderer/*`、14 项纯逻辑自测） | 原创实现 | MIT |
| 独立替代实现（v2） | `alternate/`（追加日志持久化 + DOM API 渲染 + 独立校验/菜单/合并实现） | 原创实现；用于验证「不同正确实现均通过」 | MIT |
| 负例 | `negative/{partial,hack,empty}` | 原创构造（缺功能 / 假成功 / 空壳） | MIT |
| 黑盒 verifier | `verifier/`（7 组 62 项 + 隐藏夹具） | 原创实现；不读候选源码 | MIT |
| 复核与变异探针 | `docs/VERIFIER_REVIEW.md`（独立子智能体复核） | 本交付内独立复核 | MIT；非外部人工签署，见 §5 |
| 截图与实跑证据 | `evidence/screenshots/`、`evidence/*.json|txt` | 本机实跑 `capturePage()` / verifier / pytest | 真实运行产物 |
| 许可证 | `LICENSE` | MIT 标准文本 | 覆盖本包全部原创内容 |

**无外部素材**：没有第三方图片、字体、音频、视频、图标包或文案；界面仅使用系统中文字体与 Unicode 字符（`檐`、`◐`/`◑`、`←`、`＋`、`⌘` 等），不随包分发字体文件；无外链资源、无 CDN、无遥测。

## 4. 第三方依赖与许可证

依赖**不随仓库分发**，由 `npm install` 从 npm registry 获取（版本锁定在 `package-lock.json`）：

| 依赖 | 版本 | 用途 | 许可证 | 备注 |
| --- | --- | --- | --- | --- |
| `electron` | 45.8.2 | 桌面运行时（v1/v2/替代/负例/verifier 共用） | MIT；二进制内含 Chromium（BSD-style 等）与 Node（MIT） | 安装后在 `node_modules/electron/dist/`；Electron 再分发时随附 `LICENSES.chromium.html` 与 `LICENSE`（未修改、未再分发） |
| `playwright-core` | 1.66.1 | 仅测试/验收驱动 Electron（`_electron.launch`） | Apache-2.0 | 不进应用运行时；不下载浏览器 |
| `npm` 传递依赖（20 个包） | 见 `package-lock.json` | 安装/工作区管理 | MIT / ISC / Apache-2.0 / BSD 等 | 仅开发期，不随包分发 |

本包仓库**不包含** `node_modules/`（`.gitignore` 排除）；`package-lock.json` 记录完整依赖树与 integrity。

## 5. 来源可追溯与可复现

- **夹具可重建**：`node scripts/make_fixtures.mjs` 从 `scripts/make_fixtures.mjs` 内的显式表重建 18 条 v1 存量与空库夹具；隐藏导入包由 `verifier/lib/fixtures.mjs` 的确定性函数构造（无随机数）。
- **证据可复跑**：`node scripts/run_matrix.mjs`（矩阵）与 `node scripts/run_evidence.mjs`（截图/自测/环境）可重复生成 `evidence/`；`python -m pytest tests -q` 复跑交付验收测试。
- **版本**：仓库 tag `v1.0` 对应交付快照（作者与提交哈希见 `README.md` 与 `evidence/env.txt`）。

## 6. 独立复核声明（如实边界）

- verifier 由**作者**设计实现；另由一名**独立子智能体**（未参与题面/参考解/替代实现/verifier 编写，仅拿到 `TASK.md`、`verifier/` 与候选副本）做独立复核：逐条审阅 62 项断言与隐藏夹具、运行**变异探针**（对参考解注入缺陷，验证 verifier 能抓住）与**合规探针**（改变实现方式但保持契约，验证不会误杀）。发现与处置见 `docs/VERIFIER_REVIEW.md`。
- **不含外部工程师人工署名/第三方审计**。若买方需要外部人工复核签署，可在验收阶段由第三方按 `verifier/README.md` 独立复跑并签署，费用另计（不在本报价内）。
- 不以「独立子智能体」或「开放仓库」冒充外部人工鉴证；可核证据链为：完整 git 历史 + `evidence/` 原始输出 + 可复跑脚本 + 可重建夹具。

## 7. 合规红线条目自查

- 无真实生产数据：所有记录、建筑、地址、巡检人均为合成（`catalog.json`、`seed.json`、`legacy-v1-store.json` 可逐条核对）。
- 无个人信息（PII）：姓名均为虚构常见名，不含手机号、邮箱、身份证、住址、照片、生物特征；`about` 与日志不含用户信息。
- 无有效凭证：仓库不含 API Key、Token、Cookie、私钥、证书、账号密码；`evidence/problem-22429.json` 为公开任务信息（不含凭证）。
- 无第三方版权内容：无引用书籍/论文/歌词/图片/字体/代码片段；全部文案与实现原创。
- 授权覆盖 AI 训练、评测与改写加工：MIT 允许使用、复制、修改、合并、发布、分发、再许可与销售，仅需保留版权与许可声明；非独占。
- 数据与模型训练用途：演示/夹具数据不含任何来自真实用户的行为轨迹或生产日志。

## 8. 相关作品（同账号公开）

- `clawhunt-22519-qimu-housekeeping` — 栖木山居 · Nest.js + Angular 跨端适配题（v1→v2，公开）。
- `clawhunt-22510-dukou-toolshed` — 渡口工具站 · SvelteKit 全栈跨端适配题（公开）。
- `clawhunt-22411-studyroom-crossdevice` — 松间书房 · FastAPI + React 跨端适配题（公开）。
- 本包：`clawhunt-22429-yanxia-electron` — 檐下 · Electron 桌面端跨端适配题（公开）。
