"""本機網頁伺服器：程式畫面（和線上版同一份網頁）＋ JSON API。

只聽 127.0.0.1；每次開程式產生一組金鑰（KEY），API 要帶（網址 ?k= 或標頭 X-Key），
避免電腦上其他網頁偷連。登入後另有工作階段代號（X-Session）。
"""
import datetime
import json
import mimetypes
import os
import secrets
import threading
import traceback
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import APP_NAME, APP_VERSION, CREDIT, ai, course, maintenance, runner
from .core import Base, BizError
from .seed import FUNCS, ROLES
from .settings import program_dir, resource_dir

KEY = os.environ.get("PC_KEY") or secrets.token_urlsafe(18)
STATE = {"db": None, "st": None, "ready": False, "error": "", "native": None}
SESSIONS = {}
# 網頁檔案：安裝版在 _internal/site；開發時就是專案根目錄（和 GitHub Pages 線上版同一份）
SITE = os.path.join(resource_dir(), "site")
if not os.path.isdir(SITE):
    SITE = program_dir()
SITE_ALLOW = ("index.html", "manifest.webmanifest", "favicon.ico", "version.json", "css/", "js/", "vendor/", "icons/",
              "assets/")
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("image/svg+xml", ".svg")


class ApiError(Exception):
    def __init__(self, msg, code=400):
        super().__init__(msg)
        self.code = code


def _sess(h, q):
    sid = h.headers.get("X-Session") or q.get("s", "")
    a = SESSIONS.get(sid)
    if not a or not a.user:
        raise ApiError("請先登入", 401)
    return a


def _need_ready():
    if not STATE["ready"]:
        raise ApiError(STATE["error"] or "資料庫啟動中，請稍候…", 503)


def _user_info(a):
    return dict(uid=a.uid, name=a.user["name"], role=a.user["role"], dept=a.user["dept"], is_admin=bool(a.user["is_admin"]),
                perms={f[0]: a.level(f[0]) for f in FUNCS})


# ==================================================================== 登入與帳號
def api_state(h, q, body):
    a = SESSIONS.get(h.headers.get("X-Session") or "")
    out = dict(ready=STATE["ready"], error=STATE["error"], app=APP_NAME, version=APP_VERSION, credit=CREDIT,
               native=bool(STATE["native"]), funcs=[dict(id=f[0], name=f[1], desc=f[2]) for f in FUNCS],
               roles=ROLES, last_user=STATE["st"].last_user if STATE["st"] else "")
    if STATE["ready"]:
        b = Base(STATE["db"])
        out["has_users"] = b.has_users()
        c = b.company()
        out["company"] = dict(name=c.get("name", ""))
    if a and a.user:
        out["user"] = _user_info(a)
        out["ai_ready"] = a.ai_settings()["ready"]
    return out


def api_setup(h, q, body):
    _need_ready()
    Base(STATE["db"]).create_first_admin(body.get("uid"), body.get("name"), body.get("pw"))
    return api_login(h, q, body)


def api_login(h, q, body):
    _need_ready()
    a = Base(STATE["db"])
    a.login(body.get("uid"), body.get("pw"))
    sid = secrets.token_urlsafe(18)
    SESSIONS[sid] = a
    st = STATE["st"]
    if st:
        st.last_user = a.uid
        st.save()
    return dict(session=sid, user=_user_info(a))


def api_logout(h, q, body):
    a = SESSIONS.pop(h.headers.get("X-Session") or "", None)
    if a:
        a.logout()
    return {}


def api_password(h, q, body):
    _sess(h, q).change_password(body.get("old"), body.get("new"))
    return {}


def api_users(h, q, body):
    a = _sess(h, q)
    a.need("SYS", 1)
    rows = a.users()
    for r in rows:
        r["last_login"] = r["last_login"].strftime("%Y-%m-%d %H:%M") if r["last_login"] else ""
    return rows


def api_user_save(h, q, body):
    _sess(h, q).save_user(body.get("uid"), body.get("name"), body.get("role", ""), body.get("is_admin"),
                          body.get("active", 1), body.get("perms") or {}, pw=body.get("pw") or None,
                          is_new=body.get("is_new"), dept=body.get("dept", ""))
    return {}


def api_user_delete(h, q, body):
    _sess(h, q).delete_user(body.get("uid"))
    return {}


def api_audit(h, q, body):
    a = _sess(h, q)
    a.need("SYS", 1)
    rows = a.audit(300)
    for r in rows:
        r["at"] = r["at"].strftime("%Y-%m-%d %H:%M:%S")
    return rows


def api_company(h, q, body):
    a = _sess(h, q)
    if body:
        a.save_company(body.get("name"), body.get("out_dir"))
    c = a.company()
    return dict(name=c.get("name", ""), out_dir=c.get("out_dir", ""), default_out=a.out_dir())


def api_pref(h, q, body):
    body = {k: v for k, v in (body or {}).items() if k != "ai_key"}   # 金鑰只能從 AI 設定改
    p = _sess(h, q).pref(body or None)
    return {k: v for k, v in p.items() if k != "ai_key"}


# ==================================================================== 課程、上課
def api_progress(h, q, body):
    a = _sess(h, q)
    return dict(progress=a.progress(q.get("uid") or body.get("uid") or ""), resume=a.resume_point())


def api_lesson_open(h, q, body):
    return _sess(h, q).lesson_open(body.get("lesson"))


def api_event(h, q, body):
    _sess(h, q).event(body.get("sid"), body.get("lesson"), body.get("kind"), body.get("content"), body.get("detail"))
    return {}


def api_tick(h, q, body):
    _sess(h, q).tick(body.get("sid"), body.get("lesson"), body.get("seconds"), body.get("stage"))
    return {}


def api_session_end(h, q, body):
    _sess(h, q).session_end(body.get("sid"), body.get("lesson"), body.get("result") or "break")
    return {}


def api_draft(h, q, body):
    _sess(h, q).draft_save(body.get("lesson"), body.get("stage"), body.get("step"), body.get("exercise_id"),
                           body.get("code"), body.get("chat"))
    return {}


def api_exercise_pick(h, q, body):
    """內建題目變化：挑這位學員還沒做過的參數組合。"""
    a = _sess(h, q)
    a.need("LEARN", 1)
    L = course.lesson(body.get("lesson"))
    if not L:
        raise BizError("找不到這一課")
    ex = course.pick_exercise(L, a.used_variants(L["id"]))
    eid = a.exercise_new(L["id"], ex)
    out = a.exercise_get(eid)
    out["used"] = len(a.used_variants(L["id"]))
    return out


def api_exercise_add(h, q, body):
    """AI 出的題目：先在子行程驗證參考解答能執行，再存起來。"""
    a = _sess(h, q)
    ex = body.get("exercise") or {}
    spec = {k: ex.get(k) for k in ("mode", "solution", "starter", "cases", "must_use", "float_tol")}
    probs = runner.check(spec).get("problems")
    if probs:
        raise BizError("AI 出的題目沒有通過驗證：" + probs[0][:300])
    ex["source"] = "ai"
    eid = a.exercise_new(body.get("lesson"), ex)
    return a.exercise_get(eid)


def api_exercise_used(h, q, body):
    a = _sess(h, q)
    return dict(titles=a.used_titles(q.get("lesson") or body.get("lesson")))


def api_run(h, q, body):
    _sess(h, q)
    return runner.run(body.get("code") or "", body.get("stdin") or "")


def api_grade(h, q, body):
    """送出評分：依題目代號從資料庫取參考解答（畫面上沒有解答）。"""
    a = _sess(h, q)
    ex = a.exercise_get(body.get("exercise_id"), with_solution=True)
    if not ex:
        raise BizError("找不到這道題目")
    spec = {k: ex.get(k) for k in ("mode", "solution", "cases", "must_use", "float_tol")}
    spec["code"] = body.get("code") or ""
    r = runner.grade(spec)
    if r.get("timeout"):
        r = dict(passed=False, total=len(ex.get("cases") or []), ok=0, cases=[], missing=[], error=r["error"])
    sid, lid = body.get("sid"), ex["lesson"]
    a.event(sid, lid, "submit", "送出評分：%s／%s 通過" % (r.get("ok", 0), r.get("total", 0)),
            {"code": spec["code"], "exercise_id": ex["id"], "result": r})
    if r.get("passed"):
        r["next"] = a.lesson_pass(sid, lid, ex["id"])
    elif r.get("error"):
        a.event(sid, lid, "error", "%s：%s" % (r["error"]["type"], r["error"]["message"]))
    return r


def api_ai(h, q, body):
    """AI 助秘：畫面組好提示詞，電腦版用資料庫裡的金鑰代為呼叫 Claude。"""
    a = _sess(h, q)
    a.need("LEARN", 1)
    key, model = a.ai_config()
    try:
        return ai.call(key, model, body)
    except ai.AIError as e:
        raise BizError(str(e))


def api_ai_settings(h, q, body):
    a = _sess(h, q)
    if body:
        return a.save_ai(body.get("my_key"), body.get("company_key"), body.get("model"))
    return a.ai_settings()


# ==================================================================== 學習紀錄
def api_summary(h, q, body):
    return _sess(h, q).summary(q.get("uid") or body.get("uid") or "")


def api_sessions(h, q, body):
    p = dict(q, **(body or {}))
    return _sess(h, q).sessions(p.get("uid") or "", p.get("lesson") or "", int(p.get("days") or 0))


def api_events(h, q, body):
    p = dict(q, **(body or {}))
    kinds = [k for k in (p.get("kinds") or "").split(",") if k]
    return _sess(h, q).events(p.get("uid") or "", p.get("lesson") or "", int(p.get("session_id") or 0), kinds,
                              int(p.get("limit") or 500))


def api_class(h, q, body):
    a = _sess(h, q)
    return dict(rows=a.class_overview(q.get("dept") or body.get("dept") or ""), depts=a.depts())


def api_reset_lesson(h, q, body):
    _sess(h, q).reset_lesson(body.get("uid"), body.get("lesson"))
    return {}


# ==================================================================== 範例實驗室
def api_snippets(h, q, body):
    return _sess(h, q).snippets()


def api_snippet_save(h, q, body):
    return dict(id=_sess(h, q).snippet_save(body))


def api_snippet_delete(h, q, body):
    _sess(h, q).snippet_delete(body.get("id"))
    return {}


# ==================================================================== 虛擬範例
def api_demo_make(h, q, body):
    return _sess(h, q).demo_make()


def api_demo_clear(h, q, body):
    return dict(users=_sess(h, q).demo_clear())


# ==================================================================== 檔案（下載 CSV、專案檔）
def _safe_name(name, default):
    name = os.path.basename(str(name or "").strip()) or default
    for ch in '<>:"/\\|?*':
        name = name.replace(ch, "_")
    return name[:120]


def api_save_file(h, q, body):
    """畫面要「下載」的檔案：電腦版直接存到「文件\\資料助秘Python設計師」並在檔案總管顯示。"""
    a = _sess(h, q)
    name = _safe_name(body.get("name"), "成績.csv")
    folder = a.out_dir()
    base, ext = os.path.splitext(name)
    path = os.path.join(folder, name)
    k = 2
    while os.path.exists(path):
        path = os.path.join(folder, "%s (%d)%s" % (base, k, ext))
        k += 1
    if body.get("b64"):                      # 圖片（圖表、舞台截圖）
        import base64
        with open(path, "wb") as f:
            f.write(base64.b64decode(body["b64"]))
    else:
        with open(path, "w", encoding="utf-8-sig" if ext.lower() == ".csv" else "utf-8", newline="") as f:
            f.write(body.get("text") or "")
    a.log("save_file", os.path.basename(path))
    if body.get("reveal", True) and STATE["native"]:
        STATE["native"].reveal(path)
    return dict(path=path)


def api_open_text(h, q, body):
    """電腦版選檔（CSV、專案 JSON）→ 讀出文字給畫面。"""
    _sess(h, q)
    p = body.get("path") or ""
    if not os.path.isfile(p) or os.path.getsize(p) > 30 * 1024 * 1024:
        raise BizError("找不到檔案或檔案太大")
    raw = open(p, "rb").read()
    for enc in ("utf-8-sig", "cp950", "big5", "utf-16"):
        try:
            return dict(name=os.path.basename(p), text=raw.decode(enc))
        except UnicodeDecodeError:
            continue
    raise BizError("無法辨識檔案的文字編碼")


# ==================================================================== 系統
def api_update_check(h, q, body):
    import urllib.error
    try:
        info = maintenance.check_update()
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return dict(latest=True, info=None, current=APP_VERSION,
                        note="目前還沒有發佈到網路上的新版本，您使用的就是最新版。")
        raise ApiError("無法連到更新伺服器：%s" % e)
    except Exception as e:
        raise ApiError("無法連到更新伺服器：%s" % e)
    return dict(latest=info is None, info=info, current=APP_VERSION)


def api_update_install(h, q, body):
    a = _sess(h, q)
    a.need("SYS")
    info = maintenance.check_update()
    if not info or not info.get("name"):
        raise ApiError("找不到可以自動安裝的新版本，請到發佈頁下載")
    path = maintenance.download(info["url"])
    maintenance.launch_installer(path)
    threading.Timer(1.5, lambda: STATE.get("quit") and STATE["quit"]()).start()
    return dict(ok=True)


def api_backup(h, q, body):
    a = _sess(h, q)
    a.need("SYS")
    folder = body.get("folder") or a.out_dir()
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M")
    st = STATE["st"]
    paths = [os.path.join(folder, "Python設計師CAI備份-%s.sql.gz" % stamp)]
    maintenance.backup(st, paths[0])
    a.log("backup", "", "；".join(paths))
    if STATE["native"]:
        STATE["native"].reveal(paths[0])
    return dict(paths=paths)


def api_restore(h, q, body):
    a = _sess(h, q)
    a.need("SYS")
    p = body.get("path") or ""
    if not os.path.isfile(p):
        raise BizError("找不到備份檔")
    st = STATE["st"]
    maintenance.restore(st, p)
    a.log("restore", st.database, p)
    return dict(target="學習紀錄資料庫")


def api_shortcut(h, q, body):
    try:
        maintenance.create_desktop_shortcut()
    except RuntimeError as e:
        raise BizError(str(e))
    return {}


def api_native(h, q, body):
    """畫面要用的電腦功能：選檔、在檔案總管顯示、開網頁、全螢幕。"""
    _sess(h, q) if body.get("what") not in ("open_url", "fullscreen") else None
    nat = STATE["native"]
    if not nat:
        raise BizError("這個功能只有電腦版才有")
    what = body.get("what")
    if what == "pick_file":
        return nat.pick_files(body.get("kind") or "text")
    if what == "pick_folder":
        return nat.pick_folder(body.get("start") or "")
    if what == "reveal":
        return nat.reveal(body.get("path") or "")
    if what == "open_url":
        return nat.open_url(body.get("url") or "")
    if what == "fullscreen":
        return nat.set_fullscreen(bool(body.get("on")))
    raise BizError("沒有這個功能")


ROUTES = {n[4:]: f for n, f in globals().items() if n.startswith("api_") and callable(f)}
GET_OK = {"state", "users", "audit", "company", "progress", "summary", "sessions", "events", "class", "snippets",
          "ai_settings", "exercise_used", "update_check", "pref"}


# ==================================================================== HTTP
class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "ZMSPyCAI"

    def log_message(self, *a):
        pass

    def _q(self):
        u = urllib.parse.urlsplit(self.path)
        return u.path, {k: v[-1] for k, v in urllib.parse.parse_qs(u.query).items()}

    def _send(self, code, data, ctype="application/json; charset=utf-8"):
        if not isinstance(data, (bytes, bytearray)):
            data = json.dumps(data, ensure_ascii=False, default=str).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def _key_ok(self, q):
        return (self.headers.get("X-Key") or q.get("k")) == KEY

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path, q = self._q()
        if path.startswith("/api/"):
            return self._api(path[5:], q, None)
        return self._static(path)

    def do_POST(self):
        path, q = self._q()
        if not path.startswith("/api/"):
            return self._send(404, {"error": "not found"})
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n) if n else b""
        return self._api(path[5:], q, raw, post=True)

    def _api(self, name, q, raw, post=False):
        if not self._key_ok(q):
            return self._send(403, {"ok": False, "error": "金鑰不正確"})
        f = ROUTES.get(name)
        if not f or (not post and name not in GET_OK):
            return self._send(404, {"ok": False, "error": "沒有這個功能：" + name})
        try:
            body = json.loads(raw.decode("utf-8")) if raw else {}
            res = f(self, q, body)
            if STATE["db"]:
                STATE["db"].close()
            return self._send(200, {"ok": True, "data": res})
        except ApiError as e:
            return self._send(e.code, {"ok": False, "error": str(e)})
        except BizError as e:
            return self._send(400, {"ok": False, "error": str(e)})
        except Exception as e:
            traceback.print_exc()
            return self._send(500, {"ok": False, "error": "程式錯誤：%s" % e})

    def _static(self, path):
        rel = urllib.parse.unquote(path).lstrip("/") or "index.html"
        if not (rel in SITE_ALLOW or any(rel.startswith(p) for p in SITE_ALLOW if p.endswith("/"))):
            return self._send(404, b"not found", "text/plain")
        fp = os.path.normpath(os.path.join(SITE, rel))
        if not fp.startswith(os.path.normpath(SITE)) or not os.path.isfile(fp):
            return self._send(404, b"not found", "text/plain")
        ctype = mimetypes.guess_type(fp)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json", "image/svg+xml"):
            ctype += "; charset=utf-8"
        with open(fp, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        if self.command != "HEAD":
            try:
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False


def serve(port=0):
    srv = Server(("127.0.0.1", port), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def start_database(st=None):
    """啟動內建資料庫並建表（在背景執行緒呼叫）。"""
    from .database import DB
    from .dbserver import LocalDatabaseServer
    from .settings import Settings
    try:
        st = st or Settings.load()
        STATE["st"] = st
        srv = None
        if st.mode == "embedded":
            srv = LocalDatabaseServer(st)
            STATE["dbserver"] = srv
            srv.start()
            st.save()
        db = DB(st)
        db.prepare()
        db.close()
        STATE["db"], STATE["ready"] = db, True
    except Exception as e:
        traceback.print_exc()
        STATE["error"] = "資料庫啟動失敗：%s" % e


def stop_database():
    srv = STATE.get("dbserver")
    if srv:
        srv.stop()
