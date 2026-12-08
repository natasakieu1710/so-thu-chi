/* ledger.js — Tính toán thuần từ dữ liệu gốc (không lưu tổng, BR-10): số dư (BR-40), hoá đơn (BR-32, BR-33, BR-35),
 * hạn mức (BR-30, BR-34, BR-36, BR-37), thu/chi/tiết kiệm (BR-41, BR-42, BR-45), lãi đợt (BR-57). */
(function (ET) {
  'use strict';
  var domain = ET.domain, billing = ET.billing, money = ET.money, dates = ET.dates, D = ET.defaults;

  function isRefund(t) { return t.type === 'income' && t.categoryId === D.REFUND_CATEGORY; }

  // ---------- Số dư tài khoản/ví (BR-40) ----------
  function accountBalance(data, sourceId) {
    var s = data.sources.find(function (x) { return x.id === sourceId; });
    if (!s || s.kind === 'card') return null;
    var asOf = s.openingAsOf || '0000-00-00', bal = s.openingBalance || 0;
    data.transactions.forEach(function (t) {
      if (t.date < asOf) return;
      if (t.type === 'income' && t.sourceId === sourceId) bal += t.amount;
      else if (t.type === 'expense' && t.sourceId === sourceId) bal -= t.amount;
      else if (t.type === 'transfer') {
        if (t.toSourceId === sourceId) bal += t.amount;
        if (t.fromSourceId === sourceId) bal -= t.amount;
      }
    });
    return bal;
  }
  function accountBalances(data, includeHidden) {
    return domain.sortByOrder(data.sources).filter(function (s) { return s.kind !== 'card' && (includeHidden || !s.isHidden); })
      .map(function (s) { return { source: s, balance: accountBalance(data, s.id) }; });
  }

  // ---------- Hoá đơn (BR-32, BR-33, BR-35) ----------
  function billKey(groupId, dueDate) { return groupId + '|' + dueDate; }

  /** Mọi hoá đơn: [{key, cardGroupId, dueDate, opening, expected, byCard{srcId:amt}, special, items[], payment}] sắp theo ngày. */
  function bills(data, holidays) {
    var ix = domain.index(data), map = Object.create(null);
    function get(gid, due) {
      var k = billKey(gid, due);
      if (!map[k]) map[k] = { key: k, cardGroupId: gid, dueDate: due, opening: 0, expected: 0, byCard: {}, special: 0, items: [], payment: null };
      return map[k];
    }
    data.cardGroups.forEach(function (g) {
      billing.openingBills(g, holidays).forEach(function (ob) { var b = get(g.id, ob.dueDate); b.opening += ob.amount; b.expected += ob.amount; });
    });
    data.transactions.forEach(function (t) {
      if (t.type === 'transfer') {
        if (t.billPayment) get(t.billPayment.cardGroupId, t.billPayment.dueDate).payment = t;
        return;
      }
      if (!t.dueDate) return;
      var g = domain.groupOfSource(ix, t.sourceId);
      if (!g || t.date < g.opening.asOf) return;                 // BR-30
      var sign = t.type === 'expense' ? 1 : (isRefund(t) ? -1 : 0);
      if (!sign) return;
      var b = get(g.id, t.dueDate);
      b.expected += sign * t.amount;
      b.byCard[t.sourceId] = (b.byCard[t.sourceId] || 0) + sign * t.amount;
      if (t.rakutenMarket) b.special += sign * t.amount;
      b.items.push(t);
    });
    return Object.keys(map).map(function (k) {
      var b = map[k];
      b.items = domain.sortTransactions(b.items);
      b.paid = !!b.payment;
      b.diff = b.payment ? b.payment.amount - b.expected : 0;
      return b;
    }).sort(function (a, b) { return a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : (a.cardGroupId < b.cardGroupId ? -1 : 1); });
  }

  /** Hoá đơn đã trả theo khoá, để biết giao dịch có thuộc hoá đơn đã trả (BR-25, BR-27). */
  function paidBillKeys(data) {
    var s = Object.create(null);
    data.transactions.forEach(function (t) { if (t.billPayment) s[billKey(t.billPayment.cardGroupId, t.billPayment.dueDate)] = t; });
    return s;
  }
  function paymentForTx(data, tx) {
    if (!tx || !tx.dueDate) return null;
    var g = domain.groupOfSource(domain.index(data), tx.sourceId);
    return g ? paidBillKeys(data)[billKey(g.id, tx.dueDate)] || null : null;
  }

  // ---------- Hạn mức (BR-30, BR-34, BR-36) ----------
  function groupUsage(data, groupId) {
    var g = data.cardGroups.find(function (x) { return x.id === groupId; });
    if (!g) return null;
    var asOf = g.opening.asOf, ix = domain.index(data);
    var used = g.opening.used || 0;
    data.transactions.forEach(function (t) {
      if (t.date < asOf) return;
      if (t.type === 'transfer') {
        if (t.billPayment && t.billPayment.cardGroupId === groupId) used -= t.amount;
        return;
      }
      var tg = domain.groupOfSource(ix, t.sourceId);
      if (!tg || tg.id !== groupId) return;
      if (t.type === 'expense') used += t.amount; else if (isRefund(t)) used -= t.amount;
    });
    var held = 0;
    (data.pokemonItems || []).forEach(function (p) {
      if ((p.status === 'awaiting_result' || p.status === 'awaiting_delivery')) {
        var pg = domain.groupOfSource(ix, p.sourceId);
        if (pg && pg.id === groupId && Number.isInteger(p.amount)) held += p.amount;
      }
    });
    var remaining = g.limit - used - held;
    var pm = money.permille(used + held, g.limit);
    var tot = used + held;                                      // so sánh chính xác bằng số nguyên (BR-34)
    var level = tot >= g.limit ? 'over' : (tot * 10 > g.limit * 8 ? 'warn' : 'ok');
    return { group: g, limit: g.limit, used: used, held: held, remaining: remaining, permille: pm, level: level };
  }
  function allUsage(data) { return data.cardGroups.map(function (g) { return groupUsage(data, g.id); }); }

  /** Số tiền tx mới/sửa làm (Đã dùng + Đang giữ) vượt hạn mức bao nhiêu (AC-02.9). 0 = không vượt. */
  function overLimitBy(data, tx, original) {
    var ix = domain.index(data);
    var g = domain.groupOfSource(ix, tx.sourceId);
    if (!g || tx.type !== 'expense' || tx.date < g.opening.asOf) return 0;
    var u = groupUsage(data, g.id);
    var add = tx.amount;
    if (original && original.type === 'expense' && original.date >= g.opening.asOf) {
      var og = domain.groupOfSource(ix, original.sourceId);
      if (og && og.id === g.id) add -= original.amount;
    }
    if (add <= 0) return 0;
    var over = u.used + u.held + add - g.limit;
    return over > 0 ? over : 0;
  }

  /** Món Pokemon mới/sửa (giữ hạn mức) làm (Đã dùng + Đang giữ) vượt hạn mức bao nhiêu (BR-34). */
  function heldOverBy(data, sourceId, amount, excludeItemId) {
    var ix = domain.index(data), g = domain.groupOfSource(ix, sourceId);
    if (!g) return 0;
    var u = groupUsage(data, g.id), add = amount;
    var old = excludeItemId ? ix.pokemonItems[excludeItemId] : null;
    if (old && (old.status === 'awaiting_result' || old.status === 'awaiting_delivery')) {
      var og = domain.groupOfSource(ix, old.sourceId);
      if (og && og.id === g.id) add -= old.amount;
    }
    if (add <= 0) return 0;
    var over = u.used + u.held + add - g.limit;
    return over > 0 ? over : 0;
  }

  // ---------- Thu / Chi / Tiết kiệm (BR-41) ----------
  function monthSummary(data, ym) {
    var inc = 0, exp = 0;
    data.transactions.forEach(function (t) {
      if (t.book !== 'family' || t.date.slice(0, 7) !== ym) return;
      if (t.type === 'income') inc += t.amount; else if (t.type === 'expense') exp += t.amount;
    });
    return { income: inc, expense: exp, savings: inc - exp };
  }

  /** Bảng 1 (BR-42): chi sổ Gia đình theo danh mục. */
  function expenseByCategory(data, ym) {
    var rows = Object.create(null), total = 0;
    data.transactions.forEach(function (t) {
      if (t.type !== 'expense' || t.book !== 'family' || t.date.slice(0, 7) !== ym) return;
      var r = rows[t.categoryId] || (rows[t.categoryId] = { categoryId: t.categoryId, total: 0, count: 0 });
      r.total += t.amount; r.count++; total += t.amount;
    });
    var list = Object.keys(rows).map(function (k) { var r = rows[k]; r.permille = money.permille(r.total, total); return r; })
      .sort(function (a, b) { return b.total - a.total || (a.categoryId < b.categoryId ? -1 : 1); });
    return { total: total, rows: list };
  }

  /** Bảng 2 (BR-42): mọi sổ, Chi − Hoàn tiền theo nguồn, theo ngày tiêu. */
  function expenseBySource(data, ym) {
    var rows = Object.create(null), total = 0;
    data.transactions.forEach(function (t) {
      if (t.date.slice(0, 7) !== ym || !t.sourceId) return;
      var sign = t.type === 'expense' ? 1 : (isRefund(t) ? -1 : 0);
      if (!sign) return;
      var r = rows[t.sourceId] || (rows[t.sourceId] = { sourceId: t.sourceId, total: 0, count: 0 });
      r.total += sign * t.amount; r.count++; total += sign * t.amount;
    });
    var order = Object.create(null);
    data.sources.forEach(function (s) { order[s.id] = s.order; });
    var list = Object.keys(rows).map(function (k) { var r = rows[k]; r.permille = money.permille(r.total, total); return r; })
      .sort(function (a, b) { return (order[a.sourceId] || 0) - (order[b.sourceId] || 0); });
    return { total: total, rows: list };
  }

  /** Bảng 5: từ tháng có giao dịch đầu tiên tới tháng hiện tại (mới nhất trên). */
  function monthlyTotals(data, currentYm) {
    var first = null;
    data.transactions.forEach(function (t) { if (t.book === 'family' && (!first || t.date < first)) first = t.date; });
    if (!first) return [];
    var out = [], ym = currentYm, start = first.slice(0, 7), guard = 0;
    if (start > ym) start = ym;
    while (ym >= start && guard++ < 600) { var s = monthSummary(data, ym); s.month = ym; out.push(s); ym = dates.addMonths(ym, -1); }
    return out;
  }

  // ---------- Đợt hàng VN (BR-57, BR-45) ----------
  function batchCost(data, batchId) {
    var c = 0, n = 0;
    data.transactions.forEach(function (t) { if (t.batchId === batchId && t.type === 'expense') { c += t.amount; n++; } });
    return { cost: c, count: n };
  }

  /** round((paid − ship) ÷ rate − cost), tính chính xác bằng số nguyên (rate ×100), nửa đơn vị ra xa 0. */
  function batchProfit(closing, cost) {
    var rc = money.toCents(closing.exchangeRate);
    var num = (closing.customerPaidVnd - closing.shipVnVnd) * 100 - cost * rc;   // lãi × rc
    var sign = num < 0 ? -1 : 1, a = Math.abs(num);
    var q = Math.floor((2 * a + rc) / (2 * rc));
    return sign * q === 0 ? 0 : sign * q;
  }
  /** Doanh thu quy đổi (円) — chỉ để hiển thị (AC-17.2), làm tròn như BR-57. */
  function batchRevenueYen(closing) {
    var rc = money.toCents(closing.exchangeRate);
    var a = (closing.customerPaidVnd - closing.shipVnVnd) * 100;
    return Math.floor((2 * a + rc) / (2 * rc));
  }

  /**
   * Bảng thống kê (BR-66): gộp dòng hàng theo khoá tên (BR-62), tên hiển thị = dòng createdAt sớm nhất.
   * @returns {products:[{name, quantity, amount}] (theo tên), goods:{lines, quantity, amount}, costs:[{categoryId, amount}], total}
   */
  function goodsSummary(txs) {
    var byKey = Object.create(null), products = [], costs = Object.create(null), costList = [];
    var goods = { lines: 0, quantity: 0, amount: 0 }, total = 0;
    txs.slice().sort(function (a, b) { return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : (a.id < b.id ? -1 : 1); }).forEach(function (t) {
      if (t.type !== 'expense') return;
      total += t.amount;
      if (t.categoryId === domain.VN_GOODS_CATEGORY) {
        var k = domain.productKey(t.productName), p = byKey[k];
        if (!p) { p = byKey[k] = { name: t.productName ? domain.cleanName(t.productName) : '(Không tên)', quantity: 0, amount: 0 }; products.push(p); }
        p.quantity += t.quantity || 0; p.amount += t.amount;
        goods.lines++; goods.quantity += t.quantity || 0; goods.amount += t.amount;
      } else {
        if (!costs[t.categoryId]) { costs[t.categoryId] = { categoryId: t.categoryId, amount: 0 }; costList.push(costs[t.categoryId]); }
        costs[t.categoryId].amount += t.amount;
      }
    });
    products.sort(function (a, b) { return a.name.localeCompare(b.name, 'vi'); });
    return { products: products, goods: goods, costs: costList, total: total };
  }
  /** Hàng chờ gửi (AC-16.3): mọi tháng, không phụ thuộc mốc đầu kỳ, sắp theo BR-07. */
  function pendingGoods(data) {
    var list = domain.sortTransactions(data.transactions.filter(domain.isPendingVn));
    return { items: list, summary: goodsSummary(list) };
  }
  function batchTransactions(data, batchId) { return domain.sortTransactions(data.transactions.filter(function (t) { return t.batchId === batchId; })); }

  function batchStats(data) {
    return data.batches.map(function (b) {
      var c = batchCost(data, b.id);
      return { batch: b, cost: c.cost, count: c.count, profit: b.status === 'closed' && b.closing ? batchProfit(b.closing, c.cost) : null };
    }).sort(function (a, b) {                                    // AC-16.1: ngày gửi mới nhất trên
      return a.batch.shipDate !== b.batch.shipDate ? (a.batch.shipDate < b.batch.shipDate ? 1 : -1) : (a.batch.createdAt < b.batch.createdAt ? 1 : -1);
    });
  }

  /** Lãi kinh doanh theo tháng chốt (BR-45). */
  function businessProfitByMonth(data) {
    var m = Object.create(null);
    batchStats(data).forEach(function (s) {
      if (s.profit == null) return;
      var ym = s.batch.closing.closedDate.slice(0, 7);
      m[ym] = (m[ym] || 0) + s.profit;
    });
    if (ET.pokemon) {                                            // V1.1: + lãi món Pokemon theo tháng bán
      var pk = ET.pokemon.profitByMonth(data);
      Object.keys(pk).forEach(function (ym) { m[ym] = (m[ym] || 0) + pk[ym]; });
    }
    return m;
  }

  ET.ledger = {
    isRefund: isRefund, accountBalance: accountBalance, accountBalances: accountBalances, billKey: billKey, bills: bills,
    paidBillKeys: paidBillKeys, paymentForTx: paymentForTx, groupUsage: groupUsage, allUsage: allUsage, overLimitBy: overLimitBy, heldOverBy: heldOverBy,
    monthSummary: monthSummary, expenseByCategory: expenseByCategory, expenseBySource: expenseBySource, monthlyTotals: monthlyTotals,
    batchCost: batchCost, batchProfit: batchProfit, batchRevenueYen: batchRevenueYen, batchStats: batchStats, goodsSummary: goodsSummary, pendingGoods: pendingGoods, batchTransactions: batchTransactions, businessProfitByMonth: businessProfitByMonth
  };
})(window.ET = window.ET || {});
