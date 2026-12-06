/* pokemon.js — Tính toán thuần cho sổ Kinh doanh – Pokemon (V1.1: US-30…US-33, BR-36, BR-45, BR-58, BR-59).
 * Không DOM, chạy được bằng node --test. Phần ghi dữ liệu nằm ở repository.js. */
(function (ET) {
  'use strict';
  var dates = ET.dates;

  var HOLDING = { awaiting_result: 1, awaiting_delivery: 1 };
  var STATUS_ORDER = ['awaiting_result', 'awaiting_delivery', 'in_stock', 'sold', 'lost'];

  /** Món đang giữ hạn mức (BR-36): Chờ kết quả / Chờ giao. Chỉ tính vào hạn mức khi nguồn là thẻ (ledger.groupUsage). */
  function isHolding(item) { return !!HOLDING[item.status]; }

  /** BR-58: phí sàn mặc định = floor(giá bán × tỷ lệ), tính bằng số nguyên (tỷ lệ làm tròn tới 0.01%). */
  function defaultFee(price, rate) {
    if (!Number.isInteger(price) || price < 0) return 0;
    var r = Math.round((rate == null ? 0.1 : rate) * 10000);
    return Math.floor(price * r / 10000);
  }

  /** Giao dịch liên kết của món (BR-64), theo danh mục ★: buy / sale / fee / ship. */
  function linked(data, item) {
    var r = { buy: null, sale: 0, fee: 0, ship: 0, txs: [] };
    (data.transactions || []).forEach(function (t) {
      if (t.pokemonItemId !== item.id) return;
      r.txs.push(t);
      if (t.categoryId === 'cat-pk-buy') r.buy = t;
      else if (t.categoryId === 'cat-pk-sale') r.sale += t.amount;
      else if (t.categoryId === 'cat-pk-fee') r.fee += t.amount;
      else if (t.categoryId === 'cat-pk-ship') r.ship += t.amount;
    });
    return r;
  }
  /** Giá mua thực tế = giao dịch "Mua" (sau khi về); trước đó là giá dự kiến của món. */
  function purchasePrice(data, item) { var b = linked(data, item).buy; return b ? b.amount : item.amount; }

  /** BR-58: lãi món = Giá bán − Phí sàn − Phí ship − Giá mua, lấy từ giao dịch liên kết. null nếu chưa bán. */
  function itemProfit(data, item) {
    if (item.status !== 'sold' || !item.sale) return null;
    var l = linked(data, item);
    return l.sale - l.fee - l.ship - (l.buy ? l.buy.amount : item.amount);
  }
  function saleBreakdown(data, item) {
    var l = linked(data, item);
    return { price: l.sale, fee: l.fee, shipping: l.ship, cost: l.buy ? l.buy.amount : item.amount, profit: l.sale - l.fee - l.ship - (l.buy ? l.buy.amount : item.amount) };
  }

  function byStatus(data, status) {
    return (data.pokemonItems || []).filter(function (p) { return p.status === status; }).sort(function (a, b) {
      var ka = keyDate(a), kb = keyDate(b);
      return ka < kb ? -1 : ka > kb ? 1 : (a.createdAt < b.createdAt ? -1 : 1);
    });
  }
  function keyDate(p) {
    if (p.status === 'awaiting_result') return p.resultDate || '';
    if (p.status === 'awaiting_delivery') return p.expectedArrivalDate || '';
    if (p.status === 'in_stock') return p.arrivedDate || '';
    if (p.status === 'sold') return p.sale ? p.sale.date : '';
    return p.resultDate || '';
  }
  function counts(data) {
    var c = {}; STATUS_ORDER.forEach(function (s) { c[s] = 0; });
    (data.pokemonItems || []).forEach(function (p) { if (c[p.status] != null) c[p.status]++; });
    return c;
  }

  /** Việc cần làm (AC-31.1, AC-32.1): kết quả 抽選 tới ngày công bố, hàng tới ngày dự kiến về. */
  function todos(data, today) {
    var out = [];
    (data.pokemonItems || []).forEach(function (p) {
      if (p.status === 'awaiting_result' && p.resultDate && p.resultDate <= today) out.push({ kind: 'pk-result', date: p.resultDate, item: p });
      else if (p.status === 'awaiting_delivery' && p.expectedArrivalDate && p.expectedArrivalDate <= today) out.push({ kind: 'pk-arrival', date: p.expectedArrivalDate, item: p });
    });
    return out;
  }

  /** Tồn kho (AC-33.4): món Tồn kho + số ngày tồn + tổng giá trị (giá mua). */
  function inventory(data, today) {
    var items = byStatus(data, 'in_stock').map(function (p) {
      return { item: p, cost: purchasePrice(data, p), days: p.arrivedDate ? Math.max(0, dates.diffDays(p.arrivedDate, today)) : 0 };
    }).sort(function (a, b) { return b.days - a.days; });             // tồn lâu nhất trên (AC-33.5)
    return { items: items, total: items.reduce(function (a, x) { return a + x.cost; }, 0) };
  }

  /** Lãi theo tháng bán (AC-33.4, BR-45): { 'YYYY-MM': số nguyên }. */
  function profitByMonth(data) {
    var m = Object.create(null);
    (data.pokemonItems || []).forEach(function (p) {
      var pr = itemProfit(data, p);
      if (pr == null) return;
      var ym = p.sale.date.slice(0, 7);
      m[ym] = (m[ym] || 0) + pr;
    });
    return m;
  }

  ET.pokemon = {
    STATUS_ORDER: STATUS_ORDER, isHolding: isHolding, defaultFee: defaultFee, itemProfit: itemProfit, linked: linked, purchasePrice: purchasePrice, saleBreakdown: saleBreakdown,
    byStatus: byStatus, counts: counts, todos: todos, inventory: inventory, profitByMonth: profitByMonth
  };
})(window.ET = window.ET || {});
