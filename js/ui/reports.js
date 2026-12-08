/* ui/reports.js — Báo cáo Bảng 1–7 (US-08, US-09, US-14, US-15, US-17 AC-17.4) và hộp thoại "Đã trả" (AC-08.4). */
(function (ET) {
  'use strict';
  var h = ET.dom.h, dom = ET.dom, money = ET.money, dates = ET.dates, domain = ET.domain, C = ET.components, ledger = ET.ledger;

  var LIST = [
    ['t1', 'Bảng 1 — Chi theo danh mục', 'Sổ Gia đình, tháng đang xem'],
    ['t2', 'Bảng 2 — Chi theo thẻ/nguồn tiền', 'Mọi sổ, theo ngày tiêu'],
    ['t3', 'Bảng 3 — Phải trả theo ngày trừ tiền', 'Hoá đơn thẻ, nút "Đã trả"'],
    ['t4', 'Bảng 4 — Tiết kiệm so với tháng trước', 'Sổ Gia đình + lãi kinh doanh'],
    ['t5', 'Bảng 5 — Tổng thu chi từng tháng', 'Sổ Gia đình'],
    ['t6', 'Bảng 6 — Hạn mức & đối chiếu', 'Còn lại, nhập số trên web thẻ'],
    ['t7', 'Bảng 7 — Lãi kinh doanh', 'Hàng VN theo đợt/tháng, Pokemon theo tháng bán, tồn kho']
  ];

  function barRow(label, amount, permille, color, onClick, testid, extra) {
    var pct = permille == null ? 0 : Math.max(0, Math.min(1000, permille)) / 10;
    var inner = [
      h('div', { class: 'rrow-head' }, [h('span', { class: 'grow rrow-name' }, label), h('span', { class: 'num' }, money.formatYen(amount))]),
      h('div', { class: 'bar bar-thin', 'aria-hidden': 'true' }, h('span', { style: { width: pct + '%', background: color || 'var(--color-primary)' } })),
      h('div', { class: 'rrow-foot muted' }, [permille == null ? '' : money.formatPermille(permille), extra ? ' · ' + extra : ''])
    ];
    return h('li', null, onClick ? h('button', { type: 'button', class: 'rrow', testid: testid, onclick: onClick }, inner) : h('div', { class: 'rrow', testid: testid }, inner));
  }

  function t1(app) {
    var data = app.repo.getData(), ix = domain.index(data), r = ledger.expenseByCategory(data, app.state.month);
    if (!r.total) return C.emptyState('📊', 'Chưa có khoản chi nào trong ' + dates.formatMonth(app.state.month).toLowerCase(), null, 'empty-t1');
    return h('div', { class: 'stack' }, [
      h('div', { class: 'card report-total' }, [h('span', null, 'Tổng chi Gia đình'), h('strong', { class: 'num', testid: 't1-total' }, money.formatYen(r.total))]),
      h('ul', { class: 'card rlist', testid: 't1-list' }, r.rows.map(function (row) {
        var c = ix.categories[row.categoryId] || { name: '—', color: '#475569', icon: '' };
        return barRow([C.catIcon(c), ' ', c.name], row.total, row.permille, c.color, function () {
          app.showFiltered({ type: 'expense', book: 'family', categoryId: row.categoryId });
        }, 't1-row', row.count + ' giao dịch');
      }))
    ]);
  }

  function t2(app) {
    var data = app.repo.getData(), ix = domain.index(data), r = ledger.expenseBySource(data, app.state.month);
    if (!r.rows.length) return C.emptyState('💳', 'Chưa có khoản chi nào trong ' + dates.formatMonth(app.state.month).toLowerCase(), null, 'empty-t2');
    return h('div', { class: 'stack' }, [
      h('div', { class: 'card report-total' }, [h('span', null, 'Tổng chi (mọi sổ, trừ hoàn tiền)'), h('strong', { class: 'num', testid: 't2-total' }, money.formatYen(r.total))]),
      h('ul', { class: 'card rlist', testid: 't2-list' }, r.rows.map(function (row) {
        return barRow(C.srcName(ix, row.sourceId), row.total, row.permille, null, function () { app.showFiltered({ sourceId: row.sourceId }); }, 't2-row', row.count + ' giao dịch');
      }))
    ]);
  }

  /** Hộp thoại "Đã trả" (AC-08.4). */
  function openPayDialog(app, bill) {
    var repo = app.repo, data = repo.getData(), ix = domain.index(data), g = ix.groups[bill.cardGroupId];
    var amt = C.moneyInput({ id: 'pay-amount', value: Math.max(bill.expected, 0) || '', testid: 'pay-amount', onInput: function () { fa.setError(null); }, onError: function (m) { fa.setError(m); } });
    var fa = C.field('Số tiền đã trả', amt, { hint: 'Dự kiến ' + money.formatYen(bill.expected) + ' — sửa cho khớp sao kê' });
    var dt = h('input', { id: 'pay-date', type: 'date', class: 'input', value: bill.dueDate <= repo.today() ? bill.dueDate : repo.today(), max: repo.today(), testid: 'pay-date' });
    var fd = C.field('Ngày trả', dt);
    var accts = domain.sortByOrder(data.sources).filter(function (s) { return s.kind !== 'card' && (!s.isHidden || s.id === g.paymentSourceId); });
    var from = h('select', { id: 'pay-from', class: 'input', testid: 'pay-from' }, accts.map(function (s) { return h('option', { value: s.id, selected: s.id === g.paymentSourceId }, s.name); }));
    var ff = C.field('Từ tài khoản', from);
    var err = h('div', { class: 'error-text form-error', role: 'alert' });
    var m;
    var form = h('form', { class: 'stack-sm', novalidate: true, testid: 'pay-form', onsubmit: function (e) {
      e.preventDefault();
      var r = repo.payBill({ cardGroupId: bill.cardGroupId, dueDate: bill.dueDate, amount: amt.value, date: dt.value, fromSourceId: from.value });
      if (!r.ok) { fa.setError(r.errors.amount); fd.setError(r.errors.date); ff.setError(r.errors.fromSourceId); err.textContent = r.errors._ || r.errors.billPayment || ''; return; }
      m.close(); dom.toast('Đã trả hoá đơn ' + g.name + ' ' + money.formatYen(r.value.amount));
    } }, [
      h('p', null, ['Hoá đơn ', h('strong', null, g.name), ' trừ ngày ', h('strong', null, dates.formatDateWd(bill.dueDate))]),
      fa.root, fd.root, ff.root, err,
      h('div', { class: 'btn-row' }, [h('button', { type: 'button', class: 'btn', onclick: function () { m.close(); } }, 'Huỷ'),
        h('button', { type: 'submit', class: 'btn btn-primary', testid: 'pay-ok' }, 'Xác nhận đã trả')])
    ]);
    amt.setAttribute('data-autofocus', 'true');
    m = dom.openModal({ title: 'Đã trả hoá đơn', content: form, testid: 'pay-modal' });
  }

  function billRow(app, b, ix) {
    var g = ix.groups[b.cardGroupId];
    var open = app.state.openBill === b.key;
    var status = b.paid ? h('span', { class: 'badge badge-ok' }, 'Đã trả ' + money.formatYen(b.payment.amount) + ' ngày ' + dates.formatShort(b.payment.date))
      : h('span', { class: 'badge' }, 'Chưa trả');
    var diff = b.paid && b.diff !== 0 ? h('div', { class: 'warn-text', testid: 'bill-diff' }, 'Lệch ' + money.formatYen(b.diff, { sign: 'signed' }) + ' so với dự kiến') : null;
    var head = h('button', { type: 'button', class: 'bill-head', 'aria-expanded': open ? 'true' : 'false', testid: 'bill-toggle',
      onclick: function () { app.state.openBill = open ? null : b.key; app.render(); } }, [
      h('span', { class: 'grow' }, [h('strong', null, dates.formatDateWd(b.dueDate)), h('br'), h('span', { class: 'muted' }, g ? g.name : b.cardGroupId)]),
      h('span', { class: 'num bill-amt', testid: 'bill-expected' }, money.formatYen(b.expected))
    ]);
    var body = null;
    if (open) {
      var parts = [];
      if (b.opening) parts.push(h('li', { class: 'sub-row' }, [h('span', { class: 'grow' }, 'Số đầu kỳ'), h('span', { class: 'num' }, money.formatYen(b.opening))]));
      Object.keys(b.byCard).forEach(function (sid) { parts.push(h('li', { class: 'sub-row' }, [h('span', { class: 'grow' }, C.srcName(ix, sid)), h('span', { class: 'num' }, money.formatYen(b.byCard[sid]))])); });
      if (b.special) parts.push(h('li', { class: 'sub-row' }, [h('span', { class: 'grow', lang: 'ja' }, '  trong đó 楽天市場/ペイ/トラベル'), h('span', { class: 'num' }, money.formatYen(b.special))]));
      body = h('div', { class: 'bill-body', testid: 'bill-body' }, [
        h('ul', { class: 'sub-list' }, parts),
        b.items.length ? h('ul', { class: 'tx-list' }, b.items.map(function (t) { return C.txRow(t, ix, app.openEdit, true); })) : h('p', { class: 'muted' }, 'Không có giao dịch (chỉ số đầu kỳ).')
      ]);
    }
    return h('li', { class: 'bill card', testid: 'bill-row', dataset: { group: b.cardGroupId, due: b.dueDate } }, [
      head, h('div', { class: 'bill-status' }, [status, diff,
        !b.paid && b.expected > 0 ? h('button', { type: 'button', class: 'btn btn-sm btn-primary', testid: 'bill-pay', onclick: function () { openPayDialog(app, b); } }, 'Đã trả') : null]),
      body
    ]);
  }

  function t3(app) {
    var data = app.repo.getData(), ix = domain.index(data), unpaidOnly = !!app.state.reportOpts.unpaidOnly;
    var all = ledger.bills(data).filter(function (b) { return b.expected !== 0 || b.paid; });
    var list = unpaidOnly ? all.filter(function (b) { return !b.paid && b.expected > 0; }) : all.filter(function (b) { return b.dueDate.slice(0, 7) === app.state.month; });
    var toggle = C.chipGroup('Phạm vi', [{ value: false, label: 'Ngày trừ trong ' + dates.formatMonth(app.state.month, true), testid: 't3-month' },
      { value: true, label: 'Tất cả hoá đơn chưa trả', testid: 't3-unpaid' }], unpaidOnly, function (v) { app.state.reportOpts.unpaidOnly = v; app.render(); }, 't3-scope');
    return h('div', { class: 'stack' }, [toggle,
      list.length ? h('ul', { class: 'bill-list', testid: 't3-list' }, list.map(function (b) { return billRow(app, b, ix); }))
        : C.emptyState('🧾', unpaidOnly ? 'Không có hoá đơn chưa trả.' : 'Không có hoá đơn trừ tiền trong ' + dates.formatMonth(app.state.month).toLowerCase() + '.', null, 'empty-t3')]);
  }

  function cmpRow(label, cur, prev, testid) {
    var d = cur - prev, pm = prev ? money.permille(d, Math.abs(prev)) : null;
    return h('tr', { testid: testid }, [h('th', { scope: 'row' }, label), h('td', { class: 'num' }, money.formatYen(cur)), h('td', { class: 'num' }, money.formatYen(prev)),
      h('td', { class: 'num' + (d < 0 ? ' is-expense' : '') }, money.formatYen(d, { sign: 'signed' }) + (pm == null ? '' : ' (' + (pm > 0 ? '+' : '') + money.formatPermille(pm) + ')'))]);
  }
  function t4(app) {
    var data = app.repo.getData(), ym = app.state.month, pym = dates.addMonths(ym, -1);
    var a = ledger.monthSummary(data, ym), b = ledger.monthSummary(data, pym), bp = ledger.businessProfitByMonth(data);
    return h('div', { class: 'card table-wrap' }, h('table', { class: 'rtable', testid: 't4-table' }, [
      h('thead', null, h('tr', null, [h('th', null, ''), h('th', null, dates.formatMonth(ym, true)), h('th', null, dates.formatMonth(pym, true)), h('th', null, 'Chênh lệch')])),
      h('tbody', null, [cmpRow('Thu', a.income, b.income, 't4-income'), cmpRow('Chi', a.expense, b.expense, 't4-expense'), cmpRow('Tiết kiệm', a.savings, b.savings, 't4-savings')]),
      h('tfoot', null, cmpRow('Lãi kinh doanh (riêng)', bp[ym] || 0, bp[pym] || 0, 't4-business'))
    ]));
  }

  function t5(app) {
    var rows = ledger.monthlyTotals(app.repo.getData(), dates.monthKey(app.repo.today()));
    return h('div', { class: 'stack' }, [
      rows.length ? h('div', { class: 'card table-wrap' }, h('table', { class: 'rtable', testid: 't5-table' }, [
        h('thead', null, h('tr', null, ['Tháng', 'Thu', 'Chi', 'Tiết kiệm'].map(function (x) { return h('th', null, x); }))),
        h('tbody', null, rows.map(function (r) {
          return h('tr', null, [h('th', { scope: 'row' }, dates.formatMonth(r.month, true)), h('td', { class: 'num' }, money.formatYen(r.income)),
            h('td', { class: 'num' }, money.formatYen(r.expense)), h('td', { class: 'num' + (r.savings < 0 ? ' is-expense' : '') }, money.formatYen(r.savings))]);
        }))
      ])) : C.emptyState('📅', 'Chưa có giao dịch sổ Gia đình.', null, 'empty-t5'),
      h('p', { class: 'hint', testid: 't5-note' }, 'Bảng này tính theo ngày tiêu nên không khớp sao kê thẻ. Muốn đối chiếu sao kê, dùng Bảng 3.')
    ]);
  }

  function t6(app) {
    var repo = app.repo, data = repo.getData();
    return h('div', { class: 'stack' }, ledger.allUsage(data).map(function (u) {
      var g = u.group, rec = g.lastReconciliation;
      var inp = C.moneyInput({ id: 'rec-' + g.id, value: rec ? rec.enteredAvailable : '', placeholder: 'Số trên web thẻ', testid: 'rec-input-' + g.id, max: money.MAX_OPENING });
      var res = null;
      if (rec) {
        var diff = rec.enteredAvailable - u.remaining;
        res = h('div', { class: diff === 0 ? 'ok-text' : 'warn-text', testid: 'rec-result-' + g.id }, diff === 0 ? 'Khớp ✓'
          : 'Lệch ' + money.formatYen(diff, { sign: 'signed' }) + ' — có thể quên ghi giao dịch');
      }
      var fr = C.field('Còn lại trên web thẻ', inp, { optional: true, hint: rec ? 'Nhập lúc ' + dates.formatDateTime(rec.enteredAt) : null });
      return h('section', { class: 'card stack-sm', testid: 't6-' + g.id }, [
        C.limitBar(u),
        h('dl', { class: 'kv' }, [h('dt', null, 'Hạn mức'), h('dd', { class: 'num' }, money.formatYen(u.limit)), h('dt', null, 'Đã dùng'), h('dd', { class: 'num', testid: 't6-used-' + g.id }, money.formatYen(u.used)),
          h('dt', null, 'Đang giữ'), h('dd', { class: 'num' }, money.formatYen(u.held)), h('dt', null, 'Còn lại'), h('dd', { class: 'num' + (u.remaining < 0 ? ' is-expense' : ''), testid: 't6-remaining-' + g.id }, money.formatYen(u.remaining))]),
        h('form', { class: 'rec-form', novalidate: true, onsubmit: function (e) {
          e.preventDefault();
          var r = repo.reconcile(g.id, inp.value);
          if (!r.ok) fr.setError(r.errors.enteredAvailable || r.errors._);
        } }, [fr.root, h('button', { type: 'submit', class: 'btn btn-sm', testid: 'rec-save-' + g.id }, 'Đối chiếu')]),
        res
      ]);
    }));
  }

  function t7(app) {
    var data = app.repo.getData(), today = app.repo.today(), stats = ledger.batchStats(data).filter(function (s) { return s.profit != null; });
    var year = dates.monthKey(today).slice(0, 4), Pk = ET.pokemon;
    var vnByMonth = Object.create(null);
    stats.forEach(function (s) { var ym = s.batch.closing.closedDate.slice(0, 7); vnByMonth[ym] = (vnByMonth[ym] || 0) + s.profit; });
    var pkByMonth = Pk ? Pk.profitByMonth(data) : {}, inv = Pk ? Pk.inventory(data, today) : { items: [], total: 0 };
    function yearSum(m) { return Object.keys(m).filter(function (k) { return k.slice(0, 4) === year; }).reduce(function (a, k) { return a + m[k]; }, 0); }
    var vnYear = yearSum(vnByMonth), pkYear = yearSum(pkByMonth);
    var hasPk = (data.pokemonItems || []).length > 0;
    // AC-17.4 (v2.4): Hàng chờ gửi (mọi tháng) + Đã gửi, chưa chốt
    var pend = ledger.pendingGoods(data), shipped = ledger.batchStats(data).filter(function (s) { return s.batch.status === 'shipped'; });
    var openCard = C.sectionCard('Hàng VN — chưa chốt', [h('ul', { class: 'rlist', testid: 't7-vn-open' }, [
      h('li', null, h('button', { type: 'button', class: 'link', testid: 't7-pending', onclick: function () { ET.business.openPending(app); } },
        'Hàng chờ gửi: ' + pend.items.length + ' dòng · ' + money.formatYen(pend.summary.total))),
      h('li', { testid: 't7-shipped' }, 'Đã gửi, chưa chốt: ' + shipped.length + ' đợt · ' + money.formatYen(shipped.reduce(function (a, s) { return a + s.cost; }, 0)))])]);
    if (!stats.length && !hasPk && (pend.items.length || shipped.length)) return h('div', { class: 'stack' }, [openCard]);
    if (!stats.length && !hasPk) return C.emptyState('📦', 'Chưa có đợt hàng VN nào đã chốt và chưa có món Pokemon.', [h('button', { type: 'button', class: 'btn', onclick: function () { app.go('business'); } }, 'Mở Kinh doanh')], 'empty-t7');
    function monthTable(m, testid) {
      var keys = Object.keys(m).sort().reverse();
      return keys.length ? h('table', { class: 'rtable', testid: testid }, h('tbody', null, keys.map(function (k) {
        return h('tr', null, [h('th', { scope: 'row' }, dates.formatMonth(k, true)), h('td', { class: 'num' + (m[k] < 0 ? ' is-expense' : '') }, money.formatYen(m[k], { sign: 'signed' }))]);
      }))) : h('p', { class: 'muted' }, 'Chưa có.');
    }
    return h('div', { class: 'stack' }, [
      h('div', { class: 'card report-total' }, [h('span', null, 'Tổng lãi kinh doanh năm ' + year), C.yenEl(vnYear + pkYear, 'strong', 't7-total-year', true),
        h('span', { class: 'muted small' }, ['Hàng VN ', C.yenEl(vnYear, '', 't7-year', true), ' · Pokemon ', C.yenEl(pkYear, '', 't7-pk-year', true)])]),
      C.sectionCard('Hàng VN — theo tháng chốt', [monthTable(vnByMonth, 't7-months')]),
      openCard,
      stats.length ? C.sectionCard('Hàng VN — theo đợt', [h('div', { class: 'table-wrap' }, h('table', { class: 'rtable', testid: 't7-batches' }, [
        h('thead', null, h('tr', null, ['Đợt', 'Ngày chốt', 'Chi phía Nhật', 'Lãi'].map(function (x) { return h('th', null, x); }))),
        h('tbody', null, stats.map(function (s) {
          return h('tr', null, [h('th', { scope: 'row' }, s.batch.name), h('td', null, dates.formatDate(s.batch.closing.closedDate)),
            h('td', { class: 'num' }, money.formatYen(s.cost)), h('td', { class: 'num' + (s.profit < 0 ? ' is-expense' : '') }, money.formatYen(s.profit, { sign: 'signed' }))]);
        }))
      ]))]) : null,
      Pk ? pkMonthCard(app, data, Pk, pkByMonth) : null,
      C.sectionCard('Pokemon — lãi theo tháng bán', [monthTable(pkByMonth, 't7-pk-months')]),
      C.sectionCard('Pokemon — tồn kho', [
        inv.items.length ? h('ul', { class: 'rlist', testid: 't7-pk-inventory' }, inv.items.map(function (x) {
          return h('li', null, h('div', { class: 'rrow' }, [h('div', { class: 'rrow-head' }, [h('span', { class: 'grow rrow-name' }, x.item.name), h('span', { class: 'num' }, money.formatYen(x.cost))]),
            h('div', { class: 'rrow-foot muted' }, 'Về ' + dates.formatDate(x.item.arrivedDate) + ' · tồn ' + x.days + ' ngày')]));
        })) : h('p', { class: 'muted' }, 'Không có món tồn kho.'),
        h('div', { class: 'bal-total' }, [h('span', { class: 'grow' }, 'Tổng giá trị tồn kho (giá mua)'), C.yenEl(inv.total, 'strong', 't7-pk-stock-total')])
      ], { testid: 't7-pk-stock' }),
      Pk ? pkPendingCard(data, Pk) : null
    ]);
  }
  /** AC-33.5: tháng đang xem — số món bán, tổng giá bán, phí sàn + ship, giá mua, lãi; danh sách món bán trong tháng. */
  function pkMonthCard(app, data, Pk, pkByMonth) {
    var ym = app.state.month, sold = (data.pokemonItems || []).filter(function (p) { return p.status === 'sold' && p.sale && p.sale.date.slice(0, 7) === ym; })
      .sort(function (a, b) { return a.sale.date < b.sale.date ? 1 : a.sale.date > b.sale.date ? -1 : 0; });
    var rows = sold.map(function (p) { return { item: p, b: Pk.saleBreakdown(data, p) }; });
    var tot = rows.reduce(function (a, r) { a.price += r.b.price; a.fees += r.b.fee + r.b.shipping; a.cost += r.b.cost; a.profit += r.b.profit; return a; }, { price: 0, fees: 0, cost: 0, profit: 0 });
    var year = ym.slice(0, 4), yearProfit = Object.keys(pkByMonth).filter(function (k) { return k.slice(0, 4) === year; }).reduce(function (a, k) { return a + pkByMonth[k]; }, 0);
    return C.sectionCard('Pokemon — bán trong ' + dates.formatMonth(ym).toLowerCase(), [
      h('dl', { class: 'kv', testid: 't7-pk-month' }, [
        h('dt', null, 'Số món bán'), h('dd', { class: 'num', testid: 't7-pk-month-count' }, String(rows.length)),
        h('dt', null, 'Tổng giá bán'), h('dd', { class: 'num' }, money.formatYen(tot.price)),
        h('dt', null, 'Phí sàn + ship'), h('dd', { class: 'num' }, money.formatYen(tot.fees)),
        h('dt', null, 'Tổng giá mua'), h('dd', { class: 'num' }, money.formatYen(tot.cost)),
        h('dt', null, h('strong', null, 'Tổng lãi')), h('dd', null, C.yenEl(tot.profit, 'strong', 't7-pk-month-profit', true)),
        h('dt', null, 'Lãi năm ' + year), h('dd', null, C.yenEl(yearProfit, '', 't7-pk-month-year', true))]),
      rows.length ? h('ul', { class: 'rlist', testid: 't7-pk-sold' }, rows.map(function (r) {
        return h('li', null, h('div', { class: 'rrow' }, [h('div', { class: 'rrow-head' }, [h('span', { class: 'grow rrow-name' }, r.item.name),
          C.yenEl(r.b.profit, '', null, true)]), h('div', { class: 'rrow-foot muted' }, 'Bán ' + dates.formatDate(r.item.sale.date) + ' · ' + money.formatYen(r.b.price))]));
      })) : h('p', { class: 'muted' }, 'Không có món bán trong tháng này.')
    ]);
  }
  function pkPendingCard(data, Pk) {
    function sum(st) { var l = Pk.byStatus(data, st); return { n: l.length, total: l.reduce(function (a, p) { return a + p.amount; }, 0) }; }
    var r = sum('awaiting_result'), d = sum('awaiting_delivery');
    return C.sectionCard('Pokemon — đang chờ', [h('dl', { class: 'kv', testid: 't7-pk-pending' }, [
      h('dt', null, 'Chờ kết quả'), h('dd', { class: 'num' }, r.n + ' món · ' + money.formatYen(r.total)),
      h('dt', null, 'Chờ giao'), h('dd', { class: 'num' }, d.n + ' món · ' + money.formatYen(d.total))])]);
  }

  var RENDER = { t1: t1, t2: t2, t3: t3, t4: t4, t5: t5, t6: t6, t7: t7 };

  function view(app) {
    var id = app.state.report;
    if (!id || !RENDER[id]) {
      return h('ul', { class: 'report-list', testid: 'report-list' }, LIST.map(function (r) {
        return h('li', null, h('button', { type: 'button', class: 'card report-card', testid: 'report-' + r[0], onclick: function () { app.openReport(r[0]); } }, [
          h('strong', null, r[1]), h('span', { class: 'muted' }, r[2])]));
      }));
    }
    var meta = LIST.filter(function (r) { return r[0] === id; })[0];
    return h('div', { class: 'stack' }, [
      h('div', { class: 'report-head' }, [h('button', { type: 'button', class: 'btn btn-sm btn-ghost', testid: 'report-back', onclick: function () { app.openReport(null); } }, '‹ Danh sách bảng'),
        h('h2', { class: 'report-title', testid: 'report-title' }, meta[1])]),
      RENDER[id](app)
    ]);
  }

  ET.reports = { view: view, openPayDialog: openPayDialog, LIST: LIST };
})(window.ET = window.ET || {});
