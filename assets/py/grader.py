"""資料助秘 Python 設計師 CAI — 執行與評分核心（電腦版、線上版、手機版共用同一份）。

* 電腦版：程式另開一個子行程跑這個檔（逾時就整個結束，無窮迴圈也不會卡住畫面）。
* 線上版／手機版：在瀏覽器的 Pyodide（WebAssembly 版 Python）背景執行緒裡載入這個檔。

兩個入口：
  run(code, stdin)          → 執行學員程式，回傳輸出、錯誤（附中文說明）
  grade(spec)               → 出題引擎評分：把「參考解答」和「學員程式」各跑一次所有測試資料，比對結果

題目規格 spec（和課程 JSON 的題目欄位相同）：
  mode       "stdout"（比對印出來的文字，測試資料＝輸入 input() 的內容）
             "func"  （比對函式回傳值，測試資料＝呼叫運算式，例如 "add(2, 3)"）
  solution   參考解答（學員看不到）
  code       學員程式
  cases      測試資料清單
  must_use   程式裡一定要用到的語法（AST 節點名稱，例如 ["For", "FunctionDef"]）
  float_tol  數字允許誤差（預設 1e-6）
"""
import ast
import builtins
import io
import json
import math
import sys
import traceback

USER_FILE = "<學員程式>"
SOL_FILE = "<參考解答>"
MAX_OUT = 20000

# 常見錯誤的中文說明（給初學者看得懂）
ERROR_TIPS = {
    "SyntaxError": "語法錯誤：通常是少了冒號 :、括號沒有成對、引號沒關，或關鍵字拼錯。看看提示的那一行和上一行。",
    "IndentationError": "縮排錯誤：if、for、def 等冒號後面的程式要往內縮（建議 4 個空白），同一區塊的縮排要對齊。",
    "TabError": "縮排混用了 Tab 和空白鍵，請統一用 4 個空白。",
    "NameError": "名稱沒有定義：變數或函式還沒建立就使用了，或大小寫、拼字不一樣。",
    "TypeError": "型態錯誤：把不能一起運算的資料放在一起（例如字串 + 數字），或函式的參數個數不對。",
    "ValueError": "數值錯誤：資料的型態對，但內容不合（例如 int('abc')）。",
    "IndexError": "索引超出範圍：串列或字串沒有這個位置，記得索引從 0 開始。",
    "KeyError": "字典裡沒有這個鍵（key）。可以先用 in 檢查，或用 .get()。",
    "ZeroDivisionError": "除以 0 了，請先檢查除數是不是 0。",
    "AttributeError": "這種資料沒有這個屬性或方法，檢查拼字或資料型態。",
    "ImportError": "匯入失敗：模組名稱打錯，或這個環境沒有安裝這個模組。",
    "ModuleNotFoundError": "找不到這個模組：名稱打錯，或這個環境沒有安裝。",
    "RecursionError": "遞迴太深：函式一直呼叫自己沒有停下來，檢查結束條件。",
    "UnboundLocalError": "在函式裡先使用、後指定同名變數；如果要改外面的變數要用 global，或改用參數傳進來。",
    "EOFError": "input() 讀不到資料了：程式要求輸入的次數比提供的輸入資料多。",
    "OverflowError": "數字太大，超出可以表示的範圍。",
    "TimeoutError": "執行太久：可能有無窮迴圈（while 條件一直成立）。",
    "StopIteration": "迭代器已經沒有資料了。",
    "AssertionError": "assert 檢查沒有通過。",
}

BLOCKED_MODULES = {"subprocess", "socket", "ctypes", "multiprocessing", "shutil", "webbrowser", "winreg", "_winapi"}


class _Input:
    """取代 input()：從測試資料一行一行讀；輸入的內容也印到輸出（像真的在終端機打字一樣）。"""

    def __init__(self, text, echo):
        self.lines = (text or "").splitlines()
        self.i = 0
        self.echo = echo

    def __call__(self, prompt=""):
        if prompt and self.echo:          # 評分時不比對提示文字（每個人寫的提示可以不一樣）
            print(prompt, end="")
        if self.i >= len(self.lines):
            raise EOFError("input() 沒有更多輸入資料了")
        v = self.lines[self.i]
        self.i += 1
        if self.echo:
            print(v)
        return v


def _safe_import(name, *a, **kw):
    if name.split(".")[0] in BLOCKED_MODULES:
        raise ImportError("練習環境不開放模組 %s" % name)
    return _real_import(name, *a, **kw)


_real_import = builtins.__import__


def _new_globals(stdin, echo):
    b = dict(vars(builtins))
    b["input"] = _Input(stdin, echo)
    b["__import__"] = _safe_import
    b["exit"] = b["quit"] = _no_exit
    return {"__name__": "__main__", "__builtins__": b}


def _no_exit(*a):
    raise SystemExit(*a)


def _explain(e, filename):
    """把錯誤轉成 {type, message, line, tip, trace}，只留學員程式的那幾層。"""
    name = type(e).__name__
    line = None
    if isinstance(e, SyntaxError):
        line = e.lineno
        msg = "%s（第 %s 行）" % (e.msg, e.lineno)
        trace = "  File \"%s\", line %s\n    %s\n" % (filename, e.lineno, (e.text or "").rstrip())
    else:
        tb = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == filename]
        if tb:
            line = tb[-1].lineno
        trace = "".join(traceback.format_list(tb))
        msg = str(e)
    return {"type": name, "message": msg, "line": line, "tip": ERROR_TIPS.get(name, ""),
            "trace": trace + "%s: %s" % (name, msg)}


def _exec(code, stdin="", filename=USER_FILE, echo=True, ns=None):
    """執行一段程式，回傳 (namespace, stdout, error)。"""
    out = io.StringIO()
    g = ns if ns is not None else _new_globals(stdin, echo)
    old_out, old_err = sys.stdout, sys.stderr
    sys.stdout = sys.stderr = out
    err = None
    try:
        exec(compile(code, filename, "exec"), g)
    except SystemExit:
        pass
    except BaseException as e:            # noqa: BLE001 — 學員程式的任何錯誤都要接住
        err = _explain(e, filename)
    finally:
        sys.stdout, sys.stderr = old_out, old_err
    return g, out.getvalue()[:MAX_OUT], err


def run(code, stdin=""):
    """一般執行（示範、實驗室、學員按「執行」）。"""
    _, out, err = _exec(code, stdin)
    return {"stdout": out, "error": err}


# ================================================================ 評分
def _norm_text(s):
    lines = [ln.rstrip() for ln in str(s).replace("\r\n", "\n").split("\n")]
    while lines and not lines[-1]:
        lines.pop()
    return "\n".join(lines)


def _same_value(a, b, tol):
    if isinstance(a, bool) or isinstance(b, bool):
        return a == b and type(a) is type(b)
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        if isinstance(a, float) or isinstance(b, float):
            if math.isnan(a) and math.isnan(b):
                return True
            return math.isclose(a, b, rel_tol=tol, abs_tol=tol)
        return a == b
    if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
        return type(a) is type(b) and len(a) == len(b) and all(_same_value(x, y, tol) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(_same_value(a[k], b[k], tol) for k in a)
    return a == b


def _same_text(a, b, tol):
    """文字比對：完全一樣，或只差在小數點後面很小的誤差。"""
    if a == b:
        return True
    ta, tb = a.split(), b.split()
    if len(ta) != len(tb):
        return False
    for x, y in zip(ta, tb):
        if x == y:
            continue
        try:
            if not math.isclose(float(x.rstrip(",")), float(y.rstrip(",")), rel_tol=tol, abs_tol=tol):
                return False
        except ValueError:
            return False
    return a.count("\n") == b.count("\n")


def _uses(code):
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return set()
    names = set()
    for n in ast.walk(tree):
        names.add(type(n).__name__)
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Name):
            names.add("call:" + n.func.id)
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute):
            names.add("method:" + n.func.attr)
        if isinstance(n, (ast.Import, ast.ImportFrom)):
            for a in n.names:
                names.add("import:" + ((n.module + ".") if isinstance(n, ast.ImportFrom) and n.module else "") + a.name)
            if isinstance(n, ast.ImportFrom) and n.module:
                names.add("import:" + n.module)
    return names


MUST_NAMES = {
    "For": "for 迴圈", "While": "while 迴圈", "If": "if 判斷", "FunctionDef": "自己定義函式（def）",
    "ClassDef": "類別（class）", "ListComp": "串列生成式", "DictComp": "字典生成式", "Lambda": "lambda",
    "Try": "try／except 例外處理", "With": "with 敘述", "Return": "return 回傳", "Match": "match-case",
    "Dict": "字典", "Set": "集合", "Tuple": "元組", "JoinedStr": "f-string 格式化字串", "Yield": "yield 產生器",
}


def must_label(m):
    if m.startswith("call:"):
        return "呼叫 %s()" % m[5:]
    if m.startswith("method:"):
        return "使用 .%s() 方法" % m[7:]
    if m.startswith("import:"):
        return "匯入 %s" % m[7:]
    return MUST_NAMES.get(m, m)


def _call_case(ns, expr, filename):
    old_out = sys.stdout
    sys.stdout = io.StringIO()
    try:
        return eval(compile(expr, filename, "eval"), ns), None
    except BaseException as e:            # noqa: BLE001
        return None, _explain(e, filename)
    finally:
        sys.stdout = old_out


def _short(v, n=600):
    s = v if isinstance(v, str) else repr(v)
    return s if len(s) <= n else s[:n] + "…"


def grade(spec):
    mode = spec.get("mode") or "stdout"
    code = spec.get("code") or ""
    sol = spec.get("solution") or ""
    cases = list(spec.get("cases") or [""])
    tol = float(spec.get("float_tol") or 1e-6)
    res = {"passed": False, "total": len(cases), "ok": 0, "cases": [], "missing": [], "error": None}

    try:
        compile(code, USER_FILE, "exec")
    except SyntaxError as e:
        res["error"] = _explain(e, USER_FILE)
        return res
    used = _uses(code)
    res["missing"] = [must_label(m) for m in spec.get("must_use") or [] if m not in used]

    for c in cases:
        item = {"case": c}
        if mode == "func":
            sns, _, serr = _exec(sol, "", SOL_FILE, False)
            uns, uout, uerr = _exec(code, "", USER_FILE, False)
            if serr:
                item.update(ok=False, sol_error=serr)
            elif uerr:
                item.update(ok=False, error=uerr)
            else:
                want, werr = _call_case(sns, c, SOL_FILE)
                got, gerr = _call_case(uns, c, USER_FILE)
                if werr:
                    item.update(ok=False, sol_error=werr)
                elif gerr:
                    item.update(ok=False, error=gerr, expect=_short(want))
                else:
                    item.update(ok=_same_value(got, want, tol), expect=_short(want), got=_short(got))
        else:
            _, want, serr = _exec(sol, c, SOL_FILE, False)
            _, got, uerr = _exec(code, c, USER_FILE, False)
            want, got = _norm_text(want), _norm_text(got)
            if serr:
                item.update(ok=False, sol_error=serr)
            else:
                item.update(ok=(uerr is None and _same_text(got, want, tol)), expect=_short(want), got=_short(got))
                if uerr:
                    item["error"] = uerr
        res["cases"].append(item)
        if item.get("ok"):
            res["ok"] += 1
    res["passed"] = res["ok"] == len(cases) and not res["missing"]
    return res


def check_template(spec):
    """出題前檢查（課程檢查工具、AI 出題驗證共用）：參考解答每筆測試都要能正確執行、有輸出，自己評自己要全對。"""
    s = dict(spec, code=spec.get("solution") or "")
    r = grade(s)
    problems = []
    for c in r["cases"]:
        if c.get("sol_error"):
            problems.append("參考解答在測試資料 %r 發生錯誤：%s" % (c["case"], c["sol_error"]["trace"]))
        elif spec.get("mode", "stdout") == "stdout" and not c.get("expect"):
            problems.append("參考解答在測試資料 %r 沒有任何輸出" % (c["case"],))
    if r["missing"]:
        problems.append("參考解答沒有用到必須的語法：%s" % "、".join(r["missing"]))
    if not problems and not r["passed"]:
        problems.append("參考解答評自己沒有全對（輸出可能含隨機或時間）")
    if spec.get("starter") is not None and not problems:
        st = grade(dict(spec, code=spec.get("starter") or ""))
        if st["passed"]:
            problems.append("起始程式碼不用修改就能通過，題目沒有意義")
    return problems


def main_cli(argv):
    """電腦版子行程入口：python grader.py <輸入.json> <輸出.json>"""
    with open(argv[0], encoding="utf-8") as f:
        req = json.load(f)
    import os
    import tempfile
    work = tempfile.mkdtemp(prefix="pycai-run-")
    os.chdir(work)                         # 學員程式讀寫檔案都在暫存資料夾，不會動到電腦其他地方
    if req.get("files"):
        for name, text in req["files"].items():
            with open(os.path.basename(name), "w", encoding="utf-8") as fo:
                fo.write(text)
    act = req.get("action")
    if act == "grade":
        out = grade(req["spec"])
    elif act == "check":
        out = {"problems": check_template(req["spec"])}
    else:
        out = run(req.get("code") or "", req.get("stdin") or "")
    with open(argv[1], "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)


if __name__ == "__main__":
    main_cli(sys.argv[1:])
