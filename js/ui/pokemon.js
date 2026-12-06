/* ui/pokemon.js — Kinh doanh → Pokemon (V1.1: US-30…US-33). Danh sách theo trạng thái, form món, các hộp thoại
 * Trúng/Trượt, Đã về/Chưa về, Đã bán (xem trước lãi), hoàn tác. Dùng lại ở Việc cần làm (Trang chủ). */
(function (ET) {
  'use strict';
  var h = ET.dom.h, dom = ET.dom, money = ET.money, dates = ET.dates, domain = ET.domain, C = ET.components, ledger = ET.ledger, Pk = ET.pokemon;

  var TABS = [['awaiting_result', 'Chờ kết quả'], ['awaiting_delivery', 'Chờ giao'], ['in_stock', 'Tồn kho'], ['sold', 'Đã bán'], ['lost', 'Trượt']];

  function srcName(ix, id) { var s = ix.sources[id]; return s ? s.name : '—'; }
  function btn(label, testid, onclick, cls) { return h('button', { type: 'button', class: 'btn btn-sm' + (cls ? ' ' + cls : ''), testid: testid, onclick: onclick }, label); }
  function actions(children) { return h('div', { class: 'btn-row' }, children); }
  function cancelBtn(getM) { return h('button', { type: 'button', class: 'btn', onclick: function () { getM().close(); } }, 'Huỷ'); }
  function showErrors(fields, errors, errEl) {
    Object.keys(fields).forEach(function (k) { fields[k].setError(errors[k]); });
    errEl.textContent = errors._ || '';
    var first = document.querySelector('.modal [aria-invalid="true"]'); if (first) first.focus();
  }
  function dueHint(app, sourceId, date, rakuten) {
    var data = app.repo.getData(), ix = domain.index(data), g = domain.groupOfSource(ix, sourceId);
    if (!g || !dates.isValidISODate(date)) return '';
    return '→ trừ ngày ' + dates.formatDateWd(ET.billing.billingFor(g, date, !!rakuten && g.specialClosingDay != null).dueDate);
  }
  function canRakuten(app, sourceId) { var g = sourceId ? domain.groupOfSource(domain.index(app.repo.getData()), sourceId) : null; return !!(g && g.specialClosingDay != null); }
  function defaultPayer(app, sourceId) { var s = sourceId && domain.index(app.repo.getData()).sources[sourceId]; return (s && s.defaultPayer) || app.repo.settings().lastUsedPayer || 'husband'; }
  /** Ô "Giá mua thực tế" (AC-32.2) + "Ngày ghi nhận" + dòng ngày trừ tiền; dùng cho Đã về và Trúng + đã nhận. */
  function arrivalFields(app, item, prefix) {
    var repo = app.repo, f = {};
    var d = h('input', { id: prefix + '-date', class: 'input', type: 'date', max: repo.today(), value: repo.today(), testid: prefix + '-date' });
    f.date = C.field('Ngày ghi nhận (ngày thẻ trừ / ghi nhận khoản mua)', d, { hint: 'Mặc định hôm nay, sửa cho khớp sao kê.' });
    var a = C.moneyInput({ id: prefix + '-amount', value: item.amount, testid: prefix + '-amount', autofocus: prefix === 'pk-arrived', onError: function (x) { f.amount.setError(x); } });
    f.amount = C.field('Giá mua thực tế', a, { hint: 'Giá dự kiến ' + money.formatYen(item.amount) + ' — sửa nếu có phí ship người bán…' });
    var due = h('div', { class: 'due-line', testid: prefix + '-due', 'aria-live': 'polite' });
    function upd() { due.textContent = dueHint(app, item.sourceId, d.value, item.rakutenMarket); }
    d.addEventListener('change', upd); d.addEventListener('input', upd); upd();
    return { fields: f, date: d, amount: a, nodes: [f.amount.root, f.date.root, due] };
  }

  // ---------- Form thêm/sửa món (AC-30.1…30.3) ----------
  function openItemForm(app, id, opts) {
    opts = opts || {};
    var repo = app.repo, data = repo.getData(), ix = domain.index(data);
    var item = id ? repo.getPokemonItem(id) : null;
    if (id && !item) { dom.toast('Món không còn tồn tại.', 'error'); return; }
    var pending = !item || item.status === 'awaiting_result' || item.status === 'awaiting_delivery';
    var st = { kind: item ? item.kind : (opts.kind || 'lottery'), sourceId: item ? item.sourceId : null, received: false,
      rakuten: item ? !!item.rakutenMarket : false, payer: item ? item.payer : null, payerPicked: !!item };
    var m, fields = {};
    var err = h('div', { class: 'error-text form-error', role: 'alert', testid: 'pk-error' });

    var name = h('input', { id: 'pk-name', class: 'input', type: 'text', maxlength: 80, value: item ? item.name : '', testid: 'pk-name', 'data-autofocus': 'true' });
    fields.name = C.field('Tên món', name);
    var amount = C.moneyInput({ id: 'pk-amount', value: item ? item.amount : '', testid: 'pk-amount', onError: function (x) { fields.amount.setError(x); } });
    fields.amount = C.field('Số tiền (giá mua)', amount);
    var resultDate = h('input', { id: 'pk-result-date', class: 'input', type: 'date', min: dates.MIN_DATE, max: dates.MAX_PLAN_DATE, value: item && item.resultDate ? item.resultDate : '', testid: 'pk-result-date' });
    fields.resultDate = C.field('Ngày công bố kết quả', resultDate);
    var arrival = h('input', { id: 'pk-arrival-date', class: 'input', type: 'date', max: dates.MAX_PLAN_DATE, value: item && item.expectedArrivalDate ? item.expectedArrivalDate : '', testid: 'pk-arrival-date' });
    fields.expectedArrivalDate = C.field('Ngày dự kiến hàng về', arrival);
    var recvDate = h('input', { id: 'pk-received-date', class: 'input', type: 'date', max: repo.today(), value: repo.today(), testid: 'pk-received-date' });
    fields.receivedDate = C.field('Ngày nhận / ngày thẻ ghi nhận', recvDate);
    var recv = h('input', { type: 'checkbox', id: 'pk-received', testid: 'pk-received', onchange: function (e) { st.received = e.target.checked; render(); } });
    var note = h('textarea', { id: 'pk-note', class: 'input', rows: 2, testid: 'pk-note' }); note.value = item ? item.note : '';
    fields.note = C.field('Ghi chú', note, { optional: true });
    var rk = h('input', { type: 'checkbox', id: 'pk-rakuten', testid: 'pk-rakuten', onchange: function (e) { st.rakuten = e.target.checked; updateDue(); } });
    var payerSlot = h('div');
    function renderPayer() {
      if (!st.payer) st.payer = defaultPayer(app, st.sourceId);
      var g = C.chipGroup('Người chi', domain.PAYERS.map(function (p) { return { value: p, label: domain.PAYER_LABEL[p], testid: 'pk-payer-' + p }; }), st.payer,
        function (v) { st.payer = v; st.payerPicked = true; renderPayer(); }, 'pk-payer');
      payerSlot.replaceChildren(h('div', { class: 'field' }, [h('span', { class: 'label' }, 'Người chi'), g]));
    }
    var srcSlot = h('div'), kindSlot = h('div'), dateSlot = h('div'), dueLine = h('div', { class: 'due-line', testid: 'pk-due', 'aria-live': 'polite' });

    function renderKind() {
      if (item) { kindSlot.replaceChildren(h('p', { class: 'muted' }, 'Loại: ' + domain.PK_KIND_LABEL[item.kind] + ' · ' + domain.PK_LABEL[item.status])); return; }
      kindSlot.replaceChildren(h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Loại món', testid: 'pk-kind' }, [['lottery', '① 抽選'], ['purchase', '② Mua hàng']].map(function (p) {
        var on = st.kind === p[0];
        return h('button', { type: 'button', role: 'radio', class: 'seg-btn' + (on ? ' active' : ''), 'aria-checked': on ? 'true' : 'false', testid: 'pk-kind-' + p[0],
          onclick: function () { st.kind = p[0]; if (st.kind === 'lottery') { st.received = false; recv.checked = false; } render(); } }, p[1]);
      })));
    }
    function renderSources() {
      var list = domain.sortByOrder(repo.getData().sources).filter(function (s) {
        return (!s.isHidden || s.id === st.sourceId) && (st.kind === 'purchase' || s.kind === 'card');
      });
      if (st.sourceId && !list.some(function (s) { return s.id === st.sourceId; })) st.sourceId = null;
      var g = C.chipGroup(st.kind === 'lottery' ? 'Thẻ' : 'Thẻ hoặc nguồn tiền', list.map(function (s) { return { value: s.id, label: s.name, testid: 'pk-src-' + s.id }; }), st.sourceId,
        function (v) {
          st.sourceId = v; if (!st.payerPicked) { st.payer = defaultPayer(app, v); renderPayer(); }
          renderSources(); var b = srcSlot.querySelector('[data-value="' + CSS.escape(v) + '"]'); if (b) b.focus(); }, 'pk-source');
      g.id = 'pk-source';
      var e = h('div', { class: 'error-text', testid: 'error-pk-source', 'aria-live': 'polite' });
      fields.sourceId = { setError: function (x) { e.textContent = x || ''; }, control: g };
      var held = st.sourceId && ix.sources[st.sourceId] && ix.sources[st.sourceId].kind === 'card' && !st.received;
      var showRk = canRakuten(app, st.sourceId);
      if (!showRk) { st.rakuten = false; rk.checked = false; } else rk.checked = st.rakuten;      // BR-14
      srcSlot.replaceChildren(h('div', { class: 'field' }, [h('span', { class: 'label' }, st.kind === 'lottery' ? 'Thẻ' : 'Thẻ hoặc nguồn tiền'), g, e,
        held ? h('div', { class: 'hint' }, 'Món này giữ hạn mức của thẻ cho tới khi hàng về hoặc trượt.') : null,
        showRk ? h('label', { class: 'check', for: 'pk-rakuten' }, [rk, h('span', null, ['Mua trên ', h('span', { lang: 'ja' }, '楽天市場/楽天ペイ/楽天トラベル')])]) : null]));
      updateDue();
    }
    function updateDue() { dueLine.textContent = st.received ? dueHint(app, st.sourceId, recvDate.value, st.rakuten) : ''; }
    recvDate.addEventListener('change', updateDue);
    function renderDates() {
      var nodes = [];
      if (st.kind === 'lottery' && (!item || item.status === 'awaiting_result')) nodes.push(fields.resultDate.root);
      if (st.kind === 'purchase' && !item) nodes.push(h('label', { class: 'check', for: 'pk-received' }, [recv, 'Đã nhận hàng ngay']));
      if (st.received) nodes.push(fields.receivedDate.root, dueLine);
      else if ((st.kind === 'purchase' && !item) || (item && item.status === 'awaiting_delivery')) nodes.push(fields.expectedArrivalDate.root);
      dateSlot.replaceChildren.apply(dateSlot, nodes);
    }
    function render() { renderKind(); renderSources(); renderDates(); renderPayer(); }

    function read() {
      return { name: name.value, kind: st.kind, amount: amount.value, sourceId: st.sourceId, rakutenMarket: st.rakuten, payer: st.payer, resultDate: resultDate.value, expectedArrivalDate: st.received ? '' : arrival.value,
        note: note.value, receivedNow: st.received, receivedDate: recvDate.value };
    }
    var saving = false;
    function save() {
      if (saving) return;
      var input = read();
      function go() {
        saving = true;
        var r = item ? repo.updatePokemonItem(item.id, input) : repo.addPokemonItem(input);
        saving = false;
        if (!r.ok) { showErrors(fields, r.errors, err); return; }
        m.close();
        dom.toast(item ? 'Đã cập nhật món' : (r.value.status === 'in_stock' ? 'Đã thêm "' + r.value.name + '" vào Tồn kho' : 'Đã thêm món "' + r.value.name + '"'));
        app.state.businessTab = 'pokemon'; app.state.pokemonTab = r.value.status;
        if (opts.onSaved) opts.onSaved(r.value); else app.render();
      }
      var a = money.parseAmount(input.amount);
      var over = a.ok && pending && input.sourceId ? ledger.heldOverBy(repo.getData(), input.sourceId, a.value, item && item.id) : 0;
      if (over > 0) {
        var g = domain.groupOfSource(domain.index(repo.getData()), input.sourceId);
        dom.confirmDialog({ title: 'Vượt hạn mức', message: 'Món này làm thẻ ' + g.name + ' vượt hạn mức ' + money.formatYen(over) + '. Vẫn lưu?', okLabel: 'Vẫn lưu', testid: 'confirm-pk-over' })
          .then(function (ok) { if (ok) go(); });
      } else go();
    }
    var form = h('form', { class: 'stack-sm', novalidate: true, testid: 'pk-form', onsubmit: function (e) { e.preventDefault(); save(); } }, [
      kindSlot, fields.name.root, pending ? fields.amount.root : h('p', { class: 'muted num' }, 'Giá mua: ' + money.formatYen(Pk.purchasePrice(data, item)) + ' · ' + srcName(ix, item.sourceId) + ' — số tiền/ngày/nguồn sửa ở giao dịch liên kết (Lịch sử)'),
      pending ? srcSlot : null, dateSlot, pending ? payerSlot : null, fields.note.root, err,
      h('div', { class: 'form-footer' }, h('div', { class: 'form-actions' }, [cancelBtn(function () { return m; }),
        h('button', { type: 'submit', class: 'btn btn-primary btn-save', testid: 'pk-save' }, item ? 'Lưu' : 'Thêm món')]))
    ]);
    render();
    m = dom.openModal({ title: item ? 'Sửa món Pokemon' : 'Thêm món Pokemon', content: form, testid: 'pk-modal', className: 'modal-sheet' });
  }

  // ---------- Kết quả 抽選 (AC-31.2/31.3) ----------
  function openWon(app, item) {
    var repo = app.repo, m;
    var d = h('input', { id: 'pk-won-date', class: 'input', type: 'date', min: repo.today(), max: dates.MAX_PLAN_DATE, testid: 'pk-won-date', 'data-autofocus': 'true' });
    var f = C.field('Ngày dự kiến hàng về', d);
    var arr = arrivalFields(app, item, 'pk-won-received'), recv = false, slot = h('div', { class: 'stack-sm' });
    var cb = h('input', { type: 'checkbox', id: 'pk-won-received', testid: 'pk-won-received', onchange: function (e) { recv = e.target.checked; draw(); } });
    function draw() { slot.replaceChildren.apply(slot, recv ? arr.nodes : [f.root]); }
    var form = h('form', { class: 'stack-sm', novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      var r = repo.setLotteryResult(item.id, true, d.value, recv ? { receivedNow: true, receivedDate: arr.date.value, actualAmount: arr.amount.value } : null);
      if (!r.ok) {
        if (recv) { arr.fields.amount.setError(r.errors.amount); arr.fields.date.setError(r.errors.date || r.errors._); }
        else { f.setError(r.errors.expectedArrivalDate || r.errors._); d.focus(); }
        return;
      }
      m.close(); dom.toast(recv ? 'Trúng 抽選: "' + item.name + '" → Tồn kho' : 'Trúng 抽選: "' + item.name + '" → Chờ giao');
    } }, [h('p', null, 'Trúng: "' + item.name + '". Món chuyển sang Chờ giao và vẫn giữ hạn mức.'),
      h('label', { class: 'check', for: 'pk-won-received' }, [cb, 'Đã nhận hàng luôn']), slot,
      actions([cancelBtn(function () { return m; }), h('button', { type: 'submit', class: 'btn btn-primary', testid: 'pk-won-ok' }, 'Lưu')])]);
    draw();
    m = dom.openModal({ title: 'Kết quả 抽選: Trúng', content: form, testid: 'pk-won-modal' });
  }
  function confirmLost(app, item) {
    dom.confirmDialog({ title: 'Kết quả 抽選: Trượt', message: '"' + item.name + '" trượt? Món chuyển vào Trượt và trả lại hạn mức ' + money.formatYen(item.amount) + '.', okLabel: 'Trượt', testid: 'confirm-pk-lost' })
      .then(function (ok) { if (!ok) return; var r = app.repo.setLotteryResult(item.id, false); if (!r.ok) dom.toast(r.errors._, 'error'); else dom.toast('Đã ghi Trượt: "' + item.name + '"'); });
  }

  // ---------- Hàng về (AC-32.2/32.3) ----------
  function openArrived(app, item) {
    var repo = app.repo, m;
    var arr = arrivalFields(app, item, 'pk-arrived');
    var ix = domain.index(repo.getData());
    var form = h('form', { class: 'stack-sm', novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      var r = repo.markArrived(item.id, arr.date.value, arr.amount.value);
      if (!r.ok) { arr.fields.amount.setError(r.errors.amount); arr.fields.date.setError(r.errors.date || r.errors._ || (r.errors.amount ? '' : r.errors[Object.keys(r.errors)[0]])); return; }
      var t = repo.getTransaction(r.value.purchaseTransactionId);
      m.close(); dom.toast('"' + item.name + '" đã về → Tồn kho, ghi chi ' + money.formatYen(t ? t.amount : item.amount));
    } }, [h('p', null, ['App sẽ ghi khoản chi (Kinh doanh – Pokemon, "Mua") từ ', srcName(ix, item.sourceId), '.']),
    ].concat(arr.nodes, [actions([cancelBtn(function () { return m; }), h('button', { type: 'submit', class: 'btn btn-primary', testid: 'pk-arrived-ok' }, 'Đã về')])]));
    m = dom.openModal({ title: 'Đã về: ' + item.name, content: form, testid: 'pk-arrived-modal' });
  }
  function openPostpone(app, item) {
    var repo = app.repo, m;
    var d = h('input', { id: 'pk-postpone-date', class: 'input', type: 'date', min: dates.addDays(repo.today(), 1), max: dates.MAX_PLAN_DATE, testid: 'pk-postpone-date', 'data-autofocus': 'true' });
    var f = C.field('Ngày dự kiến mới', d);
    var form = h('form', { class: 'stack-sm', novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      var r = repo.postponeArrival(item.id, d.value);
      if (!r.ok) { f.setError(r.errors.date || r.errors._); d.focus(); return; }
      m.close(); dom.toast('Đã dời ngày dự kiến về: ' + dates.formatDate(d.value));
    } }, [f.root, actions([cancelBtn(function () { return m; }), h('button', { type: 'submit', class: 'btn btn-primary', testid: 'pk-postpone-ok' }, 'Lưu')])]);
    m = dom.openModal({ title: 'Chưa về: ' + item.name, content: form, testid: 'pk-postpone-modal' });
  }

  // ---------- Đã bán (AC-33.1…33.3) ----------
  function openSell(app, item) {
    var repo = app.repo, m, fields = {}, feeTouched = false;
    var rate = repo.settings().defaultMarketplaceFeeRate;
    var accts = domain.sortByOrder(repo.getData().sources).filter(function (s) { return s.kind !== 'card' && !s.isHidden; });
    var last = repo.settings().lastSaleSourceId, cost = Pk.purchasePrice(repo.getData(), item);
    function has(id) { return accts.some(function (s) { return s.id === id; }); }
    var st = { sourceId: has(last) ? last : has('src-yucho-h') ? 'src-yucho-h' : (accts[0] || {}).id };   // AC-33.1: nguồn nhận lần trước
    var price = C.moneyInput({ id: 'pk-sell-price', testid: 'pk-sell-price', autofocus: true, onInput: function () { autoFee(); preview(); }, onError: function (x) { fields.price.setError(x); } });
    var fee = C.moneyInput({ id: 'pk-sell-fee', testid: 'pk-sell-fee', placeholder: '0', onInput: function () { feeTouched = true; preview(); }, onError: function (x) { fields.fee.setError(x); } });
    var ship = C.moneyInput({ id: 'pk-sell-ship', testid: 'pk-sell-ship', placeholder: '0', onInput: preview, onError: function (x) { fields.shipping.setError(x); } });
    var day = h('input', { id: 'pk-sell-date', class: 'input', type: 'date', max: repo.today(), min: item.arrivedDate || dates.MIN_DATE, value: repo.today(), testid: 'pk-sell-date' });
    fields.price = C.field('Giá bán', price);
    fields.fee = C.field('Phí sàn', fee, { hint: 'Mặc định ' + money.formatPermille(Math.round((rate == null ? 0.1 : rate) * 1000)) + ' giá bán, làm tròn xuống — sửa được' });
    fields.shipping = C.field('Phí ship', ship, { optional: true });
    fields.date = C.field('Ngày bán', day);
    var srcSlot = h('div');
    function renderSrc() {
      var g = C.chipGroup('Nguồn nhận tiền', accts.map(function (s) { return { value: s.id, label: s.name, testid: 'pk-sell-src-' + s.id }; }), st.sourceId,
        function (v) { st.sourceId = v; renderSrc(); }, 'pk-sell-source');
      var e = h('div', { class: 'error-text' });
      fields.sourceId = { setError: function (x) { e.textContent = x || ''; } };
      srcSlot.replaceChildren(h('div', { class: 'field' }, [h('span', { class: 'label' }, 'Nguồn nhận tiền'), g, e]));
    }
    function autoFee() {
      if (feeTouched) return;
      var p = money.parseAmount(price.value);
      fee.value = p.ok ? money.groupDigits(String(Pk.defaultFee(p.value, rate))) : '';
    }
    var out = h('div', { class: 'card preview', testid: 'pk-sell-preview', 'aria-live': 'polite' });
    function preview() {
      var p = money.parseAmount(price.value), f = money.parseOptionalAmount(fee.value), s = money.parseOptionalAmount(ship.value);
      if (!p.ok || !f.ok || !s.ok) { out.replaceChildren(h('p', { class: 'muted' }, 'Nhập giá bán để xem lãi.')); return; }
      var profit = p.value - f.value - s.value - cost;
      out.replaceChildren(h('dl', { class: 'kv' }, [
        h('dt', null, 'Giá bán'), h('dd', { class: 'num' }, money.formatYen(p.value)),
        h('dt', null, 'Phí sàn + ship'), h('dd', { class: 'num' }, money.formatYen(f.value + s.value)),
        h('dt', null, 'Giá mua'), h('dd', { class: 'num' }, money.formatYen(cost)),
        h('dt', null, h('strong', null, 'Lãi của món')), h('dd', null, C.yenEl(profit, 'strong', 'pk-sell-profit', true))]));
    }
    var err = h('div', { class: 'error-text form-error', role: 'alert' });
    var form = h('form', { class: 'stack-sm', novalidate: true, testid: 'pk-sell-form', onsubmit: function (e) {
      e.preventDefault();
      var r = repo.sellPokemonItem(item.id, { price: price.value, fee: fee.value, shipping: ship.value, date: day.value, sourceId: st.sourceId });
      if (!r.ok) { showErrors(fields, r.errors, err); return; }
      m.close(); dom.toast('Đã bán "' + item.name + '" · lãi ' + money.formatYen(Pk.itemProfit(repo.getData(), r.value), { sign: 'signed' }));
      app.state.pokemonTab = 'sold'; app.render();
    } }, [fields.price.root, fields.fee.root, fields.shipping.root, fields.date.root, srcSlot, out, err,
      h('div', { class: 'form-footer' }, h('div', { class: 'form-actions' }, [cancelBtn(function () { return m; }),
        h('button', { type: 'submit', class: 'btn btn-primary btn-save', testid: 'pk-sell-ok' }, 'Đã bán')]))]);
    renderSrc(); preview();
    m = dom.openModal({ title: 'Đã bán: ' + item.name, content: form, testid: 'pk-sell-modal', className: 'modal-sheet' });
  }

  function undo(app, item, kind) {
    var msg = { arrival: ['Huỷ "Đã về"?', 'Xoá giao dịch mua ' + money.formatYen(Pk.purchasePrice(app.repo.getData(), item)) + ', món về Chờ giao (giữ hạn mức lại).', 'undoArrival'],
      sale: ['Huỷ bán?', 'Xoá các giao dịch bán (thu, phí sàn, ship), món về Tồn kho.', 'undoSale'],
      lost: ['Mở lại món?', 'Món về Chờ kết quả và giữ hạn mức lại.', 'undoLost'] }[kind];
    dom.confirmDialog({ title: msg[0], message: msg[1], okLabel: 'Hoàn tác', testid: 'confirm-pk-undo' })
      .then(function (ok) { if (!ok) return; var r = app.repo[msg[2]](item.id); if (!r.ok) dom.toast(r.errors._, 'error'); else dom.toast('Đã hoàn tác'); });
  }
  function confirmDelete(app, item) {
    var data = app.repo.getData(), l = Pk.linked(data, item), msg = 'Xoá "' + item.name + '"? Thao tác không thể hoàn tác.';
    if (l.txs.length) {                                            // AC-30.8: xoá cả giao dịch liên kết
      var parts = l.txs.map(function (t) { return (t.categoryId === 'cat-pk-buy' ? 'mua ' : t.categoryId === 'cat-pk-sale' ? 'bán ' : t.categoryId === 'cat-pk-fee' ? 'phí sàn ' : 'ship ') + money.formatYen(t.amount); });
      msg = 'Xoá "' + item.name + '" sẽ xoá cả ' + l.txs.length + ' giao dịch liên kết (' + parts.join(', ') + '). Thao tác không thể hoàn tác.';
      var pay = l.buy ? ledger.paymentForTx(data, l.buy) : null;
      if (pay) msg += ' Giao dịch mua thuộc hoá đơn đã trả ngày ' + dates.formatShort(pay.date) + ' — xoá sẽ làm hoá đơn lệch với số đã trả.';
    }
    dom.confirmDialog({ title: 'Xoá món', message: msg, okLabel: 'Xoá', danger: true, testid: 'confirm-pk-delete' })
      .then(function (ok) { if (!ok) return; var r = app.repo.deletePokemonItem(item.id); if (!r.ok) dom.toast(r.errors._, 'error'); else dom.toast('Đã xoá món'); });
  }

  // ---------- Danh sách ----------
  function itemCard(app, p, ix, today, data) {
    var lines = [], acts = [], card = ix.sources[p.sourceId] && ix.sources[p.sourceId].kind === 'card';
    var src = srcName(ix, p.sourceId);
    if (p.status === 'awaiting_result') {
      lines.push(domain.PK_KIND_LABEL[p.kind] + ' · ' + src + ' · công bố ' + dates.formatDateWd(p.resultDate));
      acts.push(btn('Trúng', 'pk-won', function () { openWon(app, p); }, 'btn-primary'), btn('Trượt', 'pk-lost', function () { confirmLost(app, p); }));
    } else if (p.status === 'awaiting_delivery') {
      lines.push(domain.PK_KIND_LABEL[p.kind] + ' · ' + src + ' · dự kiến về ' + dates.formatDateWd(p.expectedArrivalDate));
      acts.push(btn('Đã về', 'pk-arrived', function () { openArrived(app, p); }, 'btn-primary'), btn('Chưa về', 'pk-postpone', function () { openPostpone(app, p); }));
    } else if (p.status === 'in_stock') {
      lines.push(src + ' · về ' + dates.formatDate(p.arrivedDate) + ' · tồn ' + Math.max(0, dates.diffDays(p.arrivedDate, today)) + ' ngày');
      acts.push(btn('Đã bán', 'pk-sell', function () { openSell(app, p); }, 'btn-primary'), btn('Huỷ đã về', 'pk-undo-arrival', function () { undo(app, p, 'arrival'); }));
    } else if (p.status === 'sold') {
      var sb = Pk.saleBreakdown(data, p), pr = sb.profit;
      lines.push('Bán ' + dates.formatDate(p.sale.date) + ' · ' + money.formatYen(sb.price) + ' − phí ' + money.formatYen(sb.fee) + ' − ship ' + money.formatYen(sb.shipping));
      acts.push(btn('Huỷ bán', 'pk-undo-sale', function () { undo(app, p, 'sale'); }));
      var profitEl = h('div', { class: 'num ' + (pr < 0 ? 'is-expense' : 'is-income'), testid: 'pk-profit' }, 'Lãi ' + money.formatYen(pr, { sign: 'signed' }));
    } else if (p.status === 'lost') {
      lines.push(domain.PK_KIND_LABEL[p.kind] + ' · ' + src + ' · công bố ' + dates.formatDate(p.resultDate));
      acts.push(btn('Mở lại', 'pk-undo-lost', function () { undo(app, p, 'lost'); }));
    }
    acts.push(btn('Sửa', 'pk-edit', function () { openItemForm(app, p.id); }));
    acts.push(btn('Xoá', 'pk-delete', function () { confirmDelete(app, p); }, 'btn-danger'));
    var holding = Pk.isHolding(p) && card;
    return h('li', { class: 'card batch', testid: 'pk-item', dataset: { id: p.id, status: p.status } }, [
      h('div', { class: 'bill-head' }, [
        h('span', { class: 'grow' }, [h('strong', null, p.name), holding ? h('span', { class: 'badge badge-warn' }, 'Giữ hạn mức') : null, h('br'),
          h('span', { class: 'muted small' }, lines.join(' · ')), p.note ? h('div', { class: 'muted small' }, p.note) : null]),
        h('span', { class: 'right' }, [h('span', { class: 'num strong', testid: 'pk-amount-text' }, money.formatYen(Pk.purchasePrice(data, p))), profitEl || null])
      ]),
      h('div', { class: 'btn-row btn-row-start' }, acts)
    ]);
  }

  function view(app, tabs) {
    var repo = app.repo, data = repo.getData(), ix = domain.index(data), today = repo.today();
    var cnt = Pk.counts(data);
    var tab = app.state.pokemonTab || 'awaiting_result';
    var statusTabs = C.chipGroup('Trạng thái', TABS.map(function (t) { return { value: t[0], label: t[1] + ' (' + cnt[t[0]] + ')', testid: 'pk-tab-' + t[0] }; }), tab,
      function (v) { app.state.pokemonTab = v; app.render({ keepFocus: 'pk-tab-' + v }); }, 'pk-tabs');
    var items = Pk.byStatus(data, tab);
    var nodes = [tabs, h('div', { class: 'btn-row btn-row-start' }, h('button', { type: 'button', class: 'btn btn-primary', testid: 'pk-add', onclick: function () { openItemForm(app, null); } }, '+ Thêm món')), statusTabs];
    var inv = Pk.inventory(data, today);
    var heldTotal = ledger.allUsage(data).reduce(function (a, u) { return a + u.held; }, 0);
    nodes.splice(1, 0, h('div', { class: 'notice' }, [
      h('div', { testid: 'pk-held-total' }, ['Đang giữ hạn mức: ', h('strong', { class: 'num' }, money.formatYen(heldTotal))]),
      h('div', { testid: 'pk-inventory-total' }, ['Giá trị tồn kho: ', h('strong', { class: 'num' }, money.formatYen(inv.total)), ' (' + inv.items.length + ' món)'])]));
    nodes.push(items.length ? h('ul', { class: 'bill-list', testid: 'pk-list' }, items.map(function (p) { return itemCard(app, p, ix, today, data); }))
      : C.emptyState('🎴', 'Không có món nào ở trạng thái "' + domain.PK_LABEL[tab] + '".', tab === 'awaiting_result' || tab === 'awaiting_delivery'
        ? [h('button', { type: 'button', class: 'btn btn-primary', onclick: function () { openItemForm(app, null, { kind: tab === 'awaiting_result' ? 'lottery' : 'purchase' }); } }, '+ Thêm món')] : null, 'pk-empty'));
    return h('div', { class: 'stack' }, nodes);
  }

  ET.pokemonUI = { view: view, openItemForm: openItemForm, openWon: openWon, confirmLost: confirmLost, openArrived: openArrived, openPostpone: openPostpone, openSell: openSell };
})(window.ET = window.ET || {});
