/* ui/tx-form.js — Form thêm/sửa giao dịch v2 (US-02…US-05, US-07 AC-07.1, US-11 AC-11.2; UI-02). */
(function (ET) {
  'use strict';
  var h = ET.dom.h, dom = ET.dom, money = ET.money, dates = ET.dates, domain = ET.domain, C = ET.components,
    calendar = ET.calendar, ledger = ET.ledger, D = ET.defaults;

  var FIELDS = ['productName', 'quantity', 'amount', 'categoryId', 'sourceId', 'fromSourceId', 'toSourceId', 'payer', 'date', 'store', 'note'];

  /**
   * @param app  ET.app
   * @param txId id để sửa, hoặc null
   * @param o    {type, prefill: {...giao dịch}, occurrence: {templateId, period, dueDate}, hint,
   *              vn: {kind: 'goods'|'cost', batchId} — form Hàng VN (AC-16.2/16.3/16.6); form "+" thường chỉ ghi sổ Gia đình (AC-02.4 v2.5)}
   */
  function open(app, txId, o) {
    o = o || {};
    var repo = app.repo;
    if (dom.hasOpenModal()) return;
    var data = repo.getData(), ix = domain.index(data);
    var editing = txId ? repo.getTransaction(txId) : null;
    if (txId && !editing) { dom.toast('Giao dịch không còn tồn tại.', 'error'); return; }
    var isBillPayment = !!(editing && editing.billPayment);
    var pkItem = editing && editing.pokemonItemId ? repo.getPokemonItem(editing.pokemonItemId) : null;   // V1.1: giao dịch của món Pokemon
    // v2.4/v2.5: 'goods' = dòng hàng (★ Mua hàng), 'cost' = dòng chi phí Hàng VN; khi sửa: khoá loại/sổ/mảng/danh mục (AC-02.4)
    var vnMode = o.vn ? o.vn.kind : (editing && editing.book === 'business' && editing.segment === 'vn' ? (editing.categoryId === domain.VN_GOODS_CATEGORY ? 'goods' : 'cost') : null);
    var vnBatch = editing ? (editing.batchId ? domain.index(data).batches[editing.batchId] : null) : (o.vn && o.vn.batchId ? domain.index(data).batches[o.vn.batchId] : null);

    function visibleSources() { return domain.sortByOrder(repo.getData().sources).filter(function (s) { return !s.isHidden; }); }
    function defaultSource(type) {
      var st = repo.settings(), last = ix.sources[st.lastUsedSourceId];
      var src = last && !last.isHidden ? last.id : 'src-cash';
      if (!ix.sources[src] || ix.sources[src].isHidden) src = (visibleSources()[0] || {}).id || null;
      if (type === 'income' && ix.sources[src] && ix.sources[src].kind === 'card') src = ix.sources['src-yucho-h'] && !ix.sources['src-yucho-h'].isHidden ? 'src-yucho-h' : src;
      return src;
    }
    function defaultPayer(sourceId) {
      var s = ix.sources[sourceId];
      return (s && s.defaultPayer) || repo.settings().lastUsedPayer || 'husband';
    }

    var state;
    if (editing) {
      state = { type: editing.type, amount: money.groupDigits(String(editing.amount)), date: editing.date, sourceId: editing.sourceId,
        fromSourceId: editing.fromSourceId, toSourceId: editing.toSourceId, categoryId: editing.categoryId, book: editing.book || 'family',
        segment: editing.segment, payer: editing.payer || defaultPayer(editing.sourceId), rakutenMarket: !!editing.rakutenMarket,
        batchId: editing.batchId, store: editing.store, note: editing.note, productName: editing.productName || '', quantity: editing.quantity == null ? '' : String(editing.quantity) };
    } else {
      var t0 = o.type || 'expense';
      var s0 = defaultSource(t0);
      state = { type: t0, amount: '', date: dates.today(), sourceId: s0, fromSourceId: null, toSourceId: null, categoryId: null, book: 'family',
        segment: null, payer: defaultPayer(s0), rakutenMarket: false, batchId: null, store: '', note: '', productName: '', quantity: '' };
      if (vnMode) {
        Object.assign(state, { type: 'expense', book: 'business', segment: 'vn', categoryId: vnMode === 'goods' ? domain.VN_GOODS_CATEGORY : null, quantity: vnMode === 'goods' ? '1' : '' });
        if (state.sourceId && ix.sources[state.sourceId] && ix.sources[state.sourceId].isHidden) state.sourceId = defaultSource('expense');
      }
      if (o.prefill) {
        Object.keys(o.prefill).forEach(function (k) { if (o.prefill[k] !== undefined) state[k] = o.prefill[k]; });
        if (typeof state.amount === 'number') state.amount = money.groupDigits(String(state.amount));
        if (!state.payer) state.payer = defaultPayer(state.sourceId);
      }
    }
    var initial = JSON.stringify(state);
    var saving = false, modal, fields = {};
    var sourcePicked = !!editing || !!(o.prefill && o.prefill.sourceId);   // BUG-101: người dùng đã tự chọn nguồn chưa

    // ---------- Loại ----------
    var typeSlot = h('div');
    function renderType() {
      typeSlot.replaceChildren(h('div', { class: 'seg seg-3', role: 'radiogroup', 'aria-label': 'Loại giao dịch', testid: 'tx-type' },
        [['expense', '− Chi'], ['income', '+ Thu'], ['transfer', '⇄ Chuyển']].map(function (p, i, all) {
          var on = state.type === p[0];
          return h('button', { type: 'button', role: 'radio', class: 'seg-btn' + (on ? ' active' : ''), 'aria-checked': on ? 'true' : 'false', tabindex: on ? '0' : '-1',
            disabled: isBillPayment && p[0] !== 'transfer', testid: 'tx-type-' + p[0], onclick: function () { setType(p[0]); },
            onkeydown: function (e) {
              var d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d || isBillPayment) return;
              e.preventDefault(); var n = all[(i + d + 3) % 3][0]; setType(n); var b = typeSlot.querySelector('[data-testid="tx-type-' + n + '"]'); if (b) b.focus();
            } }, p[1]);
        })));
    }
    function setType(t) {
      if (state.type === t) return;
      var prev = state.type;
      state.type = t;
      if (t === 'transfer') {
        if (!state.fromSourceId) state.fromSourceId = ix.sources[state.sourceId] && ix.sources[state.sourceId].kind !== 'card' ? state.sourceId : 'src-yucho-h';
      } else {
        if (prev === 'transfer' && !state.sourceId) state.sourceId = defaultSource(t);
        // BUG-101 (AC-03.1): chưa tự chọn nguồn mà nguồn đang là thẻ → Thu mặc định Yucho (chồng); đã chọn thẻ thì giữ (ghi Hoàn tiền)
        if (t === 'income' && !sourcePicked && ix.sources[state.sourceId] && ix.sources[state.sourceId].kind === 'card') {
          state.sourceId = defaultSource('income'); state.rakutenMarket = false; state.payer = defaultPayer(state.sourceId);
        }
        var cat = ix.categories[state.categoryId];
        if (cat && cat.type !== t) state.categoryId = null;
        if (t === 'income') {
          // BUG-103 (BR-12, V1): chưa có Thu sổ Kinh doanh (Pokemon là V1.1) → về sổ Gia đình
          if (state.book === 'business') { state.book = 'family'; state.segment = null; state.batchId = null; }
          if (ix.sources[state.sourceId] && ix.sources[state.sourceId].kind === 'card') state.categoryId = D.REFUND_CATEGORY;
        }
      }
      renderAll();
    }

    // ---------- Số tiền ----------
    var amountInput = C.moneyInput({ id: 'tx-amount', value: state.amount, testid: 'tx-amount-input', large: true,
      onInput: function (v) { state.amount = v; fields.amount.setError(null); }, onError: function (m) { fields.amount.setError(m); } });
    amountInput.setAttribute('data-autofocus', 'true');
    fields.amount = C.field('Số tiền', h('div', { class: 'amount-wrap', id: 'tx-amount-wrap' }, [amountInput, h('span', { class: 'amount-unit' }, '円')]), { testid: 'error-amount' });
    fields.amount.root.querySelector('label').setAttribute('for', 'tx-amount');
    amountInput.setAttribute('aria-describedby', 'err-tx-amount-wrap');

    // ---------- Danh mục ----------
    var catSlot = h('div');
    function categoriesFor() {
      return domain.sortByOrder(repo.getData().categories).filter(function (c) {
        if (c.type !== state.type || c.book !== state.book || (c.segment || null) !== (state.book === 'business' ? state.segment : null)) return false;
        if (c.isHidden && c.id !== (editing && editing.categoryId)) return false;
        if (vnMode === 'cost' && !editing && c.id === domain.VN_GOODS_CATEGORY) return false;   // "+ Thêm chi phí": không có Mua hàng
        var src = ix.sources[state.sourceId];
        if (state.type === 'income' && src && src.kind === 'card') return c.id === D.REFUND_CATEGORY;   // AC-03.2
        return true;
      });
    }
    function renderCats() {
      var cats = categoriesFor();
      if (state.categoryId && !cats.some(function (c) { return c.id === state.categoryId; })) state.categoryId = null;
      var grid = h('div', { class: 'cat-grid', role: 'radiogroup', 'aria-labelledby': 'lbl-category', 'aria-describedby': 'err-tx-category', testid: 'tx-category-grid', id: 'tx-category' },
        cats.map(function (c, i) {
          var sel = c.id === state.categoryId;
          return h('button', { type: 'button', role: 'radio', class: 'cat-choice' + (sel ? ' selected' : ''), 'aria-checked': sel ? 'true' : 'false',
            tabindex: sel || (!state.categoryId && i === 0) ? '0' : '-1', testid: 'tx-category-option', dataset: { id: c.id },
            onclick: function () { pickCat(c.id); },
            onkeydown: function (e) {
              var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return;
              e.preventDefault(); pickCat(cats[(i + d + cats.length) % cats.length].id);
            } }, [C.catIcon(c), h('span', { class: 'cat-choice-name' }, c.name)]);
        }));
      var err = h('div', { class: 'error-text', id: 'err-tx-category', testid: 'error-category', 'aria-live': 'polite' });
      fields.categoryId = { setError: function (m) { err.textContent = m || ''; }, control: grid };
      catSlot.replaceChildren(h('div', { class: 'field' }, [h('span', { class: 'label', id: 'lbl-category' }, 'Danh mục'),
        cats.length ? grid : h('p', { class: 'muted' }, 'Chưa có danh mục phù hợp.'), err]));
    }
    function pickCat(id) {
      state.categoryId = id; renderCats();
      var b = catSlot.querySelector('.cat-choice.selected'); if (b) b.focus();
    }

    // ---------- Nguồn tiền ----------
    var srcSlot = h('div');
    function sourceItems(filter) {
      var list = visibleSources().filter(filter);
      var cur = state.type === 'transfer' ? null : state.sourceId;
      if (cur && !list.some(function (s) { return s.id === cur; }) && ix.sources[cur]) list.unshift(ix.sources[cur]);
      var last = repo.settings().lastUsedSourceId;
      list.sort(function (a, b) { return (a.id === last ? -1 : 0) - (b.id === last ? -1 : 0) || a.order - b.order; });
      return list.map(function (s) { return { value: s.id, label: s.name, testid: 'src-' + s.id }; });
    }
    function dueInfo() {
      var src = ix.sources[state.sourceId];
      if (state.type === 'transfer' || !src || src.kind !== 'card' || !dates.isValidISODate(state.date)) return null;
      var g = ix.groups[src.cardGroupId]; if (!g) return null;
      var due = ET.billing.billingFor(g, state.date, state.rakutenMarket && g.specialClosingDay != null).dueDate;
      return { due: due, group: g, missing: calendar.missingHolidayYear(due) };
    }
    function renderSources() {
      var nodes = [];
      if (state.type === 'transfer') {
        var notCard = function (s) { return s.kind !== 'card'; };
        if (!isBillPayment) {
          nodes.push(h('div', { class: 'chips chips-quick', testid: 'transfer-quick' }, [
            ['Rút ATM', 'src-yucho-h', 'src-cash'], ['Nạp PayPay', 'src-smbc', 'src-paypay'], ['Chuyển tiết kiệm / 児童手当 cho vợ', 'src-yucho-h', 'src-yucho-w']
          ].filter(function (q) { return ix.sources[q[1]] && ix.sources[q[2]]; }).map(function (q) {
            return h('button', { type: 'button', class: 'chip chip-ghost', testid: 'quick-' + q[2], onclick: function () { state.fromSourceId = q[1]; state.toSourceId = q[2]; renderSources(); } }, q[0]);
          })));
        }
        var fe = h('div', { class: 'error-text', id: 'err-tx-from', testid: 'error-fromSourceId', 'aria-live': 'polite' });
        var te = h('div', { class: 'error-text', id: 'err-tx-to', testid: 'error-toSourceId', 'aria-live': 'polite' });
        var fromChips = C.chipGroup('Từ nguồn', sourceItems(notCard).concat(state.fromSourceId && !sourceItems(notCard).some(function (x) { return x.value === state.fromSourceId; }) && ix.sources[state.fromSourceId] ? [{ value: state.fromSourceId, label: ix.sources[state.fromSourceId].name }] : []),
          state.fromSourceId, function (v, kb) { state.fromSourceId = v; renderSources(); if (kb) focusChip('from', v); }, 'tx-from');
        var toItems = isBillPayment ? [{ value: state.toSourceId, label: C.srcName(ix, state.toSourceId) }] : sourceItems(notCard);
        var toChips = C.chipGroup('Đến nguồn', toItems, state.toSourceId, function (v, kb) { if (isBillPayment) return; state.toSourceId = v; renderSources(); if (kb) focusChip('to', v); }, 'tx-to');
        fromChips.id = 'tx-from'; toChips.id = 'tx-to';
        fields.fromSourceId = { setError: function (m) { fe.textContent = m || ''; }, control: fromChips };
        fields.toSourceId = { setError: function (m) { te.textContent = m || ''; }, control: toChips };
        nodes.push(h('div', { class: 'field' }, [h('span', { class: 'label' }, 'Từ nguồn'), fromChips, fe]));
        nodes.push(h('div', { class: 'field' }, [h('span', { class: 'label' }, 'Đến nguồn'), toChips, te]));
        if (isBillPayment) nodes.push(h('p', { class: 'hint' }, 'Giao dịch trả hoá đơn ' + dates.formatDate(editing.billPayment.dueDate) + ' — chỉ sửa được số tiền, ngày, tài khoản trả, ghi chú.'));
      } else {
        var se = h('div', { class: 'error-text', id: 'err-tx-source', testid: 'error-sourceId', 'aria-live': 'polite' });
        var chips = C.chipGroup('Nguồn tiền', sourceItems(function () { return true; }), state.sourceId, function (v, kb) { setSource(v); if (kb) focusChip('src', v); }, 'tx-source');
        chips.id = 'tx-source';
        fields.sourceId = { setError: function (m) { se.textContent = m || ''; }, control: chips };
        var info = dueInfo(), extra = [];
        if (info) {
          extra.push(h('div', { class: 'due-line', testid: 'tx-due' }, (state.type === 'income' ? '→ giảm hoá đơn ngày ' : '→ trừ ngày ') + dates.formatDateWd(info.due)));
          if (info.missing) extra.push(h('div', { class: 'hint warn-text', testid: 'tx-holiday-missing' }, 'Chưa có lịch ngày lễ năm ' + info.missing + ', ngày trừ tiền có thể lệch'));
          if (info.group.specialClosingDay != null) {
            var cb = h('input', { type: 'checkbox', id: 'tx-rakuten', checked: state.rakutenMarket, testid: 'tx-rakuten-market',
              onchange: function (e) { state.rakutenMarket = e.target.checked; renderSources(); var c = document.getElementById('tx-rakuten'); if (c) c.focus(); } });
            extra.push(h('label', { class: 'check', for: 'tx-rakuten' }, [cb, h('span', { lang: 'ja' }, 'Mua trên ' + (info.group.specialClosingLabel || D.SPECIAL_LABEL))]));
          }
        }
        var asOf = domain.openingAsOfFor(ix, state.sourceId);
        if (asOf && dates.isValidISODate(state.date) && state.date < asOf) {
          extra.push(h('div', { class: 'hint warn-text', testid: 'tx-before-opening' }, 'Giao dịch trước ngày đầu kỳ (' + dates.formatDate(asOf) + '): không tính vào số dư/hạn mức'));
        }
        nodes.push(h('div', { class: 'field' }, [h('span', { class: 'label' }, 'Nguồn tiền'), chips].concat(extra, [se])));
      }
      srcSlot.replaceChildren.apply(srcSlot, nodes);
    }
    function focusChip(kind, v) {
      var root = kind === 'from' ? document.getElementById('tx-from') : kind === 'to' ? document.getElementById('tx-to') : document.getElementById('tx-source');
      var b = root && root.querySelector('[data-value="' + CSS.escape(v) + '"]'); if (b) b.focus();
    }
    function setSource(id) {
      sourcePicked = true;
      var prev = ix.sources[state.sourceId];
      state.sourceId = id;
      var s = ix.sources[id], g = s && s.kind === 'card' ? ix.groups[s.cardGroupId] : null;
      if (!g || g.specialClosingDay == null) state.rakutenMarket = false;     // AC-02.3, BR-14
      if (s && s.defaultPayer) state.payer = s.defaultPayer;
      if (state.type === 'income') {
        if (s && s.kind === 'card') { state.categoryId = D.REFUND_CATEGORY; state.book = 'family'; state.segment = null; }
        else if (prev && prev.kind === 'card' && state.categoryId === D.REFUND_CATEGORY) state.categoryId = null;
      }
      renderSources(); renderCats(); renderMeta();
    }

    // ---------- Ngày ----------
    var dateInput = h('input', { id: 'tx-date', class: 'input', type: 'date', min: dates.MIN_DATE, max: dates.today(), value: state.date, required: true, testid: 'tx-date-input',
      onchange: function (e) { state.date = e.target.value; fields.date.setError(null); renderSources(); }, oninput: function (e) { state.date = e.target.value; } });
    function quickDate(iso) { state.date = iso; dateInput.value = iso; fields.date.setError(null); renderSources(); }
    fields.date = C.field('Ngày', dateInput, { testid: 'error-date' });
    fields.date.root.appendChild(h('div', { class: 'date-row' }, [
      h('button', { type: 'button', class: 'btn btn-sm', testid: 'tx-date-today', onclick: function () { quickDate(dates.today()); } }, 'Hôm nay'),
      h('button', { type: 'button', class: 'btn btn-sm', testid: 'tx-date-yesterday', onclick: function () { quickDate(dates.addDays(dates.today(), -1)); } }, 'Hôm qua')
    ]));

    // ---------- Người chi, Sổ, Đợt ----------
    var metaSlot = h('div');
    function renderMeta() {
      if (state.type === 'transfer') { metaSlot.replaceChildren(); return; }
      var nodes = [];
      var pe = h('div', { class: 'error-text', id: 'err-tx-payer', testid: 'error-payer', 'aria-live': 'polite' });
      var payer = C.chipGroup('Người chi', [{ value: 'husband', label: 'Chồng', testid: 'payer-husband' }, { value: 'wife', label: 'Vợ', testid: 'payer-wife' }], state.payer,
        function (v) { state.payer = v; renderMeta(); var b = document.querySelector('[data-testid="payer-' + v + '"]'); if (b) b.focus(); }, 'tx-payer');
      payer.id = 'tx-payer';
      fields.payer = { setError: function (m) { pe.textContent = m || ''; }, control: payer };
      nodes.push(h('div', { class: 'field field-inline' }, [h('span', { class: 'label' }, vnMode === 'goods' ? 'Người mua' : 'Người chi'), payer, pe]));
      // v2.5 (AC-02.4): không còn ô Sổ/Mảng/Đợt; giao dịch Hàng VN hiện đợt dạng chỉ đọc
      if (vnBatch) nodes.push(h('p', { class: 'hint', testid: 'tx-batch-label' }, 'Thuộc đợt: ' + vnBatch.name));
      else if (vnMode && editing) nodes.push(h('p', { class: 'hint', testid: 'tx-batch-label' }, 'Hàng chờ gửi (chưa thuộc đợt)'));
      metaSlot.replaceChildren.apply(metaSlot, nodes);
    }

    // ---------- Tên sản phẩm, số lượng (dòng hàng Hàng VN, BR-65) ----------
    var goodsSlot = h('div'), productInput = null, qtyInput = null;
    if (vnMode === 'goods') {
      var plist = h('datalist', { id: 'product-suggest' });
      productInput = h('input', { id: 'tx-product', class: 'input', type: 'text', maxlength: 80, value: state.productName, list: 'product-suggest', autocomplete: 'off', testid: 'tx-product-input',
        oninput: function (e) {
          if (domain.textLength(e.target.value) > domain.LIMITS.product) e.target.value = domain.truncate(domain.nfc(e.target.value), domain.LIMITS.product);
          state.productName = e.target.value; fields.productName.setError(null); suggestProducts();
        } });
      var suggestProducts = function () {
        var q = domain.foldText(productInput.value.trim()), seen = Object.create(null), out = [];
        domain.sortTransactions(repo.getData().transactions).some(function (t) {
          if (!t.productName) return false;
          var k = domain.foldText(t.productName);
          if (seen[k] || (q && k.indexOf(q) !== 0) || k === q) return false;
          seen[k] = 1; out.push(t.productName); return out.length >= 5;
        });
        plist.replaceChildren.apply(plist, out.map(function (x) { return h('option', { value: x }); }));
      };
      qtyInput = h('input', { id: 'tx-qty', class: 'input num input-qty', type: 'text', inputmode: 'numeric', maxlength: 4, value: state.quantity, autocomplete: 'off', testid: 'tx-qty-input',
        oninput: function (e) { var v = e.target.value.replace(/[^0-9]/g, ''); if (v !== e.target.value) e.target.value = v; state.quantity = v; fields.quantity.setError(null); } });
      fields.productName = C.field('Tên sản phẩm', productInput, { testid: 'error-productName' });
      fields.productName.root.appendChild(plist);
      fields.quantity = C.field('Số lượng', qtyInput, { testid: 'error-quantity' });
      goodsSlot.replaceChildren(fields.productName.root, fields.quantity.root);
      suggestProducts();
      fields.amount.root.querySelector('label').textContent = 'Giá mua (tổng tiền của dòng)';
      if (!editing) { amountInput.removeAttribute('data-autofocus'); productInput.setAttribute('data-autofocus', 'true'); }
    }

    // ---------- Cửa hàng, ghi chú ----------
    var storeList = h('datalist', { id: 'store-suggest' });
    var storeInput = h('input', { id: 'tx-store', class: 'input', type: 'text', maxlength: 80, value: state.store, list: 'store-suggest', autocomplete: 'off', testid: 'tx-store-input',
      oninput: function (e) {
        if (domain.textLength(e.target.value) > domain.LIMITS.store) e.target.value = domain.truncate(domain.nfc(e.target.value), domain.LIMITS.store);
        state.store = e.target.value; suggestStores();
      } });
    function suggestStores() {
      var q = domain.foldText(storeInput.value.trim()), seen = Object.create(null), out = [];
      domain.sortTransactions(repo.getData().transactions).some(function (t) {
        if (!t.store) return false;
        var k = domain.foldText(t.store);
        if (seen[k] || (q && k.indexOf(q) !== 0) || k === q) return false;
        seen[k] = 1; out.push(t.store); return out.length >= 5;
      });
      storeList.replaceChildren.apply(storeList, out.map(function (s) { return h('option', { value: s }); }));
    }
    fields.store = C.field('Cửa hàng', storeInput, { optional: true, testid: 'error-store' });
    fields.store.root.appendChild(storeList);
    var counter = h('span', { class: 'counter', id: 'note-counter', testid: 'tx-note-counter' });
    var noteInput = h('textarea', { id: 'tx-note', class: 'input', rows: 2, testid: 'tx-note-input',
      oninput: function (e) {
        if (domain.textLength(e.target.value) > domain.LIMITS.note) e.target.value = domain.truncate(domain.nfc(e.target.value), domain.LIMITS.note);
        state.note = e.target.value; counter.textContent = domain.textLength(e.target.value) + '/' + domain.LIMITS.note;
      } });
    noteInput.value = state.note || '';
    counter.textContent = domain.textLength(noteInput.value) + '/' + domain.LIMITS.note;
    fields.note = C.field('Ghi chú', noteInput, { optional: true, testid: 'error-note' });
    fields.note.root.querySelector('label').after(counter);
    var details = h('details', { class: 'more', open: !!(state.store || state.note), testid: 'tx-more' }, [h('summary', null, 'Thêm chi tiết (cửa hàng, ghi chú)'), fields.store.root, fields.note.root]);
    var storeSlot = h('div');

    // ---------- Khung form ----------
    var formErr = h('div', { class: 'error-text form-error', role: 'alert', testid: 'error-form' });
    var hintBox = o.hint ? h('div', { class: 'notice', testid: 'tx-hint' }, o.hint) : null;
    var saveBtn = h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-save', testid: 'tx-save' }, 'Lưu');
    var deleteBtn = editing && !pkItem ? h('button', { type: 'button', class: 'btn btn-danger', testid: 'tx-delete', onclick: onDelete }, 'Xoá') : null;
    var cancelBtn = h('button', { type: 'button', class: 'btn', testid: 'tx-cancel', onclick: function () { modal.requestClose(); } }, 'Huỷ');

    var form = h('form', { class: 'tx-form', novalidate: true, testid: 'tx-form', onsubmit: onSubmit }, [
      hintBox, pkItem ? h('div', { class: 'notice', testid: 'tx-pokemon-lock' }, ['Giao dịch của món Pokemon "' + pkItem.name + '" (' + domain.PK_LABEL[pkItem.status] + '). Sửa được số tiền, ngày, nguồn, ghi chú; không đổi loại/sổ/danh mục. Muốn bỏ giao dịch thì dùng Huỷ bán / Huỷ đã về / Xoá món ở ',
        h('button', { type: 'button', class: 'link', testid: 'tx-open-pokemon', onclick: function () { m.close(); app.state.businessTab = 'pokemon'; app.state.pokemonTab = pkItem.status; app.go('business'); } }, 'Kinh doanh → Pokemon'), '.']) : null,
      pkItem ? h('fieldset', { class: 'locked', disabled: true }, [typeSlot, catSlot]) : null,   // BR-64
      vnMode && editing ? h('fieldset', { class: 'locked', disabled: true, testid: 'tx-vn-lock' }, [catSlot]) : null,   // AC-02.4: không đổi loại/danh mục
      pkItem || vnMode ? null : typeSlot, goodsSlot, fields.amount.root, pkItem || (vnMode && editing) || vnMode === 'goods' ? null : catSlot, srcSlot,
      pkItem ? h('fieldset', { class: 'locked', disabled: true }, [metaSlot]) : metaSlot, fields.date.root, storeSlot, details, formErr,
      h('div', { class: 'form-footer' }, h('div', { class: 'form-actions' }, [deleteBtn, cancelBtn, saveBtn]))
    ]);

    function renderAll() {
      renderType(); renderSources(); renderCats(); renderMeta();
      catSlot.hidden = state.type === 'transfer';
    }

    function currentInput() {
      var i = { type: state.type, amount: amountInput.value, date: state.date, store: storeInput.value, note: noteInput.value };
      if (state.type === 'transfer') { i.fromSourceId = state.fromSourceId; i.toSourceId = state.toSourceId; }
      else {
        i.sourceId = state.sourceId; i.categoryId = state.categoryId; i.book = state.book; i.segment = state.book === 'business' ? state.segment : null;
        i.payer = state.payer; i.rakutenMarket = state.rakutenMarket;
        if (vnMode === 'goods') { i.productName = productInput.value; i.quantity = qtyInput.value; }
      }
      return i;
    }
    function isDirty() { if (productInput) { state.productName = productInput.value; state.quantity = qtyInput.value; } state.amount = amountInput.value; state.store = storeInput.value; state.note = noteInput.value; return JSON.stringify(state) !== initial; }

    function showErrors(errors) {
      FIELDS.forEach(function (f) { if (fields[f]) fields[f].setError(errors[f]); });
      var first = FIELDS.filter(function (f) { return errors[f] && fields[f]; })[0];
      if (first === 'amount') amountInput.focus();
      else if (first) { var c = fields[first].control; var b = c.querySelector ? c.querySelector('button:not([disabled]), input, select') : null; (b || c).focus(); }
      var unknown = Object.keys(errors).filter(function (k) { return k !== '_' && FIELDS.indexOf(k) < 0; });
      formErr.textContent = errors._ || (unknown.length ? errors[unknown[0]] : '');
      if (errors._) dom.toast(errors._, 'error');
    }

    /** Các cảnh báo trước khi lưu (AC-02.9, AC-05.3, AC-05.6). */
    function warnings(input) {
      var w = [], d = repo.getData();
      if (input.type === 'expense') {
        var amt = money.parseAmount(input.amount);
        if (amt.ok) {
          var over = ledger.overLimitBy(d, { type: 'expense', amount: amt.value, sourceId: input.sourceId, date: input.date }, editing);
          var g = domain.groupOfSource(domain.index(d), input.sourceId);
          if (over > 0 && g) w.push('Giao dịch này làm thẻ ' + g.name + ' vượt hạn mức ' + money.formatYen(over) + '.');
        }
      }
      if (editing && editing.dueDate) {
        var pay = ledger.paymentForTx(d, editing);
        var changed = String(money.parseAmount(input.amount).value) !== String(editing.amount) || input.date !== editing.date || input.sourceId !== editing.sourceId ||
          !!input.rakutenMarket !== !!editing.rakutenMarket || input.type !== editing.type;
        if (pay && changed) w.push('Giao dịch này thuộc hoá đơn đã trả ngày ' + dates.formatShort(pay.date) + '. Sửa sẽ làm hoá đơn lệch với số đã trả.');
      }
      var b = vnBatch ? domain.index(d).batches[vnBatch.id] : null;
      if (b && b.status === 'closed') w.push("Đợt '" + b.name + "' đã chốt, lãi của đợt sẽ thay đổi.");
      return w;
    }

    function onSubmit(e) {
      e.preventDefault();
      if (saving) return;                                   // AC-02.11
      saving = true; saveBtn.disabled = true; formErr.textContent = '';
      var input = currentInput();
      var pre = domain.validateTransaction(Object.assign({}, input, isBillPayment ? { billPayment: editing.billPayment, toSourceId: editing.toSourceId } : {}),
        repo.getData(), { now: repo.now(), original: editing });
      if (!pre.ok) { saving = false; saveBtn.disabled = false; showErrors(pre.errors); return; }
      var w = warnings(input);
      var go = w.length ? dom.confirmDialog({ title: 'Lưu giao dịch?', message: h('div', null, w.map(function (x) { return h('p', null, x); })),
        okLabel: 'Vẫn lưu', testid: 'confirm-warn' }) : Promise.resolve(true);
      go.then(function (ok) {
        if (!ok) { saving = false; saveBtn.disabled = false; return; }
        var r = editing ? repo.updateTransaction(editing.id, input) : repo.addTransaction(input, { occurrence: o.occurrence, batchId: o.vn && o.vn.batchId });
        if (!r.ok) { saving = false; saveBtn.disabled = false; showErrors(r.errors); return; }
        modal.close();
        var t = r.value;
        if (o.onSaved) o.onSaved(t);
        dom.toast(editing ? 'Đã cập nhật' : vnMode === 'goods' ? 'Đã thêm hàng: ' + t.productName + ' × ' + t.quantity : t.type === 'expense' ? 'Đã thêm khoản chi ' + money.formatYen(t.amount)
          : t.type === 'income' ? 'Đã thêm khoản thu ' + money.formatYen(t.amount) : 'Đã thêm chuyển tiền ' + money.formatYen(t.amount));
      });
    }

    function onDelete() {
      var tx = repo.getTransaction(editing.id);
      if (!tx) { modal.close(); return; }
      var d = C.describe(tx, domain.index(repo.getData()));
      var notes = [];
      if (tx.billPayment) notes.push('Hoá đơn ' + dates.formatDate(tx.billPayment.dueDate) + ' sẽ trở về "Chưa trả".');
      if (tx.occurrenceId) notes.push('Lần nhắc khoản cố định sẽ trở lại "Chờ xác nhận".');
      var b = tx.batchId ? domain.index(repo.getData()).batches[tx.batchId] : null;
      if (b && b.status === 'closed') notes.push("Đợt '" + b.name + "' đã chốt, lãi của đợt sẽ thay đổi.");
      var msg = h('div', null, [
        h('p', { class: 'confirm-msg' }, 'Xoá giao dịch này? Thao tác không thể hoàn tác.'),
        h('div', { class: 'confirm-detail', testid: 'delete-detail' }, [C.catIcon(d.cat),
          h('span', { class: 'grow' }, [h('strong', null, d.title), h('br'), h('span', { class: 'muted' }, dates.formatDate(tx.date))]), C.txAmountEl(tx)])
      ].concat(notes.map(function (n) { return h('p', { class: 'hint' }, n); })));
      dom.confirmDialog({ title: 'Xoá giao dịch', message: msg, okLabel: 'Xoá', danger: true, testid: 'confirm-delete-tx' }).then(function (ok) {
        if (!ok) return;
        var r = repo.deleteTransaction(tx.id);
        if (!r.ok) { dom.toast(r.errors._, 'error'); return; }
        modal.close(); dom.toast('Đã xoá');
      });
    }

    function confirmDiscard() {
      return dom.confirmDialog({ title: 'Bỏ thay đổi?', message: 'Dữ liệu bạn vừa nhập sẽ không được lưu.', okLabel: 'Bỏ thay đổi', cancelLabel: 'Tiếp tục nhập', danger: true, testid: 'confirm-discard' });
    }
    var m = dom.openModal({ title: editing ? 'Sửa giao dịch' : vnMode === 'goods' ? 'Thêm hàng' : vnMode === 'cost' ? 'Thêm chi phí Hàng VN' : (o.occurrence ? 'Xác nhận khoản cố định' : 'Thêm giao dịch'), content: form, testid: 'tx-modal', className: 'modal-sheet',
      onRequestClose: function () { return isDirty() ? confirmDiscard() : true; } });
    modal = { close: m.close, requestClose: function () { if (!isDirty()) { m.close(); return; } confirmDiscard().then(function (ok) { if (ok) m.close(); }); } };
    renderAll(); suggestStores();
    isDirty(); initial = JSON.stringify(state);             // trạng thái sau khi chuẩn hoá mặc định = chưa nhập gì
  }

  ET.txForm = { open: open };
})(window.ET = window.ET || {});
