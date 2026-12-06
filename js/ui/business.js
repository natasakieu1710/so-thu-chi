/* ui/business.js — Kinh doanh: Hàng VN theo đợt (US-16, US-17); Pokemon theo từng món (V1.1, ui/pokemon.js). */
(function (ET) {
  'use strict';
  var h = ET.dom.h, dom = ET.dom, money = ET.money, dates = ET.dates, domain = ET.domain, C = ET.components, ledger = ET.ledger;

  function openBatchForm(app, id, onSaved) {
    var repo = app.repo, b = id ? domain.index(repo.getData()).batches[id] : null;
    var name = h('input', { id: 'batch-name', class: 'input', type: 'text', value: b ? b.name : '', maxlength: 60, testid: 'batch-name', 'data-autofocus': 'true' });
    var ship = h('input', { id: 'batch-ship', class: 'input', type: 'date', value: b && b.shipDate ? b.shipDate : '', max: dates.MAX_PLAN_DATE, testid: 'batch-ship' });
    var note = h('textarea', { id: 'batch-note', class: 'input', rows: 2, testid: 'batch-note' }); note.value = b ? b.note : '';
    var fn = C.field('Tên đợt', name), fs = C.field(b && b.status !== 'collecting' ? 'Ngày gửi' : 'Ngày gửi dự kiến', ship, { optional: !(b && b.status !== 'collecting') }), fno = C.field('Ghi chú', note, { optional: true });
    var err = h('div', { class: 'error-text form-error', role: 'alert' });
    var m;
    var form = h('form', { class: 'stack-sm', novalidate: true, testid: 'batch-form', onsubmit: function (e) {
      e.preventDefault();
      var r = b ? repo.updateBatch(b.id, { name: name.value, shipDate: ship.value, note: note.value }) : repo.addBatch({ name: name.value, shipDate: ship.value, note: note.value });
      if (!r.ok) { fn.setError(r.errors.name); fs.setError(r.errors.shipDate); fno.setError(r.errors.note); err.textContent = r.errors._ || ''; return; }
      m.close(); dom.toast(b ? 'Đã cập nhật đợt' : 'Đã tạo đợt "' + r.value.name + '"');
      if (onSaved) onSaved(r.value);
    } }, [fn.root, fs.root, fno.root, err, h('div', { class: 'btn-row' }, [
      h('button', { type: 'button', class: 'btn', onclick: function () { m.close(); } }, 'Huỷ'),
      h('button', { type: 'submit', class: 'btn btn-primary', testid: 'batch-save' }, b ? 'Lưu' : 'Tạo đợt')])]);
    m = dom.openModal({ title: b ? 'Sửa đợt' : 'Tạo đợt hàng VN', content: form, testid: 'batch-modal' });
  }

  function openShip(app, b) {
    var repo = app.repo;
    var d = h('input', { id: 'ship-date', class: 'input', type: 'date', value: repo.today(), max: repo.today(), testid: 'ship-date' });
    var f = C.field('Ngày gửi', d), m;
    var form = h('form', { class: 'stack-sm', novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      var r = repo.shipBatch(b.id, d.value);
      if (!r.ok) { f.setError(r.errors.shipDate || r.errors._); return; }
      m.close(); dom.toast('Đợt "' + b.name + '" đã gửi');
    } }, [f.root, h('div', { class: 'btn-row' }, [h('button', { type: 'button', class: 'btn', onclick: function () { m.close(); } }, 'Huỷ'),
      h('button', { type: 'submit', class: 'btn btn-primary', testid: 'ship-ok' }, 'Đã gửi')])]);
    m = dom.openModal({ title: 'Chuyển sang Đã gửi', content: form, testid: 'ship-modal' });
  }

  /** Chốt đợt (AC-17.1…17.3) với xem trước lãi (BR-57). */
  function openClose(app, b) {
    var repo = app.repo, cost = ledger.batchCost(repo.getData(), b.id).cost, prev = b.closing || {};
    var paid = C.moneyInput({ id: 'cl-paid', value: prev.customerPaidVnd == null ? '' : prev.customerPaidVnd, max: money.MAX_VND, unit: '₫', testid: 'close-paid', onInput: preview, onError: function (x) { fp.setError(x); } });
    var ship = C.moneyInput({ id: 'cl-ship', value: prev.shipVnVnd == null ? '' : prev.shipVnVnd, max: money.MAX_VND, unit: '₫', testid: 'close-ship', placeholder: '0', onInput: preview, onError: function (x) { fs.setError(x); } });
    var rateVal = prev.exchangeRate != null ? prev.exchangeRate : repo.settings().lastExchangeRate;
    var rate = h('input', { id: 'cl-rate', class: 'input num', type: 'text', inputmode: 'decimal', value: rateVal == null ? '' : String(rateVal), testid: 'close-rate', oninput: preview });
    var day = h('input', { id: 'cl-date', class: 'input', type: 'date', value: prev.closedDate || repo.today(), max: repo.today(), testid: 'close-date' });
    var fp = C.field('Tổng tiền khách trả (VND)', paid), fs = C.field('Phí ship ở VN (VND)', ship, { optional: true }),
      fr = C.field('Tỷ giá (VND cho 1円)', rate, { hint: 'Ví dụ 170 hoặc 170.5' }), fd = C.field('Ngày chốt', day);
    var out = h('div', { class: 'card preview', testid: 'close-preview', 'aria-live': 'polite' });
    function preview() {
      var v = domain.validateBatchClosing({ customerPaidVnd: paid.value, shipVnVnd: ship.value, exchangeRate: rate.value, closedDate: day.value || repo.today() }, { now: repo.now() });
      if (!v.ok) { out.replaceChildren(h('p', { class: 'muted' }, 'Nhập đủ số liệu để xem lãi.')); return; }
      var rev = ledger.batchRevenueYen(v.value), profit = ledger.batchProfit(v.value, cost);
      out.replaceChildren(h('dl', { class: 'kv' }, [
        h('dt', null, 'Doanh thu quy đổi'), h('dd', { class: 'num' }, money.formatYen(rev)),
        h('dt', null, 'Tổng chi phía Nhật'), h('dd', { class: 'num' }, money.formatYen(cost)),
        h('dt', null, h('strong', null, 'Lãi của đợt')), h('dd', { class: 'num' }, C.yenEl(profit, 'strong', 'close-profit', true))
      ]), h('p', { class: 'hint num' }, '(' + money.formatVnd(v.value.customerPaidVnd) + ' − ' + money.formatVnd(v.value.shipVnVnd) + ') ÷ ' + money.formatDecimal(v.value.exchangeRate) + ' − ' + money.formatYen(cost)));
    }
    var err = h('div', { class: 'error-text form-error', role: 'alert' }), m;
    var form = h('form', { class: 'stack-sm', novalidate: true, testid: 'close-form', onsubmit: function (e) {
      e.preventDefault();
      var r = repo.closeBatch(b.id, { customerPaidVnd: paid.value, shipVnVnd: ship.value, exchangeRate: rate.value, closedDate: day.value });
      if (!r.ok) { fp.setError(r.errors.customerPaidVnd); fs.setError(r.errors.shipVnVnd); fr.setError(r.errors.exchangeRate); fd.setError(r.errors.closedDate); err.textContent = r.errors._ || ''; return; }
      m.close(); dom.toast('Đã chốt đợt "' + b.name + '"');
    } }, [fp.root, fs.root, fr.root, fd.root, out, err, h('div', { class: 'btn-row' }, [
      h('button', { type: 'button', class: 'btn', onclick: function () { m.close(); } }, 'Huỷ'),
      h('button', { type: 'submit', class: 'btn btn-primary', testid: 'close-ok' }, 'Chốt đợt')])]);
    day.addEventListener('change', preview);
    preview();
    m = dom.openModal({ title: 'Chốt đợt "' + b.name + '"', content: form, testid: 'close-modal' });
  }

  function batchCard(app, s, ix) {
    var b = s.batch, open = app.state.openBatch === b.id, repo = app.repo;
    var actions = [];
    if (b.status === 'collecting') actions.push(h('button', { type: 'button', class: 'btn btn-sm btn-primary', testid: 'batch-ship-btn', onclick: function () { openShip(app, b); } }, 'Đã gửi'));
    if (b.status === 'shipped') actions.push(h('button', { type: 'button', class: 'btn btn-sm btn-primary', testid: 'batch-close-btn', onclick: function () { openClose(app, b); } }, 'Chốt đợt'));
    if (b.status === 'closed') actions.push(h('button', { type: 'button', class: 'btn btn-sm', testid: 'batch-reopen', onclick: function () {
      dom.confirmDialog({ title: 'Mở lại đợt?', message: 'Đợt "' + b.name + '" về Đã gửi. Số liệu chốt được giữ để sửa; lãi không tính vào báo cáo cho tới khi chốt lại.', okLabel: 'Mở lại', testid: 'confirm-reopen' })
        .then(function (ok) { if (ok) { var r = repo.reopenBatch(b.id); if (!r.ok) dom.toast(r.errors._, 'error'); } });
    } }, 'Mở lại'));
    actions.push(h('button', { type: 'button', class: 'btn btn-sm', testid: 'batch-edit', onclick: function () { openBatchForm(app, b.id); } }, 'Sửa'));
    if (!s.count) actions.push(h('button', { type: 'button', class: 'btn btn-sm btn-danger', testid: 'batch-delete', onclick: function () {
      dom.confirmDialog({ title: 'Xoá đợt', message: 'Xoá đợt "' + b.name + '"? Thao tác không thể hoàn tác.', okLabel: 'Xoá', danger: true, testid: 'confirm-delete-batch' })
        .then(function (ok) { if (ok) { var r = repo.deleteBatch(b.id); if (!r.ok) dom.toast(r.errors._, 'error'); else dom.toast('Đã xoá đợt'); } });
    } }, 'Xoá'));
    var body = null;
    if (open) {
      var txs = domain.sortTransactions(repo.getData().transactions.filter(function (t) { return t.batchId === b.id; }));
      var byCat = Object.create(null);
      txs.forEach(function (t) { if (t.type === 'expense') byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount; });
      body = h('div', { class: 'bill-body' }, [
        h('ul', { class: 'sub-list' }, Object.keys(byCat).map(function (k) {
          var c = ix.categories[k] || { name: '—' };
          return h('li', { class: 'sub-row' }, [h('span', { class: 'grow' }, c.name), h('span', { class: 'num' }, money.formatYen(byCat[k]))]);
        }).concat([h('li', { class: 'sub-row strong' }, [h('span', { class: 'grow' }, 'Tổng chi phía Nhật'), h('span', { class: 'num' }, money.formatYen(s.cost))])])),
        txs.length ? h('ul', { class: 'tx-list' }, txs.map(function (t) { return C.txRow(t, ix, app.openEdit, true); })) : h('p', { class: 'muted' }, 'Chưa có giao dịch.')
      ]);
    }
    return h('li', { class: 'card batch', testid: 'batch-row', dataset: { id: b.id, status: b.status } }, [
      h('button', { type: 'button', class: 'bill-head', 'aria-expanded': open ? 'true' : 'false', testid: 'batch-toggle', onclick: function () { app.state.openBatch = open ? null : b.id; app.render(); } }, [
        h('span', { class: 'grow' }, [h('strong', null, b.name), h('br'),
          h('span', { class: 'muted' }, domain.BATCH_LABEL[b.status] + (b.shipDate ? ' · gửi ' + dates.formatDate(b.shipDate) : '') + ' · ' + s.count + ' giao dịch')]),
        h('span', { class: 'right' }, [h('span', { class: 'num' }, money.formatYen(s.cost)), s.profit != null ? h('div', { class: 'num ' + (s.profit < 0 ? 'is-expense' : 'is-income'), testid: 'batch-profit' }, 'Lãi ' + money.formatYen(s.profit, { sign: 'signed' })) : null])
      ]),
      h('div', { class: 'btn-row btn-row-start' }, actions),
      body
    ]);
  }

  function view(app) {
    var seg = app.state.businessTab || 'vn';
    var tabs = C.chipGroup('Mảng kinh doanh', [{ value: 'vn', label: 'Hàng VN', testid: 'biz-vn' }, { value: 'pokemon', label: 'Pokemon', testid: 'biz-pokemon' }], seg,
      function (v) { app.state.businessTab = v; app.render(); }, 'biz-tabs');
    if (seg === 'pokemon') return ET.pokemonUI.view(app, tabs);
    var data = app.repo.getData(), ix = domain.index(data), stats = ledger.batchStats(data);
    return h('div', { class: 'stack' }, [tabs,
      h('div', { class: 'btn-row btn-row-start' }, h('button', { type: 'button', class: 'btn btn-primary', testid: 'batch-new', onclick: function () { openBatchForm(app, null); } }, '+ Tạo đợt')),
      stats.length ? h('ul', { class: 'bill-list', testid: 'batch-list' }, stats.map(function (s) { return batchCard(app, s, ix); }))
        : C.emptyState('📦', 'Chưa có đợt hàng VN nào.', [h('button', { type: 'button', class: 'btn btn-primary', onclick: function () { openBatchForm(app, null); } }, 'Tạo đợt đầu tiên')], 'empty-batches')
    ]);
  }

  ET.business = { view: view, openBatchForm: openBatchForm };
})(window.ET = window.ET || {});
