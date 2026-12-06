/* ui/setup.js — Trình hướng dẫn cài đặt ban đầu (US-01, UI-07): Số dư → Thẻ credit → Khoản cố định → Hoàn tất.
 * Mỗi bước bấm "Tiếp" thì kiểm tra và lưu ngay (nguyên tử); "Bỏ qua, nhập sau" đóng hướng dẫn, nhắc ở Trang chủ. */
(function (ET) {
  'use strict';
  var h = ET.dom.h, dom = ET.dom, money = ET.money, dates = ET.dates, domain = ET.domain, C = ET.components, billing = ET.billing;

  var STEPS = ['Số dư tài khoản', 'Thẻ credit', 'Khoản cố định', 'Hoàn tất'];

  function open(app) {
    if (dom.hasOpenModal()) return;
    var repo = app.repo, step = 0, m;
    var body = h('div', { class: 'wizard', testid: 'setup-wizard' });
    var inputs = {};

    function progress() {
      return h('ol', { class: 'wiz-steps', 'aria-label': 'Tiến độ cài đặt' }, STEPS.map(function (s, i) {
        return h('li', { class: i === step ? 'active' : i < step ? 'done' : '', 'aria-current': i === step ? 'step' : null }, [h('span', { class: 'wiz-num' }, String(i + 1)), h('span', { class: 'wiz-label' }, s)]);
      }));
    }

    function step1() {
      var data = repo.getData();
      var accts = domain.sortByOrder(data.sources).filter(function (s) { return s.kind !== 'card' && !s.isHidden; });
      var asOfVal = (accts[0] && accts[0].openingAsOf) || repo.today();
      var asOf = h('input', { id: 'setup-asof', class: 'input', type: 'date', value: asOfVal, max: repo.today(), testid: 'setup-asof' });
      var fAsOf = C.field('Ngày tính số dư', asOf, { hint: 'Giao dịch trước ngày này không tính vào số dư (đã nằm trong số dư bạn nhập).' });
      inputs = { asOf: asOf, fields: { asOf: fAsOf }, bal: {} };
      var rows = accts.map(function (s) {
        var inp = C.moneyInput({ id: 'setup-bal-' + s.id, value: s.openingBalance || '', max: money.MAX_OPENING, placeholder: '0', testid: 'setup-bal-' + s.id });
        var f = C.field(s.name + (s.isSavings ? ' (tiết kiệm)' : ''), inp);
        inputs.bal[s.id] = inp; inputs.fields['bal:' + s.id] = f;
        return f.root;
      });
      return [h('p', { class: 'muted' }, 'Nhập số dư hiện tại của từng tài khoản/ví (để trống = 0).')].concat(rows, [fAsOf.root]);
    }

    function step2() {
      var data = repo.getData();
      inputs = { fields: {}, groups: {} };
      var pkLink = pokemonLink();
      return [h('p', { class: 'muted' }, 'Xem trên web/app của từng thẻ (楽天e-NAVI…). Đã dùng + Còn lại phải bằng Hạn mức.'), pkLink].concat(data.cardGroups.map(function (g) {
        var o = g.opening, gi = {};
        var cards = data.sources.filter(function (s) { return s.cardGroupId === g.id; }).map(function (s) { return s.name; }).join(', ');
        function mi(key, label, val, hint) {
          var el = C.moneyInput({ id: 'setup-' + g.id + '-' + key, value: val, max: money.MAX_OPENING, placeholder: '0', testid: 'setup-' + g.id + '-' + key });
          var f = C.field(label, el, { hint: hint }); gi[key] = el; inputs.fields[g.id + ':' + key] = f; return f.root;
        }
        var nd = h('input', { id: 'setup-' + g.id + '-nextDueDate', class: 'input', type: 'date', max: dates.MAX_PLAN_DATE, testid: 'setup-' + g.id + '-nextDueDate',
          value: o.nextDueDate || billing.suggestNextDueDate(g, repo.today()) });
        gi.nextDueDate = nd;
        var fnd = C.field('Ngày trả kỳ tới', nd, { hint: 'App gợi ý theo chu kỳ, sửa được' }); inputs.fields[g.id + ':nextDueDate'] = fnd;
        var alloc = h('div', { class: 'hint', testid: 'setup-alloc-' + g.id, 'aria-live': 'polite' });
        function showAlloc() {
          var used = money.parseOptionalAmount(gi.used.value), nxt = money.parseOptionalAmount(gi.nextDueAmount.value);
          if (!used.ok || !nxt.ok || !dates.isValidISODate(nd.value) || used.value - nxt.value <= 0) { alloc.textContent = ''; return; }
          var due = billing.followingDueDate(g, nd.value);
          alloc.textContent = money.formatYen(used.value - nxt.value) + ' đã quẹt chưa có hoá đơn → kỳ trả ' + dates.formatDate(due);   // AC-01.6
        }
        var block = h('fieldset', { class: 'card setup-group', testid: 'setup-group-' + g.id }, [
          h('legend', null, g.name), h('p', { class: 'muted small' }, cards),
          mi('limit', 'Hạn mức', g.limit), mi('nextDueAmount', 'Phải trả kỳ tới', o.nextDueAmount || ''), fnd.root,
          mi('used', 'Đã dùng', o.used || ''), mi('available', 'Còn lại (利用可能額)', o.used || o.available !== g.limit ? o.available : g.limit), alloc
        ]);
        block.addEventListener('input', showAlloc); block.addEventListener('change', showAlloc);
        inputs.groups[g.id] = gi;
        setTimeout(showAlloc, 0);
        return block;
      }));
    }

    function step3() {
      return [h('p', { class: 'muted' }, 'Xem lại các khoản cố định. Bấm để sửa, tắt mẫu không dùng. Có thể bỏ qua và sửa sau trong Cài đặt.'), ET.settingsView.templatesList(app, true)];
    }

    /** AC-30.9 (BUG-106): liên kết 'Nhập đơn Pokemon đang chờ' — ở bước 4 Hoàn tất, và cả bước 2 (cạnh hạn mức thẻ). */
    function pokemonLink() {
      var pkCount = (repo.getData().pokemonItems || []).filter(function (p) { return p.status === 'awaiting_result' || p.status === 'awaiting_delivery'; }).length;
      return h('p', { class: 'hint' }, [h('button', { type: 'button', class: 'link', testid: 'setup-pokemon', onclick: function () {
        ET.pokemonUI.openItemForm(app, null, { onSaved: function () { dom.toast('Đã thêm món Pokemon đang chờ (giữ hạn mức)'); } });
      } }, 'Nhập đơn Pokemon đang chờ'), pkCount ? ' · đã có ' + pkCount + ' món' : ' (抽選/đơn chưa về đang giữ hạn mức thẻ)']);
    }

    function step4() {
      return [h('div', { class: 'empty' }, [h('div', { class: 'empty-ico', 'aria-hidden': 'true' }, '✅'), h('p', null, 'Xong! Bấm Hoàn tất để bắt đầu dùng sổ thu chi.'),
        h('p', { class: 'muted' }, 'Mọi số đầu kỳ sửa lại được trong Cài đặt → Nguồn tiền & thẻ.')]), pokemonLink()];
    }

    function render() {
      var content = [step1, step2, step3, step4][step]();
      var err = h('div', { class: 'error-text form-error', role: 'alert', testid: 'setup-error' });
      var back = step > 0 ? h('button', { type: 'button', class: 'btn', testid: 'setup-back', onclick: function () { step--; render(); } }, 'Quay lại') : null;
      var skip = step < 3 ? h('button', { type: 'button', class: 'btn btn-ghost', testid: 'setup-skip', onclick: function () { m.close(); dom.toast('Bạn có thể cài đặt sau ở Trang chủ hoặc Cài đặt'); } }, 'Bỏ qua, nhập sau') : null;
      var next = h('button', { type: 'submit', class: 'btn btn-primary', testid: step === 3 ? 'setup-finish' : 'setup-next' }, step === 3 ? 'Hoàn tất' : 'Tiếp');
      var form = h('form', { class: 'stack-sm', novalidate: true, onsubmit: function (e) {
        e.preventDefault();
        var r = { ok: true };
        if (step === 0) {
          var bal = {}; Object.keys(inputs.bal).forEach(function (k) { bal[k] = inputs.bal[k].value; });
          r = repo.applySetup({ asOf: inputs.asOf.value, balances: bal });
        } else if (step === 1) {
          var asOf = (repo.getData().sources.filter(function (s) { return s.kind !== 'card' && s.openingAsOf; })[0] || {}).openingAsOf || repo.today();
          var gs = {};
          Object.keys(inputs.groups).forEach(function (id) {
            var gi = inputs.groups[id];
            gs[id] = { limit: gi.limit.value, nextDueAmount: gi.nextDueAmount.value, nextDueDate: gi.nextDueDate.value, used: gi.used.value, available: gi.available.value };
          });
          r = repo.applySetup({ asOf: asOf, groups: gs });
        } else if (step === 3) {
          r = repo.applySetup({ complete: true });
        }
        if (!r.ok) {
          Object.keys(inputs.fields || {}).forEach(function (k) { inputs.fields[k].setError(r.errors[k]); });
          err.textContent = r.errors._ || 'Vui lòng sửa các ô báo lỗi.';
          var first = body.querySelector('[aria-invalid="true"]'); if (first) first.focus();
          return;
        }
        if (step === 3) { m.close(); dom.toast('Đã cài đặt xong'); app.go('home'); return; }
        step++; render();
      } }, content.concat([err, h('div', { class: 'form-footer' }, h('div', { class: 'form-actions' }, [skip, back, next]))]));
      body.replaceChildren(progress(), h('h3', { class: 'wiz-title', tabindex: '-1' }, 'Bước ' + (step + 1) + '/4 — ' + STEPS[step]), form);
      var t = body.querySelector('.wiz-title'); if (t && m) t.focus();
      inputs.fields = inputs.fields || {};
    }

    render();
    m = dom.openModal({ title: 'Cài đặt ban đầu', content: body, testid: 'setup-modal', className: 'modal-sheet' });
  }

  ET.setup = { open: open };
})(window.ET = window.ET || {});
