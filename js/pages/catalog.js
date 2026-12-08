/* 課程目錄：六篇、每課狀態（通過／學習中／下一課／未解鎖）。沒通過上一課不能往下一課。 */
(function (global) {
  'use strict';
  const { h } = global.UI;
  const P = global.Platform;
  const C = global.Course;

  global.App.register('catalog', {
    async render(main) {
      const pr = await global.Store.progress();
      const prog = pr.progress || {};
      const pc = global.App.percent(prog);
      const skip = P.desktop && P.can('LEARN', 2);
      const nextId = (C.lessons.find((L) => (prog[L.id] || {}).status !== 'passed') || {}).id;
      main.append(h('section', { class: 'card' },
        h('h2', {}, '課程目錄（共 ' + pc.total + ' 課）'),
        h('div', { class: 'prog-bar' }, h('i', { style: { width: pc.pct + '%' } })),
        h('p', {}, '已通過 ' + pc.passed + ' 課，進度 ' + pc.pct + '%。', h('span', { class: 'muted' }, skip ? '（您是老師／管理員，可以直接打開任何一課）' : '依序上課：通過上一課的測驗才會解鎖下一課。'))));
      let prevPassed = true;
      for (const part of C.parts) {
        const passedN = part.lessons.filter((L) => (prog[L.id] || {}).status === 'passed').length;
        const grid = h('div', { class: 'lgrid' });
        for (const L of part.lessons) {
          const st = (prog[L.id] || {}).status;
          const open = skip || prevPassed || st;
          let cls = 'lcard', label = '🔒 未解鎖';
          if (st === 'passed') { cls += ' passed'; label = '✅ 已通過'; }
          else if (st === 'learning') { cls += ' learning'; label = '📖 學習中'; }
          else if (open) { cls += L.id === nextId ? ' next' : ''; label = '▶ 可以上課'; }
          else cls += ' locked';
          const p = prog[L.id] || {};
          grid.append(h('button', {
            class: cls, title: (L.goals || []).join('\n'),
            onclick: () => (open ? global.App.go('classroom', L.id) : global.UI.toast('要先通過上一課（' + (C.prev(L.id) || {}).id + '）的測驗，才能上這一課', 'err')),
          }, h('span', { class: 'no' }, L.id), h('b', {}, L.title),
            h('small', {}, '約 ' + (L.minutes || 30) + ' 分鐘・' + C.variantCount(L) + ' 種題目變化'),
            h('span', { class: 'st' }, label + (p.attempts ? '・評分 ' + p.attempts + ' 次' : '') + (p.asks ? '・發問 ' + p.asks + ' 次' : ''))));
          prevPassed = st === 'passed';
        }
        main.append(h('section', { class: 'card part' },
          h('div', { class: 'part-head' }, h('span', { class: 'ic' }, part.icon), h('div', {}, h('h2', {}, part.title), h('small', {}, part.desc + '・已通過 ' + passedN + '／' + part.lessons.length))),
          grid));
      }
      main.append(h('p', { class: 'muted small' }, '課程主題參考《史上最強 Python 入門邁向頂尖高手之路王者歸來》、《Python 在財務與會計上的應用》、《AI 之眼》與 Python-100-Days、Python-Design-Patterns-for-AI；講解與題目為本系統原創。'));
    },
  });
})(window);
