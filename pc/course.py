"""課程資料（assets/course/*.json，和網頁共用）與出題：題目範本 → 一道有變化的題目。

課程 JSON 格式見 docs/課程格式.md。網頁版的同一套出題規則在 js/course.js（兩邊要一致）。
"""
import hashlib
import itertools
import json
import os
import random
import re

from .settings import resource_dir


def course_dir():
    for base in (os.path.join(resource_dir(), "site"), resource_dir(),
                 os.path.dirname(os.path.dirname(os.path.abspath(__file__)))):
        d = os.path.join(base, "assets", "course")
        if os.path.isfile(os.path.join(d, "index.json")):
            return d
    raise FileNotFoundError("找不到課程資料 assets/course")


_CACHE = {}


def load():
    """回傳 {"parts": [...], "lessons": [課程...依順序]}"""
    if "c" in _CACHE:
        return _CACHE["c"]
    d = course_dir()
    idx = json.load(open(os.path.join(d, "index.json"), encoding="utf-8"))
    lessons = []
    for p in idx["parts"]:
        f = os.path.join(d, p["file"])
        if not os.path.isfile(f):
            continue
        data = json.load(open(f, encoding="utf-8"))
        for L in data["lessons"]:
            L["part"] = p["id"]
            lessons.append(L)
    out = {"parts": idx["parts"], "lessons": lessons}
    _CACHE["c"] = out
    return out


def lesson(lid):
    for L in load()["lessons"]:
        if L["id"] == lid:
            return L
    return None


def next_lesson(lid):
    ls = load()["lessons"]
    for i, L in enumerate(ls):
        if L["id"] == lid and i + 1 < len(ls):
            return ls[i + 1]
    return None


_PH = re.compile(r"\{\{(\w+)\}\}")


def fill(text, values):
    if not isinstance(text, str):
        return text
    return _PH.sub(lambda m: str(values[m.group(1)]) if m.group(1) in values else m.group(0), text)


def combos(tpl, limit=200):
    """題目範本所有參數組合（最多 limit 組）"""
    params = tpl.get("params") or {}
    keys = sorted(params)
    out = []
    for vals in itertools.product(*[params[k] for k in keys]):
        out.append(dict(zip(keys, vals)))
        if len(out) >= limit:
            break
    return out or [{}]


def variant_key(lid, tid, values):
    raw = json.dumps([lid, tid, values], ensure_ascii=False, sort_keys=True)
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:16]


def instantiate(L, tpl, values):
    ex = {
        "lesson": L["id"], "template": tpl["id"], "source": "builtin",
        "title": fill(tpl["title"], values), "prompt": fill(tpl["prompt"], values),
        "mode": tpl.get("mode", "stdout"), "func": tpl.get("func", ""),
        "starter": fill(tpl.get("starter", ""), values), "solution": fill(tpl["solution"], values),
        "cases": [fill(c, values) for c in tpl.get("cases") or [""]],
        "must_use": tpl.get("must_use") or [], "hints": [fill(h, values) for h in tpl.get("hints") or []],
        "sample_in": fill(tpl.get("sample_in", ""), values), "float_tol": tpl.get("float_tol"),
    }
    ex["variant"] = variant_key(L["id"], tpl["id"], values)
    return ex


def pick_exercise(L, used=(), rnd=None):
    """從這一課的題目範本挑一道「這位學員還沒做過的組合」；全部做過就隨機挑。"""
    rnd = rnd or random.Random()
    used = set(used)
    pool = []
    for tpl in L.get("exercises") or []:
        for v in combos(tpl):
            k = variant_key(L["id"], tpl["id"], v)
            pool.append((k in used, rnd.random(), tpl, v))
    if not pool:
        return None
    pool.sort(key=lambda x: (x[0], x[1]))
    _, _, tpl, v = pool[0]
    return instantiate(L, tpl, v)
