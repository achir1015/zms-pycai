"""Python MCP 出題伺服器（stdio，JSON-RPC 2.0）。

讓 Claude Desktop、Claude Code 等 MCP 用戶端也能用同一套課程上課：看講解、出題（內建題目變化，不會一直考同一題）、
執行程式、送出評分（通過才解鎖下一課）、取得「提示」（只有提示，參考解答不會送出去）。
學習紀錄寫進同一個資料庫，和桌面版的「學習紀錄」一起看得到。

用戶端設定範例（Claude Desktop 的 claude_desktop_config.json）：
  "mcpServers": { "python-cai": { "command": "C:\\\\Users\\\\你\\\\AppData\\\\Local\\\\Programs\\\\ZMSPyCAI\\\\ZMSPyCAI.exe",
                                   "args": ["--mcp", "--user", "你的帳號"] } }
（從原始碼執行：command 改成 .venv 的 python，args ["main.py", "--mcp", "--user", "帳號"]）
"""
import io
import json
import sys
import threading

from . import APP_NAME, APP_VERSION, course, runner

PROTOCOL = "2025-06-18"

TOOLS = [
    {"name": "list_lessons", "description": "列出 Python 設計師 CAI 的課程目錄與這位學員每一課的狀態（已通過／學習中／未解鎖）。",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}},
    {"name": "get_lesson", "description": "取得一課的講解、學習目標與示範程式（上課第一步：先講解、示範，再出題）。",
     "inputSchema": {"type": "object", "properties": {"lesson_id": {"type": "string", "description": "課程代號，例如 A01"}},
                     "required": ["lesson_id"], "additionalProperties": False}},
    {"name": "new_exercise", "description": "替學員出一道這一課的測驗題（每次從題目範本挑學員還沒做過的變化）。回傳題目說明、起始程式碼與題目代號；不含參考解答。",
     "inputSchema": {"type": "object", "properties": {"lesson_id": {"type": "string"}},
                     "required": ["lesson_id"], "additionalProperties": False}},
    {"name": "run_code", "description": "執行一段 Python 程式（逾時 10 秒自動停止），回傳輸出與中文錯誤說明。stdin 是 input() 依序讀到的每一行。",
     "inputSchema": {"type": "object", "properties": {"code": {"type": "string"}, "stdin": {"type": "string"}},
                     "required": ["code"], "additionalProperties": False}},
    {"name": "submit", "description": "送出學員的程式評分。全部測試通過才算通過本課並解鎖下一課；結果會記錄在學習紀錄。",
     "inputSchema": {"type": "object", "properties": {"exercise_id": {"type": "integer"}, "code": {"type": "string"}},
                     "required": ["exercise_id", "code"], "additionalProperties": False}},
    {"name": "get_hint", "description": "取得這道題的下一條提示（由淺入深）。AI 助秘只能給提示、不能代替學員寫答案。",
     "inputSchema": {"type": "object", "properties": {"exercise_id": {"type": "integer"},
                                                      "level": {"type": "integer", "description": "第幾條提示，從 1 開始"}},
                     "required": ["exercise_id"], "additionalProperties": False}},
    {"name": "my_progress", "description": "學員的學習進度：通過幾課、總上課時間、發問與錯誤次數、目前在哪一課。",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}},
]

INSTRUCTIONS = ("你是「AI CAI 助秘」，用繁體中文教 Python。上課流程：get_lesson 講解與示範 → new_exercise 出題 → 學員自己寫程式 → "
                "submit 評分；沒通過不能往下一課。學員發問時只能給提示（可用 get_hint），不可以寫出完整答案或可直接通過的程式碼。")


class Ctx:
    def __init__(self, uid):
        from .core import Base
        from .server import STATE, start_database
        start_database()
        if not STATE["ready"]:
            raise RuntimeError(STATE["error"] or "資料庫啟動失敗")
        self.state = STATE
        self.biz = Base(STATE["db"])
        u = STATE["db"].row("SELECT * FROM sys_user WHERE uid=%s AND active=1", (uid,))
        if not u:
            raise RuntimeError("找不到帳號 %s（請在 --user 後面填桌面版的帳號）" % uid)
        self.biz.user = u
        self.biz.perms = {r["func"]: r["lvl"] for r in STATE["db"].rows(
            "SELECT func, lvl FROM sys_user_perm WHERE uid=%s", (uid,))}
        self.sessions = {}

    def sid(self, lid):
        if lid not in self.sessions:
            self.sessions[lid] = self.biz.lesson_open(lid)["session_id"]
        return self.sessions[lid]


def _text(obj):
    return {"content": [{"type": "text", "text": obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False, indent=1)}]}


def call_tool(ctx, name, a):
    b = ctx.biz
    if name == "list_lessons":
        prog = b.progress()
        c = course.load()
        out, prev_ok = [], True
        for L in c["lessons"]:
            st = (prog.get(L["id"]) or {}).get("status")
            out.append({"id": L["id"], "title": L["title"],
                        "status": "已通過" if st == "passed" else ("學習中" if st else ("可以上" if prev_ok else "未解鎖"))})
            prev_ok = st == "passed"
        return _text(out)
    if name == "get_lesson":
        L = course.lesson(a.get("lesson_id"))
        if not L:
            return _text("找不到這一課")
        sid = ctx.sid(L["id"])
        b.event(sid, L["id"], "explain", "MCP：取得講解")
        return _text({k: L.get(k) for k in ("id", "title", "source", "goals", "explain", "demo")})
    if name == "new_exercise":
        L = course.lesson(a.get("lesson_id"))
        if not L:
            return _text("找不到這一課")
        sid = ctx.sid(L["id"])
        ex = course.pick_exercise(L, b.used_variants(L["id"]))
        eid = b.exercise_new(L["id"], ex)
        b.event(sid, L["id"], "quiz", "MCP 出題：" + ex["title"])
        return _text({"exercise_id": eid, "title": ex["title"], "prompt": ex["prompt"], "starter": ex["starter"],
                      "mode": ex["mode"], "sample_input": ex["sample_in"],
                      "must_use": ex["must_use"], "hint_count": len(ex["hints"])})
    if name == "run_code":
        return _text(runner.run(a.get("code") or "", a.get("stdin") or ""))
    if name == "submit":
        ex = b.exercise_get(a.get("exercise_id"), with_solution=True)
        if not ex:
            return _text("找不到這道題目")
        spec = {k: ex.get(k) for k in ("mode", "solution", "cases", "must_use", "float_tol")}
        spec["code"] = a.get("code") or ""
        r = runner.grade(spec)
        sid = ctx.sid(ex["lesson"])
        b.event(sid, ex["lesson"], "submit", "MCP 送出評分：%s／%s 通過" % (r.get("ok", 0), r.get("total", 0)),
                {"code": spec["code"], "result": r})
        if r.get("passed"):
            r["next_lesson"] = b.lesson_pass(sid, ex["lesson"], ex["id"])
            ctx.sessions.pop(ex["lesson"], None)
        for c in r.get("cases") or []:                # 不把參考解答的錯誤細節外流
            c.pop("sol_error", None)
        return _text(r)
    if name == "get_hint":
        ex = b.exercise_get(a.get("exercise_id"))
        if not ex:
            return _text("找不到這道題目")
        hs = ex.get("hints") or []
        lv = max(1, min(len(hs), int(a.get("level") or 1))) if hs else 0
        h = hs[lv - 1] if hs else "先把題目要求的輸入、處理、輸出分成三步驟，一步一步寫。"
        b.event(ctx.sid(ex["lesson"]), ex["lesson"], "hint", "MCP 提示 %d：%s" % (lv, h))
        return _text({"level": lv, "of": len(hs), "hint": h})
    if name == "my_progress":
        s = b.summary()
        passed = sum(1 for v in s["progress"].values() if v["status"] == "passed")
        return _text({"name": s["user"]["name"], "passed": passed, "total": len(course.load()["lessons"]),
                      "minutes": s["seconds"] // 60, "asks": s["counts"].get("ask", 0),
                      "errors": s["counts"].get("error", 0), "last": s["last"]})
    raise ValueError("沒有這個工具：" + name)


def main():
    uid = ""
    if "--user" in sys.argv:
        i = sys.argv.index("--user")
        uid = sys.argv[i + 1] if len(sys.argv) > i + 1 else ""
    # MCP 規定 UTF-8：安裝版在中文 Windows 預設是 cp950（Big5），中文會變亂碼，一定要改
    stdin = io.TextIOWrapper(sys.stdin.buffer, encoding="utf-8", errors="replace")
    out = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", newline="\n")
    try:
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    sys.stdout = sys.stderr                     # 任何 print 都不可以混進 MCP 的通訊
    lock = threading.Lock()
    ctx = {"v": None, "err": ""}

    def send(msg):
        with lock:
            out.write(json.dumps(msg, ensure_ascii=False) + "\n")
            out.flush()

    def get_ctx():
        if ctx["v"] is None:
            from .settings import Settings
            u = uid or Settings.load().last_user
            ctx["v"] = Ctx(u)
        return ctx["v"]

    for line in stdin:
        line = line.strip()
        if not line:
            continue
        try:
            m = json.loads(line)
        except ValueError:
            continue
        mid, method, p = m.get("id"), m.get("method"), m.get("params") or {}
        if mid is None:
            continue                            # 通知（notifications/initialized 等）不用回
        try:
            if method == "initialize":
                res = {"protocolVersion": p.get("protocolVersion") or PROTOCOL,
                       "capabilities": {"tools": {}}, "instructions": INSTRUCTIONS,
                       "serverInfo": {"name": "zms-pycai", "title": APP_NAME, "version": APP_VERSION}}
            elif method == "ping":
                res = {}
            elif method == "tools/list":
                res = {"tools": TOOLS}
            elif method == "tools/call":
                try:
                    res = call_tool(get_ctx(), p.get("name"), p.get("arguments") or {})
                except Exception as e:          # 工具錯誤回給 AI 看，不是通訊錯誤
                    res = dict(_text("錯誤：%s" % e), isError=True)
            else:
                send({"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": "沒有這個方法：%s" % method}})
                continue
            send({"jsonrpc": "2.0", "id": mid, "result": res})
        except Exception as e:
            send({"jsonrpc": "2.0", "id": mid, "error": {"code": -32603, "message": str(e)}})
    from .server import stop_database
    stop_database()
