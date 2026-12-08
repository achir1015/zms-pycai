/* 課程資料（assets/course/*.json）與出題規則（和 pc/course.py 相同：題目範本 × 參數組合，挑還沒做過的變化）。 */
(function (global) {
  'use strict';
  const C = { parts: [], lessons: [], byId: {} };
  let loading = null;

  C.load = function () {
    if (!loading) {
      loading = (async () => {
        const idx = await fetch('assets/course/index.json', { cache: 'no-cache' }).then((r) => r.json());
        const parts = [];
        for (const p of idx.parts) {
          let data = null;
          try { data = await fetch('assets/course/' + p.file, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)); } catch (e) { data = null; }
          if (!data) continue;
          const ls = data.lessons.map((L) => Object.assign(L, { part: p.id }));
          parts.push(Object.assign({}, p, { lessons: ls }));
          C.lessons.push(...ls);
        }
        C.parts = parts;
        for (const L of C.lessons) C.byId[L.id] = L;
        return C;
      })();
    }
    return loading;
  };

  C.lesson = (id) => C.byId[id];
  C.index = (id) => C.lessons.findIndex((L) => L.id === id);
  C.next = (id) => C.lessons[C.index(id) + 1] || null;
  C.prev = (id) => C.lessons[C.index(id) - 1] || null;

  const fill = (t, v) => (typeof t === 'string' ? t.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in v ? String(v[k]) : m)) : t);

  function combos(tpl, limit = 200) {
    const params = tpl.params || {};
    const keys = Object.keys(params).sort();
    let out = [{}];
    for (const k of keys) {
      const nx = [];
      for (const o of out) for (const val of params[k]) { nx.push(Object.assign({}, o, { [k]: val })); if (nx.length >= limit) break; }
      out = nx;
    }
    return out;
  }
  function hash(s) {
    let a = 2166136261, b = 5381;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; }
    return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
  }
  C.variantKey = (lid, tid, v) => hash(JSON.stringify([lid, tid, Object.keys(v).sort().map((k) => [k, v[k]])]));

  C.instantiate = function (L, tpl, v) {
    return {
      lesson: L.id, template: tpl.id, source: 'builtin',
      title: fill(tpl.title, v), prompt: fill(tpl.prompt, v), mode: tpl.mode || 'stdout', func: tpl.func || '',
      starter: fill(tpl.starter || '', v), solution: fill(tpl.solution, v), cases: (tpl.cases || ['']).map((c) => fill(c, v)),
      must_use: tpl.must_use || [], hints: (tpl.hints || []).map((x) => fill(x, v)), sample_in: fill(tpl.sample_in || '', v),
      float_tol: tpl.float_tol, variant: C.variantKey(L.id, tpl.id, v),
    };
  };

  /** 挑一道這位學員還沒做過的題目變化（全部做過就隨機） */
  C.pick = function (L, used) {
    const u = new Set(used || []);
    const pool = [];
    for (const tpl of L.exercises || []) for (const v of combos(tpl)) pool.push([u.has(C.variantKey(L.id, tpl.id, v)) ? 1 : 0, Math.random(), tpl, v]);
    if (!pool.length) return null;
    pool.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return C.instantiate(L, pool[0][2], pool[0][3]);
  };
  C.variantCount = (L) => (L.exercises || []).reduce((n, t) => n + combos(t).length, 0);

  /** 講解文字：`反引號` → <code>，其餘跳脫 */
  C.rich = function (text) {
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return esc(String(text || '')).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  };

  global.Course = C;
})(window);
