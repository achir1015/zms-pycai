/* 程式編輯器：行號、Python 語法顏色、Tab 縮排、Enter 自動縮排（冒號後多縮 4 格）、Ctrl＋Enter 執行。
 * 不用外部套件（線上版、手機版、電腦版都一樣），手機上就是一般的文字框加顏色。 */
(function (global) {
  'use strict';
  const { h } = global.UI;

  const KW = new Set('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case'.split(' '));
  const BI = new Set('print input len range int float str bool list dict set tuple sum max min abs round sorted reversed enumerate zip map filter open type isinstance super format any all chr ord divmod pow id hex bin oct iter next repr hash help object property staticmethod classmethod'.split(' '));
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  /** Python 語法上色 → HTML（講解程式範例、編輯器共用） */
  function highlight(code) {
    const re = /("""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|[rRbBfF]{0,2}"(?:\\.|[^"\\\n])*"?|[rRbBfF]{0,2}'(?:\\.|[^'\\\n])*'?)|(#[^\n]*)|(\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b)|([A-Za-z_一-鿿][\w一-鿿]*)/g;
    let out = '', last = 0, m;
    while ((m = re.exec(code))) {
      out += esc(code.slice(last, m.index));
      const t = m[0];
      if (m[1]) out += '<span class="st">' + esc(t) + '</span>';
      else if (m[2]) out += '<span class="cm">' + esc(t) + '</span>';
      else if (m[3]) out += '<span class="nu">' + t + '</span>';
      else if (KW.has(t)) out += '<span class="kw">' + t + '</span>';
      else if (BI.has(t)) out += '<span class="bi">' + t + '</span>';
      else if (code[re.lastIndex] === '(') out += '<span class="fn">' + esc(t) + '</span>';
      else out += esc(t);
      last = re.lastIndex;
    }
    return out + esc(code.slice(last));
  }

  /** 唯讀的程式區塊 */
  function codeBlock(code) {
    const pre = h('pre', { class: 'code' });
    pre.innerHTML = highlight(code || '');
    return pre;
  }

  /**
   * 建立編輯器
   * @param {Object} o { value, onRun, onChange, minLines }
   * @returns {{el, get, set, focus, markLine}}
   */
  function create(o = {}) {
    const gutter = h('div', { class: 'gutter' });
    const pre = h('pre', { 'aria-hidden': 'true' });
    const ta = h('textarea', { spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', 'aria-label': '程式碼' });
    const area = h('div', { class: 'area' }, pre, ta);
    const el = h('div', { class: 'editor' }, gutter, area);
    let errLine = 0;
    const minLines = o.minLines || 12;

    function paint() {
      const v = ta.value;
      const lines = v.split('\n');
      const n = Math.max(lines.length, minLines);
      let g = '';
      for (let i = 1; i <= n; i++) g += i + '\n';
      gutter.textContent = g;
      let html = highlight(v);
      if (errLine > 0 && errLine <= lines.length) {
        const hl = html.split('\n');
        hl[errLine - 1] = '<span class="errline">' + (hl[errLine - 1] || ' ') + '</span>';
        html = hl.join('\n');
      }
      pre.innerHTML = html + '\n';
      ta.style.height = 'auto';
      ta.style.height = Math.max(ta.scrollHeight, n * 23.2 + 20) + 'px';
      pre.style.width = ta.scrollWidth + 'px';
    }
    area.addEventListener('scroll', () => { gutter.scrollTop = area.scrollTop; });

    function replaceSel(text, selStart, selEnd) {
      // 用 execCommand 才能保留「復原（Ctrl+Z）」；不支援時直接改
      ta.focus();
      if (!document.execCommand || !document.execCommand('insertText', false, text)) {
        const s = ta.selectionStart, e = ta.selectionEnd;
        ta.value = ta.value.slice(0, s) + text + ta.value.slice(e);
        ta.selectionStart = ta.selectionEnd = s + text.length;
      }
      if (selStart !== undefined) { ta.selectionStart = selStart; ta.selectionEnd = selEnd; }
    }

    ta.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); if (o.onRun) o.onRun(); return; }
      const v = ta.value, s = ta.selectionStart, en = ta.selectionEnd;
      if (e.key === 'Tab') {
        e.preventDefault();
        const ls = v.lastIndexOf('\n', s - 1) + 1;
        if (s === en && !e.shiftKey) { replaceSel('    '); return; }
        const le = v.indexOf('\n', en - (en > s && v[en - 1] === '\n' ? 1 : 0));
        const blockEnd = le < 0 ? v.length : le;
        const block = v.slice(ls, blockEnd);
        const nb = e.shiftKey ? block.replace(/^( {1,4}|\t)/gm, '') : block.replace(/^/gm, '    ');
        ta.selectionStart = ls; ta.selectionEnd = blockEnd;
        replaceSel(nb, ls, ls + nb.length);
        return;
      }
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        const ls = v.lastIndexOf('\n', s - 1) + 1;
        const line = v.slice(ls, s);
        let ind = (line.match(/^\s*/) || [''])[0];
        if (/:\s*(#.*)?$/.test(line)) ind += '    ';
        else if (/^\s*(return|break|continue|pass|raise)\b/.test(line)) ind = ind.slice(0, Math.max(0, ind.length - 4));
        replaceSel('\n' + ind);
        return;
      }
      if (e.key === 'Backspace' && s === en && s > 0) {
        const ls = v.lastIndexOf('\n', s - 1) + 1;
        const before = v.slice(ls, s);
        if (before.length && /^ +$/.test(before) && before.length % 4 === 0) {
          e.preventDefault();
          ta.selectionStart = s - 4;
          replaceSel('');
        }
      }
      const pairs = { '(': ')', '[': ']', '{': '}' };
      if (pairs[e.key] && s === en) {
        const nx = v[s];
        if (!nx || /[\s)\]}:,]/.test(nx)) { e.preventDefault(); replaceSel(e.key + pairs[e.key], s + 1, s + 1); }
      } else if ([')', ']', '}'].includes(e.key) && s === en && v[s] === e.key) {
        e.preventDefault(); ta.selectionStart = ta.selectionEnd = s + 1;
      }
    });
    ta.addEventListener('input', () => { errLine = 0; paint(); if (o.onChange) o.onChange(ta.value); });

    ta.value = o.value || '';
    setTimeout(paint, 0);
    return {
      el,
      textarea: ta,
      get: () => ta.value,
      set: (v) => { ta.value = v || ''; errLine = 0; paint(); },
      focus: () => ta.focus(),
      markLine: (n) => { errLine = n || 0; paint(); },
      refresh: paint,
    };
  }

  global.Editor = { create, highlight, codeBlock };
})(window);
