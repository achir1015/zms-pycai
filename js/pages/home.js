/* 首頁：歡迎、整體進度百分比、繼續上課、上課方式說明。 */
(function (global) {
  'use strict';
  const { h } = global.UI;
  const P = global.Platform;
  const C = global.Course;

  const HOW = [
    ['1', '講解', '助秘說明這一課的觀念，看不懂可以請助秘換個方式再講'],
    ['2', '示範', '執行示範程式，改改看、看結果，助秘逐段說明'],
    ['3', '測驗', '每次出不同的題目，自己寫程式；卡住就問助秘（只給提示）'],
    ['4', '通過', '評分全對才解鎖下一課；可以隨時暫停或暫時下課'],
  ];

  global.App.register('home', {
    async render(main) {
      const name = P.user ? P.user.name : '';
      const resumeBox = h('div', { class: 'acts' }, h('span', { class: 'muted' }, '讀取進度中…'));
      const hero = h('section', { class: 'hero' },
        h('div', {}, h('h1', {}, (name ? name + '，' : '') + '歡迎來到 Python 設計師 CAI！'),
          h('p', {}, '從 print 一路學到設計模式、財務會計與 AI 電腦視覺，共 ' + C.lessons.length + ' 課。每一課由 AI CAI 助秘講解、示範後出題，您自己動手寫程式，助秘在旁邊等您發問，但只給提示、不會幫您寫。不限時間，通過了才往下一課。'),
          resumeBox));
      const how = h('section', { class: 'card' }, h('h2', {}, '每一課怎麼上'),
        h('div', { class: 'path' }, HOW.map(([n, t, d]) => h('div', { class: 'step' }, h('span', { class: 'n' }, n), h('b', {}, t), h('small', {}, d)))));
      const stats = h('section', { class: 'card' }, h('h2', {}, '我的進度'), h('div', { class: 'muted' }, '讀取中…'));
      main.append(hero, how, stats);

      try {
        const [pr, s] = await Promise.all([global.Store.progress(), global.Store.summary()]);
        const prog = pr.progress || {};
        const pc = global.App.percent(prog);
        // 下一課：草稿優先，其次第一個沒通過的課
        let target = pr.resume ? C.lesson(pr.resume.lesson) : null;
        if (!target) target = C.lessons.find((L) => (prog[L.id] || {}).status !== 'passed') || null;
        resumeBox.innerHTML = '';
        if (target) {
          const started = !!prog[target.id];
          resumeBox.append(
            h('button', { class: 'primary big', onclick: () => global.App.go('classroom', target.id) }, (started ? '▶ 繼續上課：' : '▶ 開始上課：') + target.id + ' ' + target.title),
            h('button', { class: 'big', onclick: () => global.App.go('catalog') }, '📚 課程目錄'),
            h('button', { class: 'big', onclick: () => global.Guide && global.Guide.menu() }, '🔊 聽語音教學'));
          if (pr.resume) resumeBox.append(h('p', { class: 'hint', style: { flexBasis: '100%' } }, '上次停在「' + ({ explain: '講解', demo: '示範', quiz: '測驗' }[pr.resume.stage] || '講解') + '」（' + pr.resume.at + '），會從那裡接著上。'));
        } else {
          resumeBox.append(h('b', {}, '🎓 恭喜！全部課程都通過了。'), h('button', { class: 'big', onclick: () => global.App.go('lab') }, '🧪 到範例實驗室自由練習'));
        }
        const c = s.counts || {};
        stats.innerHTML = '';
        stats.append(h('h2', {}, '我的進度'),
          h('div', { class: 'prog-bar', title: pc.pct + '%' }, h('i', { style: { width: pc.pct + '%' } })),
          h('p', {}, '已通過 ', h('b', {}, pc.passed), ' ／ ' + pc.total + ' 課，進度 ', h('b', {}, pc.pct + '%')),
          h('div', { class: 'kpis' },
            kpi(s.sessions || 0, '上課次數'), kpi(global.fmtDur(s.seconds), '上課時間'),
            kpi(c.ask || 0, '發問次數'), kpi(c.hint || 0, '助秘提示'), kpi(c.error || 0, '錯誤（學習中）'), kpi(c.submit || 0, '送出評分')),
          h('p', { class: 'muted small' }, s.last ? '最近一次上課：' + s.last : '還沒有上課紀錄。'),
          !P.desktop ? h('p', { class: 'hint small' }, '線上版的進度存在這台裝置的瀏覽器裡；想先看看紀錄長什麼樣子，可以到「系統 → 虛擬範例」載入範例。') : null);
      } catch (e) { stats.append(h('p', { class: 'muted' }, e.message)); }
    },
  });
  function kpi(v, t) { return h('div', { class: 'kpi' }, h('b', {}, v), h('small', {}, t)); }
})(window);
