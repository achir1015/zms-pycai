/* 線上版／手機版的 Python 執行環境：在背景執行緒載入 Pyodide（WebAssembly 版 Python），
 * 再載入和電腦版同一份 assets/py/grader.py。執行太久時主畫面會直接把這個執行緒結束（無窮迴圈也不會卡住）。 */
/* Pyodide 314 以後只支援 module worker（pyrun.js 用 { type: 'module' } 建立） */
import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs';
const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';
let ready = null;

function boot() {
  if (!ready) {
    ready = (async () => {
      const py = await loadPyodide({ indexURL: PYODIDE });
      const src = await (await fetch(new URL('../assets/py/grader.py', import.meta.url))).text();
      py.FS.writeFile('/home/pyodide/pycai_grader.py', src);
      py.runPython('import sys, os\nsys.path.insert(0, "/home/pyodide")\nimport pycai_grader, json\nos.makedirs("/home/pyodide/work", exist_ok=True)\nos.chdir("/home/pyodide/work")');
      return py;
    })();
  }
  return ready;
}

self.onmessage = async (e) => {
  const { id, req } = e.data;
  try {
    const py = await boot();
    if (req.action === 'boot') { self.postMessage({ id, res: { ok: true } }); return; }
    py.globals.set('REQ_JSON', JSON.stringify(req));
    const out = py.runPython(`
_r = json.loads(REQ_JSON)
for _n, _t in (_r.get("files") or {}).items():
    open(os.path.basename(_n), "w", encoding="utf-8").write(_t)
if _r.get("action") == "grade":
    _o = pycai_grader.grade(_r["spec"])
elif _r.get("action") == "check":
    _o = {"problems": pycai_grader.check_template(_r["spec"])}
else:
    _o = pycai_grader.run(_r.get("code") or "", _r.get("stdin") or "")
json.dumps(_o, ensure_ascii=False)`);
    self.postMessage({ id, res: JSON.parse(out) });
  } catch (err) {
    self.postMessage({ id, err: String(err && err.message || err) });
  }
};
