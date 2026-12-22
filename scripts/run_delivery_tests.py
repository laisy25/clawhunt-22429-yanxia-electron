#!/usr/bin/env python
"""跑交付验收测试并把输出写入 evidence/tests.txt（UTF-8、LF；preflight ① 读取「N passed」）。"""
import datetime
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "evidence" / "tests.txt"
OUT.parent.mkdir(parents=True, exist_ok=True)

started = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
proc = subprocess.run(
    [sys.executable, "-m", "pytest", "tests", "-q"],
    cwd=ROOT,
    capture_output=True,
    encoding="utf-8",
    errors="replace",
    timeout=300,
)
raw = (proc.stdout or "") + (proc.stderr or "")
# 去掉 pytest-asyncio 的无关 DeprecationWarning 段，保留测试结果行
lines = [
    ln
    for ln in raw.replace("\r\n", "\n").split("\n")
    if "PytestDeprecationWarning" not in ln
    and "asyncio_default_fixture_loop_scope" not in ln
    and "warnings.warn" not in ln
    and "event loop scope" not in ln
    and "pytest-asyncio" not in ln
]
text = "\n".join(lines).strip()
header = (
    "# ClawHunt #22429 delivery acceptance tests\n"
    "# command: python -m pytest tests -q\n"
    f"# at: {started}\n"
    f"# exit={proc.returncode}\n\n"
)
OUT.write_text(header + text + "\n", encoding="utf-8", newline="\n")
print(text.split("\n")[-1] if text else "(no output)")
print(f"exit={proc.returncode}; wrote {OUT} ({OUT.stat().st_size} bytes)")
sys.exit(proc.returncode)
