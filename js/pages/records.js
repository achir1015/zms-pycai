/* 學習紀錄：每次上課的過程、日期、發問、錯誤中經助秘提示、進度百分比；老師可看全班。 */
(function (global) {
  'use strict';
  const { h } = global.UI;
  const P = global.Platform;
  const C = global.Course;
  const S = global.Store;
  const KIND = { start: '開始', explain: '講解', demo: '示範', quiz: '出題', run: '執行', error: '錯誤', ask: '發問', hint: '助秘提示', submit: '評分', pass: '通過', fail: '未通過', pause: '暫停', resume: '繼續', leave: '下課', aiexplain: '助秘講解' };

  global.App.register('records', {
    async render(main, arg) {
      this.uid = arg || '';
      const teacher = P.desktop && P.can('RPT', 2);
      const tabs = [['me', this.uid ? '學員紀錄' : '我的紀錄'], ['sessions', '每次上課'], ['timeline', '上課過程']];
      if (teacher) tabs.push(['class', '全班進度']);
      this.sub = h('div', { class: 'subtabs' }, tabs.map(([k, t]) => h('button', { 'data-k': k, onclick: () => this.show(k) }, t)));
      this.box = h('div');
      main.append(this.sub, this.box);
      this.show('me');
    },

    async show(k) {
      global.UI.$$('button', this.sub).forEach((b) => b.classList.toggle('on', b.dataset.k === k));
      this.box.innerHTML = '';
      try { await this[k](); } catch (e) { this.box.append(h('div', { class: 'card err' }, e.message)); }
    },

    async me() {
      const s = await S.summary(this.uid);
      const prog = s.progress || {};
      const pc = global.App.percent(prog);
      const c = s.counts || {};
      const who = s.user && this.uid ? s.user.name + '（' + s.user.uid + (s.user.dept ? '・' + s.user.dept : '') + '）' : '';
      const cv = h('canvas', { class: 'chart', style: { width: '100%', height: '220px' } });
      this.box.append(
        h('section', { class: 'card' }, h('h2', {}, (who ? who + '的' : '') + '學習進度'),
          h('div', { class: 'prog-bar' }, h('i', { style: { width: pc.pct + '%' } })),
          h('p', {}, '已通過 ', h('b', {}, pc.passed), '／' + pc.total + ' 課，進度 ', h('b', {}, pc.pct + '%'), s.last ? '　最近上課：' + s.last : ''),
          h('div', { class: 'kpis' },
            kpi(s.sessions, '上課次數'), kpi(global.fmtDur(s.seconds), '上課時間'), kpi(c.ask || 0, '發問'), kpi(c.hint || 0, '助秘提示'),
            kpi(c.error || 0, '錯誤'), kpi(c.submit || 0, '評分次數'), kpi(c.pause || 0, '暫停休息')),
          this.uid ? h('button', { onclick: () => global.App.go('records') }, '◀ 回我的紀錄') : null),
        h('section', { class: 'card' }, h('h2', {}, '最近 30 天每天上課分鐘'), cv),
        h('section', { class: 'card' }, h('h2', {}, '各課狀況'), this.lessonTable(prog)));
      const daily = s.daily || [];
      requestAnimationFrame(() => global.LineChart(cv, daily.map((d) => d.d), [{ name: '分鐘', color: '#16468c', data: daily.map((d) => Math.round(d.secs / 60)) }]));
    },

    lessonTable(prog) {
      const rows = C.lessons.filter((L) => prog[L.id]).map((L) => {
        const p = prog[L.id];
        return h('tr', {}, h('td', {}, L.id), h('td', {}, L.title), h('td', {}, p.status === 'passed' ? '✅ 通過' : '📖 學習中'),
          h('td', {}, global.fmtDur(p.seconds)), h('td', {}, p.attempts || 0), h('td', {}, p.asks || 0),
          h('td', {}, p.started_at || ''), h('td', {}, p.passed_at || ''),
          h('td', {}, h('button', { class: 'small', onclick: () => this.timeline(L.id) }, '過程'),
            P.desktop && P.can('RPT', 2) && this.uid ? h('button', { class: 'small', onclick: () => this.reset(L) }, '重設') : null));
      });
      if (!rows.length) return h('p', { class: 'muted' }, '還沒有上課紀錄。');
      return h('div', { class: 'table-wrap' }, h('table', {},
        h('tr', {}, ['課', '名稱', '狀態', '上課時間', '評分次數', '發問', '開始日期', '通過日期', ''].map((t) => h('th', {}, t))), rows));
    },

    async reset(L) {
      if (!(await global.UI.confirm('把這位學員的「' + L.id + ' ' + L.title + '」重設成未上課？（上課紀錄會保留）', '重設'))) return;
      await S.resetLesson(this.uid, L.id);
      global.UI.toast('已重設', 'ok');
      this.show('me');
    },

    async sessions() {
      const rows = await S.sessions(this.uid ? { uid: this.uid } : {});
      const csv = () => {
        const lines = [['日期', '結束', '課', '名稱', '上課秒數', '暫停次數', '發問', '助秘提示', '錯誤', '結果']].concat(rows.map((s) => [s.started_at, s.ended_at, s.lesson, (C.lesson(s.lesson) || {}).title || '', s.seconds, s.pauses, s.asks, s.hints, s.errors, s.result === 'passed' ? '通過' : s.ended_at ? '暫時下課' : '上課中']));
        P.saveText(lines.map((r) => r.map((x) => '"' + String(x ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n'), '上課紀錄.csv');
      };
      this.box.append(h('section', { class: 'card' },
        h('div', { class: 'row-flex' }, h('h2', { class: 'grow' }, '每次上課（' + rows.length + ' 次）'), rows.length ? h('button', { onclick: csv }, '⬇ 匯出 CSV') : null),
        rows.length ? h('div', { class: 'table-wrap' }, h('table', {},
          h('tr', {}, ['日期', '課', '上課時間', '暫停', '發問', '助秘提示', '錯誤', '結果', ''].map((t) => h('th', {}, t))),
          rows.map((s) => h('tr', {},
            h('td', {}, s.started_at), h('td', {}, s.lesson + ' ' + ((C.lesson(s.lesson) || {}).title || '')), h('td', {}, global.fmtDur(s.seconds)),
            h('td', {}, s.pauses || 0), h('td', {}, s.asks || 0), h('td', {}, s.hints || 0), h('td', {}, s.errors || 0),
            h('td', {}, s.result === 'passed' ? '✅ 通過' : s.ended_at ? '暫時下課' : '上課中'),
            h('td', {}, h('button', { class: 'small', onclick: () => this.timeline('', s.id) }, '過程')))))) : h('p', { class: 'muted' }, '還沒有上課紀錄。')));
    },

    async timeline(lesson, sessionId) {
      global.UI.$$('button', this.sub).forEach((b) => b.classList.toggle('on', b.dataset.k === 'timeline'));
      this.box.innerHTML = '';
      const sel = h('select', {}, h('option', { value: '' }, '全部課程'), C.lessons.map((L) => h('option', { value: L.id, selected: L.id === lesson }, L.id + ' ' + L.title)));
      const only = h('select', {}, [['', '全部紀錄'], ['ask,hint', '只看發問與助秘提示'], ['error,hint', '只看錯誤與提示'], ['submit,pass,fail', '只看評分']].map(([v, t]) => h('option', { value: v }, t)));
      const list = h('ul', { class: 'timeline' });
      const load = async () => {
        const o = { lesson: sel.value, kinds: only.value ? only.value.split(',') : [], limit: 800 };
        if (this.uid) o.uid = this.uid;
        if (sessionId) o.session_id = sessionId;
        const rows = await S.events(o);
        list.innerHTML = '';
        if (!rows.length) list.append(h('li', {}, h('span', { class: 'muted' }, '沒有紀錄')));
        for (const e of rows) list.append(h('li', {}, h('span', { class: 'muted small' }, e.at + '　' + e.lesson), h('span', { class: 'k ' + e.kind }, KIND[e.kind] || e.kind), h('span', { class: 'c', html: C.rich(e.content) })));
      };
      sel.onchange = () => { sessionId = 0; load(); };
      only.onchange = load;
      this.box.append(h('section', { class: 'card' },
        h('div', { class: 'row-flex', style: { gap: '8px', flexWrap: 'wrap' } }, h('h2', { class: 'grow' }, sessionId ? '這次上課的過程' : '上課過程'), sel, only,
          sessionId ? h('button', { onclick: () => { sessionId = 0; load(); } }, '看全部') : null),
        h('p', { class: 'muted small' }, '每一筆都有時間：開始上課、看講解、執行示範、出題、執行錯誤、發問、助秘提示、送出評分、暫停、下課…'),
        list));
      await load();
    },

    async class() {
      const r = await S.classOverview(this.dept || '');
      const dsel = h('select', { onchange: (e) => { this.dept = e.target.value; this.show('class'); } }, h('option', { value: '' }, '全部班級'), (r.depts || []).map((d) => h('option', { value: d, selected: d === this.dept }, d)));
      const total = C.lessons.length || 1;
      this.box.append(h('section', { class: 'card' },
        h('div', { class: 'row-flex' }, h('h2', { class: 'grow' }, '全班進度'), dsel),
        h('div', { class: 'table-wrap' }, h('table', {},
          h('tr', {}, ['帳號', '姓名', '班級', '通過', '進度', '目前在', '上課時間', '發問', '錯誤', '最近上課', ''].map((t) => h('th', {}, t))),
          (r.rows || []).map((u) => h('tr', {},
            h('td', {}, u.uid + (u.demo ? '（範例）' : '')), h('td', {}, u.name), h('td', {}, u.dept || ''), h('td', {}, u.passed),
            h('td', {}, h('div', { class: 'prog-bar', style: { width: '90px' } }, h('i', { style: { width: Math.round(u.passed * 100 / total) + '%' } })), Math.round(u.passed * 100 / total) + '%'),
            h('td', {}, u.cur ? u.cur + ' ' + ((C.lesson(u.cur) || {}).title || '') : ''), h('td', {}, global.fmtDur(u.secs)), h('td', {}, u.asks), h('td', {}, u.errors), h('td', {}, u.last || ''),
            h('td', {}, h('button', { class: 'small', onclick: () => global.App.go('records', u.uid) }, '看紀錄'))))))));
    },
  });
  function kpi(v, t) { return h('div', { class: 'kpi' }, h('b', {}, v), h('small', {}, t)); }
})(window);
