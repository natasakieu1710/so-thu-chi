/* ui/business.js — Kinh doanh: Hàng VN — thêm hàng, Hàng chờ gửi, Gửi hàng, đợt (US-16 v2.4, US-17); Pokemon theo từng món (V1.1, ui/pokemon.js). */
(function (ET) {
  'use strict';
  var h = ET.dom.h, dom = ET.dom, money = ET.money, dates = ET.dates, domain = ET.domain, C = ET.components, ledger = ET.ledger;

  // ---------- Tiện ích ----------
  /** Mô tả một dòng Hàng VN (AC-16.3): "tên × SL" cho dòng hàng, "danh mục · ghi chú" cho dòng chi phí. */
  function lineText(t, ix) {
    if (t.categoryId === domain.VN_GOODS_CATEGORY) return (t.productName || '(Không tên)') + ' × ' + (t.quantity || 0);
    var c = ix.categories[t.categoryId];
    return (c ? c.name : '—') + (t.note ? ' · ' + t.note : '');
  }
  function goodsLines(txs) { return txs.filter(function (t) { return t.categoryId === domain.VN_GOODS_CATEGORY; }).length; }
  function btn(label, testid, onclick, cls) { return h('button', { type: 'button', class: 'btn btn-sm' + (cls ? ' ' + cls : ''), testid: testid, onclick: onclick }, label); }
  function openGoods(app, batchId) { ET.txForm.open(app, null, { vn: { kind: 'goods', batchId: batchId || null } }); }
  function openCost(app, batchId) { ET.txForm.open(app, null, { vn: { kind: 'cost', batchId: batchId || null } }); }
  /** AC-16.8: thao tác trên đợt Đã chốt phải xác nhận. */
  function guardClosed(b, fn) {
    if (!b || b.status !== 'closed') { fn(); return; }
    dom.confirmDialog({ title: 'Đợt đã chốt', message: 'Đợt \'' + b.name + '\' đã chốt, lãi của đợt sẽ thay đổi.', okLabel: 'Vẫn tiếp tục', testid: 'confirm-closed-batch' })
      .then(function (ok) { if (ok) fn(); });
  }

  /** Bảng thống kê (BR-66): mỗi tên sản phẩm một dòng, tổng hàng, chi phí theo danh mục, tổng chi phía Nhật. */
  function summaryTable(sum, ix, testid) {
    var rows = sum.products.map(function (p) {
      return h('li', { class: 'sub-row', testid: 'summary-product' }, [h('span', { class: 'grow' }, p.name), h('span', { class: 'num muted' }, 'SL ' + money.groupDigits(String(p.quantity))), h('span', { class: 'num' }, money.formatYen(p.amount))]);
    });
    rows.push(h('li', { class: 'sub-row strong', testid: 'summary-goods' }, [h('span', { class: 'grow' }, 'Tổng hàng'), h('span', { class: 'num muted' }, 'SL ' + money.groupDigits(String(sum.goods.quantity))), h('span', { class: 'num' }, money.formatYen(sum.goods.amount))]));
    sum.costs.forEach(function (c) {
      var cat = ix.categories[c.categoryId];
      rows.push(h('li', { class: 'sub-row', testid: 'summary-cost' }, [h('span', { class: 'grow' }, cat ? cat.name : '—'), h('span', { class: 'num' }, money.formatYen(c.amount))]));
    });
    rows.push(h('li', { class: 'sub-row strong', testid: 'summary-total' }, [h('span', { class: 'grow' }, 'Tổng chi phía Nhật của đợt'), h('span', { class: 'num' }, money.formatYen(sum.total))]));
    return h('ul', { class: 'sub-list summary-table', testid: testid || 'goods-summary' }, rows);
  }

  /** Danh sách tick các dòng Hàng chờ gửi (dùng cho Gửi hàng và Thêm món vào đợt). */
  function checklist(items, ix, checked, onChange) {
    var boxes = [];
    var list = h('ul', { class: 'check-list', testid: 'check-list' }, items.map(function (t) {
      var id = 'chk-' + t.id;
      var cb = h('input', { type: 'checkbox', id: id, checked: !!checked[t.id], testid: 'ship-check', dataset: { id: t.id },
        onchange: function (e) { if (e.target.checked) checked[t.id] = 1; else delete checked[t.id]; onChange(); } });
      boxes.push(cb);
      return h('li', { class: 'check-row', testid: 'ship-item' }, h('label', { for: id, class: 'check check-line' }, [cb,
        h('span', { class: 'grow' }, [h('span', null, lineText(t, ix)), h('br'), h('span', { class: 'muted small' }, dates.formatDate(t.date) + ' · ' + C.srcName(ix, t.sourceId))]),
        h('span', { class: 'num' }, money.formatYen(t.amount))]));
    }));
    function setAll(on) { items.forEach(function (t) { if (on) checked[t.id] = 1; else delete checked[t.id]; }); boxes.forEach(function (b) { b.checked = on; }); onChange(); }
    return h('div', { class: 'stack-sm' }, [h('div', { class: 'btn-row btn-row-start' }, [btn('Chọn tất cả', 'ship-all', function () { setAll(true); }), btn('Bỏ chọn tất cả', 'ship-none', function () { setAll(false); })]), list]);
  }
  function pickedIds(items, checked) { return items.filter(function (t) { return checked[t.id]; }).map(function (t) { return t.id; }); }

  // ---------- Gửi hàng (AC-16.4) ----------
  function openShip(app) {
    var repo = app.repo, data = repo.getData(), ix = domain.index(data);
    var items = ledger.pendingGoods(data).items, checked = Object.create(null), m;
    if (!items.length) { dom.toast('Không có hàng chờ gửi'); return; }
    items.forEach(function (t) { checked[t.id] = 1; });                         // tick sẵn
    var sumSlot = h('div', { 'aria-live': 'polite' }), feeAmt = '';
    function refresh() {
      var txs = items.filter(function (t) { return checked[t.id]; });
      var fee = money.parseOptionalAmount(fee$.value);
      if (fee.ok && fee.value > 0) txs = txs.concat([{ id: '~fee', type: 'expense', categoryId: 'cat-vn-ship-vn', amount: fee.value, createdAt: '~' }]);
      sumSlot.replaceChildren(h('h4', null, 'Thống kê đợt'), summaryTable(ledger.goodsSummary(txs), ix, 'ship-summary'));
    }
    var fee$ = C.moneyInput({ id: 'ship-fee', value: feeAmt, placeholder: '0', testid: 'ship-fee', onInput: refresh, onError: function (x) { fFee.setError(x); } });
    var visible = domain.sortByOrder(data.sources).filter(function (s) { return !s.isHidden; });
    var last = repo.settings().lastUsedSourceId;
    var feeSrc = h('select', { id: 'ship-fee-source', class: 'input', testid: 'ship-fee-source' }, visible.map(function (s) { return h('option', { value: s.id, selected: s.id === last }, s.name); }));
    var payerVal = null;
    function defPayer() { var s = ix.sources[feeSrc.value]; return (s && s.defaultPayer) || repo.settings().lastUsedPayer || 'husband'; }
    var payerSlot = h('div');
    function renderPayer() {
      var p = payerVal || defPayer();
      payerSlot.replaceChildren(h('div', { class: 'field field-inline' }, [h('span', { class: 'label' }, 'Người chi phí gửi'), C.chipGroup('Người chi phí gửi', [{ value: 'husband', label: 'Chồng', testid: 'ship-payer-husband' }, { value: 'wife', label: 'Vợ', testid: 'ship-payer-wife' }], p,
        function (v) { payerVal = v; renderPayer(); }, 'ship-payer')]));
    }
    feeSrc.addEventListener('change', function () { renderPayer(); });
    var day = h('input', { id: 'ship-date', class: 'input', type: 'date', value: repo.today(), min: dates.MIN_DATE, max: repo.today(), testid: 'ship-date' });
    var nameTouched = false;
    var name = h('input', { id: 'ship-name', class: 'input', type: 'text', maxlength: 60, value: repo.defaultBatchName(repo.today()), testid: 'ship-name', oninput: function () { nameTouched = true; } });
    day.addEventListener('change', function () { if (!nameTouched && dates.isValidISODate(day.value)) name.value = repo.defaultBatchName(day.value); });
    var note = h('textarea', { id: 'ship-note', class: 'input', rows: 2, testid: 'ship-note' });
    var fFee = C.field('Phí gửi về VN (円)', h('div', { class: 'amount-wrap', id: 'ship-fee-wrap' }, [fee$, h('span', { class: 'amount-unit' }, '円')]), { optional: true, testid: 'error-ship-fee' });
    fFee.root.querySelector('label').setAttribute('for', 'ship-fee');
    var fSrc = C.field('Trả phí bằng', feeSrc, { hint: 'Chỉ dùng khi có phí gửi về VN', testid: 'error-ship-fee-source' });
    var fDate = C.field('Ngày gửi', day, { testid: 'error-ship-date' }), fName = C.field('Tên đợt', name, { testid: 'error-ship-name' }), fNote = C.field('Ghi chú đợt', note, { optional: true, testid: 'error-ship-note' });
    var err = h('div', { class: 'error-text form-error', role: 'alert', testid: 'ship-error' }), saving = false;
    var form = h('form', { class: 'stack-sm', novalidate: true, testid: 'ship-form', onsubmit: function (e) {
      e.preventDefault();
      if (saving) return;
      var ids = pickedIds(items, checked);
      var hasFee = String(fee$.value || '').trim() !== '';
      var r = repo.shipGoods({ transactionIds: ids, shipDate: day.value, name: name.value, note: note.value,
        fee: hasFee ? fee$.value : null, feeSourceId: feeSrc.value, payer: payerVal || defPayer() });
      [[fFee, 'fee'], [fSrc, 'feeSourceId'], [fDate, 'shipDate'], [fName, 'name'], [fNote, 'note']].forEach(function (p) { p[0].setError(r.ok ? null : r.errors[p[1]]); });
      if (!r.ok) { err.textContent = r.errors._ || r.errors.payer || 'Vui lòng sửa các ô báo lỗi.'; var bad = form.querySelector('[aria-invalid="true"]'); if (bad) bad.focus(); return; }
      saving = true; m.close();
      var n = goodsLines(items.filter(function (t) { return checked[t.id]; }));
      dom.toast('Đã tạo đợt \'' + r.value.name + '\' (' + n + ' món)');
      app.state.openBatch = r.value.id; app.render();
      var el = document.querySelector('[data-testid="batch-row"][data-id="' + r.value.id + '"]'); if (el) el.scrollIntoView({ block: 'start' });
    } }, [h('h4', null, 'Chọn món gửi'), checklist(items, ix, checked, refresh), fFee.root, fSrc.root, payerSlot, fDate.root, fName.root, fNote.root, sumSlot, err,
      h('div', { class: 'form-footer' }, h('div', { class: 'form-actions' }, [h('button', { type: 'button', class: 'btn', onclick: function () { m.close(); } }, 'Huỷ'),
        h('button', { type: 'submit', class: 'btn btn-primary btn-lg', testid: 'ship-save' }, 'Lưu')]))]);
    renderPayer(); refresh();
    m = dom.openModal({ title: 'Gửi hàng', content: form, testid: 'ship-modal', className: 'modal-sheet' });
  }

  // ---------- Đợt: sửa, thêm món (AC-16.5, 16.6) ----------
  function openBatchForm(app, b) {
    var repo = app.repo;
    var name = h('input', { id: 'batch-name', class: 'input', type: 'text', value: b.name, maxlength: 60, testid: 'batch-name', 'data-autofocus': 'true' });
    var ship = h('input', { id: 'batch-ship', class: 'input', type: 'date', value: b.shipDate || '', min: dates.MIN_DATE, max: repo.today(), testid: 'batch-ship' });
    var note = h('textarea', { id: 'batch-note', class: 'input', rows: 2, testid: 'batch-note' }); note.value = b.note || '';
    var fn = C.field('Tên đợt', name), fs = C.field('Ngày gửi', ship), fno = C.field('Ghi chú', note, { optional: true });
    var err = h('div', { class: 'error-text form-error', role: 'alert' }), m;
    var form = h('form', { class: 'stack-sm', novalidate: true, testid: 'batch-form', onsubmit: function (e) {
      e.preventDefault();
      var r = repo.updateBatch(b.id, { name: name.value, shipDate: ship.value, note: note.value });
      if (!r.ok) { fn.setError(r.errors.name); fs.setError(r.errors.shipDate); fno.setError(r.errors.note); err.textContent = r.errors._ || ''; return; }
      m.close(); dom.toast('Đã cập nhật đợt');
    } }, [fn.root, fs.root, fno.root, err, h('div', { class: 'btn-row' }, [
      h('button', { type: 'button', class: 'btn', onclick: function () { m.close(); } }, 'Huỷ'),
      h('button', { type: 'submit', class: 'btn btn-primary', testid: 'batch-save' }, 'Lưu')])]);
    m = dom.openModal({ title: 'Sửa đợt', content: form, testid: 'batch-modal' });
  }

  function openAddToBatch(app, b) {
    var repo = app.repo, data = repo.getData(), ix = domain.index(data), items = ledger.pendingGoods(data).items, checked = Object.create(null), m;
    if (!items.length) { dom.toast('Không có hàng chờ gửi'); return; }
    var err = h('div', { class: 'error-text form-error', role: 'alert', testid: 'add-to-batch-error' });
    var form = h('form', { class: 'stack-sm', novalidate: true, testid: 'add-to-batch-form', onsubmit: function (e) {
      e.preventDefault();
      var ids = pickedIds(items, checked);
      if (!ids.length) { err.textContent = 'Chọn ít nhất một món'; return; }
      var r = repo.addToBatch(b.id, ids);
      if (!r.ok) { err.textContent = r.errors._; return; }
      m.close(); dom.toast('Đã thêm ' + ids.length + ' dòng vào đợt \'' + b.name + '\'');
    } }, [checklist(items, ix, checked, function () { err.textContent = ''; }), err, h('div', { class: 'form-footer' }, h('div', { class: 'form-actions' }, [
      h('button', { type: 'button', class: 'btn', onclick: function () { m.close(); } }, 'Huỷ'),
      h('button', { type: 'submit', class: 'btn btn-primary', testid: 'add-to-batch-ok' }, 'Xác nhận')]))]);
    m = dom.openModal({ title: 'Thêm món vào đợt "' + b.name + '"', content: form, testid: 'add-to-batch-modal', className: 'modal-sheet' });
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
    var body = null;
    if (open) {
      var txs = ledger.batchTransactions(repo.getData(), b.id);
      var actions = [btn('Sửa đợt', 'batch-edit', function () { openBatchForm(app, b); })];
      if (b.status === 'shipped') actions.push(btn('Chốt đợt', 'batch-close-btn', function () { openClose(app, b); }, 'btn-primary'));
      if (b.status === 'closed') actions.push(btn('Mở lại', 'batch-reopen', function () {
        dom.confirmDialog({ title: 'Mở lại đợt?', message: 'Đợt "' + b.name + '" về Đã gửi. Số liệu chốt được giữ để sửa; lãi không tính vào báo cáo cho tới khi chốt lại.', okLabel: 'Mở lại', testid: 'confirm-reopen' })
          .then(function (ok) { if (ok) { var r = repo.reopenBatch(b.id); if (!r.ok) dom.toast(r.errors._, 'error'); } });
      }));
      actions.push(btn('Thêm món vào đợt này', 'batch-add-pending', function () { guardClosed(b, function () { openAddToBatch(app, b); }); }));
      actions.push(btn('Ghi món mới vào đợt này', 'batch-add-new', function () { guardClosed(b, function () { openGoods(app, b.id); }); }));
      actions.push(btn('+ Chi phí vào đợt', 'batch-add-cost', function () { guardClosed(b, function () { openCost(app, b.id); }); }));
      if (b.status === 'shipped' && txs.length) actions.push(btn('Huỷ đợt', 'batch-cancel', function () {
        dom.confirmDialog({ title: 'Huỷ đợt', message: 'Huỷ đợt "' + b.name + '"? Mọi món của đợt sẽ về Hàng chờ gửi (giao dịch không bị xoá).', okLabel: 'Huỷ đợt', danger: true, cancelLabel: 'Không', testid: 'confirm-cancel-batch' })
          .then(function (ok) { if (ok) { var r = repo.cancelBatch(b.id); if (!r.ok) dom.toast(r.errors._, 'error'); else { app.state.openBatch = null; dom.toast('Đã huỷ đợt, các món về Hàng chờ gửi'); } } });
      }, 'btn-danger'));
      if (!txs.length) actions.push(btn('Xoá đợt', 'batch-delete', function () {
        dom.confirmDialog({ title: 'Xoá đợt', message: 'Xoá đợt "' + b.name + '"? Thao tác không thể hoàn tác.', okLabel: 'Xoá', danger: true, testid: 'confirm-delete-batch' })
          .then(function (ok) { if (ok) { var r = repo.deleteBatch(b.id); if (!r.ok) dom.toast(r.errors._, 'error'); else dom.toast('Đã xoá đợt'); } });
      }, 'btn-danger'));
      var groups = [], byCat = Object.create(null);
      txs.forEach(function (t) { if (!byCat[t.categoryId]) { byCat[t.categoryId] = []; groups.push(t.categoryId); } byCat[t.categoryId].push(t); });
      body = h('div', { class: 'bill-body', testid: 'batch-detail' }, [
        b.note ? h('p', { class: 'muted', testid: 'batch-note-text' }, b.note) : null,
        h('div', { class: 'btn-row btn-row-start' }, actions),
        h('h4', null, 'Thống kê đợt'), summaryTable(ledger.goodsSummary(txs), ix, 'batch-summary'),
        txs.length ? h('div', { class: 'stack-sm' }, groups.map(function (cid) {
          var cat = ix.categories[cid];
          return h('div', null, [h('h4', { class: 'muted small' }, cat ? cat.name : '—'), h('ul', { class: 'tx-list' }, byCat[cid].map(function (t) {
            var li = C.txRow(t, ix, app.openEdit, true);
            li.classList.add('tx-item-action');
            li.appendChild(btn('Gỡ khỏi đợt', 'batch-remove-item', function () {
              guardClosed(b, function () {
                dom.confirmDialog({ title: 'Gỡ khỏi đợt', message: '"' + lineText(t, ix) + '" sẽ về Hàng chờ gửi (giao dịch không bị xoá).', okLabel: 'Gỡ', testid: 'confirm-remove-item' })
                  .then(function (ok) { if (ok) { var r = repo.removeFromBatch(t.id); if (!r.ok) dom.toast(r.errors._, 'error'); else dom.toast('Đã gỡ khỏi đợt'); } });
              });
            }, 'btn-ghost'));
            return li;
          }))]);
        })) : h('p', { class: 'muted' }, 'Đợt không còn giao dịch nào.')
      ]);
    }
    return h('li', { class: 'card batch', testid: 'batch-row', dataset: { id: b.id, status: b.status } }, [
      h('button', { type: 'button', class: 'bill-head', 'aria-expanded': open ? 'true' : 'false', testid: 'batch-toggle', onclick: function () { app.state.openBatch = open ? null : b.id; app.render(); } }, [
        h('span', { class: 'grow' }, [h('strong', null, b.name), h('br'),
          h('span', { class: 'muted' }, 'Gửi ' + dates.formatDate(b.shipDate) + ' · ' + domain.BATCH_LABEL[b.status] + ' · ' + s.count + ' dòng')]),
        h('span', { class: 'right' }, [h('span', { class: 'num', testid: 'batch-cost' }, money.formatYen(s.cost)), s.profit != null ? h('div', { class: 'num ' + (s.profit < 0 ? 'is-expense' : 'is-income'), testid: 'batch-profit' }, 'Lãi ' + money.formatYen(s.profit, { sign: 'signed' })) : null])
      ]),
      body
    ]);
  }

  /** Khối Hàng chờ gửi (AC-16.1, 16.3). */
  function pendingBlock(app, ix) {
    var p = ledger.pendingGoods(app.repo.getData()), open = app.state.vnPendingOpen !== false, sum = p.summary;
    var head = h('button', { type: 'button', class: 'bill-head', 'aria-expanded': open ? 'true' : 'false', testid: 'vn-pending-toggle', onclick: function () { app.state.vnPendingOpen = !open; app.render(); } }, [
      h('span', { class: 'grow' }, [h('strong', null, 'Hàng chờ gửi'), h('br'), h('span', { class: 'muted', testid: 'vn-pending-count' }, p.items.length + ' dòng')]),
      h('span', { class: 'num', testid: 'vn-pending-total' }, money.formatYen(sum.total))]);
    var body = null;
    if (open) {
      body = h('div', { class: 'bill-body', testid: 'vn-pending-list' }, p.items.length ? [
        h('p', { class: 'muted', testid: 'vn-pending-summary' }, sum.goods.lines + ' dòng hàng · SL ' + money.groupDigits(String(sum.goods.quantity)) + ' · Tổng ' + money.formatYen(sum.total)),
        h('ul', { class: 'tx-list' }, p.items.map(function (t) { return C.txRow(t, ix, app.openEdit, true); })),
        h('div', { class: 'btn-row btn-row-start' }, [btn('+ Thêm chi phí', 'vn-add-cost', function () { openCost(app); }), btn('Gửi hàng', 'vn-ship', function () { openShip(app); }, 'btn-primary')])
      ] : [C.emptyState('📭', 'Không có hàng chờ gửi.', [btn('Thêm hàng', 'vn-pending-empty-add', function () { openGoods(app); }, 'btn-primary'), btn('+ Thêm chi phí', 'vn-add-cost', function () { openCost(app); })], 'empty-pending')]);
    }
    return h('section', { class: 'card batch', testid: 'vn-pending' }, [head, body]);
  }

  function view(app) {
    var seg = app.state.businessTab || 'vn';
    var tabs = C.chipGroup('Mảng kinh doanh', [{ value: 'vn', label: 'Hàng VN', testid: 'biz-vn' }, { value: 'pokemon', label: 'Pokemon', testid: 'biz-pokemon' }], seg,
      function (v) { app.state.businessTab = v; app.render(); }, 'biz-tabs');
    if (seg === 'pokemon') return ET.pokemonUI.view(app, tabs);
    var data = app.repo.getData(), ix = domain.index(data), stats = ledger.batchStats(data);
    var addBtn = h('div', { class: 'btn-row btn-row-start' }, h('button', { type: 'button', class: 'btn btn-primary', testid: 'vn-add-goods', onclick: function () { openGoods(app); } }, '+ Thêm hàng'));
    if (!stats.length && !ledger.pendingGoods(data).items.length) {
      return h('div', { class: 'stack' }, [tabs, addBtn, C.emptyState('📦', 'Chưa có hàng nào.', [h('button', { type: 'button', class: 'btn btn-primary', testid: 'vn-empty-add', onclick: function () { openGoods(app); } }, 'Thêm hàng')], 'empty-batches')]);
    }
    return h('div', { class: 'stack' }, [tabs, addBtn, pendingBlock(app, ix),
      h('h3', { class: 'section-title' }, 'Các đợt đã gửi'),
      stats.length ? h('ul', { class: 'bill-list', testid: 'batch-list' }, stats.map(function (s) { return batchCard(app, s, ix); })) : h('p', { class: 'muted' }, 'Chưa có đợt nào. Bấm "Gửi hàng" để tạo đợt.')
    ]);
  }

  /** Mở Kinh doanh → Hàng VN với Hàng chờ gửi đang mở (Bảng 7, AC-17.4). */
  function openPending(app) { app.state.businessTab = 'vn'; app.state.vnPendingOpen = true; app.go('business'); }

  ET.business = { view: view, openGoods: openGoods, openCost: openCost, openShip: openShip, openPending: openPending };
})(window.ET = window.ET || {});
