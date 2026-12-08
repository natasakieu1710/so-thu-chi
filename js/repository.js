/* repository.js — Nguồn dữ liệu duy nhất cho UI. Mọi thay đổi NGUYÊN TỬ (AC-22.1, AC-22.2):
 * tạo bản mới -> ghi storage -> chỉ khi ghi thành công mới thay bản trong bộ nhớ và phát sự kiện.
 * Kết quả: { ok:true, value? } | { ok:false, errors:{field:msg} } (lỗi ghi nằm ở errors._). */
(function (ET) {
  'use strict';
  var domain = ET.domain, dates = ET.dates, money = ET.money, D = ET.defaults, ledger = ET.ledger, billing = ET.billing;

  function uuid() {
    var c = typeof crypto !== 'undefined' ? crypto : (window.crypto || window.msCrypto);
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    var b = new Uint8Array(16);
    c.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    var hx = Array.prototype.map.call(b, function (x) { return (x + 0x100).toString(16).slice(1); }).join('');
    return hx.slice(0, 8) + '-' + hx.slice(8, 12) + '-' + hx.slice(12, 16) + '-' + hx.slice(16, 20) + '-' + hx.slice(20);
  }
  function fail(msg, field) { var e = {}; e[field || '_'] = msg; return { ok: false, errors: e }; }

  /** @param storage ET.storage.createStorage(); initial dataset hoặc null (lần đầu); opts {now: () => Date, holidays} */
  function createRepository(storage, initial, opts) {
    opts = opts || {};
    var nowFn = opts.now || function () { return new Date(); };
    function nowIso() { return nowFn().toISOString(); }
    function today() { return dates.today(nowFn()); }
    function hol() { return opts.holidays; }

    var data = initial, listeners = [], initError = null;
    if (!data) {
      data = D.emptyDataset(nowIso(), today());
      var r0 = storage.save(data);
      if (!r0.ok) initError = r0.error;
    }

    function emit(reason) { listeners.forEach(function (fn) { try { fn(reason); } catch (e) { console.error(e); } }); }
    function commit(changes, reason) {
      var next = Object.assign({}, data, changes);
      var r = storage.save(next);
      if (!r.ok) return fail(r.error);
      data = next; emit(reason || 'change');
      return { ok: true };
    }
    function replaceIn(list, item) { return list.map(function (x) { return x.id === item.id ? item : x; }); }
    function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
    function done(r, value) { return r.ok ? { ok: true, value: value, errors: {} } : r; }

    // ---------- Giao dịch ----------
    function getTransaction(id) { return find(data.transactions, id); }

    function rememberSettings(tx) {
      if (tx.type === 'transfer') return data.settings;
      return Object.assign({}, data.settings, { lastUsedSourceId: tx.sourceId, lastUsedPayer: tx.payer });
    }

    /**
     * Thêm giao dịch. opts.occurrence = {templateId, period, dueDate}: xác nhận lần nhắc (AC-11.2) trong cùng một lần ghi.
     */
    function addTransaction(input, o) {
      o = o || {};
      // BR-15 (v2.4): form không gán đợt; chỉ "Ghi món mới vào đợt này" (o.batchId) đặt đợt
      input = Object.assign({}, input, { batchId: o.batchId || null });
      if (o.batchId && !find(data.batches, o.batchId)) return fail('Đợt không còn tồn tại.');
      var v = domain.validateTransaction(input, data, { now: nowFn(), holidays: hol() });
      if (!v.ok) return v;
      var ts = nowIso();
      var tx = Object.assign({ id: uuid() }, v.value, { occurrenceId: null, billPayment: null, createdAt: ts, updatedAt: ts });
      var changes = { transactions: data.transactions.concat([tx]), settings: rememberSettings(tx) };
      if (o.occurrence) {
        var oc = o.occurrence;
        if (data.occurrences.some(function (x) { return x.templateId === oc.templateId && x.period === oc.period; })) return fail('Lần nhắc này đã được xử lý.');
        var occ = { id: uuid(), templateId: oc.templateId, period: oc.period, dueDate: oc.dueDate, status: 'confirmed', transactionId: tx.id, handledAt: ts };
        tx.occurrenceId = occ.id;
        changes.occurrences = data.occurrences.concat([occ]);
      }
      return done(commit(changes, 'tx-add'), tx);
    }

    function updateTransaction(id, input) {
      var old = getTransaction(id);
      if (!old) return fail('Giao dịch không còn tồn tại (có thể đã bị xoá ở tab khác).');
      var inp = Object.assign({}, input, { occurrenceId: old.occurrenceId, batchId: old.batchId });   // đổi đợt chỉ ở màn Hàng VN
      if (old.billPayment) inp = Object.assign(inp, { type: 'transfer', toSourceId: old.toSourceId, billPayment: old.billPayment });
      // BR-64: giao dịch liên kết món Pokemon sửa được số tiền/ngày/nguồn/ghi chú; không đổi loại/sổ/mảng/danh mục
      if (old.pokemonItemId) inp = Object.assign(inp, { type: old.type, categoryId: old.categoryId,
        book: old.book, segment: old.segment, batchId: null, pokemonItemId: old.pokemonItemId });
      var v = domain.validateTransaction(inp, data, { now: nowFn(), original: old, holidays: hol() });
      if (!v.ok) return v;
      var tx = Object.assign({}, old, v.value, { id: old.id, createdAt: old.createdAt, updatedAt: nowIso() });
      if (!domain.isPendingVn(Object.assign({}, tx, { batchId: null }))) tx.batchId = null;   // rời Hàng VN → bỏ đợt
      // BR-25: dueDate chỉ đổi khi chính giao dịch đổi ngày/thẻ/cờ; giữ snapshot nếu không đổi các trường đó.
      if (old.dueDate && tx.dueDate && old.date === tx.date && old.sourceId === tx.sourceId && old.rakutenMarket === tx.rakutenMarket && old.type === tx.type) tx.dueDate = old.dueDate;
      var changes = { transactions: replaceIn(data.transactions, tx), settings: rememberSettings(tx) };
      if (old.pokemonItemId) {
        var pi = getPokemonItem(old.pokemonItemId), pch = null;
        if (pi && pi.purchaseTransactionId === tx.id) pch = { arrivedDate: tx.date, sourceId: tx.sourceId, rakutenMarket: tx.rakutenMarket, payer: tx.payer };
        else if (pi && pi.sale && tx.categoryId === 'cat-pk-sale') pch = { sale: Object.assign({}, pi.sale, { date: tx.date, sourceId: tx.sourceId }) };
        if (pch) changes.pokemonItems = replaceIn(pkList(), pkOrder(Object.assign({}, pi, pch, { updatedAt: tx.updatedAt })));
        changes.settings = data.settings;            // giao dịch Pokemon không đổi "nguồn dùng lần trước" của form nhập tay
      }
      return done(commit(changes, 'tx-update'), tx);
    }

    /** Xoá; lần nhắc liên quan về "Chờ xác nhận" (AC-05.5); hoá đơn của giao dịch trả về "Chưa trả" (AC-05.4). */
    function deleteTransaction(id) {
      var old = getTransaction(id);
      if (!old) return fail('Giao dịch không còn tồn tại.');
      if (old.pokemonItemId) return fail('Giao dịch thuộc món Pokemon — hãy hoàn tác ở màn Kinh doanh → Pokemon.');
      var changes = { transactions: data.transactions.filter(function (t) { return t.id !== id; }) };
      if (old.occurrenceId) changes.occurrences = data.occurrences.filter(function (x) { return x.id !== old.occurrenceId; });
      return done(commit(changes, 'tx-delete'), old);
    }

    /** "Đã trả" (BR-35, AC-08.4). p: {cardGroupId, dueDate, amount, date, fromSourceId, note} */
    function payBill(p) {
      var g = find(data.cardGroups, p.cardGroupId);
      if (!g) return fail('Nhóm thẻ không tồn tại.');
      if (data.transactions.some(function (t) { return t.billPayment && t.billPayment.cardGroupId === g.id && t.billPayment.dueDate === p.dueDate; })) {
        return fail('Hoá đơn này đã có giao dịch trả.');
      }
      var input = { type: 'transfer', amount: p.amount, date: p.date, fromSourceId: p.fromSourceId, toSourceId: g.primaryCardId,
        billPayment: { cardGroupId: g.id, dueDate: p.dueDate }, store: '', note: p.note || '' };
      var v = domain.validateTransaction(input, data, { now: nowFn() });
      if (!v.ok) return v;
      var ts = nowIso();
      var tx = Object.assign({ id: uuid() }, v.value, { createdAt: ts, updatedAt: ts });
      return done(commit({ transactions: data.transactions.concat([tx]) }, 'bill-pay'), tx);
    }

    // ---------- Khoản cố định ----------
    function skipOccurrence(templateId, period, dueDate) {
      if (data.occurrences.some(function (x) { return x.templateId === templateId && x.period === period; })) return fail('Lần nhắc này đã được xử lý.');
      var occ = { id: uuid(), templateId: templateId, period: period, dueDate: dueDate, status: 'skipped', transactionId: null, handledAt: nowIso() };
      return done(commit({ occurrences: data.occurrences.concat([occ]) }, 'occ-skip'), occ);
    }
    function saveTemplate(id, input) {
      var v = domain.validateTemplate(input, data);
      if (!v.ok) return v;
      var old = id ? find(data.templates, id) : null;
      if (id && !old) return fail('Mẫu không còn tồn tại.');
      var t = Object.assign({ id: old ? old.id : uuid() }, v.value);
      if (old && old.priceChange && t.priceChange && old.priceChange.date === t.priceChange.date && old.priceChange.newAmount === t.priceChange.newAmount) {
        t.priceChange.acknowledged = old.priceChange.acknowledged;
      } else if (t.priceChange) t.priceChange.acknowledged = false;
      return done(commit({ templates: old ? replaceIn(data.templates, t) : data.templates.concat([t]) }, 'tpl-save'), t);
    }
    function setTemplateActive(id, active) {
      var t = find(data.templates, id); if (!t) return fail('Mẫu không còn tồn tại.');
      return done(commit({ templates: replaceIn(data.templates, Object.assign({}, t, { isActive: !!active })) }, 'tpl-save'));
    }
    function deleteTemplate(id) {
      if (data.occurrences.some(function (o) { return o.templateId === id; })) return fail('Mẫu đã có lần xác nhận/bỏ qua, chỉ tắt được.');
      return done(commit({ templates: data.templates.filter(function (t) { return t.id !== id; }) }, 'tpl-delete'));
    }
    function acknowledgePriceChange(id) {
      var t = find(data.templates, id); if (!t || !t.priceChange) return fail('Mẫu không còn tồn tại.');
      var n = Object.assign({}, t, { priceChange: Object.assign({}, t.priceChange, { acknowledged: true }) });
      return done(commit({ templates: replaceIn(data.templates, n) }, 'tpl-save'));
    }

    // ---------- Nguồn tiền ----------
    function sourceRefCount(id) {
      var n = 0;
      data.transactions.forEach(function (t) { if (t.sourceId === id || t.fromSourceId === id || t.toSourceId === id) n++; });
      data.templates.forEach(function (t) { if (t.sourceId === id) n++; });
      data.cardGroups.forEach(function (g) { if (g.paymentSourceId === id || g.primaryCardId === id) n++; });
      return n;
    }
    /** input: {name, kind, cardGroupId?, defaultPayer, openingBalance (string|int), openingAsOf, isSavings} */
    function addSource(input) {
      var e = {};
      var nameErr = domain.validateSourceName(input.name, data.sources, null);
      if (nameErr) e.name = nameErr;
      if (domain.KINDS.indexOf(input.kind) < 0) e.kind = 'Loại không hợp lệ';
      var src = { id: uuid(), name: domain.cleanName(input.name), kind: input.kind, cardGroupId: null, isSavings: !!input.isSavings,
        defaultPayer: domain.PAYERS.indexOf(input.defaultPayer) >= 0 ? input.defaultPayer : null, openingBalance: null, openingAsOf: null,
        isHidden: false, order: data.sources.reduce(function (m, s) { return Math.max(m, s.order); }, 0) + 1, createdAt: nowIso(), updatedAt: nowIso() };
      var newGroup = null;
      if (input.kind === 'card' && input.cardGroupId === '__new') {
        // AC-19.3: thẻ mới vào nhóm mới — tạo cả hai trong một lần ghi.
        var gid = uuid();
        var base = { id: gid, name: '', limit: 0, closingDay: 'end', specialClosingDay: null, specialClosingLabel: null, paymentDay: 27,
          paymentSourceId: 'src-yucho-h', primaryCardId: src.id, opening: { asOf: today(), nextDueDate: null, nextDueAmount: 0, used: 0, available: 0 }, lastReconciliation: null };
        if (!find(data.sources, base.paymentSourceId)) base.paymentSourceId = (data.sources.filter(function (s) { return s.kind !== 'card'; })[0] || {}).id;
        var ng = input.newGroup || {};
        var gr = buildGroup(base, { name: ng.name, limit: ng.limit, closingDay: ng.closingDay, paymentDay: ng.paymentDay, paymentSourceId: ng.paymentSourceId || base.paymentSourceId });
        if (!gr.ok) Object.keys(gr.errors).forEach(function (k) { e['group:' + k] = gr.errors[k]; });
        else { newGroup = gr.value; newGroup.opening.available = newGroup.limit; src.cardGroupId = gid; }
      } else if (input.kind === 'card') {
        if (!find(data.cardGroups, input.cardGroupId)) e.cardGroupId = 'Vui lòng chọn nhóm thẻ';
        src.cardGroupId = input.cardGroupId;
      } else {
        var ob = money.parseOptionalAmount(input.openingBalance);
        if (!ob.ok) e.openingBalance = ob.error; else src.openingBalance = ob.value;
        var dErr = dates.validateTxDate(input.openingAsOf || today(), { now: nowFn() });
        if (dErr) e.openingAsOf = dErr; else src.openingAsOf = input.openingAsOf || today();
      }
      if (Object.keys(e).length) return { ok: false, errors: e };
      var ch = { sources: data.sources.concat([src]) };
      if (newGroup) ch.cardGroups = data.cardGroups.concat([newGroup]);
      return done(commit(ch, 'src-add'), src);
    }
    /** Sửa nguồn (AC-19.2): name, defaultPayer, isHidden, isSavings, openingBalance, openingAsOf. */
    function updateSource(id, input) {
      var old = find(data.sources, id); if (!old) return fail('Nguồn không còn tồn tại.');
      var e = {}, s = Object.assign({}, old, { updatedAt: nowIso() });
      if (input.name !== undefined) {
        var ne = domain.validateSourceName(input.name, data.sources, id); if (ne) e.name = ne; else s.name = domain.cleanName(input.name);
      }
      if (input.defaultPayer !== undefined) s.defaultPayer = domain.PAYERS.indexOf(input.defaultPayer) >= 0 ? input.defaultPayer : null;
      if (input.isHidden !== undefined) {
        if (input.isHidden && data.cardGroups.some(function (g) { return g.paymentSourceId === id || g.primaryCardId === id; })) e.isHidden = 'Nguồn đang là tài khoản trả/thẻ đại diện của nhóm thẻ';
        else s.isHidden = !!input.isHidden;
      }
      if (input.isSavings !== undefined) s.isSavings = !!input.isSavings;
      if (old.kind !== 'card') {
        if (input.openingBalance !== undefined) { var ob = money.parseOptionalAmount(input.openingBalance); if (!ob.ok) e.openingBalance = ob.error; else s.openingBalance = ob.value; }
        if (input.openingAsOf !== undefined) { var de = dates.validateTxDate(input.openingAsOf, { now: nowFn() }); if (de) e.openingAsOf = de; else s.openingAsOf = input.openingAsOf; }
      }
      if (Object.keys(e).length) return { ok: false, errors: e };
      return done(commit({ sources: replaceIn(data.sources, s) }, 'src-update'), s);
    }
    function deleteSource(id) {
      if (sourceRefCount(id) > 0) return fail('Nguồn đã có giao dịch, chỉ ẩn được.');
      return done(commit({ sources: data.sources.filter(function (s) { return s.id !== id; }) }, 'src-delete'));
    }

    // ---------- Nhóm thẻ ----------
    /** Giao dịch của nhóm chưa thuộc hoá đơn đã trả (BR-25). */
    function unpaidGroupTx(groupId) {
      var paid = ledger.paidBillKeys(data), ix = domain.index(data);
      return data.transactions.filter(function (t) {
        if (!t.dueDate) return false;
        var g = domain.groupOfSource(ix, t.sourceId);
        return g && g.id === groupId && !paid[ledger.billKey(groupId, t.dueDate)];
      });
    }
    /** Số giao dịch chưa trả có ngày trừ tiền sẽ đổi khi tính lại. */
    function recalcCount(groupId) {
      var ix = domain.index(data);
      return unpaidGroupTx(groupId).filter(function (t) { return domain.computeDueDate(ix, t, hol()) !== t.dueDate; }).length;
    }
    function recalcDueDates(groupId) {
      var ix = domain.index(data), ids = Object.create(null), ts = nowIso(), n = 0;
      unpaidGroupTx(groupId).forEach(function (t) { ids[t.id] = 1; });
      var txs = data.transactions.map(function (t) {
        if (!ids[t.id]) return t;
        var d = domain.computeDueDate(ix, t, hol());
        if (d === t.dueDate) return t;
        n++; return Object.assign({}, t, { dueDate: d, updatedAt: ts });
      });
      if (!n) return { ok: true, value: 0, errors: {} };
      return done(commit({ transactions: txs }, 'recalc'), n);
    }
    /**
     * Sửa nhóm thẻ (AC-19.2). input chuỗi/số: {name, limit, closingDay ('end'|1..28), specialClosingDay, paymentDay, paymentSourceId,
     *  opening: {asOf, nextDueDate, nextDueAmount, used, available}}
     */
    function updateCardGroup(id, input) {
      var old = find(data.cardGroups, id); if (!old) return fail('Nhóm thẻ không còn tồn tại.');
      var r = buildGroup(old, input);
      if (!r.ok) return r;
      return done(commit({ cardGroups: replaceIn(data.cardGroups, r.value) }, 'grp-update'), r.value);
    }
    function buildGroup(old, input) {
      var e = {}, g = domain.clone(old);
      if (input.name !== undefined) {
        var n = domain.cleanName(input.name);
        if (!domain.textLength(n) || domain.textLength(n) > 30) e.name = 'Tên 1–30 ký tự'; else g.name = n;
      }
      if (input.closingDay !== undefined) {
        var cd = input.closingDay === 'end' ? 'end' : Number(input.closingDay);
        if (!(cd === 'end' || (Number.isInteger(cd) && cd >= 1 && cd <= 28))) e.closingDay = '締め日 từ 1 đến 28 hoặc Cuối tháng'; else g.closingDay = cd;
      }
      if (input.specialClosingDay !== undefined) {
        if (input.specialClosingDay === null || input.specialClosingDay === '') g.specialClosingDay = null;
        else { var sd = Number(input.specialClosingDay); if (!(Number.isInteger(sd) && sd >= 1 && sd <= 28)) e.specialClosingDay = 'Từ 1 đến 28'; else g.specialClosingDay = sd; }
        g.specialClosingLabel = g.specialClosingDay == null ? null : (old.specialClosingLabel || D.SPECIAL_LABEL);
      }
      if (input.paymentDay !== undefined) {
        var pd = Number(input.paymentDay); if (!(Number.isInteger(pd) && pd >= 1 && pd <= 31)) e.paymentDay = 'Ngày trừ tiền từ 1 đến 31'; else g.paymentDay = pd;
      }
      if (input.paymentSourceId !== undefined) {
        var ps = find(data.sources, input.paymentSourceId);
        if (!ps || ps.kind === 'card') e.paymentSourceId = 'Chọn tài khoản trả'; else g.paymentSourceId = ps.id;
      }
      if (input.limit !== undefined) {
        var l = money.parseAmount(input.limit, { min: 1, max: money.MAX_OPENING }); if (!l.ok) e.limit = l.error; else g.limit = l.value;
      }
      if (input.opening) {
        var o = input.opening, no = {};
        var dE = dates.validateTxDate(o.asOf, { now: nowFn() }); if (dE) e.asOf = dE; else no.asOf = o.asOf;
        ['nextDueAmount', 'used', 'available'].forEach(function (k) {
          var a = money.parseOptionalAmount(o[k]); if (!a.ok) e[k] = a.error; else no[k] = a.value;
        });
        if (no.nextDueAmount > 0 || o.nextDueDate) {
          var nd = dates.validatePlanDate(o.nextDueDate); if (nd) e.nextDueDate = nd; else no.nextDueDate = o.nextDueDate;
        } else no.nextDueDate = o.nextDueDate || null;
        if (!e.limit && !e.used && !e.available && !e.nextDueAmount) {
          var oe = domain.validateCardOpening({ limit: g.limit, used: no.used, available: no.available, nextDueAmount: no.nextDueAmount });
          Object.keys(oe).forEach(function (k) { e[k] = oe[k]; });
        }
        g.opening = no;
      } else if (input.limit !== undefined && !e.limit) {
        // đổi hạn mức: giữ Đã dùng, tính lại Còn lại để BR-31 vẫn đúng
        g.opening = Object.assign({}, g.opening, { available: Math.max(0, g.limit - g.opening.used) });
        if (g.opening.used > g.limit) e.limit = 'Hạn mức nhỏ hơn Đã dùng đầu kỳ (' + money.formatYen(g.opening.used) + ')';
      }
      if (Object.keys(e).length) return { ok: false, errors: e };
      return { ok: true, value: g };
    }
    function reconcile(groupId, enteredAvailable) {
      var g = find(data.cardGroups, groupId); if (!g) return fail('Nhóm thẻ không còn tồn tại.');
      var a = money.parseAmount(enteredAvailable, { min: 0, max: money.MAX_OPENING });
      if (!a.ok) return fail(a.error, 'enteredAvailable');
      var n = Object.assign({}, g, { lastReconciliation: { enteredAvailable: a.value, enteredAt: nowIso() } });
      return done(commit({ cardGroups: replaceIn(data.cardGroups, n) }, 'reconcile'), n);
    }

    /**
     * Cài đặt ban đầu (US-01). s: { asOf, balances: {sourceId: string}, groups: {groupId: {limit, nextDueAmount, nextDueDate, used, available}}, complete: bool }
     * Kiểm tra hết rồi ghi một lần.
     */
    function applySetup(s) {
      var e = {}, sources = data.sources.slice(), groups = data.cardGroups.slice();
      var asOf = s.asOf || today();
      var dE = dates.validateTxDate(asOf, { now: nowFn() }); if (dE) e.asOf = dE;
      Object.keys(s.balances || {}).forEach(function (id) {
        var a = money.parseOptionalAmount(s.balances[id]);
        if (!a.ok) { e['bal:' + id] = a.error; return; }
        sources = sources.map(function (x) { return x.id === id && x.kind !== 'card' ? Object.assign({}, x, { openingBalance: a.value, openingAsOf: asOf, updatedAt: nowIso() }) : x; });
      });
      Object.keys(s.groups || {}).forEach(function (id) {
        var g = find(groups, id); if (!g) return;
        var gi = s.groups[id];
        var r = buildGroup(g, { limit: gi.limit, opening: { asOf: asOf, nextDueDate: gi.nextDueDate, nextDueAmount: gi.nextDueAmount, used: gi.used, available: gi.available } });
        if (!r.ok) { Object.keys(r.errors).forEach(function (k) { e[id + ':' + k] = r.errors[k]; }); return; }
        groups = replaceIn(groups, r.value);
      });
      if (Object.keys(e).length) return { ok: false, errors: e };
      var changes = { sources: sources, cardGroups: groups };
      if (s.complete) changes.settings = Object.assign({}, data.settings, { setupCompletedAt: nowIso() });
      return done(commit(changes, 'setup'));
    }

    // ---------- Danh mục ----------
    function countByCategory() {
      var m = Object.create(null);
      data.transactions.forEach(function (t) { if (t.categoryId) m[t.categoryId] = (m[t.categoryId] || 0) + 1; });
      data.templates.forEach(function (t) { m[t.categoryId] = (m[t.categoryId] || 0); });
      return m;
    }
    function categoryInUse(id) {
      return data.transactions.some(function (t) { return t.categoryId === id; }) || data.templates.some(function (t) { return t.categoryId === id; });
    }
    function addCategory(input) {
      var e = domain.validateCategoryInput(input, data.categories, null);
      if (input.type !== 'expense' && input.type !== 'income') e.type = 'Loại không hợp lệ';
      if (Object.keys(e).length) return { ok: false, errors: e };
      var seg = input.book === 'business' ? input.segment : null;
      var maxOrder = 0;
      data.categories.forEach(function (c) { if (c.type === input.type && c.book === input.book && (c.segment || null) === seg) maxOrder = Math.max(maxOrder, c.order); });
      var ts = nowIso();
      var c = { id: uuid(), type: input.type, book: input.book, segment: seg, name: domain.cleanName(input.name), icon: input.icon, color: input.color,
        isSystem: false, isHidden: false, order: maxOrder + 1, createdAt: ts, updatedAt: ts };
      return done(commit({ categories: data.categories.concat([c]) }, 'cat-add'), c);
    }
    function updateCategory(id, input) {
      var old = find(data.categories, id); if (!old) return fail('Danh mục không còn tồn tại.');
      var merged = { type: old.type, book: old.book, segment: old.segment, name: old.isSystem ? old.name : input.name, icon: input.icon, color: input.color };
      var e = domain.validateCategoryInput(merged, data.categories, id);
      if (Object.keys(e).length) return { ok: false, errors: e };
      var c = Object.assign({}, old, { name: domain.cleanName(merged.name), icon: input.icon, color: input.color, updatedAt: nowIso() });
      return done(commit({ categories: replaceIn(data.categories, c) }, 'cat-update'), c);
    }
    function setCategoryHidden(id, hidden) {
      var old = find(data.categories, id); if (!old) return fail('Danh mục không còn tồn tại.');
      if (old.isSystem) return fail('Không ẩn được danh mục hệ thống.');
      return done(commit({ categories: replaceIn(data.categories, Object.assign({}, old, { isHidden: !!hidden, updatedAt: nowIso() })) }, 'cat-update'));
    }
    function deleteCategory(id) {
      var old = find(data.categories, id); if (!old) return fail('Danh mục không còn tồn tại.');
      if (old.isSystem) return fail('Không xoá được danh mục hệ thống.');
      if (categoryInUse(id)) return fail('Danh mục đã có giao dịch, chỉ ẩn được.');
      return done(commit({ categories: data.categories.filter(function (c) { return c.id !== id; }) }, 'cat-delete'));
    }

    // ---------- Hàng VN: hàng chờ gửi, gửi hàng, đợt (v2.4: US-16, BR-15, BR-55) ----------
    function batchFields(input, selfId, e) {
      var out = {};
      if (input.name !== undefined) { var ne = domain.validateBatchName(input.name, data.batches, selfId); if (ne) e.name = ne; else out.name = domain.cleanName(input.name); }
      if (input.shipDate !== undefined) { var de = dates.validateTxDate(input.shipDate, { now: nowFn(), allowFuture: false }); if (de) e.shipDate = de; else out.shipDate = input.shipDate; }
      if (input.note !== undefined) { var n = domain.cleanText(input.note); if (domain.textLength(n) > 200) e.note = 'Ghi chú tối đa 200 ký tự'; else out.note = n; }
      return out;
    }
    /** Tên đợt mặc định "Đợt dd/MM/yyyy", trùng thì thêm " (2)", " (3)"… (AC-16.4). */
    function defaultBatchName(shipDate, selfId) {
      var base = 'Đợt ' + dates.formatDate(shipDate), name = base, i = 2;
      while (domain.validateBatchName(name, data.batches, selfId)) name = base + ' (' + i++ + ')';
      return name;
    }
    function pendingIds(ids) {
      var bad = (ids || []).filter(function (id) { var t = getTransaction(id); return !t || !domain.isPendingVn(t); });
      return bad.length ? null : ids;
    }
    /**
     * "Gửi hàng" (AC-16.4): nguyên tử — tạo đợt Đã gửi, gán đợt cho các dòng đã tick, tạo Chi "Gửi hàng về VN" nếu có phí.
     * input {transactionIds, shipDate, name, note, fee, feeSourceId, payer}
     */
    function shipGoods(input) {
      var e = {}, ids = input.transactionIds || [];
      if (!ids.length) e._ = 'Chọn ít nhất một món để gửi';
      else if (!pendingIds(ids)) e._ = 'Có món không còn ở Hàng chờ gửi, hãy mở lại màn Gửi hàng.';
      var f = batchFields({ name: input.name, shipDate: input.shipDate, note: input.note || '' }, null, e);
      var ts = nowIso(), b = { id: uuid(), name: f.name, shipDate: f.shipDate, status: 'shipped', closing: null, note: f.note || '', createdAt: ts, updatedAt: ts };
      var feeTx = null, hasFee = input.fee != null && String(input.fee).trim() !== '';
      if (hasFee && !e.shipDate) {
        var v = domain.validateTransaction({ type: 'expense', amount: input.fee, date: input.shipDate, sourceId: input.feeSourceId, categoryId: 'cat-vn-ship-vn',
          book: 'business', segment: 'vn', payer: input.payer || pkPayer(input.feeSourceId), batchId: b.id, store: '', note: '' },
          Object.assign({}, data, { batches: data.batches.concat([b]) }), { now: nowFn(), holidays: hol() });
        if (!v.ok) { if (v.errors.amount) e.fee = v.errors.amount; if (v.errors.sourceId) e.feeSourceId = v.errors.sourceId; if (v.errors.payer) e.payer = v.errors.payer; if (!e.fee && !e.feeSourceId && !e.payer) e._ = v.errors[Object.keys(v.errors)[0]]; }
        else feeTx = Object.assign({ id: uuid() }, v.value, { occurrenceId: null, billPayment: null, createdAt: ts, updatedAt: ts });
      }
      if (Object.keys(e).length) return { ok: false, errors: e };
      var set = Object.create(null); ids.forEach(function (id) { set[id] = 1; });
      var txs = data.transactions.map(function (t) { return set[t.id] ? Object.assign({}, t, { batchId: b.id, updatedAt: ts }) : t; });
      if (feeTx) txs = txs.concat([feeTx]);
      var changes = { batches: data.batches.concat([b]), transactions: txs };
      if (feeTx) changes.settings = rememberSettings(feeTx);
      return done(commit(changes, 'batch-ship'), b);
    }
    /** AC-16.6: thêm các dòng chờ gửi vào đợt (Đã gửi hoặc Đã chốt — UI cảnh báo AC-16.8). */
    function addToBatch(batchId, ids) {
      if (!find(data.batches, batchId)) return fail('Đợt không còn tồn tại.');
      if (!ids || !ids.length) return fail('Chọn ít nhất một món');
      if (!pendingIds(ids)) return fail('Có món không còn ở Hàng chờ gửi.');
      var set = Object.create(null), ts = nowIso(); ids.forEach(function (id) { set[id] = 1; });
      return done(commit({ transactions: data.transactions.map(function (t) { return set[t.id] ? Object.assign({}, t, { batchId: batchId, updatedAt: ts }) : t; }) }, 'batch-items'));
    }
    /** AC-16.7: gỡ dòng khỏi đợt → về Hàng chờ gửi (không xoá giao dịch). */
    function removeFromBatch(txId) {
      var t = getTransaction(txId);
      if (!t || !t.batchId) return fail('Giao dịch không thuộc đợt nào.');
      return done(commit({ transactions: replaceIn(data.transactions, Object.assign({}, t, { batchId: null, updatedAt: nowIso() })) }, 'batch-items'));
    }
    /** AC-16.9: huỷ đợt Đã gửi — mọi giao dịch về chờ gửi, xoá đợt (nguyên tử). */
    function cancelBatch(id) {
      var old = find(data.batches, id); if (!old) return fail('Đợt không còn tồn tại.');
      if (old.status !== 'shipped') return fail('Chỉ huỷ được đợt Đã gửi; đợt Đã chốt phải Mở lại trước.');
      var ts = nowIso();
      return done(commit({ batches: data.batches.filter(function (b) { return b.id !== id; }),
        transactions: data.transactions.map(function (t) { return t.batchId === id ? Object.assign({}, t, { batchId: null, updatedAt: ts }) : t; }) }, 'batch-cancel'), old);
    }
    function updateBatch(id, input) {
      var old = find(data.batches, id); if (!old) return fail('Đợt không còn tồn tại.');
      var e = {}, f = batchFields(input, id, e);
      if (Object.keys(e).length) return { ok: false, errors: e };
      var b = Object.assign({}, old, f, { updatedAt: nowIso() });
      return done(commit({ batches: replaceIn(data.batches, b) }, 'batch-update'), b);
    }
    /** Đã gửi → Đã chốt (AC-17.1…17.3). */
    function closeBatch(id, input) {
      var old = find(data.batches, id); if (!old) return fail('Đợt không còn tồn tại.');
      if (old.status !== 'shipped') return fail('Chỉ đợt Đã gửi mới chốt được.');
      var v = domain.validateBatchClosing(input, { now: nowFn() });
      if (!v.ok) return v;
      var b = Object.assign({}, old, { status: 'closed', closing: v.value, updatedAt: nowIso() });
      return done(commit({ batches: replaceIn(data.batches, b), settings: Object.assign({}, data.settings, { lastExchangeRate: v.value.exchangeRate }) }, 'batch-close'), b);
    }
    /** Mở lại Đã chốt → Đã gửi, giữ số liệu chốt (BR-55). */
    function reopenBatch(id) {
      var old = find(data.batches, id); if (!old || old.status !== 'closed') return fail('Chỉ mở lại được đợt Đã chốt.');
      return done(commit({ batches: replaceIn(data.batches, Object.assign({}, old, { status: 'shipped', updatedAt: nowIso() })) }, 'batch-update'));
    }
    function deleteBatch(id) {
      if (data.transactions.some(function (t) { return t.batchId === id; })) return fail('Đợt đã có giao dịch, không xoá được.');
      return done(commit({ batches: data.batches.filter(function (b) { return b.id !== id; }) }, 'batch-delete'));
    }

    // ---------- Pokemon (V1.1: US-30…US-33) ----------
    function getPokemonItem(id) { return find(data.pokemonItems || [], id); }
    function pkPayer(sourceId) { var s = find(data.sources, sourceId); return (s && s.defaultPayer) || data.settings.lastUsedPayer || 'husband'; }
    function pkInput(input) { return Object.assign({}, input, { payer: input.payer || pkPayer(input.sourceId) }); }
    /** Dựng giao dịch gắn với món (sổ Kinh doanh – Pokemon), đã kiểm tra theo BR-12…BR-16, có dueDate nếu nguồn là thẻ. */
    function pkTx(item, fields) {
      var input = Object.assign({ type: 'expense', book: 'business', segment: 'pokemon', payer: item.payer || pkPayer(fields.sourceId), rakutenMarket: false,
        store: '', note: item.name, pokemonItemId: item.id }, fields);
      var v = domain.validateTransaction(input, data, { now: nowFn(), holidays: hol() });
      if (!v.ok) return v;
      var ts = nowIso();
      return { ok: true, value: Object.assign({ id: uuid() }, v.value, { occurrenceId: null, billPayment: null, pokemonItemId: item.id, createdAt: ts, updatedAt: ts }) };
    }
    function pkList() { return data.pokemonItems || []; }
    /** Thứ tự trường cố định như file xuất (round-trip giống hệt, AC-20.4). */
    function pkOrder(o) { var x = {}; domain.PK_FIELDS.forEach(function (k) { x[k] = o[k] === undefined ? null : o[k]; }); return x; }

    /** Giao dịch "Mua" (AC-32.2): nguồn/cờ 楽天市場/người chi lấy từ món; số tiền = giá thực tế (mặc định giá món). */
    function pkBuyTx(item, date, actual) {
      var dErr = dates.validateTxDate(date, { now: nowFn() });
      if (dErr) return fail(dErr, 'date');
      var amt = actual == null || actual === '' ? item.amount : actual;
      if (typeof amt === 'string') { var p = money.parseAmount(amt); if (!p.ok) return fail(p.error, 'amount'); amt = p.value; }
      return pkTx(item, { amount: amt, date: date, sourceId: item.sourceId, rakutenMarket: item.rakutenMarket, categoryId: 'cat-pk-buy' });
    }

    /** AC-30.2/30.3. input {name, kind, amount, sourceId, rakutenMarket, payer, resultDate, expectedArrivalDate, note, receivedNow, receivedDate}. */
    function addPokemonItem(input) {
      input = pkInput(input);
      var v = domain.validatePokemonItem(input, data, { now: nowFn() });
      if (!v.ok) return v;
      var ts = nowIso(), received = input.kind === 'purchase' && !!input.receivedNow;
      var item = Object.assign({ id: uuid() }, v.value, {
        status: input.kind === 'lottery' ? 'awaiting_result' : (received ? 'in_stock' : 'awaiting_delivery'),
        arrivedDate: null, purchaseTransactionId: null, sale: null, createdAt: ts, updatedAt: ts });
      if (item.kind === 'lottery') item.expectedArrivalDate = null;
      var changes = {};
      if (received) {
        var d = input.receivedDate || today();
        var t = pkBuyTx(item, d, null);
        if (!t.ok) return t.errors && t.errors.date ? fail(t.errors.date, 'receivedDate') : t;
        item.arrivedDate = d; item.purchaseTransactionId = t.value.id; item.expectedArrivalDate = null;
        changes.transactions = data.transactions.concat([t.value]);
      }
      item = pkOrder(item);
      changes.pokemonItems = pkList().concat([item]);
      return done(commit(changes, 'pk-add'), item);
    }

    /** Sửa món: đang chờ thì sửa mọi thông tin; đã về/đã bán/trượt chỉ sửa tên và ghi chú (số tiền đã nằm trong giao dịch). */
    function updatePokemonItem(id, input) {
      var old = getPokemonItem(id);
      if (!old) return fail('Món không còn tồn tại.');
      var pending = old.status === 'awaiting_result' || old.status === 'awaiting_delivery';
      var inp = pending ? pkInput(Object.assign({}, input, { kind: old.kind }))
        : Object.assign({}, old, { name: input.name, note: input.note });
      var v = domain.validatePokemonItem(inp, data, { now: nowFn(), original: old });
      if (!v.ok) return v;
      var item = Object.assign({}, old, pending ? v.value : { name: v.value.name, note: v.value.note }, { updatedAt: nowIso() });
      if (item.kind === 'lottery' && old.status === 'awaiting_result') item.expectedArrivalDate = null;
      var changes = { pokemonItems: replaceIn(pkList(), pkOrder(item)) };
      if (!pending && item.name !== old.name) {                 // giữ ghi chú giao dịch = tên món nếu người dùng chưa sửa
        changes.transactions = data.transactions.map(function (t) { return t.pokemonItemId === id && t.note === old.name ? Object.assign({}, t, { note: item.name }) : t; });
      }
      return done(commit(changes, 'pk-update'), item);
    }

    function deletePokemonItem(id) {
      var old = getPokemonItem(id);
      if (!old) return fail('Món không còn tồn tại.');
      return done(commit({ pokemonItems: pkList().filter(function (p) { return p.id !== id; }),
        transactions: data.transactions.filter(function (t) { return t.pokemonItemId !== id; }) }, 'pk-delete'), old);
    }

    /** AC-31.2/31.3: Trúng (bắt buộc ngày dự kiến về) → Chờ giao, vẫn giữ hạn mức; Trượt → Trượt, trả hạn mức. */
    function setLotteryResult(id, won, expectedArrivalDate, opts) {
      opts = opts || {};
      var old = getPokemonItem(id);
      if (!old || old.kind !== 'lottery' || old.status !== 'awaiting_result') return fail('Món không ở trạng thái Chờ kết quả.');
      var item = Object.assign({}, old, { updatedAt: nowIso() });
      if (won && opts.receivedNow) {                               // Trúng + đã nhận hàng luôn → thẳng Tồn kho
        var t = pkBuyTx(old, opts.receivedDate || today(), opts.actualAmount);
        if (!t.ok) return t;
        item.status = 'in_stock'; item.arrivedDate = t.value.date; item.purchaseTransactionId = t.value.id; item.expectedArrivalDate = null;
        return done(commit({ transactions: data.transactions.concat([t.value]), pokemonItems: replaceIn(pkList(), pkOrder(item)) }, 'pk-result'), item);
      }
      if (won) {
        var err = dates.validatePlanDate(expectedArrivalDate);
        if (!err && expectedArrivalDate < today()) err = 'Ngày dự kiến hàng về phải từ hôm nay trở đi';
        if (!err && expectedArrivalDate > dates.MAX_PLAN_DATE) err = 'Ngày tối đa là 31/12/2030';
        if (err) return fail(err === 'Vui lòng chọn ngày' ? 'Vui lòng chọn ngày dự kiến hàng về' : err, 'expectedArrivalDate');
        item.status = 'awaiting_delivery'; item.expectedArrivalDate = expectedArrivalDate;
      } else item.status = 'lost';
      return done(commit({ pokemonItems: replaceIn(pkList(), pkOrder(item)) }, 'pk-result'), item);
    }

    /** Hoàn tác Trượt → Chờ kết quả (bấm nhầm). */
    function undoLost(id) {
      var old = getPokemonItem(id);
      if (!old || old.status !== 'lost') return fail('Món không ở trạng thái Trượt.');
      return done(commit({ pokemonItems: replaceIn(pkList(), pkOrder(Object.assign({}, old, { status: 'awaiting_result', updatedAt: nowIso() }))) }, 'pk-undo'));
    }

    /** AC-32.2: Đã về → giao dịch Chi "Mua" ngày date (ngày thẻ ghi nhận), món vào Tồn kho, hết giữ hạn mức. */
    function markArrived(id, date, actualAmount) {
      var old = getPokemonItem(id);
      if (!old || old.status !== 'awaiting_delivery') return fail('Món không ở trạng thái Chờ giao.');
      var t = pkBuyTx(old, date, actualAmount);
      if (!t.ok) return t;
      var item = Object.assign({}, old, { status: 'in_stock', arrivedDate: date, purchaseTransactionId: t.value.id, updatedAt: nowIso() });
      return done(commit({ transactions: data.transactions.concat([t.value]), pokemonItems: replaceIn(pkList(), pkOrder(item)) }, 'pk-arrive'), item);
    }

    /** AC-32.3: Chưa về → ngày dự kiến mới (> hôm nay). */
    function postponeArrival(id, date) {
      var old = getPokemonItem(id);
      if (!old || old.status !== 'awaiting_delivery') return fail('Món không ở trạng thái Chờ giao.');
      var err = dates.validatePlanDate(date);
      if (!err && date <= today()) err = 'Ngày dự kiến mới phải sau hôm nay';
      if (!err && date > dates.MAX_PLAN_DATE) err = 'Ngày tối đa là 31/12/2030';
      if (err) return fail(err, 'date');
      return done(commit({ pokemonItems: replaceIn(pkList(), pkOrder(Object.assign({}, old, { expectedArrivalDate: date, updatedAt: nowIso() }))) }, 'pk-postpone'));
    }

    /** Hoàn tác "Đã về": xoá giao dịch mua, món về Chờ giao (giữ hạn mức lại). */
    function undoArrival(id) {
      var old = getPokemonItem(id);
      if (!old || old.status !== 'in_stock') return fail('Món không ở trạng thái Tồn kho.');
      var item = Object.assign({}, old, { status: 'awaiting_delivery', expectedArrivalDate: today(),   // AC-32.4
        arrivedDate: null, purchaseTransactionId: null, updatedAt: nowIso() });
      return done(commit({ transactions: data.transactions.filter(function (t) { return t.id !== old.purchaseTransactionId; }),
        pokemonItems: replaceIn(pkList(), pkOrder(item)) }, 'pk-undo'), item);
    }

    /** AC-33.1/33.2: Đã bán → Thu "Bán" + Chi "Phí sàn" + Chi "Ship" (bỏ dòng = 0), cùng ngày, nguồn nhận tiền. */
    function sellPokemonItem(id, input) {
      var old = getPokemonItem(id);
      if (!old || old.status !== 'in_stock') return fail('Món không ở trạng thái Tồn kho.');
      var v = domain.validatePokemonSale(input, data, { now: nowFn(), item: old });
      if (!v.ok) return v;
      var s = v.value, txs = [];
      var lines = [['income', s.price, 'cat-pk-sale'], ['expense', s.fee, 'cat-pk-fee'], ['expense', s.shipping, 'cat-pk-ship']];
      for (var i = 0; i < lines.length; i++) {
        if (!lines[i][1]) continue;
        var t = pkTx(old, { type: lines[i][0], amount: lines[i][1], date: s.date, sourceId: s.sourceId, categoryId: lines[i][2] });
        if (!t.ok) return t;
        txs.push(t.value);
      }
      var item = Object.assign({}, old, { status: 'sold', updatedAt: nowIso(),
        sale: { date: s.date, sourceId: s.sourceId, transactionIds: txs.map(function (t) { return t.id; }) } });
      return done(commit({ transactions: data.transactions.concat(txs), pokemonItems: replaceIn(pkList(), pkOrder(item)),
        settings: Object.assign({}, data.settings, { lastSaleSourceId: s.sourceId }) }, 'pk-sell'), item);
    }

    /** Hoàn tác "Đã bán": xoá các giao dịch bán, món về Tồn kho. */
    function undoSale(id) {
      var old = getPokemonItem(id);
      if (!old || old.status !== 'sold' || !old.sale) return fail('Món không ở trạng thái Đã bán.');
      var ids = Object.create(null); old.sale.transactionIds.forEach(function (x) { ids[x] = 1; });
      var item = Object.assign({}, old, { status: 'in_stock', sale: null, updatedAt: nowIso() });
      return done(commit({ transactions: data.transactions.filter(function (t) { return !ids[t.id]; }), pokemonItems: replaceIn(pkList(), pkOrder(item)) }, 'pk-undo'), item);
    }

    // ---------- Sao lưu / khôi phục / đặt lại ----------
    function exportBackup() {
      var now = nowFn(), ts = now.toISOString();
      var settings = Object.assign({}, data.settings, { lastExportAt: ts });
      var out = Object.assign({ app: D.APP_ID, schemaVersion: D.SCHEMA_VERSION, exportedAt: ts }, domain.normalizeDataset(Object.assign({}, data, { settings: settings })));
      out.app = D.APP_ID; out.schemaVersion = D.SCHEMA_VERSION;
      var ordered = { app: out.app, schemaVersion: out.schemaVersion, exportedAt: ts, settings: out.settings, sources: out.sources, cardGroups: out.cardGroups,
        categories: out.categories, transactions: out.transactions, templates: out.templates, occurrences: out.occurrences, batches: out.batches, pokemonItems: out.pokemonItems };
      var json = JSON.stringify(ordered, null, 2);
      commit({ settings: settings }, 'export');
      return { json: json, filename: 'so-thu-chi-' + dates.fileStamp(now) + '.json' };
    }
    function replaceAll(dataset) { return commit(dataset, 'import'); }
    function resetAll() {
      var fresh = D.emptyDataset(nowIso(), today());
      var r = storage.save(fresh);
      if (!r.ok) return fail(r.error);
      data = fresh; emit('reset');
      return { ok: true };
    }
    function setSetting(key, value) {
      var s = Object.assign({}, data.settings); s[key] = value;
      return commit({ settings: s }, 'settings');
    }
    /** AC-33.7: tỷ lệ phí sàn mặc định, nhập % số nguyên 0–50; lưu dạng 0–0.5. */
    function setMarketplaceFeeRate(percent) {
      var t = String(percent == null ? '' : percent).trim();
      if (!/^[0-9]{1,2}$/.test(t) || Number(t) > 50) return fail('Tỷ lệ phí sàn là số nguyên từ 0 đến 50 (%)', 'rate');
      var r = commit({ settings: Object.assign({}, data.settings, { defaultMarketplaceFeeRate: Number(t) / 100 }) }, 'settings');
      return r.ok ? { ok: true, value: Number(t) / 100, errors: {} } : r;
    }
    function reloadFrom(dataset) { data = dataset; emit('external'); }

    return {
      initError: initError,
      onChange: function (fn) { listeners.push(fn); },
      getData: function () { return data; },
      settings: function () { return data.settings; },
      now: nowFn, today: today,
      getTransaction: getTransaction, addTransaction: addTransaction, updateTransaction: updateTransaction, deleteTransaction: deleteTransaction,
      getPokemonItem: getPokemonItem, addPokemonItem: addPokemonItem, updatePokemonItem: updatePokemonItem, deletePokemonItem: deletePokemonItem,
      setLotteryResult: setLotteryResult, undoLost: undoLost, markArrived: markArrived, postponeArrival: postponeArrival, undoArrival: undoArrival,
      sellPokemonItem: sellPokemonItem, undoSale: undoSale, setMarketplaceFeeRate: setMarketplaceFeeRate,
      payBill: payBill, skipOccurrence: skipOccurrence, saveTemplate: saveTemplate, setTemplateActive: setTemplateActive,
      deleteTemplate: deleteTemplate, acknowledgePriceChange: acknowledgePriceChange,
      sourceRefCount: sourceRefCount, addSource: addSource, updateSource: updateSource, deleteSource: deleteSource,
      updateCardGroup: updateCardGroup, recalcCount: recalcCount, recalcDueDates: recalcDueDates, reconcile: reconcile, applySetup: applySetup,
      countByCategory: countByCategory, categoryInUse: categoryInUse, addCategory: addCategory, updateCategory: updateCategory,
      setCategoryHidden: setCategoryHidden, deleteCategory: deleteCategory,
      shipGoods: shipGoods, defaultBatchName: defaultBatchName, addToBatch: addToBatch, removeFromBatch: removeFromBatch, cancelBatch: cancelBatch, updateBatch: updateBatch, closeBatch: closeBatch, reopenBatch: reopenBatch, deleteBatch: deleteBatch,
      exportBackup: exportBackup, replaceAll: replaceAll, resetAll: resetAll, setSetting: setSetting, reloadFrom: reloadFrom
    };
  }

  ET.repository = { createRepository: createRepository, uuid: uuid };
})(window.ET = window.ET || {});
