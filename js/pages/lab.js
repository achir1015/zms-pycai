/* 範例實驗室：自由寫 Python，內建虛擬測試用範例資料（商品、員工、成績、財報、人臉關鍵點、設計模式），可以存成自己的程式。 */
(function (global) {
  'use strict';
  const { h } = global.UI;
  const S = global.Store;

  const SAMPLES = [
    ['🛒 商品銷售（進銷存）', '虛擬商品與銷售明細，算營收、找暢銷商品', `# 虛擬測試資料：商品與銷售明細
products = {
    "P001": {"name": "原子筆", "price": 15, "stock": 320},
    "P002": {"name": "筆記本", "price": 45, "stock": 120},
    "P003": {"name": "便利貼", "price": 30, "stock": 75},
    "P004": {"name": "螢光筆", "price": 25, "stock": 0},
}
sales = [("P001", 12), ("P002", 3), ("P001", 5), ("P003", 8), ("P002", 6)]

revenue = {}
for code, qty in sales:
    revenue[code] = revenue.get(code, 0) + qty * products[code]["price"]

for code, money in sorted(revenue.items(), key=lambda x: x[1], reverse=True):
    print(f"{products[code]['name']:<6} 營收 {money:>6,} 元")
print("缺貨商品：", [p["name"] for p in products.values() if p["stock"] == 0])
`],
    ['👥 員工薪資（人事）', '虛擬員工名單，算加班費、部門平均', `# 虛擬測試資料：員工（月薪、加班時數）
staff = [
    {"id": "E01", "name": "王小明", "dept": "業務", "salary": 36000, "ot": 6},
    {"id": "E02", "name": "陳美麗", "dept": "會計", "salary": 42000, "ot": 0},
    {"id": "E03", "name": "林大同", "dept": "業務", "salary": 38500, "ot": 12},
    {"id": "E04", "name": "張雅婷", "dept": "資訊", "salary": 51000, "ot": 4},
]

def overtime_pay(salary, hours):
    hourly = salary / 240               # 虛擬規則：月薪 ÷ 240 = 時薪
    return round(hourly * 1.34 * hours)

depts = {}
for s in staff:
    pay = s["salary"] + overtime_pay(s["salary"], s["ot"])
    depts.setdefault(s["dept"], []).append(pay)
    print(f"{s['name']} 實領 {pay:,}")
for d, pays in depts.items():
    print(f"{d} 平均 {sum(pays) / len(pays):,.0f}")
`],
    ['📝 學生成績', '虛擬成績單，算平均、等第、排名', `# 虛擬測試資料：成績
scores = {"小安": [88, 92, 79], "小柏": [65, 70, 58], "小琪": [95, 98, 100], "小德": [72, 81, 77]}

def grade(avg):
    if avg >= 90: return "A"
    if avg >= 80: return "B"
    if avg >= 70: return "C"
    if avg >= 60: return "D"
    return "F"

rank = sorted(scores.items(), key=lambda kv: sum(kv[1]), reverse=True)
for i, (name, s) in enumerate(rank, 1):
    avg = sum(s) / len(s)
    print(f"第{i}名 {name} 平均 {avg:.1f} 等第 {grade(avg)}")
`],
    ['💰 財務報表', '虛擬損益表與資產負債表，算財務比率', `# 虛擬測試資料：某公司年度財報（單位：千元）
income = {"營業收入": 52000, "營業成本": 31200, "營業費用": 12800, "利息費用": 600}
balance = {"流動資產": 18500, "存貨": 4200, "總資產": 61000, "流動負債": 9800, "總負債": 27500}

gross = income["營業收入"] - income["營業成本"]
op = gross - income["營業費用"]
net = (op - income["利息費用"]) * (1 - 0.2)       # 虛擬稅率 20%
equity = balance["總資產"] - balance["總負債"]

print(f"毛利率   {gross / income['營業收入']:.1%}")
print(f"營業利益率 {op / income['營業收入']:.1%}")
print(f"流動比率  {balance['流動資產'] / balance['流動負債']:.2f}")
print(f"速動比率  {(balance['流動資產'] - balance['存貨']) / balance['流動負債']:.2f}")
print(f"負債比率  {balance['總負債'] / balance['總資產']:.1%}")
print(f"ROE     {net / equity:.1%}")
`],
    ['🏦 貸款試算', '本息平均攤還表（前 6 期）', `principal = 1_000_000   # 貸款 100 萬
rate = 0.021 / 12       # 年利率 2.1%
n = 20 * 12             # 20 年

pay = principal * rate * (1 + rate) ** n / ((1 + rate) ** n - 1)
print(f"每月應繳 {pay:,.0f} 元")
balance = principal
for k in range(1, 7):
    interest = balance * rate
    balance -= pay - interest
    print(f"第{k:>2}期 利息 {interest:>7,.0f}  本金 {pay - interest:>7,.0f}  剩餘 {balance:>11,.0f}")
`],
    ['👁️ 人臉關鍵點（AI 之眼）', '虛擬眼睛 6 點座標，算 EAR 判斷眨眼', `import math
# 虛擬測試資料：每一幀左眼 6 個關鍵點 (x, y)（像素）
frames = [
    [(30, 50), (36, 45), (44, 45), (50, 50), (44, 55), (36, 55)],   # 張開
    [(30, 50), (36, 48), (44, 48), (50, 50), (44, 52), (36, 52)],   # 半閉
    [(30, 50), (36, 49), (44, 49), (50, 50), (44, 51), (36, 51)],   # 閉上
    [(30, 50), (36, 45), (44, 45), (50, 50), (44, 55), (36, 55)],   # 張開
]

def ear(p):
    d = math.dist
    return (d(p[1], p[5]) + d(p[2], p[4])) / (2 * d(p[0], p[3]))

for i, f in enumerate(frames):
    e = ear(f)
    print(f"第{i}幀 EAR={e:.3f}", "閉眼" if e < 0.2 else "張眼")
`],
    ['🏛️ 設計模式：策略', '用策略模式切換折扣規則', `class NoDiscount:
    def apply(self, total): return total

class PercentOff:
    def __init__(self, pct): self.pct = pct
    def apply(self, total): return round(total * (1 - self.pct / 100))

class FullMinus:
    def __init__(self, full, minus): self.full, self.minus = full, minus
    def apply(self, total): return total - self.minus if total >= self.full else total

class Checkout:
    def __init__(self, strategy): self.strategy = strategy
    def pay(self, total): return self.strategy.apply(total)

for s in [NoDiscount(), PercentOff(15), FullMinus(1000, 120)]:
    print(type(s).__name__, Checkout(s).pay(1280))
`],
    ['⌨️ 讀取輸入', '試試 input()：在下方「輸入」欄每行一筆', `name = input("請輸入姓名：")
age = int(input("請輸入年齡："))
print(f"{name} 明年 {age + 1} 歲")
`, '小柯\n12'],
  ];

  global.App.register('lab', {
    async render(main) {
      this.cur = { id: 0, title: '', code: SAMPLES[0][2], stdin: '' };
      this.ed = global.Editor.create({ value: this.cur.code, minLines: 16, onRun: () => this.run() });
      this.stdin = h('textarea', { rows: 3, placeholder: '程式要讀的輸入（每行一筆）' });
      this.out = h('pre', { class: 'out' }, '（按 ▶ 執行）');
      this.title = h('input', { placeholder: '程式名稱（存檔用）', style: { flex: 1, minWidth: '160px' } });
      this.mine = h('div');
      const samples = h('div', { class: 'lab-list' }, h('h4', {}, '虛擬範例資料'),
        SAMPLES.map(([t, d, code, stdin]) => h('button', { onclick: () => this.load({ id: 0, title: '', code, stdin: stdin || '' }) }, t, h('br'), h('small', { class: 'muted' }, d))));
      main.append(h('section', { class: 'card' }, h('h2', {}, '🧪 範例實驗室'),
        h('p', { class: 'muted' }, '自由寫 Python 的地方：不計分、不算進度。左邊有虛擬測試用的範例資料（商品、員工、成績、財報、人臉關鍵點、設計模式），可以直接執行、修改，練習課程學到的東西，也可以存成自己的程式。')),
      h('div', { class: 'lab' },
        h('div', {}, h('section', { class: 'card' }, samples), h('section', { class: 'card lab-list' }, h('h4', {}, '我存的程式'), this.mine)),
        h('section', { class: 'card' },
          h('div', { class: 'row-flex', style: { gap: '6px', flexWrap: 'wrap', marginBottom: '8px' } }, this.title,
            h('button', { onclick: () => this.save() }, '💾 儲存'), h('button', { onclick: () => this.load({ id: 0, title: '', code: '', stdin: '' }) }, '＋ 新程式')),
          this.ed.el,
          h('div', { class: 'acts', style: { margin: '8px 0' } }, h('button', { class: 'primary', onclick: () => this.run() }, '▶ 執行（Ctrl＋Enter）')),
          h('div', { class: 'io' }, h('label', {}, '輸入', this.stdin), h('div', {}, h('div', { class: 'muted small' }, '執行結果'), this.out)))));
      this.list();
    },
    load(s) {
      this.cur = s;
      this.ed.set(s.code || ''); this.stdin.value = s.stdin || ''; this.title.value = s.title || '';
      this.out.textContent = '（按 ▶ 執行）';
      this.ed.focus();
    },
    async run() {
      this.out.textContent = global.Platform.desktop || global.PyRun.ready() ? '執行中…' : '第一次執行要載入 Python（約 5～15 秒）…';
      try { global.App.pages.classroom.showOut(this.out, await global.PyRun.run(this.ed.get(), this.stdin.value), this.ed); }
      catch (e) { this.out.textContent = e.message; }
    },
    async save() {
      try {
        const id = await S.saveSnippet({ id: this.cur.id || 0, title: this.title.value.trim() || '未命名程式', code: this.ed.get(), stdin: this.stdin.value });
        this.cur.id = id; global.UI.toast('已儲存', 'ok'); this.list();
      } catch (e) { global.UI.toast(e.message, 'err'); }
    },
    async list() {
      const rows = await S.snippets().catch(() => []);
      this.mine.innerHTML = '';
      if (!rows.length) this.mine.append(h('p', { class: 'muted small' }, '還沒有存檔的程式。'));
      for (const r of rows) {
        this.mine.append(h('div', { class: 'row-flex' },
          h('button', { class: 'grow', onclick: () => this.load(Object.assign({}, r)) }, r.title, h('br'), h('small', { class: 'muted' }, r.updated_at || '')),
          h('button', { class: 'small', title: '刪除', onclick: async () => { if (await global.UI.confirm('刪除「' + r.title + '」？', '刪除')) { await S.deleteSnippet(r.id); this.list(); } } }, '🗑')));
      }
    },
  });
})(window);
