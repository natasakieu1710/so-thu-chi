/* ui/settings.js — Cài đặt (UI-06): Nguồn tiền & thẻ (US-19), Khoản cố định (US-10), Danh mục (US-18),
 * Sao lưu & khôi phục (US-20), Cài đặt ban đầu (US-01), Vùng nguy hiểm (US-21), Giới thiệu. */
(function (ET) {
  'use strict';
  var h = ET.dom.h, dom = ET.dom, money = ET.money, dates = ET.dates, domain = ET.domain, C = ET.components,
    ledger = ET.ledger, recurring = ET.recurring, billing = ET.billing, D = ET.defaults;

  function opt(v, label, cur) { return h('option', { value: String(v), selected: String(v) === String(cur) }, label); }
  function applyErrors(map, errors) { Object.keys(map).forEach(function (k) { map[k].setError(errors[k]); }); }
  function cardWarn(input, slot) {
    function chk() { slot.textContent = domain.looksLikeCardNumber(input.value) ? 'Không nên nhập số thẻ' : ''; }   // BR-61
    input.addEventListener('input', chk); chk();
  }

  // ---------- Nguồn tiền ----------
  function openSourceForm(app, id) {
    var repo = app.repo, data = repo.getData(), s = id ? domain.index(data).sources[id] : null, m;
    var isNew = !s;
    var kind = h('select', { id: 'src-kind', class: 'input', testid: 'src-kind', disabled: !isNew },
      domain.KINDS.map(function (k) { return opt(k, domain.KIND_LABEL[k], s ? s.kind : 'bank'); }));
    var name = h('input', { id: 'src-name', class: 'input', type: 'text', value: s ? s.name : '', maxlength: 60, testid: 'src-name', 'data-autofocus': 'true' });
    var warn = h('div', { class: 'hint warn-text', testid: 'src-card-warn' }); cardWarn(name, warn);
    var payer = h('select', { id: 'src-payer', class: 'input', testid: 'src-payer' }, [opt('', '— Không đặt —', s && s.defaultPayer), opt('husband', 'Chồng', s && s.defaultPayer), opt('wife', 'Vợ', s && s.defaultPayer)]);
    var bal = C.moneyInput({ id: 'src-balance', value: s && s.openingBalance != null ? s.openingBalance : '', max: money.MAX_OPENING, testid: 'src-balance' });
    var asOf = h('input', { id: 'src-asof', class: 'input', type: 'date', value: s && s.openingAsOf ? s.openingAsOf : repo.today(), max: repo.today(), testid: 'src-asof' });
    var savings = h('input', { type: 'checkbox', id: 'src-savings', checked: !!(s && s.isSavings), testid: 'src-savings' });
    var groups = data.cardGroups;
    var grp = h('select', { id: 'src-group', class: 'input', testid: 'src-group' }, groups.map(function (g) { return opt(g.id, g.name, s && s.cardGroupId); }).concat([opt('__new', '+ Nhóm thẻ mới', '')]));
    var ngName = h('input', { id: 'ng-name', class: 'input', type: 'text', testid: 'ng-name' });
    var ngLimit = C.moneyInput({ id: 'ng-limit', value: '', max: money.MAX_OPENING, testid: 'ng-limit' });
    var ngClose = h('select', { id: 'ng-closing', class: 'input', testid: 'ng-closing' }, [opt('end', 'Cuối tháng', 'end')].concat(range(1, 28).map(function (d) { return opt(d, 'Ngày ' + d, ''); })));
    var ngPay = h('select', { id: 'ng-payday', class: 'input', testid: 'ng-payday' }, range(1, 31).map(function (d) { return opt(d, 'Ngày ' + d + ' tháng sau', 27); }));
    var f = { name: C.field('Tên nguồn', name), kind: C.field('Loại', kind), defaultPayer: C.field('Người chi mặc định', payer, { optional: true }),
      openingBalance: C.field('Số dư đầu kỳ', bal), openingAsOf: C.field('Ngày tính số dư', asOf), cardGroupId: C.field('Nhóm thẻ', grp),
      'group:name': C.field('Tên nhóm mới', ngName), 'group:limit': C.field('Hạn mức', ngLimit), 'group:closingDay': C.field('締め日', ngClose), 'group:paymentDay': C.field('Ngày trừ tiền', ngPay) };
    f.name.root.appendChild(warn);
    var acctBox = h('div', { class: 'stack-sm' }, [f.openingBalance.root, f.openingAsOf.root, h('label', { class: 'check', for: 'src-savings' }, [savings, ' Tài khoản tiết kiệm'])]);
    var newGrpBox = h('div', { class: 'stack-sm sub-box' }, [f['group:name'].root, f['group:limit'].root, f['group:closingDay'].root, f['group:paymentDay'].root]);
    var cardBox = h('div', { class: 'stack-sm' }, [f.cardGroupId.root, newGrpBox]);
    function sync() {
      var k = kind.value, card = k === 'card';
      acctBox.hidden = card; cardBox.hidden = !card || !isNew; newGrpBox.hidden = grp.value !== '__new';
    }
    kind.addEventListener('change', sync); grp.addEventListener('change', sync);
    var hidden = s ? h('input', { type: 'checkbox', id: 'src-hidden', checked: s.isHidden, testid: 'src-hidden' }) : null;
    var err = h('div', { class: 'error-text form-error', role: 'alert' });
    var del = s && repo.sourceRefCount(s.id) === 0 ? h('button', { type: 'button', class: 'btn btn-danger', testid: 'src-delete', onclick: function () {
      dom.confirmDialog({ title: 'Xoá nguồn', message: 'Xoá "' + s.name + '"? Thao tác không thể hoàn tác.', okLabel: 'Xoá', danger: true, testid: 'confirm-delete-src' }).then(function (ok) {
        if (!ok) return; var r = repo.deleteSource(s.id); if (!r.ok) dom.toast(r.errors._, 'error'); else { m.close(); dom.toast('Đã xoá nguồn'); }
      });
    } }, 'Xoá') : null;
    var form = h('form', { class: 'stack-sm', novalidate: true, testid: 'src-form', onsubmit: function (e) {
      e.preventDefault();
      var r;
      if (isNew) {
        r = repo.addSource({ name: name.value, kind: kind.value, cardGroupId: grp.value, defaultPayer: payer.value, openingBalance: bal.value, openingAsOf: asOf.value,
          isSavings: savings.checked, newGroup: { name: ngName.value, limit: ngLimit.value, closingDay: ngClose.value, paymentDay: ngPay.value } });
      } else {
        var inp = { name: name.value, defaultPayer: payer.value, isHidden: hidden.checked };
        if (s.kind !== 'card') { inp.openingBalance = bal.value; inp.openingAsOf = asOf.value; inp.isSavings = savings.checked; }
        r = repo.updateSource(s.id, inp);
      }
      if (!r.ok) { applyErrors(f, r.errors); err.textContent = r.errors._ || r.errors.isHidden || ''; return; }
      m.close(); dom.toast(isNew ? 'Đã thêm nguồn "' + r.value.name + '"' : 'Đã cập nhật nguồn');
    } }, [f.kind.root, f.name.root, f.defaultPayer.root, acctBox, cardBox,
      hidden ? h('label', { class: 'check', for: 'src-hidden' }, [hidden, ' Ẩn nguồn này (không hiện trong form nhập, vẫn hiện trong lịch sử/báo cáo)']) : null,
      err, h('div', { class: 'btn-row' }, [del, h('button', { type: 'button', class: 'btn', onclick: function () { m.close(); } }, 'Huỷ'),
        h('button', { type: 'submit', class: 'btn btn-primary', testid: 'src-save' }, 'Lưu')])]);
    if (s && s.kind === 'card') { acctBox.hidden = true; cardBox.hidden = true; }
    sync();
    if (s && s.kind === 'card') acctBox.hidden = true;
    m = dom.openModal({ title: isNew ? 'Thêm nguồn tiền' : 'Sửa nguồn "' + s.name + '"', content: form, testid: 'src-modal' });
  }

  function range(a, b) { var r = []; for (var i = a; i <= b; i++) r.push(i); return r; }

  /** Sửa nhóm thẻ (AC-19.2, AC-19.5). */
  function openGroupForm(app, id) {
    var repo = app.repo, data = repo.getData(), g = domain.index(data).groups[id], m;
    var o = g.opening || {};
    var name = h('input', { id: 'grp-name', class: 'input', type: 'text', value: g.name, testid: 'grp-name' });
    var limit = C.moneyInput({ id: 'grp-limit', value: g.limit, max: money.MAX_OPENING, testid: 'grp-limit' });
    var closing = h('select', { id: 'grp-closing', class: 'input', testid: 'grp-closing' }, [opt('end', 'Cuối tháng', g.closingDay)].concat(range(1, 28).map(function (d) { return opt(d, 'Ngày ' + d, g.closingDay); })));
    var special = h('select', { id: 'grp-special', class: 'input', testid: 'grp-special' }, [opt('', 'Không có', g.specialClosingDay == null ? '' : g.specialClosingDay)]
      .concat(range(1, 28).map(function (d) { return opt(d, 'Ngày ' + d, g.specialClosingDay); })));
    var payDay = h('select', { id: 'grp-payday', class: 'input', testid: 'grp-payday' }, range(1, 31).map(function (d) { return opt(d, 'Ngày ' + d + ' tháng sau', g.paymentDay); }));
    var paySrc = h('select', { id: 'grp-paysrc', class: 'input', testid: 'grp-paysrc' }, domain.sortByOrder(data.sources).filter(function (s) { return s.kind !== 'card' && (!s.isHidden || s.id === g.paymentSourceId); })
      .map(function (s) { return opt(s.id, s.name, g.paymentSourceId); }));
    var asOf = h('input', { id: 'grp-asof', class: 'input', type: 'date', value: o.asOf || repo.today(), max: repo.today(), testid: 'grp-asof' });
    var nextAmt = C.moneyInput({ id: 'grp-next-amount', value: o.nextDueAmount || '', max: money.MAX_OPENING, testid: 'grp-next-amount', placeholder: '0' });
    var nextDate = h('input', { id: 'grp-next-date', class: 'input', type: 'date', value: o.nextDueDate || '', max: dates.MAX_PLAN_DATE, testid: 'grp-next-date' });
    var used = C.moneyInput({ id: 'grp-used', value: o.used || '', max: money.MAX_OPENING, testid: 'grp-used', placeholder: '0' });
    var avail = C.moneyInput({ id: 'grp-available', value: o.available != null ? o.available : '', max: money.MAX_OPENING, testid: 'grp-available', placeholder: '0' });
    var f = { name: C.field('Tên nhóm', name), limit: C.field('Hạn mức', limit), closingDay: C.field('締め日', closing), specialClosingDay: C.field('締め日 đặc biệt (楽天市場/ペイ/トラベル)', special),
      paymentDay: C.field('Ngày trừ tiền', payDay), paymentSourceId: C.field('Tài khoản trả', paySrc, { hint: 'Đổi tài khoản trả chỉ áp dụng cho lần "Đã trả" sau.' }),
      asOf: C.field('Ngày nhập số đầu kỳ', asOf), nextDueAmount: C.field('Phải trả kỳ tới', nextAmt), nextDueDate: C.field('Ngày trả kỳ tới', nextDate),
      used: C.field('Đã dùng', used), available: C.field('Còn lại (利用可能額)', avail) };
    var err = h('div', { class: 'error-text form-error', role: 'alert' });
    var cycleBefore = [g.closingDay, g.specialClosingDay, g.paymentDay].join('|');
    var recalcBtn = h('button', { type: 'button', class: 'btn btn-sm', testid: 'grp-recalc', onclick: function () { askRecalc(app, g.id, true); } }, 'Tính lại ngày trừ tiền (giao dịch chưa trả)');
    var form = h('form', { class: 'stack-sm', novalidate: true, testid: 'grp-form', onsubmit: function (e) {
      e.preventDefault();
      var r = repo.updateCardGroup(g.id, { name: name.value, limit: limit.value, closingDay: closing.value, specialClosingDay: g.specialClosingDay != null || special.value ? special.value : undefined,
        paymentDay: payDay.value, paymentSourceId: paySrc.value,
        opening: { asOf: asOf.value, nextDueDate: nextDate.value || null, nextDueAmount: nextAmt.value, used: used.value, available: avail.value } });
      if (!r.ok) { applyErrors(f, r.errors); err.textContent = r.errors._ || ''; var first = form.querySelector('[aria-invalid="true"]'); if (first) first.focus(); return; }
      m.close(); dom.toast('Đã cập nhật nhóm thẻ ' + r.value.name);
      if ([r.value.closingDay, r.value.specialClosingDay, r.value.paymentDay].join('|') !== cycleBefore) askRecalc(app, g.id, false);
    } }, [
      h('p', { class: 'muted' }, 'Thẻ trong nhóm: ' + data.sources.filter(function (s) { return s.cardGroupId === g.id; }).map(function (s) { return s.name; }).join(', ')),
      f.name.root, f.limit.root, f.closingDay.root, g.specialClosingDay != null || g.id === 'grp-rakuten' ? f.specialClosingDay.root : null, f.paymentDay.root, f.paymentSourceId.root,
      h('h3', { class: 'sub-title' }, 'Số đầu kỳ'),
      h('p', { class: 'hint' }, 'Đã dùng + Còn lại phải bằng Hạn mức; Phải trả kỳ tới không lớn hơn Đã dùng.'),
      f.asOf.root, f.nextDueAmount.root, f.nextDueDate.root, f.used.root, f.available.root,
      h('button', { type: 'button', class: 'btn btn-sm', testid: 'grp-suggest', onclick: function () { nextDate.value = billing.suggestNextDueDate(Object.assign({}, g, { closingDay: closing.value === 'end' ? 'end' : Number(closing.value), paymentDay: Number(payDay.value) }), asOf.value || repo.today()); } }, 'Gợi ý ngày trả kỳ tới'),
      recalcBtn, err, h('div', { class: 'btn-row' }, [h('button', { type: 'button', class: 'btn', onclick: function () { m.close(); } }, 'Huỷ'),
        h('button', { type: 'submit', class: 'btn btn-primary', testid: 'grp-save' }, 'Lưu')])
    ]);
    m = dom.openModal({ title: 'Nhóm thẻ ' + g.name, content: form, testid: 'grp-modal' });
  }

  function askRecalc(app, groupId, manual) {
    var repo = app.repo, n = repo.recalcCount(groupId);
    if (!n) { if (manual) dom.toast('Không có giao dịch chưa trả nào cần tính lại'); return; }
    dom.confirmDialog({ title: 'Tính lại ngày trừ tiền?', message: 'Tính lại ngày trừ tiền cho ' + n + ' giao dịch chưa trả theo chu kỳ mới? Hoá đơn đã trả không đổi.',
      okLabel: 'Có, tính lại', cancelLabel: 'Không', testid: 'confirm-recalc' }).then(function (ok) {
      if (!ok) return;
      var r = repo.recalcDueDates(groupId);
      if (!r.ok) dom.toast(r.errors._, 'error'); else dom.toast('Đã tính lại ' + r.value + ' giao dịch');
    });
  }

  function sourcesPage(app) {
    var repo = app.repo, data = repo.getData(), ix = domain.index(data);
    var accts = ledger.accountBalances(data, true);
    return h('div', { class: 'stack' }, [
      C.sectionCard('Tài khoản & ví', [h('ul', { class: 'set-list' }, accts.map(function (a) {
        var s = a.source;
        return h('li', null, h('button', { type: 'button', class: 'set-row', testid: 'set-src-' + s.id, onclick: function () { openSourceForm(app, s.id); } }, [
          h('span', { class: 'grow' }, [s.name, s.isSavings ? h('span', { class: 'badge badge-save' }, 'Tiết kiệm') : null, s.isHidden ? h('span', { class: 'badge' }, 'Đang ẩn') : null,
            h('br'), h('span', { class: 'muted' }, domain.KIND_LABEL[s.kind] + ' · đầu kỳ ' + money.formatYen(s.openingBalance) + ' ngày ' + dates.formatDate(s.openingAsOf))]),
          C.yenEl(a.balance)]));
      }))], { id: 'set-accts' }),
      C.sectionCard('Nhóm thẻ credit', data.cardGroups.map(function (g) {
        var cards = domain.sortByOrder(data.sources.filter(function (s) { return s.cardGroupId === g.id; }));
        return h('div', { class: 'grp-block', testid: 'set-grp-' + g.id }, [
          h('button', { type: 'button', class: 'set-row', testid: 'grp-edit-' + g.id, onclick: function () { openGroupForm(app, g.id); } }, [
            h('span', { class: 'grow' }, [h('strong', null, g.name), h('br'), h('span', { class: 'muted' },
              'Hạn mức ' + money.formatYen(g.limit) + ' · 締め日 ' + (g.closingDay === 'end' ? 'cuối tháng' : 'ngày ' + g.closingDay) +
              (g.specialClosingDay != null ? ' (đặc biệt ' + g.specialClosingDay + ')' : '') + ' · trừ ngày ' + g.paymentDay + ' tháng sau · trả từ ' + C.srcName(ix, g.paymentSourceId))]),
            h('span', { 'aria-hidden': 'true' }, '›')]),
          h('ul', { class: 'set-list set-sub' }, cards.map(function (s) {
            return h('li', null, h('button', { type: 'button', class: 'set-row', testid: 'set-src-' + s.id, onclick: function () { openSourceForm(app, s.id); } }, [
              h('span', { class: 'grow' }, [s.name, s.id === g.primaryCardId ? h('span', { class: 'badge' }, 'Đại diện') : null, s.isHidden ? h('span', { class: 'badge' }, 'Đang ẩn') : null]),
              h('span', { 'aria-hidden': 'true' }, '›')]));
          }))
        ]);
      }), { id: 'set-grps' }),
      h('button', { type: 'button', class: 'btn btn-primary', testid: 'src-add', onclick: function () { openSourceForm(app, null); } }, '+ Thêm nguồn tiền / thẻ')
    ]);
  }

  // ---------- Khoản cố định ----------
  function freqLabel(t) {
    var base = t.frequency === 'monthly' ? 'Hàng tháng' : t.frequency === 'bimonthly' ? '2 tháng một lần (từ ' + dates.formatMonth(t.startMonth, true) + ')' : 'Các tháng chẵn';
    return base + ', ngày ' + t.day + (t.shiftIfHoliday ? ', dời nếu ngày nghỉ' : '');
  }

  function openTemplateForm(app, id) {
    var repo = app.repo, data = repo.getData(), t = id ? domain.index(data).templates[id] : null, m;
    var st = t ? domain.clone(t) : { name: '', type: 'expense', book: 'family', segment: null, categoryId: null, sourceId: 'src-yucho-h', payer: 'husband', frequency: 'monthly',
      startMonth: dates.monthKey(repo.today()), day: 1, shiftIfHoliday: false, amountMode: 'fixed', amount: null, priceChange: null, note: '', isActive: true };
    var name = h('input', { id: 'tpl-name', class: 'input', type: 'text', value: st.name, maxlength: 60, testid: 'tpl-name' });
    var type = h('select', { id: 'tpl-type', class: 'input', testid: 'tpl-type' }, [opt('expense', 'Chi', st.type), opt('income', 'Thu', st.type)]);
    var cat = h('select', { id: 'tpl-cat', class: 'input', testid: 'tpl-cat' });
    function fillCats() {
      var list = domain.sortByOrder(repo.getData().categories).filter(function (c) { return c.type === type.value && c.book === 'family' && (!c.isHidden || c.id === st.categoryId); });
      cat.replaceChildren.apply(cat, [opt('', '— Chọn danh mục —', '')].concat(list.map(function (c) { return opt(c.id, c.name, st.categoryId); })));
    }
    type.addEventListener('change', function () { st.categoryId = null; fillCats(); });
    var src = h('select', { id: 'tpl-src', class: 'input', testid: 'tpl-src' }, domain.sortByOrder(data.sources).filter(function (s) { return !s.isHidden || s.id === st.sourceId; }).map(function (s) { return opt(s.id, s.name, st.sourceId); }));
    var payer = h('select', { id: 'tpl-payer', class: 'input', testid: 'tpl-payer' }, [opt('husband', 'Chồng', st.payer), opt('wife', 'Vợ', st.payer)]);
    var freq = h('select', { id: 'tpl-freq', class: 'input', testid: 'tpl-freq' }, [opt('monthly', 'Hàng tháng', st.frequency), opt('bimonthly', '2 tháng một lần', st.frequency), opt('even_months', 'Các tháng chẵn', st.frequency)]);
    var start = h('input', { id: 'tpl-start', class: 'input', type: 'month', value: st.startMonth, min: '2020-01', testid: 'tpl-start' });
    var day = h('select', { id: 'tpl-day', class: 'input', testid: 'tpl-day' }, range(1, 31).map(function (d) { return opt(d, 'Ngày ' + d, st.day); }));
    var shift = h('input', { type: 'checkbox', id: 'tpl-shift', checked: st.shiftIfHoliday, testid: 'tpl-shift' });
    var mode = h('select', { id: 'tpl-mode', class: 'input', testid: 'tpl-mode' }, [opt('fixed', 'Cố định', st.amountMode), opt('variable', 'Thay đổi', st.amountMode)]);
    var amount = C.moneyInput({ id: 'tpl-amount', value: st.amount == null ? '' : st.amount, testid: 'tpl-amount' });
    var pcDate = h('input', { id: 'tpl-pc-date', class: 'input', type: 'date', value: st.priceChange && st.priceChange.date ? st.priceChange.date : '', max: dates.MAX_PLAN_DATE, testid: 'tpl-pc-date' });
    var pcAmt = C.moneyInput({ id: 'tpl-pc-amount', value: st.priceChange && st.priceChange.newAmount != null ? st.priceChange.newAmount : '', testid: 'tpl-pc-amount' });
    var note = h('textarea', { id: 'tpl-note', class: 'input', rows: 2, testid: 'tpl-note' }); note.value = st.note || '';
    var f = { name: C.field('Tên', name), type: C.field('Loại', type), categoryId: C.field('Danh mục', cat), sourceId: C.field('Nguồn tiền', src), payer: C.field('Người chi', payer),
      frequency: C.field('Tần suất', freq), startMonth: C.field('Bắt đầu từ tháng', start), day: C.field('Ngày', day, { hint: 'Lớn hơn số ngày của tháng → ngày cuối tháng' }),
      amountMode: C.field('Kiểu số tiền', mode), amount: C.field('Số tiền', amount), priceChangeDate: C.field('Ngày đổi giá', pcDate, { optional: true }),
      priceChangeAmount: C.field('Số tiền mới', pcAmt, { optional: true }), note: C.field('Ghi chú (hiện khi nhắc)', note, { optional: true }) };
    function syncMode() { f.amount.root.querySelector('label').firstChild.textContent = mode.value === 'fixed' ? 'Số tiền' : 'Số gợi ý (tuỳ chọn)'; }
    mode.addEventListener('change', syncMode);
    var next = h('div', { class: 'hint', testid: 'tpl-next' });
    function showNext() {
      var v = domain.validateTemplate(read(), repo.getData());
      if (!v.ok) { next.textContent = ''; return; }
      var n = recurring.nextDues(Object.assign({ id: 'x' }, v.value), repo.today(), 3);
      next.textContent = '3 lần đến hạn tiếp theo: ' + n.map(function (x) { return dates.formatDate(x.dueDate) + (x.amount ? ' (' + money.formatYen(x.amount) + ')' : ''); }).join(', ');
    }
    function read() {
      return { name: name.value, type: type.value, book: 'family', segment: null, categoryId: cat.value || null, sourceId: src.value, payer: payer.value, frequency: freq.value,
        startMonth: start.value, day: Number(day.value), shiftIfHoliday: shift.checked, amountMode: mode.value, amount: amount.value,
        priceChange: pcDate.value || pcAmt.value ? { date: pcDate.value || null, newAmount: pcAmt.value, acknowledged: false } : null, note: note.value, isActive: st.isActive };
    }
    var err = h('div', { class: 'error-text form-error', role: 'alert' });
    var form = h('form', { class: 'stack-sm', novalidate: true, testid: 'tpl-form', oninput: showNext, onchange: showNext, onsubmit: function (e) {
      e.preventDefault();
      var r = repo.saveTemplate(t ? t.id : null, read());
      if (!r.ok) { applyErrors(f, r.errors); err.textContent = r.errors._ || r.errors.book || ''; return; }
      m.close(); dom.toast(t ? 'Đã cập nhật mẫu' : 'Đã thêm mẫu');
    } }, [f.name.root, f.type.root, f.categoryId.root, f.sourceId.root, f.payer.root, f.frequency.root, f.startMonth.root, f.day.root,
      h('label', { class: 'check', for: 'tpl-shift' }, [shift, ' Dời sang ngày làm việc tiếp theo nếu rơi vào ngày nghỉ']),
      f.amountMode.root, f.amount.root, h('h3', { class: 'sub-title' }, 'Đổi giá (tuỳ chọn)'), f.priceChangeDate.root, f.priceChangeAmount.root, f.note.root, next, err,
      h('div', { class: 'btn-row' }, [h('button', { type: 'button', class: 'btn', onclick: function () { m.close(); } }, 'Huỷ'), h('button', { type: 'submit', class: 'btn btn-primary', testid: 'tpl-save' }, 'Lưu')])]);
    fillCats(); syncMode(); showNext();
    m = dom.openModal({ title: t ? 'Sửa khoản cố định' : 'Thêm khoản cố định', content: form, testid: 'tpl-modal' });
  }

  function templatesList(app, compact) {
    var repo = app.repo, data = repo.getData(), ix = domain.index(data);
    var used = Object.create(null);
    data.occurrences.forEach(function (o) { used[o.templateId] = 1; });
    return h('ul', { class: 'set-list', testid: 'tpl-list' }, data.templates.map(function (t) {
      var amt = t.amountMode === 'fixed' ? money.formatYen(t.amount) : 'Thay đổi';
      if (t.priceChange && t.priceChange.newAmount) amt += ' → ' + money.formatYen(t.priceChange.newAmount) + (t.priceChange.date ? ' từ ' + dates.formatDate(t.priceChange.date) : ' (chưa có ngày)');
      var toggle = h('input', { type: 'checkbox', id: 'tpl-on-' + t.id, checked: t.isActive, testid: 'tpl-active-' + t.id, onchange: function (e) {
        var r = repo.setTemplateActive(t.id, e.target.checked); if (!r.ok) dom.toast(r.errors._, 'error');
      } });
      return h('li', { class: 'tpl-row' + (t.isActive ? '' : ' is-off'), testid: 'tpl-' + t.id }, [
        h('button', { type: 'button', class: 'set-row', testid: 'tpl-edit-' + t.id, onclick: function () { openTemplateForm(app, t.id); } }, [
          h('span', { class: 'grow' }, [h('strong', null, t.name), h('br'), h('span', { class: 'muted' }, amt + ' · ' + freqLabel(t) + ' · ' + C.srcName(ix, t.sourceId))]),
          h('span', { 'aria-hidden': 'true' }, '›')]),
        h('div', { class: 'tpl-actions' }, [h('label', { class: 'check', for: 'tpl-on-' + t.id }, [toggle, t.isActive ? ' Đang bật' : ' Đã tắt']),
          compact || used[t.id] ? null : h('button', { type: 'button', class: 'btn btn-sm btn-danger', testid: 'tpl-delete-' + t.id, onclick: function () {
            dom.confirmDialog({ title: 'Xoá mẫu', message: 'Xoá mẫu "' + t.name + '"?', okLabel: 'Xoá', danger: true, testid: 'confirm-delete-tpl' }).then(function (ok) {
              if (!ok) return; var r = repo.deleteTemplate(t.id); if (!r.ok) dom.toast(r.errors._, 'error'); else dom.toast('Đã xoá mẫu');
            });
          } }, 'Xoá')])
      ]);
    }));
  }

  function templatesPage(app) {
    return h('div', { class: 'stack' }, [C.sectionCard('Khoản cố định', [h('p', { class: 'hint' }, 'App chỉ nhắc, không tự ghi giao dịch. Mẫu đã có lần xác nhận/bỏ qua chỉ tắt được.'), templatesList(app)]),
      h('button', { type: 'button', class: 'btn btn-primary', testid: 'tpl-add', onclick: function () { openTemplateForm(app, null); } }, '+ Thêm khoản cố định')]);
  }

  // ---------- Danh mục ----------
  function openCategoryForm(app, id, preset) {
    var repo = app.repo, c = id ? domain.index(repo.getData()).categories[id] : null, m;
    var st = c ? { type: c.type, book: c.book, segment: c.segment, icon: c.icon, color: c.color } : Object.assign({ icon: D.ICON_CHOICES[0], color: D.COLOR_CHOICES[0] }, preset);
    var name = h('input', { id: 'cat-name', class: 'input', type: 'text', value: c ? c.name : '', maxlength: 60, disabled: !!(c && c.isSystem), testid: 'cat-name' });
    var iconGrid = h('div', { class: 'icon-grid', role: 'radiogroup', 'aria-label': 'Biểu tượng', testid: 'cat-icons' });
    var colorGrid = h('div', { class: 'color-grid', role: 'radiogroup', 'aria-label': 'Màu', testid: 'cat-colors' });
    function draw() {
      iconGrid.replaceChildren.apply(iconGrid, D.ICON_CHOICES.map(function (ic) {
        var on = ic === st.icon;
        return h('button', { type: 'button', role: 'radio', class: 'icon-choice' + (on ? ' selected' : ''), 'aria-checked': on ? 'true' : 'false', 'aria-label': 'Biểu tượng ' + ic, onclick: function () { st.icon = ic; draw(); } }, ic);
      }));
      colorGrid.replaceChildren.apply(colorGrid, D.COLOR_CHOICES.map(function (co) {
        var on = co === st.color;
        return h('button', { type: 'button', role: 'radio', class: 'color-choice' + (on ? ' selected' : ''), 'aria-checked': on ? 'true' : 'false', 'aria-label': 'Màu ' + co, style: { background: co }, onclick: function () { st.color = co; draw(); } });
      }));
    }
    var f = { name: C.field('Tên danh mục', name, { hint: c && c.isSystem ? 'Danh mục hệ thống không đổi tên được' : null }) };
    var err = h('div', { class: 'error-text form-error', role: 'alert' });
    var form = h('form', { class: 'stack-sm', novalidate: true, testid: 'cat-form', onsubmit: function (e) {
      e.preventDefault();
      var r = c ? repo.updateCategory(c.id, { name: name.value, icon: st.icon, color: st.color }) : repo.addCategory({ type: st.type, book: st.book, segment: st.segment, name: name.value, icon: st.icon, color: st.color });
      if (!r.ok) { f.name.setError(r.errors.name); err.textContent = r.errors._ || r.errors.icon || r.errors.color || ''; return; }
      m.close(); dom.toast(c ? 'Đã cập nhật danh mục' : 'Đã thêm danh mục');
    } }, [f.name.root, h('span', { class: 'label' }, 'Biểu tượng'), iconGrid, h('span', { class: 'label' }, 'Màu'), colorGrid, err,
      h('div', { class: 'btn-row' }, [h('button', { type: 'button', class: 'btn', onclick: function () { m.close(); } }, 'Huỷ'), h('button', { type: 'submit', class: 'btn btn-primary', testid: 'cat-save' }, 'Lưu')])]);
    draw();
    m = dom.openModal({ title: c ? 'Sửa danh mục' : 'Thêm danh mục', content: form, testid: 'cat-modal' });
  }

  function categoriesPage(app) {
    var repo = app.repo, data = repo.getData(), counts = Object.create(null);
    data.transactions.forEach(function (t) { if (t.categoryId) counts[t.categoryId] = (counts[t.categoryId] || 0) + 1; });
    var groups = [['Chi Gia đình', 'expense', 'family', null], ['Thu Gia đình', 'income', 'family', null], ['Hàng VN', 'expense', 'business', 'vn'], ['Pokemon', null, 'business', 'pokemon']];
    return h('div', { class: 'stack' }, groups.map(function (g) {
      var list = domain.sortByOrder(data.categories).filter(function (c) { return c.book === g[2] && (c.segment || null) === g[3] && (!g[1] || c.type === g[1]); });
      return C.sectionCard(g[0], [h('ul', { class: 'set-list', testid: 'cat-group-' + (g[3] || g[1]) }, list.map(function (c) {
        var inUse = repo.categoryInUse(c.id);
        return h('li', { class: 'cat-row' + (c.isHidden ? ' is-off' : ''), testid: 'cat-' + c.id }, [
          h('button', { type: 'button', class: 'set-row', onclick: function () { openCategoryForm(app, c.id); } }, [C.catIcon(c), h('span', { class: 'grow' }, [c.name, c.isSystem ? ' ★' : '',
            c.type === 'income' && c.book === 'business' ? ' (Thu)' : '', c.isHidden ? h('span', { class: 'badge' }, 'Đang ẩn') : null, h('br'), h('span', { class: 'muted' }, (counts[c.id] || 0) + ' giao dịch')])]),
          c.isSystem ? null : h('div', { class: 'tpl-actions' }, [
            h('button', { type: 'button', class: 'btn btn-sm', testid: 'cat-hide-' + c.id, onclick: function () { var r = repo.setCategoryHidden(c.id, !c.isHidden); if (!r.ok) dom.toast(r.errors._, 'error'); } }, c.isHidden ? 'Hiện' : 'Ẩn'),
            inUse ? null : h('button', { type: 'button', class: 'btn btn-sm btn-danger', testid: 'cat-delete-' + c.id, onclick: function () {
              dom.confirmDialog({ title: 'Xoá danh mục', message: 'Xoá danh mục "' + c.name + '"?', okLabel: 'Xoá', danger: true, testid: 'confirm-delete-cat' }).then(function (ok) {
                if (!ok) return; var r = repo.deleteCategory(c.id); if (!r.ok) dom.toast(r.errors._, 'error'); else dom.toast('Đã xoá danh mục');
              });
            } }, 'Xoá')])
        ]);
      })), g[1] && g[3] !== 'pokemon' ? h('button', { type: 'button', class: 'btn btn-sm', testid: 'cat-add-' + (g[3] || g[1]), onclick: function () { openCategoryForm(app, null, { type: g[1], book: g[2], segment: g[3] }); } }, '+ Thêm danh mục') : null]);
    }));
  }

  // ---------- Nhập / xoá toàn bộ ----------
  function importFile(app, file) {
    if (file.size > ET.storage.MAX_FILE_BYTES) { showImportError(['File quá lớn (tối đa 10 MB).']); return; }
    var reader = new FileReader();
    reader.onerror = function () { showImportError(['Không đọc được file.']); };
    reader.onload = function () {
      var text = String(reader.result || '').replace(/^﻿/, '');
      var r = ET.storage.parseDataset(text);
      if (!r.ok) { showImportError(r.errors); return; }
      var meta; try { meta = JSON.parse(text); } catch (e) { meta = {}; }
      var cur = app.repo.getData();
      var summary = h('div', { testid: 'import-summary' }, [
        h('p', { class: 'confirm-msg' }, ['File chứa ', h('strong', { testid: 'import-tx-count' }, String(r.data.transactions.length)), ' giao dịch, ',
          h('strong', null, String(r.data.sources.length)), ' nguồn tiền, ', h('strong', null, String(r.data.batches.length)), ' đợt hàng',
          meta.exportedAt ? ' (xuất ngày ' + dates.formatDateTime(meta.exportedAt) + ')' : '', '.']),
        r.movedBatches.length ? h('p', { class: 'confirm-msg', testid: 'import-moved' }, app.movedMessage(r.movedBatches) + '.') : null,
        h('p', { class: 'confirm-msg' }, ['Dữ liệu trên máy này (', String(cur.transactions.length), ' giao dịch) sẽ bị ', h('strong', null, 'thay thế hoàn toàn'), '.'])
      ]);
      dom.confirmDialog({ title: 'Khôi phục dữ liệu', message: summary, okLabel: 'Thay thế', danger: true, testid: 'confirm-import',
        extraButtons: [{ label: 'Xuất bản hiện tại trước', testid: 'import-export-first', onClick: function () { app.doExport(); } }] }).then(function (ok) {
        if (!ok) return;
        var res = app.repo.replaceAll(r.data);
        if (!res.ok) { dom.toast(res.errors._, 'error'); return; }
        dom.toast('Đã khôi phục ' + r.data.transactions.length + ' giao dịch');
        app.state.month = dates.currentMonth(); app.clearFilters(true); app.go('home');
      });
    };
    reader.readAsText(file, 'utf-8');
  }

  function showImportError(errors) {
    var shown = errors.slice(0, 5), m;
    var body = h('div', { testid: 'import-errors' }, [
      h('p', { class: 'confirm-msg' }, 'Không thể nhập file. Dữ liệu hiện tại không thay đổi.'),
      h('ul', { class: 'error-list' }, shown.map(function (e) { return h('li', { testid: 'import-error-item' }, e); })),
      errors.length > shown.length ? h('p', { class: 'muted small', testid: 'import-error-more' }, 'và ' + (errors.length - shown.length) + ' lỗi khác') : null,
      h('div', { class: 'modal-actions' }, h('button', { type: 'button', class: 'btn btn-primary', testid: 'import-error-close', onclick: function () { m.close(); } }, 'Đóng'))
    ]);
    m = dom.openModal({ title: 'Lỗi nhập dữ liệu', content: body, testid: 'import-error-dialog', className: 'modal-sm' });
    dom.toast('Nhập dữ liệu thất bại', 'error');
  }

  function resetAll(app) {
    dom.confirmDialog({ title: 'Xoá toàn bộ dữ liệu', danger: true, okLabel: 'Xoá toàn bộ', requireText: 'XOA', testid: 'confirm-reset',
      message: 'Mọi giao dịch, số đầu kỳ, đợt hàng và thay đổi cài đặt sẽ bị xoá vĩnh viễn. App trở về trạng thái lần đầu mở. Thao tác không thể hoàn tác.' }).then(function (ok) {
      if (!ok) return;
      var r = app.repo.resetAll();
      if (!r.ok) { dom.toast(r.errors._, 'error'); return; }
      dom.toast('Đã xoá toàn bộ dữ liệu');
      app.state.month = dates.currentMonth(); app.clearFilters(true); app.state.settingsPage = null; app.go('home');
      setTimeout(function () { ET.setup.open(app); }, 0);
    });
  }

  /** AC-33.7: Cài đặt → Kinh doanh: tỷ lệ phí sàn mặc định (chỉ áp dụng cho lần bán sau). */
  function businessCard(app) {
    var repo = app.repo, cur = Math.round((repo.settings().defaultMarketplaceFeeRate == null ? 0.1 : repo.settings().defaultMarketplaceFeeRate) * 100);
    var inp = h('input', { id: 'set-fee-rate', class: 'input', type: 'text', inputmode: 'numeric', maxlength: 2, value: String(cur), testid: 'set-fee-rate' });
    var f = C.field('Tỷ lệ phí sàn mặc định (%)', inp, { hint: 'Pokemon: phí sàn tự điền = giá bán × tỷ lệ, làm tròn xuống. 0–50%, chỉ áp dụng cho lần bán sau.' });
    var form = h('form', { class: 'stack-sm', novalidate: true, testid: 'set-business', onsubmit: function (e) {
      e.preventDefault();
      var r = repo.setMarketplaceFeeRate(inp.value);
      if (!r.ok) { f.setError(r.errors.rate || r.errors._); inp.focus(); return; }
      f.setError(''); dom.toast('Đã lưu tỷ lệ phí sàn ' + Math.round(r.value * 100) + '%');
    } }, [f.root, h('div', { class: 'btn-row btn-row-start' }, h('button', { type: 'submit', class: 'btn', testid: 'set-fee-save' }, 'Lưu tỷ lệ'))]);
    return C.sectionCard('Kinh doanh', [form], { id: 'set-business-card' });
  }
  function mainPage(app) {
    var repo = app.repo, s = repo.settings();
    var fileInput = h('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', id: 'import-file', testid: 'import-file', tabindex: '-1', 'aria-hidden': 'true',
      onchange: function (e) { var f = e.target.files[0]; e.target.value = ''; if (f) importFile(app, f); } });
    function link(page, label, sub, testid) {
      return h('li', null, h('button', { type: 'button', class: 'set-row', testid: testid, onclick: function () { app.state.settingsPage = page; app.render(); window.scrollTo(0, 0); } }, [
        h('span', { class: 'grow' }, [h('strong', null, label), h('br'), h('span', { class: 'muted' }, sub)]), h('span', { 'aria-hidden': 'true' }, '›')]));
    }
    return h('div', { class: 'stack' }, [
      C.sectionCard(null, [h('ul', { class: 'set-list' }, [
        link('sources', 'Nguồn tiền & thẻ', 'Số dư đầu kỳ, hạn mức, chu kỳ thẻ, tài khoản trả', 'set-sources'),
        link('templates', 'Khoản cố định', 'Tiền nhà, điện gas, J:COM, 児童手当…', 'set-templates'),
        link('categories', 'Danh mục', 'Thêm, sửa, ẩn danh mục', 'set-categories')
      ])]),
      businessCard(app),
      C.sectionCard('Sao lưu & khôi phục', [
        h('p', { class: 'muted', testid: 'last-export' }, s.lastExportAt ? 'Lần sao lưu gần nhất: ' + dates.formatDateTime(s.lastExportAt) : 'Chưa sao lưu lần nào.'),
        h('p', { class: 'hint' }, 'Không đồng bộ: nhập trên PC rồi sửa trên PC sẽ không về điện thoại.'),
        h('div', { class: 'btn-row btn-row-start' }, [
          h('button', { type: 'button', class: 'btn btn-primary', testid: 'export-btn', onclick: function () { app.doExport(); } }, '⬇ Xuất dữ liệu (JSON)'),
          h('button', { type: 'button', class: 'btn', testid: 'import-btn', id: 'import-btn', onclick: function () { fileInput.click(); } }, '⬆ Nhập dữ liệu (JSON)'), fileInput])
      ], { id: 'set-backup' }),
      C.sectionCard('Cài đặt ban đầu', [h('p', { class: 'muted' }, s.setupCompletedAt ? 'Đã hoàn tất ngày ' + dates.formatDateTime(s.setupCompletedAt) + '.' : 'Chưa hoàn tất.'),
        h('button', { type: 'button', class: 'btn', testid: 'setup-rerun', onclick: function () { ET.setup.open(app); } }, 'Chạy lại hướng dẫn cài đặt')], { id: 'set-setup' }),
      C.sectionCard('Vùng nguy hiểm', [h('button', { type: 'button', class: 'btn btn-danger-solid', testid: 'reset-btn', onclick: function () { resetAll(app); } }, 'Xoá toàn bộ dữ liệu')], { className: 'danger-zone', id: 'set-danger' }),
      C.sectionCard('Giới thiệu', [h('p', null, 'Sổ thu chi gia đình · phiên bản ' + ET.APP_VERSION), h('p', { class: 'muted' }, 'Dữ liệu chỉ lưu trên máy này, không đồng bộ, không gửi đi đâu.')], { id: 'set-about' })
    ]);
  }

  var PAGES = { sources: ['Nguồn tiền & thẻ', sourcesPage], templates: ['Khoản cố định', templatesPage], categories: ['Danh mục', categoriesPage] };
  function view(app) {
    var p = PAGES[app.state.settingsPage];
    if (!p) return mainPage(app);
    return h('div', { class: 'stack' }, [h('div', { class: 'report-head' }, [
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', testid: 'settings-back', onclick: function () { app.state.settingsPage = null; app.render(); } }, '‹ Cài đặt'),
      h('h2', { class: 'report-title' }, p[0])]), p[1](app)]);
  }

  ET.settingsView = { view: view, openTemplateForm: openTemplateForm, templatesList: templatesList, openGroupForm: openGroupForm };
})(window.ET = window.ET || {});
