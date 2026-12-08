/* ui/views.js — Trang chủ (US-13, US-11, US-12, US-20 AC-20.6) và Lịch sử (US-06). */
(function (ET) {
  'use strict';
  var h = ET.dom.h, dom = ET.dom, money = ET.money, dates = ET.dates, domain = ET.domain, C = ET.components,
    ledger = ET.ledger, recurring = ET.recurring, D = ET.defaults;

  var PAGE = 300;

  /** Mốc bắt đầu nhắc của một mẫu (BR-52 v2.1, D-42): mốc đầu kỳ của nguồn tiền của mẫu (thẻ: opening.asOf của nhóm).
   *  Nguồn chưa có mốc → mốc đầu kỳ sớm nhất (được đặt bằng ngày mở app lần đầu khi tạo dữ liệu mặc định). */
  function setupDate(data, ix) {
    ix = ix || domain.index(data);
    var m = null;
    data.sources.forEach(function (s) { if (s.openingAsOf && (!m || s.openingAsOf < m)) m = s.openingAsOf; });
    return function (t) { return domain.openingAsOfFor(ix, t.sourceId) || m; };
  }

  function needsBackup(data, now) {
    if (!data.transactions.length) return false;
    var s = data.settings;
    if (s.backupReminderSnoozedUntil && new Date(s.backupReminderSnoozedUntil) > now) return false;
    return !s.lastExportAt || (now - new Date(s.lastExportAt)) > 30 * 86400000;
  }

  /** Danh sách việc cần làm hôm nay (AC-13.2). */
  function todoItems(app) {
    var repo = app.repo, data = repo.getData(), today = repo.today(), ix = domain.index(data), out = [];
    recurring.pending(data, today, setupDate(data, ix)).forEach(function (p) {
      out.push({ kind: 'recurring', date: p.dueDate, p: p });
    });
    var limit = dates.addDays(today, 7);
    ledger.bills(data).forEach(function (b) {
      if (!b.paid && b.expected > 0 && b.dueDate <= limit) out.push({ kind: 'bill', date: b.dueDate, b: b });
    });
    recurring.priceChangeReminders(data, today).forEach(function (t) { out.push({ kind: 'price', date: t.priceChange.date, t: t }); });
    if (ET.pokemon) ET.pokemon.todos(data, today).forEach(function (x) { out.push(x); });   // V1.1: kết quả 抽選 (AC-31.1), hàng về (AC-32.1)
    out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    if (needsBackup(data, repo.now())) out.push({ kind: 'backup', date: today });
    if (!data.settings.setupCompletedAt) out.unshift({ kind: 'setup', date: today });
    return { items: out, ix: ix, today: today };
  }

  function confirmRecurring(app, p) {
    var t = p.template, last = recurring.lastAmount(app.repo.getData(), t.id);
    var prefill = { type: t.type, amount: t.amountMode === 'fixed' || (p.amount && t.priceChange && p.dueDate >= t.priceChange.date) ? p.amount : '',
      date: p.dueDate <= app.repo.today() ? p.dueDate : app.repo.today(), sourceId: t.sourceId, categoryId: t.categoryId, book: t.book, segment: t.segment,
      payer: t.payer, rakutenMarket: false, note: '' };
    if (prefill.amount === null) prefill.amount = '';
    var hint = [t.name + ' · kỳ ' + dates.formatMonth(p.period, true) + ' · đến hạn ' + dates.formatDate(p.dueDate)];
    if (t.amountMode === 'variable') hint.push(last ? 'Lần trước: ' + money.formatYen(last) : (t.amount ? 'Gợi ý: ' + money.formatYen(t.amount) : 'Nhập số tiền thực tế'));
    if (t.note) hint.push(t.note);
    ET.txForm.open(app, null, { type: t.type, prefill: prefill, occurrence: { templateId: t.id, period: p.period, dueDate: p.dueDate }, hint: hint.join(' — ') });
  }

  function skipRecurring(app, p) {
    dom.confirmDialog({ title: 'Bỏ qua lần này?', message: 'Bỏ qua "' + p.template.name + '" kỳ ' + dates.formatMonth(p.period, true) + '. Không tạo giao dịch.',
      okLabel: 'Bỏ qua', testid: 'confirm-skip' }).then(function (ok) {
      if (!ok) return;
      var r = app.repo.skipOccurrence(p.template.id, p.period, p.dueDate);
      if (!r.ok) dom.toast(r.errors._, 'error'); else dom.toast('Đã bỏ qua');
    });
  }

  function todoRow(app, it, ix, today) {
    var overdue = it.date < today && it.kind !== 'price' ? h('span', { class: 'badge badge-warn' }, 'Quá hạn ' + dates.diffDays(it.date, today) + ' ngày') : null;
    if (it.kind === 'recurring') {
      var p = it.p, t = p.template;
      return h('li', { class: 'todo', testid: 'todo-recurring', dataset: { template: t.id, period: p.period } }, [
        h('div', { class: 'todo-main' }, [
          h('strong', null, t.name), overdue,
          h('div', { class: 'muted' }, dates.formatDateWd(p.dueDate) + ' · ' + C.srcName(ix, t.sourceId) + ' · ' + (p.amount ? money.formatYen(p.amount) : 'Nhập số tiền'))
        ]),
        h('div', { class: 'todo-actions' }, [
          h('button', { type: 'button', class: 'btn btn-sm btn-primary', testid: 'todo-confirm', onclick: function () { confirmRecurring(app, p); } }, 'Xác nhận'),
          h('button', { type: 'button', class: 'btn btn-sm', testid: 'todo-skip', onclick: function () { skipRecurring(app, p); } }, 'Bỏ qua')
        ])
      ]);
    }
    if (it.kind === 'bill') {
      var b = it.b, g = ix.groups[b.cardGroupId];
      return h('li', { class: 'todo', testid: 'todo-bill', dataset: { group: b.cardGroupId, due: b.dueDate } }, [
        h('div', { class: 'todo-main' }, [h('strong', null, 'Hoá đơn ' + (g ? g.name : '')), overdue,
          h('div', { class: 'muted' }, 'Trừ ngày ' + dates.formatDateWd(b.dueDate) + ' · ' + money.formatYen(b.expected))]),
        h('div', { class: 'todo-actions' }, h('button', { type: 'button', class: 'btn btn-sm btn-primary', testid: 'todo-pay', onclick: function () { ET.reports.openPayDialog(app, b); } }, 'Đã trả'))
      ]);
    }
    if (it.kind === 'price') {
      var tp = it.t;
      var cur = tp.amountMode === 'fixed' ? tp.amount : null;
      return h('li', { class: 'todo', testid: 'todo-price' }, [
        h('div', { class: 'todo-main' }, [h('strong', null, tp.name + ' đổi giá từ ' + dates.formatDate(tp.priceChange.date)),
          h('div', { class: 'muted num' }, (cur ? money.formatYen(cur) + ' → ' : '→ ') + money.formatYen(tp.priceChange.newAmount))]),
        h('div', { class: 'todo-actions' }, [
          h('button', { type: 'button', class: 'btn btn-sm', testid: 'todo-price-ack', onclick: function () { var r = app.repo.acknowledgePriceChange(tp.id); if (!r.ok) dom.toast(r.errors._, 'error'); } }, 'Đã biết'),
          h('button', { type: 'button', class: 'btn btn-sm', testid: 'todo-price-edit', onclick: function () { ET.settingsView.openTemplateForm(app, tp.id); } }, 'Sửa mẫu')
        ])
      ]);
    }
    if (it.kind === 'pk-result' || it.kind === 'pk-arrival') {
      var pi = it.item, res = it.kind === 'pk-result', P = ET.pokemonUI;
      return h('li', { class: 'todo', testid: res ? 'todo-pk-result' : 'todo-pk-arrival', dataset: { id: pi.id } }, [
        h('div', { class: 'todo-main' }, [h('strong', null, (res ? 'Kết quả 抽選: ' : 'Đã về chưa? ') + pi.name), overdue,
          h('div', { class: 'muted' }, (res ? 'Công bố ' : 'Dự kiến về ') + dates.formatDateWd(it.date) + ' · ' + C.srcName(ix, pi.sourceId) + ' · ' + money.formatYen(pi.amount))]),
        h('div', { class: 'todo-actions' }, res ? [
          h('button', { type: 'button', class: 'btn btn-sm btn-primary', testid: 'todo-pk-won', onclick: function () { P.openWon(app, pi); } }, 'Trúng'),
          h('button', { type: 'button', class: 'btn btn-sm', testid: 'todo-pk-lost', onclick: function () { P.confirmLost(app, pi); } }, 'Trượt')
        ] : [
          h('button', { type: 'button', class: 'btn btn-sm btn-primary', testid: 'todo-pk-arrived', onclick: function () { P.openArrived(app, pi); } }, 'Đã về'),
          h('button', { type: 'button', class: 'btn btn-sm', testid: 'todo-pk-postpone', onclick: function () { P.openPostpone(app, pi); } }, 'Chưa về')
        ])
      ]);
    }
    if (it.kind === 'backup') {
      return h('li', { class: 'todo', testid: 'todo-backup' }, [
        h('div', { class: 'todo-main' }, [h('strong', null, 'Sao lưu dữ liệu'), h('div', { class: 'muted' }, 'Dữ liệu chỉ lưu trên máy này. Hãy sao lưu mỗi tháng.')]),
        h('div', { class: 'todo-actions' }, [
          h('button', { type: 'button', class: 'btn btn-sm btn-primary', testid: 'backup-now', onclick: function () { app.doExport(); } }, 'Sao lưu ngay'),
          h('button', { type: 'button', class: 'btn btn-sm', testid: 'backup-later', onclick: function () {
            app.repo.setSetting('backupReminderSnoozedUntil', new Date(app.repo.now().getTime() + 7 * 86400000).toISOString());
          } }, 'Để sau')
        ])
      ]);
    }
    return h('li', { class: 'todo todo-setup', testid: 'todo-setup' }, [
      h('div', { class: 'todo-main' }, [h('strong', null, 'Chưa cài đặt xong'), h('div', { class: 'muted' }, 'Nhập số dư tài khoản và tình trạng thẻ để số liệu khớp thực tế.')]),
      h('div', { class: 'todo-actions' }, h('button', { type: 'button', class: 'btn btn-sm btn-primary', testid: 'todo-setup-open', onclick: function () { ET.setup.open(app); } }, 'Cài đặt'))
    ]);
  }

  function home(app) {
    var repo = app.repo, data = repo.getData();
    var td = todoItems(app);
    var todo = C.sectionCard('Việc cần làm hôm nay', [
      td.items.length ? h('ul', { class: 'todo-list' }, td.items.map(function (it) { return todoRow(app, it, td.ix, td.today); }))
        : h('p', { class: 'all-done', testid: 'todo-empty' }, 'Hôm nay không có việc gì cần làm ✓')
    ], { testid: 'home-todo', id: 'h-todo' });

    var ym = dates.monthKey(repo.today());
    var s = ledger.monthSummary(data, ym);
    var stats = h('section', { class: 'stats', 'aria-label': 'Thu chi tháng này (sổ Gia đình)', testid: 'home-month' }, [
      stat('Thu tháng này', C.yenEl(s.income, 'is-income', 'home-income'), 'income'),
      stat('Chi tháng này', h('span', { class: 'num amount is-expense', testid: 'home-expense' }, money.formatYen(s.expense)), 'expense'),
      stat('Tiết kiệm', C.yenEl(s.savings, s.savings > 0 ? 'is-income' : '', 'home-savings', true), 'savings')
    ]);
    stats.addEventListener('click', function () { app.state.month = ym; app.go('reports'); });

    // AC-13.4 / BR-17 v2.1 (D-41): tổng tính cả nguồn ẩn; nguồn ẩn gộp vào một dòng thu gọn
    var allBals = ledger.accountBalances(data, true);
    var bals = allBals.filter(function (b) { return !b.source.isHidden; });
    var hiddenBals = allBals.filter(function (b) { return b.source.isHidden; });
    var total = allBals.reduce(function (a, b) { return a + b.balance; }, 0);
    var hiddenTotal = hiddenBals.reduce(function (a, b) { return a + b.balance; }, 0);
    var unpaid = ledger.bills(data).filter(function (b) { return !b.paid && b.expected > 0; }).reduce(function (a, b) { return a + b.expected; }, 0);
    var balances = C.sectionCard('Số dư tài khoản', [
      h('ul', { class: 'bal-list' }, bals.map(function (b) {
        return h('li', null, h('button', { type: 'button', class: 'bal-row', testid: 'bal-' + b.source.id,
          onclick: function () { app.showFiltered({ sourceId: b.source.id }); } }, [
          h('span', { class: 'grow' }, [b.source.name, b.source.isSavings ? h('span', { class: 'badge badge-save' }, 'Tiết kiệm') : null]),
          C.yenEl(b.balance)
        ]));
      })),
      hiddenTotal !== 0 ? h('details', { class: 'more bal-hidden', testid: 'home-hidden' }, [
        h('summary', null, [h('span', { class: 'grow' }, 'Nguồn đã ẩn: '), C.yenEl(hiddenTotal, '', 'home-hidden-total')]),
        h('ul', { class: 'bal-list' }, hiddenBals.filter(function (b) { return b.balance !== 0; }).map(function (b) {
          return h('li', { class: 'bal-row' }, [h('span', { class: 'grow muted' }, b.source.name), C.yenEl(b.balance)]);
        }))
      ]) : null,
      h('div', { class: 'bal-total' }, [h('span', { class: 'grow' }, 'Tài sản tài khoản'), C.yenEl(total, 'strong', 'home-total')]),
      h('div', { class: 'bal-total' }, [h('span', { class: 'grow' }, 'Phải trả thẻ (chưa trả)'),
        h('button', { type: 'button', class: 'link num', testid: 'home-unpaid', onclick: function () { app.openReport('t3', { unpaidOnly: true }); } }, money.formatYen(unpaid))])
    ], { testid: 'home-balances', id: 'h-bal' });

    var limits = C.sectionCard('Hạn mức còn lại', ledger.allUsage(data).map(function (u) {
      var b = h('button', { type: 'button', class: 'limit-btn', onclick: function () { app.openReport('t6'); } }, C.limitBar(u));
      return b;
    }), { testid: 'home-limits', id: 'h-lim' });

    return h('div', { class: 'stack' }, [todo, stats, balances, limits]);
  }

  function stat(label, valueEl, kind) {
    return h('div', { class: 'card stat stat-' + kind }, [h('div', { class: 'stat-label' }, label), h('div', { class: 'stat-value' }, valueEl)]);
  }

  // ---------- Lịch sử ----------
  function emptyFilters() { return { type: 'all', book: 'all', sourceId: '', categoryId: '', payer: '', batchId: '', q: '' }; }
  function isFiltering(f) { return f.type !== 'all' || f.book !== 'all' || f.sourceId || f.categoryId || f.payer || f.batchId || (f.q && f.q.trim()); }

  function history(app) {
    var repo = app.repo, data = repo.getData(), ix = domain.index(data), st = app.state, f = st.filters;
    var all = domain.filterTransactions(data.transactions, Object.assign({ month: st.month }, f));
    var sorted = domain.sortTransactions(all);

    function setF(k, v, focusId) { f[k] = v; st.txLimit = 0; app.render({ keepFocus: focusId }); }
    function sel(id, label, value, opts, key) {
      return h('div', { class: 'filter' }, [h('label', { for: id, class: 'sr-only' }, label),
        h('select', { id: id, class: 'input input-sm', testid: id, onchange: function (e) { setF(key, e.target.value, id); } },
          opts.map(function (o) { return h('option', { value: o[0], selected: o[0] === value }, o[1]); }))]);
    }
    var cats = domain.sortByOrder(data.categories).filter(function (c) { return f.type === 'all' || f.type === 'transfer' || c.type === f.type; })
      .filter(function (c) { return f.book === 'all' || c.book === f.book; });
    var search = h('input', { id: 'f-q', type: 'search', class: 'input input-sm', placeholder: 'Tìm cửa hàng, ghi chú…', value: f.q, testid: 'f-q', 'aria-label': 'Tìm theo cửa hàng và ghi chú',
      oninput: function (e) { setF('q', e.target.value, 'f-q'); } });
    var filters = h('div', { class: 'filters', testid: 'filters' }, [
      sel('f-type', 'Loại', f.type, [['all', 'Tất cả loại'], ['expense', 'Chi'], ['income', 'Thu'], ['transfer', 'Chuyển']], 'type'),
      sel('f-book', 'Sổ', f.book, [['all', 'Tất cả sổ'], ['family', 'Gia đình'], ['business', 'Kinh doanh']], 'book'),
      sel('f-source', 'Nguồn tiền', f.sourceId, [['', 'Tất cả nguồn']].concat(domain.sortByOrder(data.sources).map(function (s) { return [s.id, s.name]; })), 'sourceId'),
      sel('f-category', 'Danh mục', f.categoryId, [['', 'Tất cả danh mục']].concat(cats.map(function (c) {
        return [c.id, c.name + (c.book === 'business' ? ' (KD)' : '') + (c.type === 'income' ? ' · Thu' : '')];
      })), 'categoryId'),
      sel('f-payer', 'Người chi', f.payer, [['', 'Mọi người chi'], ['husband', 'Chồng'], ['wife', 'Vợ']], 'payer'),
      data.batches.length || data.transactions.some(domain.isPendingVn) ? sel('f-batch', 'Đợt hàng', f.batchId, [['', 'Mọi đợt'], [domain.PENDING_BATCH, 'Chờ gửi']].concat(data.batches.map(function (b) { return [b.id, b.name]; })), 'batchId') : null,
      h('div', { class: 'filter filter-q' }, search)
    ]);

    var nodes = [filters];
    if (isFiltering(f)) {
      var inc = 0, exp = 0;
      all.forEach(function (t) { if (t.type === 'income') inc += t.amount; else if (t.type === 'expense') exp += t.amount; });
      nodes.push(h('div', { class: 'filter-summary', testid: 'filter-summary', role: 'status' }, [
        h('span', null, all.length + ' giao dịch · Thu ' + money.formatYen(inc) + ' · Chi ' + money.formatYen(exp)),
        h('button', { type: 'button', class: 'btn btn-sm btn-ghost', testid: 'clear-filters', onclick: function () { app.clearFilters(); } }, 'Xoá bộ lọc')
      ]));
    }
    if (!sorted.length) {
      nodes.push(isFiltering(f)
        ? C.emptyState('🔍', 'Không tìm thấy giao dịch phù hợp', [h('button', { type: 'button', class: 'btn', onclick: function () { app.clearFilters(); } }, 'Xoá bộ lọc')], 'empty-filter')
        : C.emptyState('📭', dates.formatMonth(st.month) + ' chưa có giao dịch nào.', [h('button', { type: 'button', class: 'btn btn-primary', onclick: function () { app.openAdd(); } }, 'Thêm giao dịch')], 'empty-month'));
      return h('div', { class: 'stack' }, nodes);
    }
    var limit = st.txLimit || PAGE;
    var shown = sorted.slice(0, limit);
    domain.groupByDate(shown).forEach(function (g) {
      nodes.push(h('section', { class: 'day-group', testid: 'day-group', dataset: { date: g.date } }, [
        h('h2', { class: 'day-head' }, [h('span', null, dates.formatDayHeading(g.date)), C.yenEl(g.net, g.net > 0 ? 'is-income' : '', 'day-net', true)]),
        h('ul', { class: 'tx-list card' }, g.items.map(function (t) { return C.txRow(t, ix, app.openEdit); }))
      ]));
    });
    if (sorted.length > limit) {
      nodes.push(h('button', { type: 'button', class: 'btn btn-block', testid: 'load-more', onclick: function () { st.txLimit = limit + PAGE; app.render(); } },
        'Xem thêm (' + (sorted.length - limit) + ')'));
    }
    return h('div', { class: 'stack' }, nodes);
  }

  ET.views = { home: home, history: history, emptyFilters: emptyFilters, todoItems: todoItems, setupDate: setupDate };
})(window.ET = window.ET || {});
