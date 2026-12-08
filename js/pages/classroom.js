/* 上課：講解 → 示範 → 測驗。
 * 測驗時 AI CAI 助秘在右邊等學員發問，只給提示、不代寫答案；評分全對才解鎖下一課。
 * 可以暫停休息、暫時下課；草稿（階段、程式、對話）自動存檔，下次從同一個地方繼續。 */
(function (global) {
  'use strict';
  const { h } = global.UI;
  const P = global.Platform;
  const C = global.Course;
  const S = global.Store;
  const STAGES = [['explain', '① 講解'], ['demo', '② 示範'], ['quiz', '③ 測驗']];
  const STAGE_NAME = { explain: '講解', demo: '示範', quiz: '測驗' };

  const page = {
    st: null,

    async render(main, lid) {
      if (!lid) lid = await this.defaultLesson();
      const L = C.lesson(lid);
      if (!L) { main.append(h('div', { class: 'card' }, h('p', {}, '找不到這一課。'), h('button', { onclick: () => global.App.go('catalog') }, '回課程目錄'))); return; }
      let open;
      try { open = await S.openLesson(lid); }
      catch (e) {
        main.append(h('div', { class: 'card' }, h('h2', {}, '🔒 ' + L.id + ' ' + L.title), h('p', {}, e.message),
          h('button', { class: 'primary', onclick: () => global.App.go('catalog') }, '回課程目錄')));
        return;
      }
      const dr = open.draft || {};
      const aiReady = await S.aiSettings().then((x) => x.ready).catch(() => false);
      const st = this.st = {
        L, sid: open.session_id, stage: dr.stage || 'explain', step: Math.min(dr.step || 0, Math.max(0, (L.explain || []).length - 1)),
        ex: open.exercise || null, code: dr.code || '', chat: dr.chat || [], passed: (open.progress || {}).status === 'passed',
        acc: 0, paused: false, hintIdx: 0, lastResult: '', aiReady, busy: false, seen: new Set(), main,
      };
      if (st.ex && !st.code) st.code = st.ex.starter || '';
      // 頁首
      this.clock = h('span', { class: 'clock', title: '本課累計上課時間（暫停時不計）' });
      this.secs = (open.progress || {}).seconds || 0;
      this.stageBar = h('div', { class: 'stages' });
      const head = h('section', { class: 'class-head' },
        h('h1', {}, L.id + '　' + L.title), this.stageBar, h('span', { class: 'grow' }), this.clock,
        h('button', { onclick: () => this.pause(), title: '暫停計時，休息一下' }, '⏸ 暫停休息'),
        h('button', { onclick: () => this.leaveClass(), title: '先下課，下次從這裡繼續' }, '🚪 暫時下課'),
        h('div', { class: 'src' }, (L.source ? '參考：' + L.source + '　' : '') + (st.passed ? '✅ 這一課已經通過，可以複習或再練習。' : '通過測驗才會解鎖下一課。')));
      this.body = h('div');
      main.append(head, this.body);
      if (open.draft) global.UI.toast('歡迎回來！從上次的「' + STAGE_NAME[st.stage] + '」繼續', 'ok');
      this.go(st.stage, true);
      this.startTimer();
    },

    async defaultLesson() {
      const pr = await S.progress();
      if (pr.resume) return pr.resume.lesson;
      const prog = pr.progress || {};
      return (C.lessons.find((L) => (prog[L.id] || {}).status !== 'passed') || C.lessons[0]).id;
    },

    // ---------------------------------------------------------------- 計時、暫停、下課
    startTimer() {
      clearInterval(this.t);
      this.drawClock();
      this.t = setInterval(() => {
        const st = this.st;
        if (!st || st.paused || document.hidden) return;
        st.acc++; this.secs++;
        this.drawClock();
        if (st.acc >= 20) this.flushTick();
      }, 1000);
    },
    drawClock() { this.clock.textContent = '⏱ ' + global.fmtClock(this.secs); },
    flushTick() {
      const st = this.st;
      if (!st || !st.acc) return;
      const n = st.acc; st.acc = 0;
      S.tick(st.sid, st.L.id, n, st.stage).catch(() => 0);
    },
    pause(auto) {
      const st = this.st;
      if (!st || st.paused) return;
      st.paused = true;
      this.flushTick();
      S.event(st.sid, st.L.id, 'pause', auto ? '切到背景，自動暫停' : '暫停休息').catch(() => 0);
      const t0 = Date.now();
      const big = h('div', { class: 'big' }, '00:00');
      const back = h('div', { class: 'pause-back' },
        h('div', { style: { fontSize: '40px' } }, '☕'), h('h2', {}, '休息一下'),
        big, h('p', {}, '計時已暫停。起來走走、喝杯水，眼睛看看遠方。準備好了再按「繼續上課」。'),
        h('div', { class: 'acts' },
          h('button', { class: 'primary big', onclick: () => resume() }, '▶ 繼續上課'),
          h('button', { class: 'big', onclick: () => { resume(true); this.leaveClass(); } }, '🚪 暫時下課')));
      const tt = setInterval(() => { big.textContent = global.fmtClock((Date.now() - t0) / 1000); }, 500);
      const resume = (silent) => {
        clearInterval(tt); back.remove(); st.paused = false;
        if (!silent) S.event(st.sid, st.L.id, 'resume', '休息 ' + global.fmtDur((Date.now() - t0) / 1000) + ' 後繼續').catch(() => 0);
      };
      document.body.append(back);
    },
    autoPause() { this.pause(true); },
    async leaveClass() {
      const st = this.st;
      if (!st) return;
      await this.saveDraftNow();
      this.flushTick();
      await S.event(st.sid, st.L.id, 'leave', '暫時下課（停在' + STAGE_NAME[st.stage] + '）').catch(() => 0);
      await S.endSession(st.sid, st.L.id, 'break').catch(() => 0);
      st.ended = true;
      global.UI.toast('已經記下進度，下次會從「' + STAGE_NAME[st.stage] + '」繼續。辛苦了！', 'ok');
      global.App.go('home');
    },
    leave() {
      clearInterval(this.t);
      const st = this.st;
      if (!st) return;
      this.flushTick();
      if (!st.ended) { this.saveDraftNow(); S.endSession(st.sid, st.L.id, 'break').catch(() => 0); }
      this.st = null;
    },

    // ---------------------------------------------------------------- 草稿
    saveDraft() { clearTimeout(this.dt); this.dt = setTimeout(() => this.saveDraftNow(), 1500); },
    saveDraftNow() {
      clearTimeout(this.dt);
      const st = this.st;
      if (!st || st.ended || st.passedNow) return Promise.resolve();
      return S.saveDraft(st.L.id, { stage: st.stage, step: st.step, exercise_id: st.ex ? st.ex.id : 0, code: st.code, chat: st.chat.slice(-60) }).catch(() => 0);
    },

    // ---------------------------------------------------------------- 階段切換
    go(stage, first) {
      const st = this.st;
      st.stage = stage;
      this.stageBar.innerHTML = '';
      const order = STAGES.map((x) => x[0]);
      for (const [k, t] of STAGES) {
        this.stageBar.append(h('button', { class: (k === stage ? 'on' : '') + (order.indexOf(k) < order.indexOf(stage) ? ' done' : ''), onclick: () => this.go(k) }, t));
      }
      this.body.innerHTML = '';
      if (stage === 'explain') this.renderExplain();
      else if (stage === 'demo') this.renderDemo();
      else this.renderQuiz();
      if (!first) { this.flushTick(); S.tick(st.sid, st.L.id, 0, stage).catch(() => 0); this.saveDraft(); }
      st.main.scrollTop = 0; window.scrollTo(0, 0);
    },

    // ---------------------------------------------------------------- ① 講解
    renderExplain() {
      const st = this.st, L = st.L, secs = L.explain || [];
      const sec = secs[st.step] || { h: '', p: '' };
      const aiOut = h('div');
      const q = h('input', { placeholder: '這段哪裡不懂？可以直接問助秘（選填）', style: { flex: 1, minWidth: '200px' } });
      const askAI = async () => {
        if (!st.aiReady) { aiOut.replaceChildren(h('div', { class: 'ai-box' }, '還沒有設定 AI 金鑰，助秘暫時不能換方式講解。可以先看下面的示範，或到「系統 → AI 助秘設定」填入金鑰。')); return; }
        const box = h('div', { class: 'ai-box typing' }, '助秘想一下…');
        aiOut.replaceChildren(box);
        try {
          const ans = await global.AI.explainMore(L, sec, q.value.trim());
          box.classList.remove('typing'); box.innerHTML = C.rich(ans);
          S.event(st.sid, L.id, 'aiexplain', '講解「' + sec.h + '」' + (q.value.trim() ? '：' + q.value.trim() : '（換個方式講）')).catch(() => 0);
          q.value = '';
        } catch (e) { box.classList.remove('typing'); box.textContent = e.message; }
      };
      q.addEventListener('keydown', (e) => { if (e.key === 'Enter') askAI(); });
      const last = st.step >= secs.length - 1;
      this.body.append(
        st.step === 0 ? h('section', { class: 'card' }, h('h2', {}, '🎯 這一課的學習目標'), h('ul', { class: 'goals' }, (L.goals || []).map((g) => h('li', { html: C.rich(g) })))) : null,
        h('section', { class: 'card explain-sec' },
          h('div', { class: 'muted small' }, '講解 ' + (st.step + 1) + '／' + secs.length),
          h('h3', {}, sec.h), h('p', { html: C.rich(sec.p) }),
          sec.code ? global.Editor.codeBlock(sec.code) : null,
          h('div', { class: 'row-flex', style: { gap: '6px', flexWrap: 'wrap', marginTop: '8px' } },
            q, h('button', { onclick: askAI }, '🙋 請助秘換個方式講')),
          aiOut,
          h('div', { class: 'sec-nav' },
            h('button', { disabled: st.step === 0, onclick: () => { st.step--; this.go('explain'); } }, '◀ 上一段'),
            h('div', { class: 'acts' }, secs.map((_, i) => h('button', { class: 'small' + (i === st.step ? ' primary' : ''), onclick: () => { st.step = i; this.go('explain'); } }, i + 1))),
            last ? h('button', { class: 'primary', onclick: () => { S.event(st.sid, L.id, 'explain', '看完講解（' + secs.length + ' 段）').catch(() => 0); this.go('demo'); } }, '看示範 ▶')
              : h('button', { class: 'primary', onclick: () => { st.step++; this.go('explain'); } }, '下一段 ▶'))));
    },

    // ---------------------------------------------------------------- ② 示範
    renderDemo() {
      const st = this.st, L = st.L;
      this.body.append(h('section', { class: 'card' }, h('h2', {}, '② 示範：執行看看，也可以改改看'),
        h('p', { class: 'muted' }, '按「▶ 執行」看結果；把數字或文字改一改再執行，觀察輸出怎麼變。改壞了按「↺ 還原」。')));
      (L.demo || []).forEach((d, i) => {
        const ed = global.Editor.create({ value: d.code, minLines: 4, onRun: () => run() });
        const stdin = d.stdin != null && d.stdin !== '' ? h('textarea', { rows: 2, placeholder: '程式要讀的輸入（每行一筆）' }, d.stdin) : null;
        const out = h('pre', { class: 'out' }, '（按 ▶ 執行）');
        const aiOut = h('div');
        let lastOut = '';
        const run = async () => {
          out.textContent = P.desktop || global.PyRun.ready() ? '執行中…' : '第一次執行要載入 Python（約 5～15 秒）…';
          try {
            const r = await global.PyRun.run(ed.get(), stdin ? stdin.value : '');
            lastOut = showOut(out, r, ed);
            if (!st.seen.has('demo' + i)) { st.seen.add('demo' + i); S.event(st.sid, L.id, 'demo', '執行示範「' + d.title + '」' + (r.error ? '（' + r.error.type + '）' : '')).catch(() => 0); }
          } catch (e) { out.textContent = e.message; }
        };
        const explain = async () => {
          if (!st.aiReady) { aiOut.replaceChildren(h('div', { class: 'ai-box' }, '還沒有設定 AI 金鑰，助秘暫時不能說明。示範旁邊的說明文字也可以參考。')); return; }
          const box = h('div', { class: 'ai-box typing' }, '助秘看一下這段程式…');
          aiOut.replaceChildren(box);
          try {
            const ans = await global.AI.explainDemo(L, { title: d.title, code: ed.get() }, lastOut);
            box.classList.remove('typing'); box.innerHTML = C.rich(ans);
            S.event(st.sid, L.id, 'aiexplain', '說明示範「' + d.title + '」').catch(() => 0);
          } catch (e) { box.classList.remove('typing'); box.textContent = e.message; }
        };
        this.body.append(h('section', { class: 'card' },
          h('h3', {}, '示範 ' + (i + 1) + '：' + d.title),
          d.note ? h('p', { html: C.rich(d.note) }) : null,
          ed.el,
          h('div', { class: 'acts', style: { margin: '8px 0' } },
            h('button', { class: 'primary', onclick: run }, '▶ 執行（Ctrl＋Enter）'),
            h('button', { onclick: () => ed.set(d.code) }, '↺ 還原'),
            h('button', { onclick: explain }, '🤖 請助秘逐段說明')),
          h('div', { class: 'io' }, stdin ? h('label', {}, '輸入', stdin) : h('div', { class: 'muted small' }, '這個示範不需要輸入。'), h('div', {}, h('div', { class: 'muted small' }, '執行結果'), out)),
          aiOut));
      });
      this.body.append(h('div', { class: 'sec-nav' },
        h('button', { onclick: () => { st.step = Math.max(0, (L.explain || []).length - 1); this.go('explain'); } }, '◀ 回講解'),
        h('button', { class: 'primary big', onclick: () => this.go('quiz') }, '我準備好了，開始測驗 ▶')));
    },

    // ---------------------------------------------------------------- ③ 測驗
    renderQuiz() {
      const st = this.st;
      if (!st.ex) { this.renderPicker(); return; }
      this.renderExercise();
    },

    renderPicker() {
      const st = this.st, L = st.L;
      const n = C.variantCount(L);
      const msg = h('p', { class: 'muted' });
      const choose = async (kind) => {
        if (st.busy) return;
        st.busy = true;
        try {
          let ex;
          if (kind === 'ai') {
            msg.textContent = '🤖 AI 助秘出題中，並在 Python 裡驗證參考解答（約 20～60 秒）…';
            try {
              const draft = await global.AI.newExercise(L, await S.usedTitles(L.id));
              ex = await S.addAIExercise(L.id, draft);
            } catch (e) {
              global.UI.toast('AI 出題沒有成功（' + e.message.slice(0, 80) + '），改用內建題目變化', 'err');
              ex = null;
            }
          }
          if (!ex) { msg.textContent = '出題中…'; ex = await S.pickExercise(L.id); }
          st.ex = ex; st.code = ex.starter || ''; st.hintIdx = 0; st.lastResult = '';
          st.chat.push({ role: 'sys', text: '新題目：' + ex.title + (ex.source === 'ai' ? '（AI 出題）' : '') });
          S.event(st.sid, L.id, 'quiz', '出題：' + (ex.source === 'ai' ? 'AI 出題（Python MCP）' : '內建題目變化') + '「' + ex.title + '」').catch(() => 0);
          this.saveDraftNow();
          this.go('quiz');
        } catch (e) { msg.textContent = e.message; }
        st.busy = false;
      };
      this.body.append(h('section', { class: 'card' },
        h('h2', {}, '③ 測驗：要怎麼出題？'),
        h('p', {}, '兩種都是「每次不一樣」的題目，不會一直考同一題。寫程式的時候，右邊的 AI CAI 助秘會等您發問，但只給提示、不會幫您寫答案。不限時間，評分全對就通過。'),
        h('div', { class: 'path' },
          h('button', { class: 'step', onclick: () => choose('builtin') }, h('span', { class: 'n' }, '🎲'), h('b', {}, '內建題目變化'), h('small', {}, '這一課有 ' + n + ' 種變化，優先出您還沒做過的。不需要網路金鑰。')),
          h('button', { class: 'step', onclick: () => (st.aiReady ? choose('ai') : global.UI.toast('還沒有設定 AI 金鑰：請到「系統 → AI 助秘設定」', 'err')) },
            h('span', { class: 'n' }, '🤖'), h('b', {}, 'AI 出新題（Python MCP 出題）'), h('small', {}, st.aiReady ? '助秘依這一課的重點出一道全新的生活／商用題目，並先驗證參考解答。' : '需要先設定 Claude API 金鑰。'))),
        msg));
    },

    renderExercise() {
      const st = this.st, L = st.L, ex = st.ex;
      const ed = this.ed = global.Editor.create({ value: st.code, minLines: 12, onRun: () => run(), onChange: (v) => { st.code = v; this.saveDraft(); } });
      const stdin = h('textarea', { rows: 3, placeholder: ex.mode === 'func' ? '（函式題通常不需要輸入）' : '執行時 input() 要讀的內容，每行一筆' }, ex.sample_in || '');
      const out = h('pre', { class: 'out' }, ex.mode === 'func' ? '函式題：寫好函式後，可以在程式最下面加 print(函式(…)) 自己測試；評分時會自動呼叫您的函式。' : '（按 ▶ 執行，先用上面的輸入測試看看）');
      const result = h('div');
      const run = async () => {
        out.textContent = P.desktop || global.PyRun.ready() ? '執行中…' : '第一次執行要載入 Python（約 5～15 秒）…';
        try {
          const r = await global.PyRun.run(ed.get(), stdin.value);
          showOut(out, r, ed);
          st.lastResult = r.error ? '執行錯誤 ' + r.error.type + '：' + r.error.message + (r.error.line ? '（第 ' + r.error.line + ' 行）' : '') : '執行成功，輸出：\n' + String(r.stdout || '').slice(0, 600);
          S.event(st.sid, L.id, r.error ? 'error' : 'run', r.error ? r.error.type + '：' + r.error.message + (r.error.line ? '（第 ' + r.error.line + ' 行）' : '') : '執行程式').catch(() => 0);
        } catch (e) { out.textContent = e.message; }
      };
      const submit = async (btn) => {
        if (st.busy) return;
        st.busy = true; btn.disabled = true;
        result.replaceChildren(h('div', { class: 'result-box' }, '評分中…（用 ' + ex.cases.length + ' 組測試資料檢查）'));
        try {
          const r = await S.grade(st.sid, ex, ed.get());
          this.showResult(result, r);
        } catch (e) { result.replaceChildren(h('div', { class: 'result-box fail' }, e.message)); }
        st.busy = false; btn.disabled = false;
      };
      const subBtn = h('button', { class: 'primary', onclick: () => submit(subBtn) }, '✅ 送出評分');
      const tags = [h('span', { class: 'tag' + (ex.source === 'ai' ? ' ai' : ' mcp') }, ex.source === 'ai' ? '🤖 AI 出題・Python MCP' : '🎲 內建題目變化'),
        h('span', { class: 'tag' }, ex.mode === 'func' ? '函式題：比對回傳值' : '輸出題：比對 print 結果'),
        (ex.must_use || []).length ? h('span', { class: 'tag' }, '必須用到：' + ex.must_use.map(mustLabel).join('、')) : null];
      const main = h('div', { class: 'quiz-main' },
        h('section', { class: 'card' }, h('div', { class: 'qmeta' }, tags), h('h2', {}, ex.title), h('div', { class: 'qprompt', html: C.rich(ex.prompt) })),
        ed.el,
        h('div', { class: 'acts' },
          h('button', { onclick: run }, '▶ 執行（Ctrl＋Enter）'), subBtn,
          h('button', { onclick: async () => { if (await global.UI.confirm('把程式還原成題目一開始的樣子？')) { ed.set(ex.starter || ''); st.code = ed.get(); this.saveDraft(); } } }, '↺ 重設'),
          h('button', { onclick: async () => { if (await global.UI.confirm('換一道題目？（目前的程式會清掉）', '換一題')) { st.ex = null; st.code = ''; this.go('quiz'); } } }, '🔄 換一題'),
          h('button', { onclick: () => this.go('demo') }, '◀ 回去看示範')),
        h('div', { class: 'io' }, h('label', {}, '測試輸入', stdin), h('div', {}, h('div', { class: 'muted small' }, '執行結果'), out)),
        result);
      this.body.append(h('div', { class: 'quiz' }, main, this.renderTutor()));
      setTimeout(() => ed.focus(), 50);
    },

    showResult(box, r) {
      const st = this.st, L = st.L;
      const rows = (r.cases || []).map((c, i) => h('tr', {},
        h('td', {}, c.ok ? '✅' : '❌'), h('td', {}, '測試 ' + (i + 1)),
        h('td', {}, h('pre', {}, st.ex.mode === 'func' ? c.case : (c.case ? '輸入：' + c.case : '（無輸入）'))),
        h('td', {}, c.ok ? '' : h('pre', {}, c.error ? '錯誤 ' + c.error.type + '：' + c.error.message : '應該是：' + (c.expect ?? '') + '\n您的是：' + (c.got ?? '')))));
      if (r.passed) {
        st.passedNow = true; st.passed = true;
        box.replaceChildren(h('div', { class: 'result-box pass' }, h('h3', {}, '🎉 全部通過（' + r.ok + '／' + r.total + '）！'),
          h('p', {}, '太棒了，' + L.id + ' 這一課通過了。' + (r.next ? '下一課已經解鎖。' : '這是最後一課，全部課程完成！'))));
        const next = r.next ? C.lesson(r.next) : null;
        st.ended = true;
        global.UI.dialog({
          title: '🎉 恭喜通過 ' + L.id, width: '440px',
          body: h('div', {}, h('p', { class: 'msg' }, '「' + L.title + '」完成！本課上課時間 ' + global.fmtDur(this.secs) + '。'), next ? h('p', {}, '下一課：' + next.id + ' ' + next.title) : h('p', {}, '🎓 全部課程都完成了，您已經走在軟體設計師的路上！')),
          buttons: [{ text: '回課程目錄', onclick: () => global.App.go('catalog') }].concat(next ? [{ text: '上下一課 ▶', cls: 'primary', onclick: () => global.App.go('classroom', next.id) }] : []),
        });
        return;
      }
      const err = r.error;
      st.lastResult = '評分 ' + (r.ok || 0) + '／' + (r.total || 0) + ' 通過' + (err ? '；錯誤 ' + err.type + '：' + err.message : '') + ((r.missing || []).length ? '；缺少必須用到的語法：' + r.missing.join('、') : '') +
        (r.cases || []).filter((c) => !c.ok).slice(0, 2).map((c) => '\n失敗的測試：' + c.case + (c.expect != null ? '　應該是：' + c.expect + '　學員的是：' + (c.got ?? '') : '')).join('');
      box.replaceChildren(h('div', { class: 'result-box fail' },
        h('h3', {}, '還差一點：' + (r.ok || 0) + '／' + (r.total || 0) + ' 通過'),
        err ? h('p', {}, '程式有錯誤：' + err.type + '：' + err.message + (err.line ? '（第 ' + err.line + ' 行）' : ''), err.tip ? h('br') : null, err.tip ? '💡 ' + err.tip : null) : null,
        (r.missing || []).length ? h('p', {}, '⚠ 這題規定要用到：' + r.missing.join('、')) : null,
        rows.length ? h('div', { class: 'table-wrap' }, h('table', {}, rows)) : null,
        h('p', { class: 'muted small' }, '沒關係，看看哪一組測試沒過，修改後再送出。卡住了可以問右邊的助秘。')));
      if (err && err.line && this.ed) this.ed.markLine(err.line);
      if (st.aiReady) {
        global.AI.reviewFail(L, st.ex, this.ed ? this.ed.get() : st.code, st.lastResult).then((t) => {
          this.addChat('ai', t);
          S.event(st.sid, L.id, 'hint', '（評分後自動提示）' + t).catch(() => 0);
        }).catch(() => 0);
      }
    },

    // ---------------------------------------------------------------- AI CAI 助秘（只給提示）
    renderTutor() {
      const st = this.st;
      this.chatBox = h('div', { class: 'chat' });
      if (!st.chat.some((m) => m.role === 'ai')) st.chat.unshift({ role: 'ai', text: '嗨，我是 AI CAI 助秘 👋\n題目看不懂、出現錯誤訊息、不知道下一步怎麼寫，都可以問我。\n不過依規定我只能給「提示」，不能幫您寫答案喔，加油！' + (st.aiReady ? '' : '\n\n（目前沒有設定 AI 金鑰，我會用內建提示回答。）') });
      for (const m of st.chat) this.chatBox.append(bubble(m));
      const ta = h('textarea', { placeholder: '問助秘…（Enter 送出，Shift＋Enter 換行）' });
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
      const send = (text) => { const q = (text || ta.value).trim(); if (!q) return; ta.value = ''; this.ask(q); };
      const quick = h('div', { class: 'quick' },
        h('button', { onclick: () => send('我看不太懂這題要做什麼，可以提示一下嗎？') }, '看不懂題目'),
        h('button', { onclick: () => send('這個錯誤訊息是什麼意思？') }, '錯誤是什麼意思'),
        h('button', { onclick: () => send('我卡住了，下一步該往哪個方向想？') }, '下一步方向'),
        h('button', { onclick: () => this.builtinHint() }, '💡 內建提示'));
      setTimeout(() => { this.chatBox.scrollTop = 1e9; }, 30);
      return h('aside', { class: 'card tutor' },
        h('div', { class: 'tutor-head' }, h('img', { src: 'icons/icon-192.png', alt: '' }), h('div', {}, h('b', {}, 'AI CAI 助秘'), h('small', {}, '隨時在旁邊・只給提示，不代寫答案'))),
        this.chatBox, quick, h('div', { class: 'chat-in' }, ta, h('button', { class: 'primary', onclick: () => send() }, '送出')));
    },
    addChat(role, text) {
      const st = this.st;
      if (!st) return;
      const m = { role, text };
      st.chat.push(m);
      if (this.chatBox && this.chatBox.isConnected) { this.chatBox.append(bubble(m)); this.chatBox.scrollTop = 1e9; }
      this.saveDraft();
    },
    builtinHint() {
      const st = this.st, hs = st.ex.hints || [];
      if (!hs.length) { this.addChat('ai', '這題沒有內建提示，試著把題目拆成小步驟：先讀資料、再計算、最後輸出。'); return; }
      const i = Math.min(st.hintIdx, hs.length - 1);
      const t = '💡 提示 ' + (i + 1) + '／' + hs.length + '：' + hs[i] + (st.hintIdx >= hs.length - 1 ? '\n（內建提示已經全部給完了，再想想看，或用文字問我。）' : '');
      st.hintIdx++;
      this.addChat('ai', t);
      S.event(st.sid, st.L.id, 'hint', '內建提示 ' + (i + 1) + '：' + hs[i]).catch(() => 0);
    },
    async ask(q) {
      const st = this.st;
      this.addChat('me', q);
      S.event(st.sid, st.L.id, 'ask', q).catch(() => 0);
      if (!st.aiReady) {
        const errTip = /錯誤/.test(q) && /錯誤/.test(st.lastResult) ? '最近一次的狀況：' + st.lastResult.split('\n')[0] + '\n' : '';
        this.addChat('sys', '（沒有設定 AI 金鑰，改用內建提示）');
        if (errTip) this.addChat('ai', errTip + '先看錯誤訊息指出的那一行，對照講解裡的寫法。');
        this.builtinHint();
        return;
      }
      const wait = { role: 'ai', text: '助秘想一下…' };
      const b = bubble(wait); b.classList.add('typing');
      this.chatBox.append(b); this.chatBox.scrollTop = 1e9;
      try {
        const hist = st.chat.slice(0, -1);
        const ans = await global.AI.hint(st.L, st.ex, this.ed ? this.ed.get() : st.code, st.lastResult, hist, q);
        b.remove();
        this.addChat('ai', ans);
        S.event(st.sid, st.L.id, 'hint', ans).catch(() => 0);
      } catch (e) { b.remove(); this.addChat('sys', e.message); }
    },
  };

  function bubble(m) {
    return h('div', { class: 'bubble ' + (m.role === 'me' ? 'me' : m.role === 'sys' ? 'sys' : 'ai'), html: C.rich(m.text) });
  }
  function mustLabel(m) {
    const map = { For: 'for 迴圈', While: 'while 迴圈', If: 'if 判斷', FunctionDef: 'def 函式', ClassDef: 'class 類別', ListComp: '串列生成式', DictComp: '字典生成式', SetComp: '集合生成式', GeneratorExp: '產生器運算式', Lambda: 'lambda', Try: 'try／except', Return: 'return', With: 'with', Raise: 'raise', Yield: 'yield', Continue: 'continue', Break: 'break', JoinedStr: 'f-string' };
    if (map[m]) return map[m];
    const [k, v] = String(m).split(':');
    return v ? (k === 'call' ? v + '()' : k === 'method' ? '.' + v + '()' : k === 'import' ? 'import ' + v : m) : m;
  }
  /** 執行結果顯示在輸出框，錯誤行標紅；回傳文字（給助秘參考） */
  function showOut(out, r, ed) {
    out.innerHTML = '';
    if (r.stdout) out.append(r.stdout);
    if (r.error) {
      const e = r.error;
      out.append(h('span', { class: 'err' }, (r.stdout ? '\n' : '') + '❌ ' + e.type + '：' + e.message + (e.line ? '（第 ' + e.line + ' 行）' : '')));
      if (e.tip) out.append(h('span', { class: 'tip' }, '\n💡 ' + e.tip));
      if (e.line && ed) ed.markLine(e.line);
    } else if (ed) ed.markLine(0);
    if (!r.stdout && !r.error) out.append(h('span', { class: 'tip' }, '（程式執行完畢，沒有輸出。要看到結果記得用 print）'));
    return (r.stdout || '') + (r.error ? '\n' + r.error.type + '：' + r.error.message : '');
  }
  page.showOut = showOut;

  global.App.register('classroom', page);
})(window);
