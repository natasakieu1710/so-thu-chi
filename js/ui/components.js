/* ui/components.js — Thành phần UI dùng chung v2: số tiền 円, dòng giao dịch, bộ chọn tháng, trạng thái rỗng,
 * ô nhập tiền (BR-03), ô nhập có lỗi (AC-22.4), thanh hạn mức (BR-34). */
(function (ET) {
  'use strict';
  var h = ET.dom.h, money = ET.money, dates = ET.dates, domain = ET.domain;

  /** Số tiền có dấu theo loại (BR-05): Chi −, Thu +, Chuyển không dấu xám. */
  function txAmountEl(tx, extra) {
    var cls = tx.type === 'income' ? 'is-income' : tx.type === 'expense' ? 'is-expense' : 'is-transfer';
    var mode = tx.type === 'transfer' ? 'none' : tx.type;
    return h('span', { class: 'num amount ' + cls + (extra ? ' ' + extra : '') }, money.formatYen(tx.amount, { sign: mode }));
  }
  /** Số có thể âm (số dư, lãi, lệch). */
  function yenEl(value, extra, testid, signed) {
    var cls = value < 0 ? 'is-expense' : '';
    return h('span', { class: 'num amount ' + cls + (extra ? ' ' + extra : ''), testid: testid }, money.formatYen(value, { sign: signed ? 'signed' : 'auto' }));
  }

  function catIcon(cat, size) {
    return h('span', { class: 'cat-icon' + (size ? ' cat-icon-' + size : ''), style: { '--cat': cat.color }, 'aria-hidden': 'true' }, cat.icon);
  }
  var TRANSFER_CAT = { name: 'Chuyển', icon: '⇄', color: '#475569' };

  function srcName(ix, id) { var s = ix.sources[id]; return s ? s.name : '—'; }

  /** Tiêu đề và mô tả của một giao dịch. */
  function describe(tx, ix) {
    if (tx.type === 'transfer') {
      return { cat: TRANSFER_CAT, title: srcName(ix, tx.fromSourceId) + ' → ' + srcName(ix, tx.toSourceId),
        sub: tx.billPayment ? 'Trả hoá đơn ' + dates.formatDate(tx.billPayment.dueDate) + (tx.note ? ' · ' + tx.note : '') : tx.note };
    }
    var cat = ix.categories[tx.categoryId] || { name: '—', icon: '❔', color: '#475569' };
    var pk = tx.pokemonItemId && ix.pokemonItems ? ix.pokemonItems[tx.pokemonItemId] : null;   // BR-64: nhãn "Thuộc món Pokemon"
    var goods = tx.categoryId === domain.VN_GOODS_CATEGORY ? (tx.productName || '(Không tên)') + ' × ' + (tx.quantity || 0) : '';   // BR-65
    var bits = [goods, pk ? 'Thuộc món Pokemon: ' + pk.name : '', tx.store, pk && tx.note === pk.name ? '' : tx.note].filter(Boolean).join(' · ');
    return { cat: cat, title: cat.name, sub: (bits ? bits + ' · ' : '') + srcName(ix, tx.sourceId) };
  }

  /** AC-06.2: một dòng giao dịch (nút mở form sửa). */
  function txRow(tx, ix, onOpen, showDate) {
    var d = describe(tx, ix);
    var label = domain.TYPE_LABEL[tx.type] + ' ' + money.formatYen(tx.amount) + ', ' + d.title + (d.sub ? ', ' + d.sub : '') +
      ', ngày ' + dates.formatDate(tx.date) + '. Bấm để sửa';
    return h('li', { class: 'tx-item' },
      h('button', { type: 'button', class: 'tx', testid: 'tx-item', dataset: { id: tx.id, type: tx.type }, 'aria-label': label, onclick: function () { onOpen(tx.id); } }, [
        catIcon(d.cat),
        h('span', { class: 'tx-main' }, [
          h('span', { class: 'tx-cat', testid: 'tx-category' }, [d.title, tx.book === 'business' ? h('span', { class: 'badge badge-kd', title: 'Sổ Kinh doanh' }, 'KD') : null]),
          h('span', { class: 'tx-note', testid: 'tx-note' }, (showDate ? dates.formatDate(tx.date) + (d.sub ? ' · ' : '') : '') + (d.sub || ''))
        ]),
        h('span', { testid: 'tx-amount' }, txAmountEl(tx))
      ]));
  }

  function monthPicker(month, onChange) {
    var cur = dates.currentMonth();
    var input = h('input', { type: 'month', id: 'month-input', class: 'month-native', value: month, min: '2020-01', testid: 'month-input', 'aria-label': 'Chọn tháng',
      onchange: function (e) { if (dates.isValidMonth(e.target.value)) onChange(e.target.value); } });
    var labelBtn = h('button', { type: 'button', class: 'month-label', testid: 'month-label', 'aria-label': 'Đang xem ' + dates.formatMonth(month) + '. Bấm để chọn tháng khác',
      onclick: function () {
        if (typeof input.showPicker === 'function') { try { input.showPicker(); return; } catch (e) { /* fallthrough */ } }
        input.focus(); input.click();
      } }, dates.formatMonth(month));
    return h('div', { class: 'month-picker', testid: 'month-picker' }, [
      h('button', { type: 'button', class: 'btn-icon btn-round', 'aria-label': 'Tháng trước', testid: 'month-prev', onclick: function () { onChange(dates.addMonths(month, -1)); } }, '‹'),
      h('span', { class: 'month-label-wrap' }, [labelBtn, input]),
      h('button', { type: 'button', class: 'btn-icon btn-round', 'aria-label': 'Tháng sau', testid: 'month-next', onclick: function () { onChange(dates.addMonths(month, 1)); } }, '›'),
      month !== cur ? h('button', { type: 'button', class: 'btn btn-sm btn-ghost', testid: 'month-current', onclick: function () { onChange(cur); } }, 'Tháng này') : null
    ]);
  }

  function emptyState(icon, text, actions, testid) {
    return h('div', { class: 'empty', testid: testid || 'empty-state' }, [
      h('div', { class: 'empty-ico', 'aria-hidden': 'true' }, icon),
      h('p', null, text),
      actions && actions.length ? h('div', { class: 'empty-actions' }, actions) : null
    ]);
  }

  /**
   * Ô có nhãn + lỗi. control: phần tử nhập (đã có id). opts: {hint, testid (của lỗi), optional}
   * @returns {root, setError(msg|null), control}
   */
  function field(labelText, control, opts) {
    opts = opts || {};
    var id = control.id;
    var errId = 'err-' + id;
    var err = h('div', { class: 'error-text', id: errId, testid: opts.testid || ('error-' + id), 'aria-live': 'polite' });
    var desc = [errId];
    var hint = null;
    if (opts.hint) { hint = h('div', { class: 'hint', id: 'hint-' + id }, opts.hint); desc.push('hint-' + id); }
    if (control.setAttribute) control.setAttribute('aria-describedby', desc.concat(control.getAttribute('aria-describedby') ? [control.getAttribute('aria-describedby')] : []).join(' '));
    var root = h('div', { class: 'field' + (opts.className ? ' ' + opts.className : '') }, [
      h('label', { for: id, class: 'label' }, [labelText, opts.optional ? h('span', { class: 'muted' }, ' (tuỳ chọn)') : null]),
      control, hint, err
    ]);
    function setError(msg) {
      err.textContent = msg || '';
      if (control.classList) control.classList.toggle('invalid', !!msg);
      if (control.setAttribute) { if (msg) control.setAttribute('aria-invalid', 'true'); else control.removeAttribute('aria-invalid'); }
    }
    return { root: root, setError: setError, control: control, err: err };
  }

  /**
   * Ô nhập tiền (BR-03): chỉ nhận chữ số, tự nhóm nghìn bằng phẩy, dán theo mẫu nhóm nghìn, giới hạn giá trị sau khi chèn.
   * opts: {id, value (number|''), max, testid, placeholder, onInput(str), onError(msg), large, unit}
   */
  function moneyInput(opts) {
    var max = opts.max || money.MAX_AMOUNT;
    var el = h('input', { id: opts.id, class: 'input num' + (opts.large ? ' amount-input' : ''), type: 'text', inputmode: 'numeric', autocomplete: 'off',
      enterkeyhint: 'done', placeholder: opts.placeholder == null ? '0' : opts.placeholder, testid: opts.testid, 'data-autofocus': opts.autofocus ? 'true' : null,
      value: opts.value === '' || opts.value == null ? '' : money.groupDigits(String(opts.value)) });
    el.addEventListener('input', function () {
      var caret = el.selectionStart || 0;
      var digitsBefore = el.value.slice(0, caret).replace(/\D/g, '').replace(/^0+(?=\d)/, '').length;
      var formatted = money.groupDigits(el.value);
      el.value = formatted;
      var pos = 0, seen = 0;
      while (pos < formatted.length && seen < digitsBefore) { if (/\d/.test(formatted[pos])) seen++; pos++; }
      try { el.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
      if (opts.onInput) opts.onInput(formatted);
    });
    el.addEventListener('paste', function (e) {
      var text = (e.clipboardData || window.clipboardData).getData('text');
      if (!money.isPastableInteger(text)) { e.preventDefault(); if (opts.onError) opts.onError(money.MSG.notDigits); return; }
      var s = el.selectionStart || 0, en = el.selectionEnd || 0;
      var after = (el.value.slice(0, s) + text.trim() + el.value.slice(en)).replace(/\D/g, '');
      if (after.length > 15 || parseInt(after || '0', 10) > max) {
        e.preventDefault();
        if (opts.onError) opts.onError('Số tiền tối đa là ' + money.formatYen(max, { noSymbol: !!opts.unit }) + (opts.unit || ''));
      }
    });
    el.addEventListener('keydown', function (e) {
      if (e.key.length === 1 && !/\d/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();  // BR-03: bỏ qua im lặng
    });
    return el;
  }

  /** Thanh hạn mức (AC-09.2, AC-13.1): màu kèm chữ/% (không chỉ bằng màu). */
  function limitBar(u) {
    var pct = u.permille == null ? 0 : Math.max(0, Math.min(1000, u.permille)) / 10;
    var txt = u.level === 'over' ? 'Vượt hạn mức' : u.level === 'warn' ? 'Sắp hết hạn mức' : '';
    return h('div', { class: 'limit is-' + u.level, testid: 'limit-' + u.group.id }, [
      h('div', { class: 'limit-head' }, [
        h('span', { class: 'limit-name' }, u.group.name),
        h('span', { class: 'num limit-remain' }, ['Còn ', money.formatYen(u.remaining), h('span', { class: 'muted' }, ' / ' + money.formatYen(u.limit))])
      ]),
      h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(pct)),
        'aria-label': (u.held ? 'Đã dùng + đang giữ ' : 'Đã dùng ') + money.formatPermille(u.permille || 0) + ' hạn mức ' + u.group.name }, h('span', { style: { width: pct + '%' } })),
      h('div', { class: 'limit-foot' }, [h('span', null, (u.held ? 'Đã dùng + đang giữ ' : 'Đã dùng ') + money.formatPermille(u.permille || 0) + (u.held ? ' · Đang giữ ' + money.formatYen(u.held) : '')),
        txt ? h('strong', { class: 'limit-flag' }, txt) : null])
    ]);
  }

  /** Nhóm chip chọn một (radio). items: [{value, label, testid}] */
  function chipGroup(label, items, value, onPick, testid) {
    var btns = [];
    var wrap = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': label, testid: testid });
    items.forEach(function (it, i) {
      var sel = it.value === value;
      var b = h('button', { type: 'button', role: 'radio', class: 'chip' + (sel ? ' selected' : ''), 'aria-checked': sel ? 'true' : 'false',
        tabindex: sel || (value == null && i === 0) ? '0' : '-1', testid: it.testid, dataset: { value: it.value },
        onclick: function () { onPick(it.value); },
        onkeydown: function (e) {
          var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (!d) return;
          e.preventDefault();
          var n = items[(i + d + items.length) % items.length];
          onPick(n.value, true);
        } }, it.label);
      btns.push(b); wrap.appendChild(b);
    });
    return wrap;
  }

  function sectionCard(title, children, opts) {
    opts = opts || {};
    return h('section', { class: 'card' + (opts.className ? ' ' + opts.className : ''), testid: opts.testid, 'aria-labelledby': opts.id }, [
      title ? h('div', { class: 'card-head' }, [h('h2', { class: 'card-title', id: opts.id }, title), opts.action || null]) : null
    ].concat(children));
  }

  ET.components = {
    txAmountEl: txAmountEl, yenEl: yenEl, catIcon: catIcon, describe: describe, srcName: srcName, txRow: txRow, monthPicker: monthPicker,
    emptyState: emptyState, field: field, moneyInput: moneyInput, limitBar: limitBar, chipGroup: chipGroup, sectionCard: sectionCard, TRANSFER_CAT: TRANSFER_CAT
  };
})(window.ET = window.ET || {});
