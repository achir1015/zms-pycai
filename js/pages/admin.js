/* 系統：關於與更新、虛擬範例、AI 助秘設定、MCP 出題伺服器、使用者與權限、單位設定、備份還原、操作紀錄。 */
(function (global) {
  'use strict';
  const { h } = global.UI;
  const P = global.Platform;
  const S = global.Store;

  const Page = {
    async render(main, arg) {
      this.main = main;
      const tabs = [['about', '關於與更新']];
      if (!P.desktop || P.can('SYS', 2)) tabs.push(['demo', '虛擬範例']);
      tabs.push(['ai', 'AI 助秘設定']);
      if (P.desktop) tabs.push(['mcp', 'MCP 出題伺服器']);
      if (P.desktop && P.can('SYS', 1)) tabs.push(['users', '使用者與權限'], ['company', '單位與備份'], ['audit', '操作紀錄']);
      if (!P.desktop) tabs.push(['data', '資料備份']);
      this.bar = h('div', { class: 'subtabs' }, tabs.map(([k, t]) => h('button', { 'data-s': k, onclick: () => this.show(k) }, t)));
      this.body = h('div');
      main.append(this.bar, this.body);
      this.show(tabs.some((t) => t[0] === arg) ? arg : 'about');
    },
    show(k) {
      global.UI.$$('button', this.bar).forEach((b) => b.classList.toggle('on', b.dataset.s === k));
      this.body.innerHTML = '';
      this[k]();
    },
    card(title, ...kids) { const c = h('div', { class: 'card' }, h('h2', {}, title), ...kids); this.body.append(c); return c; },

    about() {
      const ver = global.PC_VERSION;
      this.card('資料助秘Python設計師CAI',
        h('div', { class: 'about' }, h('img', { src: 'icons/icon-192.png', alt: '' }), h('div', {},
          h('p', {}, '版本 ', h('b', {}, ver), '　', P.desktop ? '電腦版（內建 MariaDB 資料庫）' : P.mobileApp ? '手機版' : '線上版（資料存在這台裝置）'),
          h('p', {}, '開發：吳玉柱 先生 與 Claude AI Opus 5.5'),
          h('p', { class: 'muted small' }, '課程內容參考：《史上最強 Python 入門邁向頂尖高手之路王者歸來》、《Python 在財務與會計上的應用》、《AI 之眼》的章節主題，以及 GitHub 專案 Python-100-Days（繁中版）、Python-Design-Patterns-for-AI；講解與題目為本系統原創撰寫。線上版的 Python 執行環境使用 Pyodide（MPL-2.0）。AI 助秘使用 Anthropic Claude。教學語音以 IndexTTS 依真人聲音樣本產生。'))),
        h('div', { class: 'acts' },
          h('button', { class: 'primary', onclick: () => global.App.checkUpdate(true) }, '🔄 檢查更新'),
          P.desktop ? h('button', { onclick: async () => { try { await P.api('shortcut'); global.UI.toast('已在桌面建立捷徑', 'ok'); } catch (e) { global.UI.toast(e.message, 'err'); } } }, '🖥 建立桌面捷徑') : null,
          !P.desktop && !P.mobileApp ? h('button', { onclick: () => this.installHint() }, '📲 建立捷徑／安裝到主畫面') : null,
          h('button', { onclick: () => { Object.keys(localStorage).filter((k) => k.startsWith('pc.guideSeen')).forEach((k) => localStorage.removeItem(k)); global.UI.toast('下次開啟會再自動播放語音教學', 'ok'); } }, '🔊 重新顯示新手教學'),
          !P.desktop ? h('button', { onclick: () => P.openUrl('https://github.com/achir1015/zms-pycai/releases/latest') }, '⬇ 下載電腦版／手機版') : null));
    },
    installHint() {
      const ios = /iPhone|iPad|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document;
      global.UI.alert(ios ? 'iPhone／iPad：按 Safari 下方的「分享」→「加入主畫面」，就會出現資料助秘 Python 設計師 CAI 的小圖示。也可以到「下載」頁用線上安裝裝 App 版。'
        : '電腦的 Chrome／Edge：按網址列右邊的「安裝」圖示（或選單 →「應用程式」→「安裝此網站」），桌面與開始功能表就會有資料助秘 Python 設計師 CAI 的捷徑小圖示。Android：Chrome 選單 →「加到主畫面」。', '建立捷徑');
    },

    demo() {
      if (!P.desktop) {
        const on = S.hasLocalDemo();
        this.card('虛擬範例（學習與測試用）', h('p', {}, '載入範例學習紀錄：前 5 課已通過、第 6 課學習中，附上課過程、發問、助秘提示與錯誤紀錄，讓您先看看「學習紀錄」頁長什麼樣子。範例資料都有標記，可以隨時清除。'),
          h('div', { class: 'acts' }, h('button', { class: 'primary', onclick: () => { S.localDemo(true); global.UI.toast('已載入範例紀錄', 'ok'); global.App.go('records'); } }, on ? '重新載入範例紀錄' : '載入範例紀錄'),
            on ? h('button', { onclick: () => { S.localDemo(false); global.UI.toast('已清除範例紀錄', 'ok'); this.show('demo'); } }, '清除範例紀錄') : null),
          h('p', { class: 'hint' }, '另外，「範例實驗室」裡有虛擬的商品、員工、成績、財報、關鍵點座標資料，可以直接拿來練習與測試。'));
        return;
      }
      const out = h('div');
      this.card('虛擬範例（學習與測試用）',
        h('p', {}, '一鍵建立範例帳號與資料：林老師（demo_t）與四位學員（demo_s1～demo_s4，分在「示範班」「夜間班」），密碼都是 ', h('code', {}, 'demo123'), '；每位學員進度不同（通過 1～14 課），附上課紀錄、發問、助秘提示、錯誤與評分過程。'),
        h('p', {}, '適合：老師先看看全班進度與學習紀錄；學員登入範例帳號試用（例如 demo_s1 可以直接上第 15 課）；測試權限設定。所有範例資料都有標記，可以一鍵清除，不會動到真正的使用者。'),
        h('div', { class: 'acts' },
          h('button', { class: 'primary', onclick: async () => { try { const r = await P.api('demo_make'); out.textContent = '已建立 ' + r.users + ' 個範例帳號、' + r.events + ' 筆上課過程紀錄。可以登出後用 demo_s1／demo123 登入試用，或到「學習紀錄 → 全班」看全部學員。'; } catch (e) { global.UI.toast(e.message, 'err'); } } }, '建立／重建虛擬範例'),
          h('button', { onclick: async () => { if (!(await global.UI.confirm('清除全部虛擬範例帳號與範例紀錄？（真正的使用者資料不會被刪）', '清除'))) return; try { const r = await P.api('demo_clear'); out.textContent = '已清除 ' + r.users + ' 個範例帳號與相關資料。'; } catch (e) { global.UI.toast(e.message, 'err'); } } }, '清除虛擬範例')),
        out);
    },

    async ai() {
      const st = await S.aiSettings();
      const mine = h('input', { type: 'password', placeholder: st.my_key ? '已設定：' + st.my_key + '（要更換請輸入新金鑰）' : 'sk-ant-…（自己的 Claude API 金鑰）', autocomplete: 'off' });
      const models = [['', '預設（Claude Opus 5.5，最聰明）'], ['claude-opus-5-5', 'Claude Opus 5.5'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5（較省）'], ['claude-haiku-5-5', 'Claude Haiku 5.5（最省、最快）']];
      const model = h('select', {}, models.map(([v, t]) => h('option', { value: v, selected: (st.model || '') === v }, t)));
      const comp = h('input', { type: 'password', placeholder: st.company_key ? '已設定：' + st.company_key : '單位共用的 Claude API 金鑰（選填）', autocomplete: 'off' });
      const status = h('p', { class: st.ready ? 'hint' : 'err-msg' }, st.ready ? '✅ AI 助秘可以使用。' : '⚠ 還沒有金鑰：AI 助秘（再講一次、發問、AI 出新題）暫時不能用；內建講解、內建題目變化、內建提示都可以照常使用。');
      this.card('AI CAI 助秘設定', status,
        h('p', {}, 'AI 助秘使用 Anthropic 的 Claude API。金鑰到 ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); P.openUrl('https://platform.claude.com/settings/keys'); } }, 'Claude Console'), ' 申請（需要儲值，依使用量計費；一般上課發問一次約台幣幾毛錢）。'),
        h('div', { class: 'form' }, h('label', {}, '我的金鑰 ', mine),
          P.desktop && st.can_edit ? h('label', {}, '單位共用金鑰（學員沒填自己的金鑰時使用） ', comp) : null,
          (!P.desktop || st.can_edit) ? h('label', {}, 'AI 模型 ', model) : null),
        h('div', { class: 'acts' },
          h('button', { class: 'primary', onclick: async () => {
            const o = {};
            if (mine.value.trim()) o.my_key = mine.value.trim();
            if (P.desktop && st.can_edit && comp.value.trim()) o.company_key = comp.value.trim();
            if (!P.desktop || st.can_edit) o.model = model.value;
            try { await S.saveAI(o); global.UI.toast('已儲存', 'ok'); this.show('ai'); } catch (e) { global.UI.toast(e.message, 'err'); }
          } }, '儲存'),
          h('button', { onclick: async () => {
            try { const r = await S.ai({ effort: 'low', max_tokens: 300, system: '用繁體中文一句話回答。', messages: [{ role: 'user', content: '請用一句話跟 Python 初學者打招呼。' }] }); global.UI.alert(r.text, '✅ 連線成功'); }
            catch (e) { global.UI.alert(e.message, '連線失敗'); }
          } }, '測試連線'),
          st.my_key ? h('button', { onclick: async () => { await S.saveAI({ my_key: '' }); global.UI.toast('已清除我的金鑰', 'ok'); this.show('ai'); } }, '清除我的金鑰') : null),
        h('p', { class: 'hint' }, P.desktop ? '金鑰存在這台電腦的資料庫裡，不會顯示在畫面上，也不會上傳到任何地方（只用來呼叫 Claude）。' : '線上版的金鑰只存在這台裝置的瀏覽器裡，由瀏覽器直接連到 Claude，不經過其他伺服器。'),
        h('p', { class: 'hint' }, '助秘的規則：講解與示範時可以詳細說明；測驗時只給提示、不代寫答案；出題時每次出不一樣的新題目，並先在 Python 裡驗證過參考解答才給你做。'));
    },

    mcp() {
      const exe = 'C:\\Users\\<您的帳號>\\AppData\\Local\\Programs\\ZMSPyCAI\\ZMSPyCAI.exe';
      const cfg = JSON.stringify({ mcpServers: { 'python-cai': { command: exe.replace(/\\\\/g, '\\'), args: ['--mcp', '--user', (P.user && P.user.uid) || '帳號'] } } }, null, 2);
      this.card('Python MCP 出題伺服器', h('p', {}, '本系統的出題引擎也是一個 MCP（Model Context Protocol）伺服器。除了在程式裡上課，也可以讓 Claude Desktop、Claude Code 等支援 MCP 的 AI 工具直接用這套課程上課：講解、出題（題目有變化）、執行程式、送出評分、取得提示。學習紀錄會寫進同一個資料庫。'),
        h('h3', {}, '提供的工具'), h('ul', {}, ['list_lessons：課程目錄與進度', 'get_lesson：講解與示範', 'new_exercise：出一道新題目（不含答案）', 'run_code：執行程式', 'submit：送出評分（通過才解鎖下一課）', 'get_hint：逐步提示', 'my_progress：學習進度'].map((t) => h('li', {}, t))),
        h('h3', {}, 'Claude Desktop 設定範例（claude_desktop_config.json）'), global.Editor.codeBlock(cfg),
        h('div', { class: 'acts' }, h('button', { onclick: async () => { try { await navigator.clipboard.writeText(cfg); global.UI.toast('已複製', 'ok'); } catch (e) { global.UI.toast('無法複製，請手動選取', 'err'); } } }, '📋 複製設定')),
        h('p', { class: 'hint' }, '安裝在其他資料夾時，請把 command 改成實際的 ZMSPyCAI.exe 位置；--user 後面填您在本系統的帳號。MCP 只會提供提示，參考解答不會送出。'));
    },

    async users() {
      const st = P.state || {};
      const list = h('div');
      this.card('使用者與權限', h('div', { class: 'acts' }, P.can('SYS', 2) ? h('button', { class: 'primary', onclick: () => this.editUser({ is_new: true, role: '學員', perms: st.roles['學員'], active: 1 }) }, '＋ 新增使用者') : null), list);
      const rows = await P.get('users');
      list.append(h('table', { class: 'grid' }, h('tr', {}, ['帳號', '姓名', '角色', '班級', '狀態', '最近登入', ''].map((t) => h('th', {}, t))),
        rows.map((u) => h('tr', { class: u.demo ? 'demo' : '' }, h('td', {}, u.uid), h('td', {}, u.name + (u.demo ? '（範例）' : '')), h('td', {}, u.is_admin ? '系統管理員' : u.role), h('td', {}, u.dept),
          h('td', {}, u.active ? '啟用' : '停用'), h('td', {}, u.last_login), h('td', {}, P.can('SYS', 2) ? h('button', { class: 'small', onclick: () => this.editUser(u) }, '修改') : null)))));
    },
    editUser(u) {
      const st = P.state;
      const uid = h('input', { value: u.uid || '', placeholder: '帳號', disabled: !u.is_new });
      const name = h('input', { value: u.name || '', placeholder: '姓名' });
      const dept = h('input', { value: u.dept || '', placeholder: '班級／部門' });
      const pw = h('input', { type: 'password', placeholder: u.is_new ? '密碼（至少 6 個字）' : '新密碼（不改請留白）' });
      const role = h('select', {}, Object.keys(st.roles).map((r) => h('option', { selected: r === (u.is_admin ? '系統管理員' : u.role) }, r)));
      const active = h('input', { type: 'checkbox', checked: u.active !== 0 });
      const perms = Object.assign({}, u.perms || st.roles[role.value]);
      const grid = h('table', { class: 'grid small' });
      const drawPerms = () => {
        grid.innerHTML = '';
        grid.append(h('tr', {}, h('th', {}, '功能'), ['無', '使用', '維護'].map((t) => h('th', {}, t))), st.funcs.map((f) => h('tr', { title: f.desc }, h('td', {}, f.name),
          [0, 1, 2].map((l) => h('td', {}, h('input', { type: 'radio', name: 'p_' + f.id, checked: Number(perms[f.id] || 0) === l, onchange: () => { perms[f.id] = l; } }))))));
      };
      role.onchange = () => { Object.assign(perms, st.roles[role.value]); drawPerms(); };
      drawPerms();
      global.UI.dialog({ title: u.is_new ? '新增使用者' : '修改使用者', width: '600px', body: h('div', { class: 'form' }, uid, name, dept, pw, h('label', {}, '角色範本 ', role), h('label', { class: 'chk' }, active, '啟用'), grid),
        buttons: [!u.is_new ? { text: '刪除', onclick: async () => { if (!(await global.UI.confirm('刪除帳號 ' + u.uid + '？', '刪除'))) return false; try { await P.api('user_delete', { uid: u.uid }); this.show('users'); } catch (e) { global.UI.toast(e.message, 'err'); return false; } } } : null,
          { text: '取消' }, { text: '儲存', cls: 'primary', onclick: async () => {
            try { await P.api('user_save', { uid: uid.value, name: name.value, dept: dept.value, pw: pw.value, role: role.value, is_admin: role.value === '系統管理員', active: active.checked ? 1 : 0, perms, is_new: !!u.is_new }); global.UI.toast('已儲存', 'ok'); this.show('users'); }
            catch (e) { global.UI.toast(e.message, 'err'); return false; }
          } }].filter(Boolean) });
    },

    async company() {
      const c = await P.get('company');
      const name = h('input', { value: c.name, placeholder: '單位名稱（印在學習報告上）' });
      const out = h('input', { value: c.out_dir, placeholder: c.default_out });
      this.card('單位設定', h('div', { class: 'form' }, h('label', {}, '單位名稱 ', name), h('label', {}, '匯出檔案資料夾 ', out)),
        h('div', { class: 'acts' }, h('button', { class: 'primary', onclick: async () => { try { await P.api('company', { name: name.value, out_dir: out.value }); P.state.company = { name: name.value }; global.UI.toast('已儲存', 'ok'); } catch (e) { global.UI.toast(e.message, 'err'); } } }, '儲存'),
          h('button', { onclick: async () => { const d = await P.api('native', { what: 'pick_folder', start: out.value || c.default_out }); if (d) out.value = d; } }, '選資料夾…')));
      this.card('備份與還原', h('p', {}, '備份會把帳號、學習進度、上課紀錄、實驗室程式存成一個 .sql.gz 檔。建議每週備份一次，放到隨身碟或雲端硬碟。'),
        h('div', { class: 'acts' }, h('button', { class: 'primary', onclick: async () => { try { const r = await P.api('backup'); global.UI.toast('已備份：' + r.paths[0], 'ok'); } catch (e) { global.UI.toast(e.message, 'err'); } } }, '💾 立即備份'),
          h('button', { onclick: async () => {
            const paths = await P.api('native', { what: 'pick_file', kind: 'backup' });
            if (!paths || !paths[0]) return;
            if (!(await global.UI.confirm('還原會用備份檔的內容取代目前的資料，確定嗎？', '還原'))) return;
            try { await P.api('restore', { path: paths[0] }); global.UI.toast('還原完成，請重新登入', 'ok'); setTimeout(() => location.reload(), 1500); } catch (e) { global.UI.toast(e.message, 'err'); }
          } }, '♻ 從備份還原')));
    },

    async audit() {
      const rows = await P.get('audit');
      this.card('操作紀錄（最近 300 筆）', h('div', { class: 'table-wrap' }, h('table', { class: 'grid' }, h('tr', {}, ['時間', '帳號', '動作', '對象', '內容'].map((t) => h('th', {}, t))),
        rows.map((r) => h('tr', {}, h('td', {}, r.at), h('td', {}, r.uid), h('td', {}, r.action), h('td', {}, r.target), h('td', { class: 'small' }, (r.detail || '').slice(0, 120)))))));
    },

    data() {
      this.card('資料備份（線上版）', h('p', {}, '線上版的學習進度、上課紀錄、實驗室程式都存在這台裝置的瀏覽器裡。換電腦或清除瀏覽器資料前，請先匯出備份（AI 金鑰不會被匯出）。'),
        h('div', { class: 'acts' }, h('button', { class: 'primary', onclick: () => P.saveBlob(new Blob([S.exportLocal()], { type: 'application/json' }), 'Python設計師CAI備份.json') }, '⬇ 匯出備份'),
          h('button', { onclick: () => { const i = h('input', { type: 'file', accept: '.json' }); i.onchange = async () => { try { S.importLocal(await i.files[0].text()); global.UI.toast('已匯入', 'ok'); } catch (e) { global.UI.toast(e.message, 'err'); } }; i.click(); } }, '⬆ 匯入備份')));
    },
  };
  global.App.register('admin', Page);
})(window);
