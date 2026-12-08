"""課程資料檢查：python tools/check_course.py [檔案.json ...]（不給檔名＝全部）

* 結構欄位齊全
* 每個題目範本的所有參數組合（最多 40 組）：參考解答能執行、評自己全對、起始程式碼不能直接通過
* 示範程式執行不出錯
每個檢查都另開子行程並設逾時，避免無窮迴圈卡住。
"""
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
sys.stdout.reconfigure(encoding="utf-8")
from pc.course import combos, instantiate  # noqa: E402

GRADER = os.path.join(HERE, "assets", "py", "grader.py")
LESSON_KEYS = ["id", "title", "source", "goals", "explain", "demo", "exercises"]
TPL_KEYS = ["id", "title", "mode", "prompt", "starter", "solution", "cases", "hints"]


def call(req, timeout=20):
    d = tempfile.mkdtemp(prefix="pycai-chk-")
    i, o = os.path.join(d, "in.json"), os.path.join(d, "out.json")
    json.dump(req, open(i, "w", encoding="utf-8"), ensure_ascii=False)
    try:
        subprocess.run([sys.executable, "-I", GRADER, i, o], timeout=timeout, check=True, capture_output=True)
    except subprocess.TimeoutExpired:
        return {"timeout": True}
    except subprocess.CalledProcessError as e:
        return {"crash": e.stderr.decode("utf-8", "replace")[-800:]}
    return json.load(open(o, encoding="utf-8"))


def check_file(path):
    errs = []
    data = json.load(open(path, encoding="utf-8"))
    ids = set()
    for L in data.get("lessons", []):
        lid = L.get("id", "?")
        for k in LESSON_KEYS:
            if not L.get(k):
                errs.append("%s 缺少欄位 %s" % (lid, k))
        if lid in ids:
            errs.append("%s 重複的課程代號" % lid)
        ids.add(lid)
        for i, d in enumerate(L.get("demo") or []):
            r = call({"action": "run", "code": d.get("code", ""), "stdin": d.get("stdin", "")})
            if r.get("timeout") or r.get("crash") or r.get("error"):
                errs.append("%s 示範 %d 執行失敗：%s" % (lid, i + 1, r.get("error") or r))
        tids = set()
        if len(L.get("exercises") or []) < 3:
            errs.append("%s 題目範本少於 3 個" % lid)
        for t in L.get("exercises") or []:
            tid = t.get("id", "?")
            for k in TPL_KEYS:
                if k not in t:
                    errs.append("%s/%s 缺少欄位 %s" % (lid, tid, k))
            if tid in tids:
                errs.append("%s/%s 重複的題目代號" % (lid, tid))
            tids.add(tid)
            if t.get("mode") not in ("stdout", "func"):
                errs.append("%s/%s mode 只能是 stdout 或 func" % (lid, tid))
                continue
            cs = combos(t, 40)
            if len(cs) < 4:
                errs.append("%s/%s 參數組合只有 %d 組（至少 4 組）" % (lid, tid, len(cs)))
            for v in cs:
                ex = instantiate(L, t, v)
                spec = {k: ex[k] for k in ("mode", "solution", "starter", "cases", "must_use", "float_tol")}
                r = call({"action": "check", "spec": spec})
                if r.get("timeout") or r.get("crash"):
                    errs.append("%s/%s %s 檢查逾時或當掉：%s" % (lid, tid, v, r))
                    break
                if r.get("problems"):
                    errs.append("%s/%s 參數 %s：%s" % (lid, tid, v, "；".join(r["problems"])))
                    break
        print("  %s %s 檢查完" % (lid, L.get("title", "")), flush=True)
    return errs


def main():
    files = sys.argv[1:] or [os.path.join(HERE, "assets", "course", f) for f in sorted(os.listdir(os.path.join(HERE, "assets", "course"))) if f != "index.json" and f.endswith(".json")]
    total = 0
    for f in files:
        print("檢查", os.path.basename(f), flush=True)
        errs = check_file(f)
        for e in errs:
            print("  ✗", e)
        total += len(errs)
    print("全部通過" if not total else "共 %d 個問題" % total)
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    main()
