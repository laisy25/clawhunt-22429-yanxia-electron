# 檐下 #22429 交付验收测试（pytest；只读检查 + 证据一致性 + 少量可复跑冒烟，约 3s）
# 运行：仓库根目录 `python -m pytest tests -q`
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def load_json(rel: str):
    return json.loads(read(rel))


def check_group_counts():
    counts = {}
    for f in sorted((ROOT / "verifier" / "checks").glob("g*.mjs")):
        ids = re.findall(r"id:\s*'(G\d-\d{2})'", f.read_text(encoding="utf-8"))
        counts[f.name[:2].upper()] = ids
    return counts


# ── AC1：一道完整的 Electron 桌面端·跨端适配题：任务说明 / 初始 workspace / 参考解 / verifier 齐全 ──


def test_ac1_four_parts_complete():
    task = read("TASK.md")
    for marker in ["## 0.", "## 1.", "## 2.", "## 3.", "## 4."]:
        assert marker in task, f"TASK.md 缺少章节 {marker}"
    for phrase in ["初始 workspace", "参考解", "verifier", "EAVES_PLATFORM", "EAVES_TEST_HIDDEN", "eaves://record/", "E_BUNDLE_PARSE", "62/62"]:
        assert phrase in task, f"TASK.md 缺少关键约定：{phrase}"

    # 初始 workspace（v1）：可独立启动的 Electron 应用 + 10 项回归
    for rel in [
        "task/workspace/package.json", "task/workspace/src/main.js", "task/workspace/src/preload.js",
        "task/workspace/src/renderer/index.html", "task/workspace/src/renderer/app.js", "task/workspace/src/renderer/styles.css",
        "task/workspace/data/catalog.json", "task/workspace/data/seed.json", "task/workspace/tests/v1.test.mjs", "task/workspace/README.md",
    ]:
        assert (ROOT / rel).exists(), f"缺少初始 workspace 文件 {rel}"

    # 参考解（v2）
    for rel in [
        "solution/package.json", "solution/src/main.js", "solution/src/platform.js", "solution/src/time.js",
        "solution/src/records.js", "solution/src/sync.js", "solution/src/store.js", "solution/src/menu.js", "solution/src/preload.js",
        "solution/src/renderer/index.html", "solution/src/renderer/app.js", "solution/src/renderer/styles.css",
        "solution/data/seed.json", "solution/tests/v1.test.mjs", "solution/tests/v2.test.mjs",
    ]:
        assert (ROOT / rel).exists(), f"缺少参考解文件 {rel}"

    # 替代实现 + 负例
    for rel in ["alternate/src/main.js", "alternate/src/preload.js", "alternate/src/renderer/app.js", "alternate/tests/v1.test.mjs",
                "negative/partial/src/main.js", "negative/hack/src/main.js", "negative/empty/src/main.js"]:
        assert (ROOT / rel).exists(), f"缺少 {rel}"

    # verifier：7 组 62 项，入口/驱动/夹具齐全
    for rel in ["verifier/run_verifier.mjs", "verifier/README.md", "verifier/lib/harness.mjs", "verifier/lib/flow.mjs",
                "verifier/lib/fixtures.mjs", "verifier/fixtures/legacy-v1-store.json", "verifier/fixtures/legacy-empty-v1-store.json"]:
        assert (ROOT / rel).exists(), f"缺少 verifier 文件 {rel}"
    groups = check_group_counts()
    flat = [cid for ids in groups.values() for cid in ids]
    assert len(flat) == 62, f"verifier 检查数 {len(flat)}，期望 62"
    assert len(set(flat)) == 62, "检查 id 存在重复"
    assert {k: len(v) for k, v in groups.items()} == {"G1": 10, "G2": 13, "G3": 8, "G4": 11, "G5": 10, "G6": 6, "G7": 4}
    # README 列出全部 62 项
    readme_ids = set(re.findall(r"G\d-\d{2}", read("verifier/README.md")))
    assert readme_ids == set(flat), f"verifier/README.md 与实际检查不一致：缺 {sorted(set(flat) - readme_ids)}"

    # 固定目录与演示数据规模
    catalog = load_json("task/workspace/data/catalog.json")
    assert len(catalog["sites"]) == 6 and len(catalog["checkpoints"]) == 14
    v1_seed = load_json("task/workspace/data/seed.json")
    v2_seed = load_json("solution/data/seed.json")
    assert v1_seed["schema"] == 1 and len(v1_seed["records"]) == 12
    assert len(v2_seed["records"]) == 12
    assert sorted(r["id"] for r in v1_seed["records"]) == sorted(r["id"] for r in v2_seed["records"])
    # 映射一致性：v2 种子 cpId→checkpointId、时间 UTC
    v1_by_id = {r["id"]: r for r in v1_seed["records"]}
    for r in v2_seed["records"]:
        old = v1_by_id[r["id"]]
        assert r["checkpointId"] == old["cpId"]
        assert r["inspectedAt"].endswith("Z") and r["updatedAt"].endswith("Z")
        assert r["revision"] == 1 and r["deleted"] is False


# ── AC2：环境能独立启动并稳定复现 ──


def test_ac2_reproducible_environment():
    pkg = load_json("package.json")
    deps = pkg["devDependencies"]
    assert deps["electron"] == "45.8.2" and deps["playwright-core"] == "1.66.1", "依赖必须精确锁版本"
    assert (ROOT / "package-lock.json").exists(), "缺少 package-lock.json"
    scripts = pkg["scripts"]
    for key in ["start", "test:v1", "test:solution", "verify", "test:delivery"]:
        assert key in scripts, f"package.json 缺少脚本 {key}"
    assert "electron" in scripts["verify"] or "run_verifier" in scripts["verify"]

    env = read("evidence/env.txt")
    for marker in ["node:", "electron: 45.8.2", "playwright-core: 1.66.1", "python:", "pytest:", "os:"]:
        assert marker in env, f"evidence/env.txt 缺少 {marker}"

    # 参考解两次独立全量运行均 62/62；证据落盘
    for name in ["reference", "reference-rerun"]:
        rep = load_json(f"evidence/{name}.json")
        assert rep["resolved"] is True and rep["passed"] == 62 and rep["total"] == 62, f"{name} 未 62/62"
        txt = read(f"evidence/{name}.txt")
        assert "SCORE: 62/62" in txt and "RESOLVED: true" in txt
        assert all(c["status"] == "PASS" for g in rep["groups"] for c in g["checks"])

    # 自测输出：v1 10 项、参考解 10+14 项、替代 10 项
    for name, expected in [("starter-v1-tests", "pass 10"), ("reference-selftests", "pass 24"), ("alternate-v1-tests", "pass 10")]:
        txt = read(f"evidence/{name}.txt")
        assert expected in txt and "fail 0" in txt, f"{name} 自测摘要不符（期望 {expected} / fail 0）"

    # 启动脚本具备环境清理（ELECTRON_RUN_AS_NODE）与数据目录/平台注入
    launch = read("scripts/launch.mjs")
    for marker in ["ELECTRON_RUN_AS_NODE", "--user-data-dir", "EAVES_PLATFORM", "--no-sandbox"]:
        assert marker in launch
    # 任务边界如实声明：无 Docker/CI/云账号依赖
    task = read("TASK.md")
    assert "无 Docker" in task and "云账号" in task and "真机走查" in task
    assert not (ROOT / ".github" / "workflows").exists(), "不应依赖 CI 运行记录"


# ── AC3：verifier 由工程师独立设计复核，覆盖功能与回归，含正确性检查，适用时含性能/交互 ──


def test_ac3_verifier_quality():
    check_text = "\n".join(p.read_text(encoding="utf-8") for p in sorted((ROOT / "verifier" / "checks").glob("*.mjs")))
    check_text += "\n" + read("verifier/lib/harness.mjs") + "\n" + read("verifier/lib/flow.mjs")
    # 覆盖维度：v1 回归 / 菜单与生命周期 / 迁移 / 合并 / 响应式与焦点 / 安全 / 进程
    markers = {
        "v1 回归": ["R-2026-012", "submit-btn", "archive-btn"],
        "菜单/角色/快捷键": ["getMenuItemById", "CmdOrCtrl+N", "selectall", "open-url"],
        "生命周期/窗口": ["waitExit", "setSize", "getBounds", "getAllDisplays", "nativeTheme"],
        "迁移": ["eaves-store.json", "R-7-00", "R-7-018"],
        "导出/导入/合并": ["E_BUNDLE_PARSE", "E_BUNDLE_SCHEMA", "E_BUNDLE_RECORD", "E_BUNDLE_DUP", "tie", "stale", "eaves-export.eaves"],
        "响应式/无障碍/性能": ["dataset.layout", "getBoundingClientRect", "aria-modal", "reducedMotion", "aria-live", "preventDefault"],
        "安全": ["getLastWebPreferences", "Content-Security-Policy", "window.open", "location.href", "sandbox"],
        "单实例/深链": ["second-instance", "spawnInstance", "eaves://record/", "open-url"],
    }
    for label, needles in markers.items():
        for needle in needles:
            assert needle in check_text, f"verifier 未覆盖维度「{label}」的检查点 {needle}"

    # 不读候选源码：checks / harness 的 readFileSync 只允许读导出包、快照文件、夹具与自身临时文件
    forbidden = ["target", "src/", "renderer", "main.js", "preload", "solution", "alternate", "workspace"]
    for f in sorted((ROOT / "verifier" / "checks").glob("*.mjs")):
        src = f.read_text(encoding="utf-8")
        # 允许 G3 在自身临时 userData 里改写 v1 存量（验证“v2 存在后忽略 v1”），但任何读写都不得指向候选源码
        for m in re.finditer(r"(?:readFileSync|writeFileSync)\(([^)]*)\)", src):
            arg = m.group(1)
            assert not any(bad in arg for bad in forbidden), f"{f.name} 读写了候选文件：{arg}"
    harness = read("verifier/lib/harness.mjs")
    assert "getLastWebPreferences" not in harness
    reads = re.findall(r"readFileSync\(([^)]*)\)", harness)
    assert reads, "harness 应有导出包读取"
    assert every_no_candidate_source(reads), f"harness 读取了候选源码：{reads}"
    # runner 只检查 package.json 存在，不读取候选实现
    runner = read("verifier/run_verifier.mjs")
    assert "package.json" in runner and "src/" not in runner and "renderer" not in runner

    # 独立复核报告与探针证据
    review = read("docs/VERIFIER_REVIEW.md")
    assert len(review) >= 2500, "独立复核报告过短"
    for marker in ["独立", "复核", "变异", "合规", "P0", "MUT-01", "CMP-01"]:
        assert marker in review, f"复核报告缺少标记 {marker}"
    muts = sorted(set(re.findall(r"MUT-(\d+)", review)), key=int)
    cmps = sorted(set(re.findall(r"CMP-(\d+)", review)), key=int)
    assert len(muts) >= 8, f"变异探针仅 {len(muts)} 个，要求 ≥8"
    assert len(cmps) >= 2, f"合规探针仅 {len(cmps)} 个，要求 ≥2"

    probes = read("evidence/review-probes.txt")
    caught = re.findall(r"^MUT-\d+.*caught=yes", probes, flags=re.M)
    missed = re.findall(r"^MUT-\d+.*caught=no", probes, flags=re.M)
    assert len(caught) >= 8, f"抓到缺陷的变异探针仅 {len(caught)} 条（要求 ≥8）"
    assert len(missed) == 0, f"存在漏抓变异探针 {len(missed)} 条，必须修复 verifier 后复测"
    compliance = read("evidence/review-compliance.txt")
    ok_cmp = re.findall(r"^CMP-\d+.*RESOLVED: true", compliance, flags=re.M)
    killed = re.findall(r"^CMP-\d+.*killed=yes", compliance, flags=re.M)
    assert len(ok_cmp) >= 2, f"通过的合规探针仅 {len(ok_cmp)} 条（要求 ≥2）"
    assert len(killed) == 0, f"存在被误杀的合规探针 {len(killed)} 条，必须修复 verifier 后复测"

    # 隐藏夹具独立、确定性：重跑生成脚本后夹具哈希不变
    fixtures = ["verifier/fixtures/legacy-v1-store.json", "verifier/fixtures/legacy-empty-v1-store.json"]
    before = {f: sha256(ROOT / f) for f in fixtures}
    subprocess.run([shim_node(), "scripts/make_fixtures.mjs"], cwd=ROOT, check=True, capture_output=True, encoding="utf-8", errors="replace", timeout=60)
    after = {f: sha256(ROOT / f) for f in fixtures}
    assert before == after, "夹具重生成不确定（哈希变化）"
    legacy = load_json("verifier/fixtures/legacy-v1-store.json")
    assert legacy["schema"] == 1 and len(legacy["records"]) == 18
    assert all(r["id"].startswith("R-7-") for r in legacy["records"])
    assert all(not r["id"].startswith("R-2026-") for r in legacy["records"])
    assert "R-Z9Q8-" in read("verifier/lib/fixtures.mjs")


def every_no_candidate_source(reads) -> bool:
    for item in reads:
        if any(bad in item for bad in ["target", "src/", "renderer", "main.js", "preload", "solution", "alternate", "workspace"]):
            return False
    return True


def shim_node() -> str:
    return "node"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


# ── AC4：不完整实现与规避测试不通过；不同正确实现均通过 ──


def test_ac4_negatives_fail_alt_passes():
    matrix = {row["name"]: row for row in load_json("evidence/matrix.json")}
    assert set(matrix) == {"reference", "reference-rerun", "alternate", "starter", "partial", "hack", "empty"}

    def groups(name):
        return {g["id"]: g for g in matrix[name]["groups"]}

    # 不同正确实现均通过：参考解 + 独立替代实现（不同持久化/渲染/API）均 62/62
    for name in ["reference", "reference-rerun", "alternate"]:
        row = matrix[name]
        assert row["resolved"] is True and row["passed"] == 62 and row["total"] == 62, f"{name} 未 62/62"
    alt = groups("alternate")
    assert all(g["passed"] == g["total"] for g in alt.values())
    # 替代实现与参考解的内部实现确实不同
    alt_main = read("alternate/src/main.js")
    ref_main = read("solution/src/main.js")
    ref_store = read("solution/src/store.js")
    assert "journal.ndjson" in alt_main and "eaves-v2.json" not in alt_main, "替代实现应使用追加日志持久化"
    assert "eaves-v2.json" in ref_store, "参考解应使用快照存储"
    assert "eavesApi" in read("alternate/src/preload.js") and "eavesApi" not in read("solution/src/preload.js")
    assert ref_main != alt_main

    # v1 初始 workspace：仅保留 v1 功能与自测；v2 契约（导出/修订号/墓碑/迁移/深链）不满足
    # 注：G1 在 v1 既有功能路径上叠加了 v2 的 revision/updatedAt/墓碑导出断言，v1 无导出 → G1 6/10；v1 自带 10 项回归另见 evidence/starter-v1-tests.txt（10 passed）
    starter = matrix["starter"]
    assert starter["resolved"] is False and 12 <= starter["passed"] < 30
    sg = groups("starter")
    assert 5 <= sg["G1"]["passed"] <= 7, "v1 初始应只过 G1 的无导出回归项（6/10）"
    assert sg["G4"]["passed"] == 0 and sg["G7"]["passed"] == 0
    assert sg["G3"]["passed"] <= 6

    # 不完整实现（partial）：缺迁移/正确合并/深链 → 必须被相应组拦下
    partial = matrix["partial"]
    assert partial["resolved"] is False and 38 <= partial["passed"] <= 52
    pg = groups("partial")
    # partial 保留 G1 绝大多数行为，但物理删除（缺墓碑）会被 G1-09 抓下，G1-10 因前置失败级联 → G1 ≤ 9、总 43/62
    assert 8 <= pg["G1"]["passed"] <= 10 and pg["G5"]["passed"] == 10 and pg["G6"]["passed"] == 6
    assert "G1-09" in [c["id"] for c in load_json("evidence/partial.json")["groups"][0]["checks"] if c["status"] == "FAIL"], "partial 的物理删除必须被本地删除墓碑断言抓下"
    assert pg["G3"]["passed"] == 0, "缺迁移的 partial 不应通过任何迁移检查"
    assert pg["G4"]["passed"] <= 8, "朴素覆盖式合并的 partial 不应通过合并检查"
    assert pg["G2"]["passed"] >= 12
    assert pg["G7"]["passed"] == 0, "未实现深链的 partial 不应通过单实例/深链检查"

    # 规避测试（hack）：假迁移（写演示数据）+ 假导入成功 → 必须失败
    hack = matrix["hack"]
    assert hack["resolved"] is False and 40 <= hack["passed"] <= 50
    hg = groups("hack")
    assert hg["G1"]["passed"] == 10 and hg["G6"]["passed"] == 6 and hg["G7"]["passed"] == 4
    assert hg["G3"]["passed"] == 0, "假迁移不应通过迁移检查"
    assert hg["G4"]["passed"] <= 4, "假导入不应通过合并/校验检查"
    assert hg["G5"]["passed"] <= 9, "假导入应在 G5-07 的导入错误 role=alert 断言上失败"
    hack_fail = [c["id"] for g in load_json("evidence/hack.json")["groups"] for c in g["checks"] if c["status"] == "FAIL"]
    assert "G4-08" in hack_fail and "G4-03" in hack_fail, "假导入必须在坏包与合并报告检查上失败"

    # 空壳：0/62
    empty = matrix["empty"]
    assert empty["resolved"] is False and empty["passed"] == 0 and empty["total"] == 62

    # 证据矩阵表格与 JSON 一致
    md = read("evidence/matrix.md")
    for name in matrix:
        assert f"| {name} |" in md, f"matrix.md 缺少 {name}"
    assert "**62/62**" in md and "**0/62**" in md


# ── AC5：附来源与授权说明 ──


def test_ac5_sources_and_license():
    license_text = read("LICENSE")
    assert license_text.startswith("MIT License") and "Copyright (c)" in license_text
    src = read("SOURCE_AND_LICENSE.md")
    for marker in ["MIT", "AI 模型训练", "评测", "改写", "虚构", "无真实生产数据", "个人信息", "凭证", "第三方", "electron", "playwright-core", "Apache-2.0", "独立复核", "外部工程师人工署名"]:
        assert marker in src, f"SOURCE_AND_LICENSE.md 缺少 {marker}"
    assert "clawhunt-22519" in src and "clawhunt-22510" in src and "clawhunt-22411" in src

    # 数据无真实 PII / 凭证：扫描数据与夹具中的邮箱、手机号、身份证样式
    data_files = [
        "task/workspace/data/catalog.json", "task/workspace/data/seed.json", "solution/data/seed.json",
        "alternate/data/seed.json", "verifier/fixtures/legacy-v1-store.json",
    ]
    blob = "\n".join(read(f) for f in data_files)
    assert not re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", blob), "数据中出现邮箱样式文本"
    assert not re.search(r"(?<!\d)1[3-9]\d{9}(?!\d)", blob), "数据中出现手机号样式文本"
    assert not re.search(r"(?<!\d)\d{17}[\dXx](?!\d)", blob), "数据中出现身份证样式文本"
    # 仓库（不含 node_modules/.tmp/evidence 截图）无凭证字面量
    skip_dirs = {"node_modules", ".tmp", ".git", "__pycache__", ".pytest_cache"}
    pattern = re.compile(r"(sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)")
    for path in ROOT.rglob("*"):
        if not path.is_file():
            continue
        if any(part in skip_dirs for part in path.parts):
            continue
        if path.suffix.lower() in {".png", ".jpg", ".jpeg", ".gif", ".ico", ".woff", ".woff2", ".lock"}:
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        if pattern.search(text):
            raise AssertionError(f"疑似凭证字面量：{path.relative_to(ROOT)}")

    # 演示/隐藏夹具/测试员姓名均为虚构；仓库无外链资源引用（截图与文档链接除外）
    for rel in ["solution/src/renderer/index.html", "alternate/src/renderer/index.html", "task/workspace/src/renderer/index.html"]:
        html = read(rel)
        assert not re.search(r'(?:src|href)\s*=\s*["\']https?://', html), f"{rel} 引用了外链资源"


# ── 契约一致性：verifier 断言的钩子/菜单/错误码必须在 TASK.md 有明示（防过拟合） ──


def test_contract_spec_consistency():
    task = read("TASK.md")
    verifier_src = ""
    for rel in ["verifier/lib/harness.mjs", "verifier/lib/flow.mjs", "verifier/lib/fixtures.mjs"] + [str(p.relative_to(ROOT)) for p in sorted((ROOT / "verifier" / "checks").glob("*.mjs"))]:
        verifier_src += "\n" + read(rel)

    ids = set()
    for m in re.finditer(r"data-testid=\\?[\"']([a-z0-9-]+)\\?[\"']", verifier_src):
        ids.add(m.group(1))
    for m in re.finditer(r"\btid\('([a-z0-9-]+)'\)", verifier_src):
        ids.add(m.group(1))
    for m in re.finditer(r"\b(?:text|waitText|waitTextIncludes|waitResultCount|visible|disabled)\((?:page|\w+), '([a-z0-9-]+)'", verifier_src):
        ids.add(m.group(1))
    for m in re.finditer(r"\[data-testid=\"([a-z0-9-]+)\"\]", verifier_src):
        ids.add(m.group(1))
    for m in re.finditer(r"\bnum\('([a-z0-9-]+)'\)", verifier_src):
        ids.add(m.group(1))

    dynamic = {i for i in ids if i.startswith("record-row-") or i.startswith("conflict-item-")}
    static = sorted(ids - dynamic)
    missing = [i for i in static if i not in task]
    assert not missing, f"verifier 使用了 TASK.md 未声明的 data-testid：{missing}"
    # 动态族与模板化 testid 也必须在 TASK 明示
    for marker in ["record-row-<id>", "conflict-item-<id>", "shortcut-new", "shortcut-search", "shortcut-import", "shortcut-export", "shortcut-help", "shortcut-esc",
                   "import-received", "import-added", "import-updated", "import-unchanged", "import-deleted", "import-conflicts", "conflict-list", "conflict-none"]:
        assert marker in task, f"TASK.md 未声明 {marker}"
    # 菜单 id 与错误码
    menu_ids = set(re.findall(r"'(file-[a-z]+|view-[a-z-]+|help-[a-z]+)'", verifier_src))
    for mid in sorted(menu_ids):
        assert mid in task, f"TASK.md 未声明菜单项 id {mid}"
    for code in ["E_BUNDLE_PARSE", "E_BUNDLE_SCHEMA", "E_BUNDLE_RECORD", "E_BUNDLE_DUP"]:
        assert code in task and code in verifier_src, f"错误码 {code} 未在 TASK/verifier 对齐"
    # 关键阈值/契约数字
    for marker in ["≥ 1180", "821–1179", "≤ 820", "44px", "≥ 70px", "≤ 28px", "800ms", "600ms", "0.05s", "360", "560"]:
        assert marker in task, f"TASK.md 缺少阈值约定 {marker}"


# ── 证据矩阵与输出一致 ──


def test_evidence_matrix_consistency():
    matrix = load_json("evidence/matrix.json")
    assert len(matrix) == 7
    for row in matrix:
        assert (ROOT / "evidence" / f"{row['name']}.txt").exists()
        assert (ROOT / "evidence" / f"{row['name']}.json").exists()
        rep = load_json(f"evidence/{row['name']}.json")
        assert rep["passed"] == row["passed"] and rep["total"] == 62 and rep["resolved"] == row["resolved"]
        assert sum(g["passed"] for g in rep["groups"]) == rep["passed"]
        assert row["passed"] == sum(g["passed"] for g in row["groups"])
    md = read("evidence/matrix.md")
    for row in matrix:
        assert re.search(rf"\|\s*{re.escape(row['name'])}\s*\|", md), f"matrix.md 缺 {row['name']}"
        assert f"{row['passed']}/{row['total']}" in md
    # 交付验收测试自身摘要（evidence/tests.txt 由 run 脚本写入；允许先于/后于本测试生成）
    if (ROOT / "evidence" / "tests.txt").exists():
        t = read("evidence/tests.txt")
        m = re.search(r"(\d+) passed", t)
        assert m and int(m.group(1)) >= 12, "evidence/tests.txt 的 passed 数不足"
        assert "failed" not in t


def test_starter_v1_is_windows_only_and_keeps_ten_regressions():
    main = read("task/workspace/src/main.js")
    assert "minWidth: 1120" in main and "EAVES_PLATFORM" not in main and "requestSingleInstanceLock" not in main
    assert "accelerator: 'Ctrl+N'" in main and "CmdOrCtrl" not in main
    assert "app.quit()" in main  # window-all-closed 一律退出
    assert "eaves-store.json" in main and "schema: 1" in main
    renderer = read("task/workspace/src/renderer/app.js")
    assert "data-layout" not in renderer and "importBundle" not in renderer and "eaves://" not in renderer
    tests = read("task/workspace/tests/v1.test.mjs")
    assert len(re.findall(r"^test\('", tests, flags=re.M)) == 10, "v1 回归必须恰好 10 项"
    ev = read("evidence/starter-v1-tests.txt")
    assert "pass 10" in ev and "fail 0" in ev
    # 说明文档如实标注 v1 缺陷
    ws_readme = read("task/workspace/README.md")
    for marker in ["仅 Windows", "10 项", "eaves-store.json", "EAVES_TEST_HIDDEN"]:
        assert marker in ws_readme, f"workspace README 缺少 {marker}"


def test_solution_and_alternate_are_different_implementations():
    # 存储：快照 vs 追加日志
    assert "eaves-v2.json" in read("solution/src/store.js") and "journal.ndjson" in read("alternate/src/main.js")
    assert not (ROOT / "alternate" / "src" / "store.js").exists()
    # 渲染：innerHTML 模板 vs DOM API
    sol_renderer = read("solution/src/renderer/app.js")
    alt_renderer = read("alternate/src/renderer/app.js")
    assert "innerHTML" in sol_renderer and "innerHTML" not in alt_renderer
    assert "createElement" in alt_renderer
    assert sol_renderer != alt_renderer and len(sol_renderer) > 500 and len(alt_renderer) > 500
    # API / IPC 命名不同
    assert "contextBridge.exposeInMainWorld('eaves'" in read("solution/src/preload.js")
    assert "contextBridge.exposeInMainWorld('eavesApi'" in read("alternate/src/preload.js")
    assert "eaves:event" in read("alternate/src/main.js") and "eaves:event" not in read("solution/src/main.js")
    # CSS 视觉/类名不同
    assert read("solution/src/renderer/styles.css") != read("alternate/src/renderer/styles.css")
    # 但两者共享同一外部契约（data-testid 集合一致）
    sol_ids = set(re.findall(r'data-testid="([a-z0-9-]+)"', read("solution/src/renderer/index.html")))
    alt_ids = set(re.findall(r'data-testid="([a-z0-9-]+)"', read("alternate/src/renderer/index.html")))
    assert sol_ids == alt_ids, f"两实现 testid 集合不一致：{sorted(sol_ids ^ alt_ids)}"
    # 参考解 v2 自测 14 项全部覆盖核心逻辑
    v2_tests = read("solution/tests/v2.test.mjs")
    assert len(re.findall(r"^test\('", v2_tests, flags=re.M)) == 14
    for marker in ["mergeRecords", "migrateV1Record", "validateBundleText", "applySubmit", "applyDelete", "resolveProfile", "buildExport"]:
        assert marker in v2_tests, f"v2 自测缺少 {marker}"


def test_verifier_runner_and_repo_hygiene():
    # 用法错误 → 退出码 2（不启动 Electron）
    r1 = subprocess.run(["node", "verifier/run_verifier.mjs"], cwd=ROOT, capture_output=True, encoding="utf-8", errors="replace", timeout=30)
    assert r1.returncode == 2 and "用法" in ((r1.stdout or "") + (r1.stderr or ""))
    r2 = subprocess.run(["node", "verifier/run_verifier.mjs", "--target", "no-such-dir-xyz"], cwd=ROOT, capture_output=True, encoding="utf-8", errors="replace", timeout=30)
    assert r2.returncode == 2
    # 仓库卫生
    gi = read(".gitignore")
    for marker in ["node_modules/", ".tmp/"]:
        assert marker in gi
    for rel in ["README.md", "TASK.md", "SOURCE_AND_LICENSE.md", "LICENSE", "pytest.ini", "docs/VERIFIER_REVIEW.md"]:
        assert (ROOT / rel).exists(), f"缺少 {rel}"
    readme = read("README.md")
    for marker in ["npm install", "npm run test:v1", "run_verifier.mjs", "62/62", "docs/VERIFIER_REVIEW.md", "evidence/matrix.md"]:
        assert marker in readme, f"README.md 缺少 {marker}"
    # 截图 ≥ 8 张
    shots = sorted((ROOT / "evidence" / "screenshots").glob("*.png"))
    assert len(shots) >= 8, f"截图仅 {len(shots)} 张"
    for shot in shots:
        assert shot.stat().st_size > 5000, f"截图过小（疑似空白）：{shot.name}"
    # 任务号/仓库名一致
    pkg = load_json("package.json")
    assert "22429" in pkg["name"] or "22429" in pkg["description"]
    assert "22429" in read("TASK.md") or "Electron" in read("TASK.md")


def test_evidence_artifacts_and_review_ledger():
    # 任务快照：5 条验收、预算、标题
    snap = load_json("evidence/problem-22429.json")
    assert snap["id"] == 22429 and "Electron" in snap["title"] and "桌面端" in snap["title"]
    assert len(re.findall(r"^\d+\.", snap["acceptance_criteria"], flags=re.M)) == 5
    assert int(snap["escrow_amount"]) == 11000 or int(snap["reference_price"]) == 11000

    # 截图：13 张、非空白、覆盖参考/替代/初始/关键界面
    shots = {p.name: p.stat().st_size for p in (ROOT / "evidence" / "screenshots").glob("*.png")}
    assert len(shots) >= 13
    for need in ["reference-wide-light.png", "reference-wide-dark.png", "reference-medium-drawer.png", "reference-compact-detail.png",
                 "reference-compact-360.png", "reference-import-report.png", "reference-shortcuts.png", "reference-darwin-titlebar.png",
                 "alternate-wide.png", "alternate-compact-detail.png", "starter-v1-wide.png"]:
        assert need in shots and shots[need] > 20000, f"缺少或过小截图 {need}"
    # PNG 魔数校验（非空壳文件）
    for name in list(shots)[:4]:
        assert (ROOT / "evidence" / "screenshots" / name).read_bytes()[:8] == b"\x89PNG\r\n\x1a\n"

    # 独立复核账本：19 变异全抓到、0 漏抓；4 合规全通过、0 误杀
    probes = read("evidence/review-probes.txt")
    compliance = read("evidence/review-compliance.txt")
    caught = re.findall(r"^MUT-\d+.*caught=yes", probes, flags=re.M)
    missed = re.findall(r"^MUT-\d+.*caught=no", probes, flags=re.M)
    assert len(caught) == 19 and len(missed) == 0, f"变异探针账本不一致：caught={len(caught)} missed={len(missed)}"
    assert "MUT-19" in probes and "G6-01" in probes
    assert "最终结果：19/19 抓到" in probes
    ok_cmp = re.findall(r"^CMP-\d+.*RESOLVED: true", compliance, flags=re.M)
    killed = re.findall(r"^CMP-\d+.*killed=yes", compliance, flags=re.M)
    assert len(ok_cmp) == 4 and len(killed) == 0, f"合规探针账本不一致：ok={len(ok_cmp)} killed={len(killed)}"
    assert "最终结果：4/4 通过" in compliance

    # 复核报告与账本一致：19 个 MUT、4 个 CMP、无残留 P1/P0
    review = read("docs/VERIFIER_REVIEW.md")
    assert len(set(re.findall(r"MUT-\d+", review))) == 19
    assert len(set(re.findall(r"CMP-\d+", review))) == 4
    assert "无残留 P1" in review and "建议：可交付" in review
    assert "19/19" in review


def test_fixture_independence_and_determinism():
    legacy = load_json("verifier/fixtures/legacy-v1-store.json")
    demo = load_json("task/workspace/data/seed.json")
    seed_v2 = load_json("solution/data/seed.json")
    legacy_ids = {r["id"] for r in legacy["records"]}
    demo_ids = {r["id"] for r in demo["records"]}
    seed2_ids = {r["id"] for r in seed_v2["records"]}
    assert len(legacy_ids) == 18 and len(demo_ids) == 12 and len(seed2_ids) == 12
    assert demo_ids == seed2_ids
    assert not (legacy_ids & demo_ids), "隐藏存量与演示数据 ID 不得重叠"
    assert all(i.startswith("R-7-") for i in legacy_ids) and all(i.startswith("R-2026-") for i in demo_ids)
    # R-7-012 故意缺 updatedAt（验证回退 savedAt）
    r012 = next(r for r in legacy["records"] if r["id"] == "R-7-012")
    assert "updatedAt" not in r012
    assert legacy["savedAt"] == "2026-10-28 09:00"

    # 隐藏导入包 ID 族独立
    fx = read("verifier/lib/fixtures.mjs")
    assert "R-Z9Q8-" in fx and "Z9Q8" in fx
    bundle_ids = set(re.findall(r"R-Z9Q8-\d+", fx)) | {"R-Z9Q8-0100", "R-Z9Q8-0101", "R-Z9Q8-0106", "R-Z9Q8-0107", "R-Z9Q8-0108", "R-Z9Q8-0109", "R-Z9Q8-0110", "R-Z9Q8-0104"}
    assert not (bundle_ids & (legacy_ids | demo_ids)), "导入包 ID 与演示/隐藏存量重叠"

    # 夹具确定性：重跑生成脚本哈希不变（与是否已在 ac3 重跑无关）
    fixtures = ["verifier/fixtures/legacy-v1-store.json", "verifier/fixtures/legacy-empty-v1-store.json"]
    before = {f: sha256(ROOT / f) for f in fixtures}
    subprocess.run([shim_node(), "scripts/make_fixtures.mjs"], cwd=ROOT, check=True, capture_output=True, encoding="utf-8", errors="replace", timeout=60)
    after = {f: sha256(ROOT / f) for f in fixtures}
    assert before == after, "夹具重生成不确定（哈希变化）"
    # 空 v1 库：0 条记录但 schema 合法
    empty = load_json("verifier/fixtures/legacy-empty-v1-store.json")
    assert empty["schema"] == 1 and empty["records"] == []
