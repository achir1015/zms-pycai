/* 執行 Python：電腦版交給程式核心（另開子行程，用安裝版內建的 Python）；
 * 線上版／手機版用背景執行緒裡的 Pyodide。兩邊都用同一份 assets/py/grader.py，所以結果一致。 */
(function (global) {
  'use strict';
  const P = global.Platform;
  const TIMEOUT = 10000;
  let worker = null, seq = 0, booting = null;
  const waits = {};

  function newWorker() {
    worker = new Worker('js/pyworker.js', { type: 'module' });
    worker.onmessage = (e) => { const w = waits[e.data.id]; if (!w) return; delete waits[e.data.id]; clearTimeout(w.t); e.data.err ? w.rej(new Error(e.data.err)) : w.res(e.data.res); };
    worker.onerror = (e) => { for (const k of Object.keys(waits)) { waits[k].rej(new Error('Python 執行環境載入失敗：' + (e.message || '請確認網路'))); delete waits[k]; } };
    booting = null;
  }

  function post(req, timeout) {
    if (!worker) newWorker();
    return new Promise((res, rej) => {
      const id = ++seq;
      const t = setTimeout(() => {
        delete waits[id];
        worker.terminate(); worker = null; booting = null;          // 無窮迴圈：整個執行緒結束，下次重新載入
        res({ timeout: true, stdout: '', error: { type: 'TimeoutError', message: '執行超過 ' + (timeout / 1000) + ' 秒，已自動停止', line: null, tip: '可能有無窮迴圈：檢查 while 的條件會不會變成 False，或迴圈裡有沒有更新變數。', trace: 'TimeoutError' } });
      }, timeout);
      waits[id] = { res, rej, t };
      worker.postMessage({ id, req });
    });
  }

  const R = {};
  /** 先載入 Python（線上版第一次約 5～15 秒），回傳 Promise */
  R.boot = function () {
    if (P.desktop) return Promise.resolve();
    if (!booting) booting = post({ action: 'boot' }, 120000).then((r) => { if (r.timeout) { booting = null; throw new Error('Python 執行環境載入逾時，請確認網路後再試'); } return r; });
    return booting;
  };
  R.ready = () => P.desktop || !!(booting && worker);

  /** 執行程式 → {stdout, error:{type,message,line,tip,trace}} */
  R.run = async function (code, stdin) {
    if (P.desktop) return P.api('run', { code, stdin });
    await R.boot();
    return post({ action: 'run', code, stdin }, TIMEOUT);
  };

  /** 評分（線上版：題目物件在畫面上；電腦版：用題目代號，由程式核心取參考解答） */
  R.grade = async function (spec) {
    await R.boot();
    return post({ action: 'grade', spec }, TIMEOUT * 2);
  };
  R.check = async function (spec) {
    await R.boot();
    return post({ action: 'check', spec }, TIMEOUT * 2);
  };

  global.PyRun = R;
})(window);
