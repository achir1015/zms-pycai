"""電腦版執行學員程式：另開子行程跑 assets/py/grader.py，逾時就結束（無窮迴圈不會卡住程式）。

開發時用目前的 Python 直譯器；安裝版用程式本身（ZMSPyCAI.exe --pyrun 輸入.json 輸出.json），
所以使用者電腦不必另外安裝 Python。
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile

from .settings import resource_dir

TIMEOUT = 10


def grader_path():
    for base in (os.path.join(resource_dir(), "site"), resource_dir(),
                 os.path.dirname(os.path.dirname(os.path.abspath(__file__)))):
        p = os.path.join(base, "assets", "py", "grader.py")
        if os.path.isfile(p):
            return p
    raise FileNotFoundError("找不到 grader.py")


def _cmd(inp, out):
    if getattr(sys, "frozen", False):
        return [sys.executable, "--pyrun", inp, out]
    return [sys.executable, "-I", grader_path(), inp, out]


def call(req, timeout=TIMEOUT):
    d = tempfile.mkdtemp(prefix="pycai-")
    inp, out = os.path.join(d, "in.json"), os.path.join(d, "out.json")
    try:
        with open(inp, "w", encoding="utf-8") as f:
            json.dump(req, f, ensure_ascii=False)
        flags = 0x08000000 if os.name == "nt" else 0          # CREATE_NO_WINDOW：不要閃黑色視窗
        env = dict(os.environ, PYTHONIOENCODING="utf-8", PYTHONUTF8="1")
        try:
            p = subprocess.run(_cmd(inp, out), timeout=timeout, capture_output=True, creationflags=flags, env=env)
        except subprocess.TimeoutExpired:
            return {"timeout": True, "stdout": "", "error": {
                "type": "TimeoutError", "message": "執行超過 %d 秒，已自動停止" % timeout, "line": None,
                "tip": "可能有無窮迴圈：檢查 while 的條件會不會變成 False，或迴圈裡有沒有更新變數。",
                "trace": "TimeoutError: 執行超過 %d 秒" % timeout}}
        if not os.path.isfile(out):
            msg = (p.stderr or b"").decode("utf-8", "replace")[-1500:]
            return {"stdout": "", "error": {"type": "RuntimeError", "message": "執行環境發生錯誤", "line": None,
                                            "tip": "", "trace": msg or "沒有結果"}}
        with open(out, encoding="utf-8") as f:
            return json.load(f)
    finally:
        shutil.rmtree(d, ignore_errors=True)


def run(code, stdin="", files=None):
    return call({"action": "run", "code": code, "stdin": stdin, "files": files or {}})


def grade(spec):
    return call({"action": "grade", "spec": spec}, timeout=TIMEOUT * 2)


def check(spec):
    return call({"action": "check", "spec": spec}, timeout=TIMEOUT * 2)


def pyrun_main(argv):
    """安裝版子行程入口（main.py 收到 --pyrun 時呼叫）。"""
    import importlib.util
    spec = importlib.util.spec_from_file_location("pycai_grader", grader_path())
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.main_cli(argv)
