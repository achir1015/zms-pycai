"""權限功能、角色範本、虛擬範例資料（學習與測試用）。"""
import datetime
import json
import random

# 權限功能：(代號, 名稱, 說明)；等級 0 無、1 使用、2 維護
FUNCS = [
    ("LEARN", "上課學習", "等級 1 以上可以看課程目錄、上課（講解、示範、測驗）、和 AI 助秘發問"),
    ("LAB", "範例實驗室", "等級 1 以上可以使用範例實驗室（自由寫程式、虛擬測試資料）"),
    ("RPT", "學習紀錄", "等級 1 只看自己的紀錄；等級 2 可以看全部學員的進度、發問與錯誤，匯出 CSV"),
    ("AI", "AI 助秘設定", "等級 2 可以設定單位共用的 Claude API 金鑰與模型"),
    ("SYS", "系統管理", "使用者與權限、單位設定、虛擬範例、備份還原、版本更新、操作紀錄"),
]
FUNC_NAMES = {f[0]: f[1] for f in FUNCS}
LEVEL_NAMES = {0: "無", 1: "使用", 2: "維護"}


def _r(**kw):
    return {f[0]: kw.get(f[0], 0) for f in FUNCS}


ROLES = {
    "系統管理員": {f[0]: 2 for f in FUNCS},
    "老師": _r(LEARN=2, LAB=2, RPT=2, AI=2),
    "學員": _r(LEARN=1, LAB=1, RPT=1),
    "訪客": _r(LEARN=1, LAB=1),
}


def seed_all(db, first=False):
    """每次開啟都會補上缺的參考資料（INSERT IGNORE，不覆蓋使用者修改過的內容）。"""
    db.exec("INSERT IGNORE INTO sys_company (id, name) VALUES (1, '')")


# ================================================================ 虛擬範例（學習與測試用）
DEMO_PW = "demo123"
DEMO_USERS = [
    ("demo_t", "林老師", "老師", "示範班", 0),
    ("demo_s1", "王小明", "學員", "示範班", 14),
    ("demo_s2", "陳美玲", "學員", "示範班", 8),
    ("demo_s3", "張志豪", "學員", "夜間班", 4),
    ("demo_s4", "李佳穎", "學員", "夜間班", 1),
]
DEMO_ASKS = [
    ("為什麼 input() 讀進來的數字不能直接相加？", "input() 讀到的永遠是字串喔！想一想，有什麼函式可以把字串變成整數？"),
    ("我的 for 迴圈只跑一次就結束了", "看看 print 或累加那一行的縮排，是不是和 for 同一層？要放在迴圈裡面才會每次都執行。"),
    ("出現 IndentationError 是什麼意思？", "冒號後面的程式要往內縮 4 個空白，同一個區塊的縮排要對齊。檢查錯誤訊息指的那一行。"),
    ("f-string 要怎麼印到小數兩位？", "在大括號裡變數名稱後面可以加格式，例如冒號、點、數字和 f 的組合，試試看兩位要寫幾？"),
    ("串列的最後一個元素怎麼拿？", "Python 的索引可以是負數喔，想想 -1 代表什麼位置。"),
    ("def 裡面算好的值外面拿不到", "函式裡的變數只在函式內有效。要把結果交給外面，需要用哪個關鍵字？"),
]
DEMO_ERRORS = [
    ("NameError", "name 'totl' is not defined"), ("TypeError", "can only concatenate str (not \"int\") to str"),
    ("SyntaxError", "expected ':'（第 3 行）"), ("IndentationError", "expected an indented block（第 4 行）"),
    ("ZeroDivisionError", "division by zero"), ("IndexError", "list index out of range"),
]


def make_demo(db, lesson_ids, now=None):
    """建立虛擬範例：一位老師、四位學員（密碼 demo123），每位學員進度不同，含上課紀錄、發問、錯誤、提示。
    全部標記 demo=1，可以一鍵清除，不會動到真正的使用者資料。"""
    from . import passwords
    clear_demo(db)
    now = now or datetime.datetime.now()
    rnd = random.Random(20261208)
    pw = passwords.make(DEMO_PW)
    n_ev = 0
    for uid, name, role, dept, n_pass in DEMO_USERS:
        db.exec("INSERT INTO sys_user (uid, name, pw_hash, role, dept, demo) VALUES (%s,%s,%s,%s,%s,1)",
                (uid, name, pw, role, dept))
        db.exec_many("INSERT INTO sys_user_perm (uid, func, lvl) VALUES (%s,%s,%s)",
                     [(uid, f, lvl) for f, lvl in ROLES[role].items()])
        if role != "學員":
            continue
        t = now - datetime.timedelta(days=n_pass * 2 + 3)
        for k, lid in enumerate(lesson_ids[:n_pass + 1]):
            passed = k < n_pass
            secs_total, attempts, asks = 0, 0, 0
            n_sess = rnd.randint(1, 2) if passed else 1
            for s in range(n_sess):
                t = t + datetime.timedelta(hours=rnd.randint(14, 40))
                t = t.replace(hour=rnd.choice([9, 10, 14, 15, 19, 20]), minute=rnd.randint(0, 59), second=0, microsecond=0)
                if t > now:
                    t = now - datetime.timedelta(minutes=rnd.randint(30, 90))
                secs = rnd.randint(900, 2400)
                result = "passed" if (passed and s == n_sess - 1) else "break"
                sid = db.exec("INSERT INTO pc_session (uid, lesson, started_at, ended_at, seconds, pauses, result, demo) "
                              "VALUES (%s,%s,%s,%s,%s,%s,%s,1)",
                              (uid, lid, t, t + datetime.timedelta(seconds=secs + 300), secs, rnd.randint(0, 2), result))
                evs = [("start", "開始上課", t), ("explain", "看完講解", t + datetime.timedelta(minutes=6)),
                       ("demo", "執行示範程式", t + datetime.timedelta(minutes=10)),
                       ("quiz", "出題：內建題目變化", t + datetime.timedelta(minutes=12))]
                m = 13
                for _ in range(rnd.randint(1, 3)):
                    et, em = rnd.choice(DEMO_ERRORS)
                    evs.append(("error", "%s：%s" % (et, em), t + datetime.timedelta(minutes=m)))
                    m += 2
                    attempts += 1
                if rnd.random() < 0.7:
                    q, a = rnd.choice(DEMO_ASKS)
                    evs.append(("ask", q, t + datetime.timedelta(minutes=m)))
                    evs.append(("hint", a, t + datetime.timedelta(minutes=m, seconds=20)))
                    asks += 1
                    m += 3
                if result == "passed":
                    evs.append(("submit", "送出評分：全部通過", t + datetime.timedelta(minutes=m)))
                    evs.append(("pass", "通過本課", t + datetime.timedelta(minutes=m, seconds=5)))
                    attempts += 1
                else:
                    evs.append(("submit", "送出評分：%d／4 通過" % rnd.randint(1, 3), t + datetime.timedelta(minutes=m)))
                    evs.append(("leave", "暫時下課", t + datetime.timedelta(minutes=m + 2)))
                    attempts += 1
                db.exec_many("INSERT INTO pc_event (uid, session_id, lesson, kind, content, at, demo) VALUES (%s,%s,%s,%s,%s,%s,1)",
                             [(uid, sid, lid, k2, c, at) for k2, c, at in evs])
                n_ev += len(evs)
                secs_total += secs
            db.exec("INSERT INTO pc_progress (uid, lesson, status, stage, attempts, asks, seconds, started_at, passed_at, demo) "
                    "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,1)",
                    (uid, lid, "passed" if passed else "learning", "quiz", attempts, asks, secs_total,
                     t - datetime.timedelta(days=1), t if passed else None))
    return dict(users=len(DEMO_USERS), events=n_ev)


def clear_demo(db):
    uids = [r["uid"] for r in db.rows("SELECT uid FROM sys_user WHERE demo=1")]
    for tbl in ("pc_event", "pc_session", "pc_progress", "pc_exercise"):
        db.exec("DELETE FROM %s WHERE demo=1" % tbl)
    for u in uids:
        for tbl in ("pc_draft", "pc_pref", "pc_snippet", "pc_event", "pc_session", "pc_progress", "pc_exercise",
                    "sys_user_perm"):
            db.exec("DELETE FROM %s WHERE uid=%%s" % tbl, (u,))
    db.exec("DELETE FROM sys_user WHERE demo=1")
    return len(uids)
