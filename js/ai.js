/* AI CAI 助秘：講解、示範說明、提示（不能代寫答案）、出新題目。
 * 提示詞只在這裡（電腦版、線上版、手機版共用）；實際呼叫由 Store.ai 處理（電腦版經程式核心，線上版直接連 Claude）。 */
(function (global) {
  'use strict';
  const S = global.Store;

  const PERSONA = '你是「AI CAI 助秘」，資料助秘 Python 設計師 CAI 系統裡的 Python 家教。學員是想成為軟體設計師的初學者。' +
    '一律使用繁體中文（台灣用語），語氣親切、鼓勵、精簡，用生活化的比喻。不要用 Markdown 標題（#），可以用條列與 `反引號` 標示程式名詞。';

  function lessonBrief(L) {
    return '目前課程：' + L.id + '「' + L.title + '」\n學習目標：' + (L.goals || []).join('；');
  }

  /** 用不同方式再講一次 */
  async function explainMore(L, section, question) {
    const r = await S.ai({
      effort: 'low', max_tokens: 2500,
      system: PERSONA + '\n現在是講解階段。用 250 字以內，換一個角度或舉一個新的生活例子說明，可以附一段 3～8 行的小範例程式。',
      messages: [{ role: 'user', content: lessonBrief(L) + '\n\n講義段落「' + section.h + '」：\n' + section.p + (section.code ? '\n範例：\n' + section.code : '') + '\n\n學員：' + (question || '這段我不太懂，可以換個方式講嗎？') }],
    });
    return r.text;
  }

  /** 示範程式逐行說明 */
  async function explainDemo(L, demo, output) {
    const r = await S.ai({
      effort: 'low', max_tokens: 2500,
      system: PERSONA + '\n現在是示範階段。逐段說明這個示範程式在做什麼、為什麼這樣寫，最後一句提醒一個常見錯誤。300 字以內。',
      messages: [{ role: 'user', content: lessonBrief(L) + '\n\n示範程式「' + demo.title + '」：\n' + demo.code + '\n\n執行結果：\n' + (output || '（尚未執行）') }],
    });
    return r.text;
  }

  const HINT_RULES = '現在是測驗階段，學員正在自己寫程式解題。你的規則（非常重要）：\n' +
    '1. 只能給「提示」引導學員思考：指出方向、該用的觀念、錯誤訊息的意思、哪一行可能有問題、可以怎麼測試。\n' +
    '2. 絕對不可以寫出這題的完整答案，也不可以寫出可以直接貼上就通過的程式碼；不可以把學員的程式改好再給他。\n' +
    '3. 需要說明語法時，最多寫 1～2 行和這題無關的通用小例子。\n' +
    '4. 如果學員要求直接給答案，溫和地拒絕，並給下一步提示。\n' +
    '5. 回答 150 字以內，最後可以用一個反問句引導學員自己想。';

  /** 測驗中的提問：只給提示 */
  async function hint(L, ex, code, lastResult, chat, question) {
    const ctx = '題目：' + ex.title + '\n' + ex.prompt + (ex.must_use && ex.must_use.length ? '\n（必須用到：' + ex.must_use.join('、') + '）' : '') +
      '\n\n學員目前的程式：\n```python\n' + (code || '（還沒寫）') + '\n```' + (lastResult ? '\n\n最近一次執行／評分結果：\n' + lastResult : '');
    const msgs = [{ role: 'user', content: lessonBrief(L) + '\n\n' + ctx + '\n\n（以下是學員的發問）' }, { role: 'assistant', content: '好的，我會只給提示，不給答案。請問有什麼問題？' }];
    for (const m of (chat || []).slice(-8)) if (m.role === 'me' || m.role === 'ai') msgs.push({ role: m.role === 'me' ? 'user' : 'assistant', content: m.text });
    msgs.push({ role: 'user', content: question });
    let r = await S.ai({ effort: 'low', max_tokens: 1500, system: PERSONA + '\n' + HINT_RULES, messages: msgs });
    if (tooMuchCode(r.text)) {                 // 安全網：回答裡程式碼太多 → 請它改成文字提示
      msgs.push({ role: 'assistant', content: r.text }, { role: 'user', content: '（系統提醒助秘：剛才的回答程式碼太多，可能直接洩漏答案。請改成只用文字提示，不要寫程式碼。）' });
      r = await S.ai({ effort: 'low', max_tokens: 1200, system: PERSONA + '\n' + HINT_RULES, messages: msgs });
      if (tooMuchCode(r.text)) r.text = r.text.replace(/```[\s\S]*?```/g, '（程式碼已隱藏：助秘只能給提示喔）');
    }
    return r.text;
  }
  function tooMuchCode(t) {
    const blocks = String(t).match(/```[\s\S]*?```/g) || [];
    const lines = blocks.reduce((n, b) => n + b.split('\n').length - 2, 0);
    return lines > 3;
  }

  /** 評分沒過時的一句話鼓勵＋方向（自動，不算發問） */
  async function reviewFail(L, ex, code, summary) {
    const r = await S.ai({
      effort: 'low', max_tokens: 800, system: PERSONA + '\n' + HINT_RULES + '\n這次是學員送出評分沒有通過，用 80 字以內說明可能的原因與下一步方向。',
      messages: [{ role: 'user', content: lessonBrief(L) + '\n題目：' + ex.title + '\n' + ex.prompt + '\n\n學員程式：\n' + code + '\n\n評分結果：\n' + summary }],
    });
    return r.text;
  }

  const EX_SCHEMA = {
    type: 'object', additionalProperties: false,
    required: ['title', 'prompt', 'mode', 'func', 'starter', 'solution', 'cases', 'must_use', 'hints', 'sample_in'],
    properties: {
      title: { type: 'string' }, prompt: { type: 'string' }, mode: { type: 'string', enum: ['stdout', 'func'] }, func: { type: 'string' },
      starter: { type: 'string' }, solution: { type: 'string' }, cases: { type: 'array', items: { type: 'string' } },
      must_use: { type: 'array', items: { type: 'string' } }, hints: { type: 'array', items: { type: 'string' } }, sample_in: { type: 'string' },
    },
  };

  /** AI 出一道新題目（會先在 Python 環境驗證參考解答，失敗就改用內建題目） */
  async function newExercise(L, usedTitles) {
    const sample = (L.exercises || [])[0];
    const r = await S.ai({
      effort: 'medium', max_tokens: 6000, schema: EX_SCHEMA,
      system: PERSONA + '\n你現在是出題老師（Python MCP 出題引擎），要為這一課出一道「全新」的實作題，情境不要和已出過的題目重複，題目要有變化、生活化或商用情境。',
      messages: [{ role: 'user', content: lessonBrief(L) + '\n講解重點：' + (L.explain || []).map((s) => s.h).join('、') +
        '\n\n已經出過的題目（不要重複）：' + ((usedTitles || []).join('；') || '無') +
        '\n\n格式規則：\n- mode 是 "stdout"（比對 print 的輸出；cases 每一筆是一次執行時 input() 要讀的全部輸入，多行用 \\n 分隔，不需要輸入就給 ""）或 "func"（func 填函式名稱；cases 每一筆是呼叫運算式，例如 "area(3, 4)"，比對回傳值）。\n' +
        '- 評分時 input() 的提示文字不會被比對。prompt 要清楚寫出輸入格式、輸出格式並附一組範例。\n- solution 是完整參考解答；starter 是給學員的骨架（不能直接通過）。\n- cases 4～6 筆含邊界情況。\n- 只能用 Python 標準函式庫，不可有隨機或時間造成的不同結果，不可讀寫電腦上的檔案。\n' +
        '- must_use 可用 AST 名稱（"For"、"While"、"If"、"FunctionDef"、"ClassDef"、"ListComp"、"Try"、"Return"）或 "call:len"、"method:append"、"import:math"，不需要就給空陣列。\n- hints 給 3 條由淺入深的提示，不可以是答案。\n- sample_in 是讓學員測試用的範例輸入（func 模式給 ""）。\n- 難度和這一課相當。' +
        (sample ? '\n\n內建題目範例（參考格式，不要照抄）：\n' + JSON.stringify({ title: sample.title, mode: sample.mode, prompt: sample.prompt, cases: sample.cases }) : '') }],
    });
    const ex = JSON.parse(r.text);
    ex.cases = (ex.cases || []).slice(0, 8);
    if (!ex.cases.length) ex.cases = [''];
    ex.float_tol = 1e-6;
    return ex;
  }

  global.AI = { explainMore, explainDemo, hint, reviewFail, newExercise };
})(window);
