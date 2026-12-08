/* domain.js — Luật nghiệp vụ v2 THUẦN (không DOM). Validate (BR-01…BR-17, BR-31, BR-56, BR-60…BR-62),
 * văn bản (BR-06, BR-08), sắp xếp (BR-07), chuẩn hoá dataset (§8). */
(function (ET) {
  'use strict';
  var money = ET.money, dates = ET.dates, billing = ET.billing, D = ET.defaults;

  var LIMITS = { note: 200, store: 50, name: 30, batch: 40, template: 40, pokemon: 60, product: 60, icon: 16 };
  var MAX_QTY = 9999;
  var VN_GOODS_CATEGORY = 'cat-vn-purchase';   // BR-65: dòng hàng
  var TYPES = ['expense', 'income', 'transfer'];
  var TYPE_LABEL = { expense: 'Chi', income: 'Thu', transfer: 'Chuyển' };
  var PAYERS = ['husband', 'wife'];
  var PAYER_LABEL = { husband: 'Chồng', wife: 'Vợ' };
  var KINDS = ['bank', 'cash', 'ewallet', 'card', 'investment', 'other'];
  var KIND_LABEL = { bank: 'Ngân hàng', cash: 'Tiền mặt', ewallet: 'Ví điện tử', card: 'Thẻ credit', investment: 'Đầu tư', other: 'Khác' };
  var FREQS = ['monthly', 'bimonthly', 'even_months'];
  var BATCH_STATUS = ['shipped', 'closed'];                       // BR-55 (v2.4): bỏ collecting
  var BATCH_LABEL = { shipped: 'Đã gửi', closed: 'Đã chốt' };
  var PK_KINDS = ['lottery', 'purchase'];
  var PK_STATUS = ['awaiting_result', 'lost', 'awaiting_delivery', 'in_stock', 'sold'];
  var PK_KIND_LABEL = { lottery: '抽選', purchase: 'Mua hàng' };
  var PK_LABEL = { awaiting_result: 'Chờ kết quả', lost: 'Trượt', awaiting_delivery: 'Chờ giao', in_stock: 'Tồn kho', sold: 'Đã bán' };

  // ---------- Văn bản ----------
  function nfc(s) { return String(s == null ? '' : s).normalize('NFC'); }
  function textLength(s) { return Array.from(nfc(s)).length; }
  function truncate(s, n) { var a = Array.from(String(s)); return a.length > n ? a.slice(0, n).join('') : String(s); }
  function cleanText(s) { return nfc(s).trim(); }
  function cleanName(s) { return nfc(s).trim().replace(/\s+/g, ' '); }
  function nameKey(s) { return cleanName(s).toLocaleLowerCase('vi'); }
  function foldText(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
  }
  /** AC-21.1: 'XOA' sau trim, không phân biệt hoa thường/dấu. */
  function matchesConfirmWord(input, word) { return foldText(String(input || '').trim()) === foldText(word); }
  /** BR-61: chuỗi ≥ 12 chữ số liên tiếp (bỏ qua khoảng trắng/gạch). */
  function looksLikeCardNumber(s) { return /\d{12,}/.test(String(s || '').replace(/[\s-]/g, '')); }
  function isIso(s) { return typeof s === 'string' && !isNaN(Date.parse(s)) && /^\d{4}-\d{2}-\d{2}T/.test(s); }
  function isInt(n) { return typeof n === 'number' && Number.isInteger(n); }
  function inRange(n, a, b) { return isInt(n) && n >= a && n <= b; }

  // ---------- Index ----------
  function mapBy(list) {
    var m = Object.create(null);
    (list || []).forEach(function (x) { if (x && typeof x.id === 'string') m[x.id] = x; });
    return m;
  }
  function index(data) {
    return { sources: mapBy(data.sources), groups: mapBy(data.cardGroups), categories: mapBy(data.categories),
      batches: mapBy(data.batches), templates: mapBy(data.templates), transactions: mapBy(data.transactions), pokemonItems: mapBy(data.pokemonItems || []) };
  }
  function isCardSource(src) { return !!src && src.kind === 'card'; }
  function groupOfSource(ix, sourceId) {
    var s = ix.sources[sourceId];
    return s && s.kind === 'card' ? ix.groups[s.cardGroupId] || null : null;
  }
  /** Giao dịch có ngày trừ tiền thẻ không (Chi hoặc Thu/hoàn tiền trên thẻ). */
  function needsDueDate(ix, tx) {
    return (tx.type === 'expense' || tx.type === 'income') && isCardSource(ix.sources[tx.sourceId]);
  }
  /** Tính snapshot dueDate (BR-25). */
  function computeDueDate(ix, tx, holidays) {
    if (!needsDueDate(ix, tx)) return null;
    var g = groupOfSource(ix, tx.sourceId);
    return billing.billingFor(g, tx.date, !!tx.rakutenMarket, holidays).dueDate;
  }
  /** Mốc đầu kỳ của nguồn (BR-30): tài khoản dùng openingAsOf, thẻ dùng mốc của nhóm. */
  function openingAsOfFor(ix, sourceId) {
    var s = ix.sources[sourceId];
    if (!s) return null;
    if (s.kind === 'card') { var g = ix.groups[s.cardGroupId]; return g && g.opening ? g.opening.asOf : null; }
    return s.openingAsOf;
  }

  // ---------- Giao dịch ----------
  var TX_FIELDS = ['id', 'type', 'amount', 'date', 'sourceId', 'fromSourceId', 'toSourceId', 'categoryId', 'book', 'segment', 'payer',
    'rakutenMarket', 'dueDate', 'batchId', 'productName', 'quantity', 'store', 'note', 'occurrenceId', 'billPayment', 'pokemonItemId', 'createdAt', 'updatedAt'];

  /**
   * Kiểm tra + chuẩn hoá giao dịch. input có thể chứa amount dạng chuỗi (form).
   * opts: { mode: 'form'|'import', original (tx cũ khi sửa), now (Date), holidays }
   * @returns {{ok, value, errors: {field: msg}}} value chưa có id/createdAt/updatedAt; dueDate được tính lại (form) hoặc giữ (import).
   */
  function validateTransaction(input, data, opts) {
    opts = opts || {};
    var ix = opts.ix || index(data);
    var mode = opts.mode || 'form', orig = opts.original || null, imp = mode === 'import';
    var e = {};
    var v = { type: input.type, amount: null, date: input.date, sourceId: null, fromSourceId: null, toSourceId: null, categoryId: null,
      book: null, segment: null, payer: null, rakutenMarket: false, dueDate: null, batchId: null, productName: '', quantity: null,
      store: cleanText(input.store), note: cleanText(input.note), occurrenceId: input.occurrenceId || null,
      billPayment: null, pokemonItemId: input.pokemonItemId || null };

    if (TYPES.indexOf(input.type) < 0) { e.type = 'Loại giao dịch không hợp lệ'; return { ok: false, errors: e }; }
    var a = money.parseAmount(input.amount);
    if (!a.ok) e.amount = a.error; else v.amount = a.value;

    var dateChanged = !orig || orig.date !== input.date;
    var dErr = imp ? (dates.isValidISODate(input.date) ? null : 'Ngày không hợp lệ')
      : dates.validateTxDate(input.date, { allowFuture: !dateChanged, now: opts.now });
    if (!imp && !dateChanged) dErr = dates.isValidISODate(input.date) ? null : 'Ngày không hợp lệ'; // BR-04: giữ nguyên ngày cũ
    if (dErr) e.date = dErr;

    if (textLength(v.store) > LIMITS.store) e.store = 'Cửa hàng tối đa ' + LIMITS.store + ' ký tự';
    if (textLength(v.note) > LIMITS.note) e.note = 'Ghi chú tối đa ' + LIMITS.note + ' ký tự';

    function usable(id, field, wasId) {
      var s = ix.sources[id];
      if (!id || !s) { e[field] = 'Vui lòng chọn nguồn tiền'; return null; }
      if (!imp && s.isHidden && id !== wasId) { e[field] = 'Nguồn tiền đang ẩn'; return null; }
      return s;
    }

    if (input.type === 'transfer') {
      var from = usable(input.fromSourceId, 'fromSourceId', orig && orig.fromSourceId);
      var to = usable(input.toSourceId, 'toSourceId', orig && orig.toSourceId);
      v.fromSourceId = input.fromSourceId || null; v.toSourceId = input.toSourceId || null;
      var bp = input.billPayment;
      if (bp) {
        var g = bp && ix.groups[bp.cardGroupId];
        if (!g || !dates.isValidISODate(bp.dueDate)) e.billPayment = 'Hoá đơn không hợp lệ';
        else if (input.toSourceId !== g.primaryCardId && !(to && to.kind === 'card' && to.cardGroupId === g.id)) e.toSourceId = 'Giao dịch trả hoá đơn phải chuyển vào thẻ của nhóm';
        v.billPayment = g ? { cardGroupId: g.id, dueDate: bp.dueDate } : null;
        if (from && from.kind === 'card') e.fromSourceId = 'Không chuyển từ thẻ';
      } else {
        if (from && from.kind === 'card') e.fromSourceId = 'Chỉ chọn tài khoản hoặc ví (không phải thẻ)';
        if (to && to.kind === 'card') e.toSourceId = 'Chuyển vào thẻ chỉ tạo qua nút "Đã trả" của hoá đơn';
      }
      if (from && to && input.fromSourceId === input.toSourceId) e.toSourceId = 'Nguồn và đích phải khác nhau';
      v.occurrenceId = null;
      if (imp && input.batchId) e.batchId = 'Chỉ giao dịch Chi Hàng VN mới có đợt';   // BR-13/BR-15
    } else {
      var src = usable(input.sourceId, 'sourceId', orig && orig.sourceId);
      v.sourceId = input.sourceId || null;
      v.book = input.book === 'business' ? 'business' : (input.book === 'family' ? 'family' : null);
      if (!v.book) e.book = 'Vui lòng chọn sổ';
      v.segment = v.book === 'business' ? (input.segment === 'vn' || input.segment === 'pokemon' ? input.segment : null) : null;
      if (v.book === 'business' && !v.segment) e.segment = 'Vui lòng chọn mảng kinh doanh';
      if (input.type === 'income' && v.book === 'business' && v.segment === 'vn') e.book = 'Sổ Kinh doanh – Hàng VN không có giao dịch Thu';
      // BUG-103: giao dịch mảng Pokemon chỉ được tạo từ màn Pokemon (có pokemonItemId), không nhập tay
      if (!imp && v.segment === 'pokemon' && !input.pokemonItemId && !(orig && orig.segment === 'pokemon')) e.segment = 'Giao dịch Pokemon chỉ tạo từ màn Kinh doanh → Pokemon';
      var cat = ix.categories[input.categoryId];
      if (!input.categoryId || !cat) e.categoryId = 'Vui lòng chọn danh mục';
      else if (cat.type !== input.type || cat.book !== v.book || (cat.segment || null) !== v.segment) e.categoryId = 'Danh mục không khớp loại/sổ';
      else if (!imp && cat.isHidden && (!orig || orig.categoryId !== cat.id)) e.categoryId = 'Danh mục đang ẩn';
      v.categoryId = input.categoryId || null;
      if (src && src.kind === 'card' && input.type === 'income' && input.categoryId !== D.REFUND_CATEGORY && !imp) {
        e.categoryId = 'Thu trên thẻ chỉ dùng danh mục "Hoàn tiền"';
      }
      if (PAYERS.indexOf(input.payer) < 0) e.payer = 'Vui lòng chọn người chi'; else v.payer = input.payer;
      var g2 = src ? groupOfSource(ix, input.sourceId) : null;
      var canSpecial = !!(g2 && g2.specialClosingDay != null);
      v.rakutenMarket = canSpecial ? !!input.rakutenMarket : false;
      if (imp && input.rakutenMarket && !canSpecial) e.rakutenMarket = 'Cờ 楽天市場 chỉ dùng cho thẻ Rakuten';
      var isVn = v.book === 'business' && v.segment === 'vn' && input.type === 'expense';
      if (isVn) {                                                 // BR-15 (v2.4): batchId tuỳ chọn, null = chờ gửi
        if (input.batchId && !ix.batches[input.batchId]) e.batchId = 'Đợt hàng không tồn tại';
        v.batchId = input.batchId || null;
      } else if (input.batchId && imp) e.batchId = 'Chỉ giao dịch Chi Hàng VN mới có đợt';
      if (isVn && input.categoryId === VN_GOODS_CATEGORY) {        // BR-65: dòng hàng
        var pn = cleanName(input.productName == null ? '' : input.productName);
        if (typeof (input.productName == null ? '' : input.productName) !== 'string') e.productName = 'Tên sản phẩm không hợp lệ';
        else if (!imp && !textLength(pn)) e.productName = 'Vui lòng nhập tên sản phẩm';
        else if (textLength(pn) > LIMITS.product) e.productName = 'Tên sản phẩm tối đa ' + LIMITS.product + ' ký tự';
        v.productName = pn;
        var q = imp && typeof input.quantity !== 'number' ? null : parseQuantity(input.quantity);   // §8.6: integer
        if (q == null) e.quantity = 'Số lượng phải từ 1 đến 9,999'; else v.quantity = q;
      } else if (imp && ((input.productName != null && input.productName !== '') || input.quantity != null)) {
        e.productName = 'Chỉ dòng "Mua hàng" của Hàng VN mới có tên sản phẩm/số lượng';
      }
      if (src && src.kind === 'card' && !e.date && !e.sourceId) {
        if (imp) {
          if (!dates.isValidISODate(input.dueDate)) e.dueDate = 'Thiếu ngày trừ tiền thẻ'; else v.dueDate = input.dueDate;
        } else {
          v.dueDate = computeDueDate(ix, { type: input.type, sourceId: input.sourceId, date: input.date, rakutenMarket: v.rakutenMarket }, opts.holidays);
        }
      }
    }
    if (imp && input.type !== 'transfer' && input.billPayment) e.billPayment = 'Chỉ giao dịch Chuyển mới trả hoá đơn';
    if (imp && v.dueDate === null && input.dueDate != null) e.dueDate = 'Giao dịch không dùng thẻ phải có dueDate = null';
    return { ok: Object.keys(e).length === 0, value: v, errors: e };
  }

  // ---------- Nguồn, nhóm thẻ, danh mục ----------
  function validateSourceName(name, sources, selfId) {
    var n = cleanName(name), len = textLength(n);
    if (!len) return 'Vui lòng nhập tên';
    if (len > LIMITS.name) return 'Tên tối đa ' + LIMITS.name + ' ký tự';
    var k = nameKey(n);
    if ((sources || []).some(function (s) { return s.id !== selfId && nameKey(s.name) === k; })) return 'Tên nguồn này đã tồn tại';
    return null;
  }

  /** BR-31 cho số đầu kỳ thẻ. opening: {limit, used, available, nextDueAmount} số nguyên. @returns {field: msg} */
  function validateCardOpening(o) {
    var e = {};
    if (!(o.limit > 0)) e.limit = 'Hạn mức phải lớn hơn 0';
    if (o.used + o.available !== o.limit) {
      var msg = 'Đã dùng + Còn lại = ' + money.formatYen(o.used + o.available) + ', khác Hạn mức ' + money.formatYen(o.limit) +
        ' (lệch ' + money.formatYen(Math.abs(o.used + o.available - o.limit)) + ')';
      e.used = msg; e.available = msg; e.limit = e.limit || msg;
    }
    if (o.nextDueAmount > o.used) e.nextDueAmount = 'Phải trả kỳ tới không được lớn hơn Đã dùng';
    return e;
  }

  function validateCategoryInput(input, categories, selfId) {
    var e = {};
    var n = cleanName(input.name), len = textLength(n);
    if (!len) e.name = 'Vui lòng nhập tên danh mục';
    else if (len > LIMITS.name) e.name = 'Tên tối đa ' + LIMITS.name + ' ký tự';
    else {
      var k = nameKey(n), seg = input.book === 'business' ? input.segment : null;
      if ((categories || []).some(function (c) {
        return c.id !== selfId && c.type === input.type && c.book === input.book && (c.segment || null) === (seg || null) && nameKey(c.name) === k;
      })) e.name = 'Danh mục này đã tồn tại';
    }
    if (!input.icon || textLength(input.icon) > LIMITS.icon) e.icon = 'Vui lòng chọn biểu tượng';
    if (!/^#[0-9A-Fa-f]{6}$/.test(String(input.color || ''))) e.color = 'Vui lòng chọn màu';
    return e;
  }

  /** Số lượng BR-65: số nguyên 1…9,999 (chuỗi chỉ gồm chữ số hoặc số). null nếu sai. */
  function parseQuantity(x) {
    var n = typeof x === 'number' ? x : (/^[0-9]{1,4}$/.test(String(x == null ? '' : x).trim()) ? Number(String(x).trim()) : NaN);
    return Number.isInteger(n) && n >= 1 && n <= MAX_QTY ? n : null;
  }
  /** Khoá gộp tên sản phẩm (BR-66 = cách so sánh BR-62). */
  function productKey(name) { return nameKey(cleanName(name || '')); }

  function validateBatchName(name, batches, selfId) {
    var n = cleanName(name), len = textLength(n);
    if (!len) return 'Vui lòng nhập tên đợt';
    if (len > LIMITS.batch) return 'Tên đợt tối đa ' + LIMITS.batch + ' ký tự';
    var k = nameKey(n);
    if ((batches || []).some(function (b) { return b.id !== selfId && nameKey(b.name) === k; })) return 'Tên đợt đã tồn tại';
    return null;
  }

  // ---------- Pokemon (V1.1: US-30…US-33, BR-36, BR-58, BR-59) ----------
  function amountOf(raw, imp, opts) {
    if (imp) return isInt(raw) && raw >= (opts.min == null ? 1 : opts.min) && raw <= (opts.max || money.MAX_AMOUNT) ? { ok: true, value: raw } : { ok: false, error: 'Số tiền không hợp lệ' };
    return money.parseAmount(typeof raw === 'number' ? String(raw) : raw, opts);
  }

  /**
   * Món Pokemon (thông tin chung khi thêm/sửa). opts {mode:'form'|'import', original, now, ix}.
   * Form: 抽選 cần thẻ + ngày công bố (≥ hôm nay khi tạo/đổi); Mua hàng cần ngày dự kiến về (trừ khi receivedNow).
   * @returns {ok, value:{name, kind, amount, sourceId, resultDate, expectedArrivalDate, note}, errors}
   */
  function validatePokemonItem(input, data, opts) {
    opts = opts || {};
    var imp = opts.mode === 'import', orig = opts.original || null, ix = opts.ix || index(data), e = {}, v = {};
    var today = dates.today(opts.now || new Date());
    var n = cleanName(input.name), len = textLength(n);
    if (!len) e.name = 'Vui lòng nhập tên món'; else if (len > LIMITS.pokemon) e.name = 'Tên món tối đa ' + LIMITS.pokemon + ' ký tự';
    v.name = n;
    v.kind = input.kind;
    if (PK_KINDS.indexOf(input.kind) < 0) e.kind = 'Vui lòng chọn loại';
    else if (orig && orig.kind !== input.kind) e.kind = 'Không đổi loại của món đã tạo';
    var a = amountOf(input.amount, imp, {});
    if (!a.ok) e.amount = a.error; else v.amount = a.value;
    var s = ix.sources[input.sourceId];
    v.sourceId = input.sourceId || null;
    if (!s) e.sourceId = input.kind === 'lottery' ? 'Vui lòng chọn thẻ' : 'Vui lòng chọn nguồn tiền';
    else if (input.kind === 'lottery' && s.kind !== 'card') e.sourceId = '抽選 phải dùng thẻ credit';
    else if (!imp && s.isHidden && !(orig && orig.sourceId === s.id)) e.sourceId = 'Nguồn tiền đang ẩn';
    var g = s ? groupOfSource(ix, s.id) : null, canSpecial = !!(g && g.specialClosingDay != null);
    v.rakutenMarket = canSpecial ? !!input.rakutenMarket : false;           // BR-14
    if (imp && input.rakutenMarket && !canSpecial) e.rakutenMarket = 'Cờ 楽天市場 chỉ dùng cho thẻ Rakuten';
    if (PAYERS.indexOf(input.payer) < 0) e.payer = 'Vui lòng chọn người chi'; else v.payer = input.payer;
    function plan(field, required, minToday, label) {
      var val = input[field] || null;
      v[field] = val;
      if (!val) { if (required) e[field] = 'Vui lòng chọn ' + label; return; }
      var err = dates.validatePlanDate(val);
      if (!err && val > dates.MAX_PLAN_DATE) err = 'Ngày tối đa là 31/12/2030';
      if (!err && !imp && minToday && val < today && !(orig && orig[field] === val)) err = label.charAt(0).toUpperCase() + label.slice(1) + ' phải từ hôm nay trở đi';
      if (err) e[field] = imp ? 'Ngày không hợp lệ' : err;
    }
    var st = imp ? input.status : (orig ? orig.status : null);
    if (input.kind === 'lottery') plan('resultDate', imp ? st === 'awaiting_result' : (!orig || orig.status === 'awaiting_result'), false, 'ngày công bố kết quả');   // AC-30.4: được ở quá khứ
    else v.resultDate = null;
    var needArrival = imp ? st === 'awaiting_delivery' : (orig ? orig.status === 'awaiting_delivery' : input.kind === 'purchase' && !input.receivedNow);
    plan('expectedArrivalDate', needArrival, false, 'ngày dự kiến hàng về');
    var note = cleanText(input.note || '');
    if (textLength(note) > LIMITS.note) e.note = 'Ghi chú tối đa ' + LIMITS.note + ' ký tự';
    v.note = note;
    return { ok: Object.keys(e).length === 0, value: v, errors: e };
  }

  /** "Đã bán" (AC-33.1). input {price, fee, shipping, date, sourceId}; opts {mode, now, ix, item}. */
  function validatePokemonSale(input, data, opts) {
    opts = opts || {};
    var imp = opts.mode === 'import', ix = opts.ix || index(data), e = {}, v = {};
    var p = amountOf(input.price, imp, {});
    if (!p.ok) e.price = p.error === money.MSG.empty ? 'Vui lòng nhập giá bán' : p.error; else v.price = p.value;
    var f = amountOf(input.fee == null || input.fee === '' ? (imp ? input.fee : '0') : input.fee, imp, { min: 0 });
    if (!f.ok) e.fee = f.error; else v.fee = f.value;
    if (p.ok && f.ok && f.value > p.value) e.fee = 'Phí sàn không được lớn hơn giá bán';
    var sh = amountOf(input.shipping == null || input.shipping === '' ? (imp ? input.shipping : '0') : input.shipping, imp, { min: 0 });
    if (!sh.ok) e.shipping = sh.error; else v.shipping = sh.value;
    var dErr = imp ? (dates.isValidISODate(input.date) ? null : 'Ngày bán không hợp lệ') : dates.validateTxDate(input.date, { now: opts.now });
    if (!dErr && !imp && opts.item && opts.item.arrivedDate && input.date < opts.item.arrivedDate) dErr = 'Ngày bán không được trước ngày hàng về (' + dates.formatDate(opts.item.arrivedDate) + ')';
    if (dErr) e.date = dErr; else v.date = input.date;
    var s = ix.sources[input.sourceId];
    v.sourceId = input.sourceId || null;
    if (!s) e.sourceId = 'Vui lòng chọn nguồn nhận tiền';
    else if (s.kind === 'card') e.sourceId = 'Nguồn nhận tiền phải là tài khoản/ví';
    else if (!imp && s.isHidden) e.sourceId = 'Nguồn tiền đang ẩn';
    return { ok: Object.keys(e).length === 0, value: v, errors: e };
  }

  /** BR-56. input chuỗi từ form. @returns {ok, value:{customerPaidVnd, shipVnVnd, exchangeRate, closedDate}, errors} */
  function validateBatchClosing(input, opts) {
    var e = {}, v = {};
    var p = money.parseAmount(input.customerPaidVnd, { min: 0, max: money.MAX_VND, unit: '₫' });
    if (!p.ok) e.customerPaidVnd = p.error === money.MSG.empty ? 'Vui lòng nhập tiền khách trả' : p.error; else v.customerPaidVnd = p.value;
    var s = String(input.shipVnVnd == null ? '' : input.shipVnVnd).trim() === '' ? { ok: true, value: 0 }
      : money.parseAmount(input.shipVnVnd, { min: 0, max: money.MAX_VND, unit: '₫' });
    if (!s.ok) e.shipVnVnd = s.error; else v.shipVnVnd = s.value;
    if (p.ok && s.ok && s.value > p.value) e.shipVnVnd = 'Phí ship VN không được lớn hơn tiền khách trả';
    var r = typeof input.exchangeRate === 'number' ? (input.exchangeRate >= 1 && input.exchangeRate <= 1000 && money.toCents(input.exchangeRate) / 100 === input.exchangeRate
      ? { ok: true, value: input.exchangeRate } : { ok: false, error: 'Tỷ giá không hợp lệ' }) : money.parseRate(input.exchangeRate);
    if (!r.ok) e.exchangeRate = r.error; else v.exchangeRate = r.value;
    var dErr = (opts && opts.mode === 'import') ? (dates.isValidISODate(input.closedDate) ? null : 'Ngày chốt không hợp lệ')
      : dates.validateTxDate(input.closedDate, { now: opts && opts.now });
    if (dErr) e.closedDate = dErr; else v.closedDate = input.closedDate;
    return { ok: Object.keys(e).length === 0, value: v, errors: e };
  }

  /** Mẫu khoản cố định (AC-10.2). amount: số nguyên hoặc chuỗi. */
  function validateTemplate(input, data) {
    var ix = index(data), e = {};
    var n = cleanName(input.name);
    if (!textLength(n)) e.name = 'Vui lòng nhập tên'; else if (textLength(n) > LIMITS.template) e.name = 'Tên tối đa 40 ký tự';
    if (input.type !== 'expense' && input.type !== 'income') e.type = 'Loại không hợp lệ';
    var book = input.book === 'business' ? 'business' : 'family';
    var seg = book === 'business' ? input.segment || null : null;
    var cat = ix.categories[input.categoryId];
    if (!cat || cat.type !== input.type || cat.book !== book || (cat.segment || null) !== seg) e.categoryId = 'Vui lòng chọn danh mục';
    if (book === 'business' && seg === 'vn') e.book = 'Khoản cố định không dùng cho Hàng VN';
    if (!ix.sources[input.sourceId]) e.sourceId = 'Vui lòng chọn nguồn tiền';
    if (PAYERS.indexOf(input.payer) < 0) e.payer = 'Vui lòng chọn người chi';
    if (FREQS.indexOf(input.frequency) < 0) e.frequency = 'Tần suất không hợp lệ';
    if (!dates.isValidMonth(input.startMonth)) e.startMonth = 'Tháng bắt đầu không hợp lệ';
    var day = Number(input.day);
    if (!inRange(day, 1, 31)) e.day = 'Ngày từ 1 đến 31';
    var amount = null;
    if (input.amountMode === 'fixed') {
      var a = money.parseAmount(input.amount); if (!a.ok) e.amount = a.error; else amount = a.value;
    } else if (input.amountMode === 'variable') {
      if (input.amount != null && String(input.amount).trim() !== '') {
        var a2 = money.parseAmount(input.amount); if (!a2.ok) e.amount = a2.error; else amount = a2.value;
      }
    } else e.amountMode = 'Kiểu số tiền không hợp lệ';
    var pc = null;
    if (input.priceChange && (input.priceChange.date || (input.priceChange.newAmount != null && String(input.priceChange.newAmount).trim() !== ''))) {
      var pcAmt = money.parseAmount(input.priceChange.newAmount);
      if (!pcAmt.ok) e.priceChangeAmount = pcAmt.error;
      var pd = input.priceChange.date;
      if (pd && dates.validatePlanDate(pd)) e.priceChangeDate = dates.validatePlanDate(pd);
      pc = { date: pd || null, newAmount: pcAmt.ok ? pcAmt.value : null, acknowledged: !!input.priceChange.acknowledged };
    }
    var note = cleanText(input.note);
    if (textLength(note) > LIMITS.note) e.note = 'Ghi chú tối đa 200 ký tự';
    var v = { name: n, type: input.type, book: book, segment: seg, categoryId: input.categoryId, sourceId: input.sourceId, payer: input.payer,
      frequency: input.frequency, startMonth: input.startMonth, day: day, shiftIfHoliday: !!input.shiftIfHoliday,
      amountMode: input.amountMode, amount: amount, priceChange: pc, note: note, isActive: input.isActive !== false };
    return { ok: Object.keys(e).length === 0, value: v, errors: e };
  }

  // ---------- Sắp xếp, lọc ----------
  function compareTx(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return a.id < b.id ? 1 : (a.id > b.id ? -1 : 0);
  }
  function sortTransactions(list) { return list.slice().sort(compareTx); }
  function sortByOrder(list) { return list.slice().sort(function (a, b) { return a.order - b.order || (a.id < b.id ? -1 : 1); }); }

  var PENDING_BATCH = '__pending';
  /** Hàng chờ gửi (AC-16.3): Chi Hàng VN chưa thuộc đợt nào. */
  function isPendingVn(t) { return t.type === 'expense' && t.book === 'business' && t.segment === 'vn' && !t.batchId; }
  /** Lọc lịch sử (AC-06.3). f: {month, type, book, sourceId, categoryId, payer, batchId, q} */
  function filterTransactions(list, f) {
    var q = f.q ? foldText(String(f.q).trim()) : '';
    return list.filter(function (t) {
      if (f.month && t.date.slice(0, 7) !== f.month) return false;
      if (f.type && f.type !== 'all' && t.type !== f.type) return false;
      if (f.book && f.book !== 'all' && t.book !== f.book) return false;
      if (f.sourceId && t.sourceId !== f.sourceId && t.fromSourceId !== f.sourceId && t.toSourceId !== f.sourceId) return false;
      if (f.categoryId && t.categoryId !== f.categoryId) return false;
      if (f.payer && t.payer !== f.payer) return false;
      if (f.batchId === PENDING_BATCH) { if (!isPendingVn(t)) return false; }      // AC-06.3: "Chờ gửi"
      else if (f.batchId && t.batchId !== f.batchId) return false;
      if (q && foldText(t.store + ' ' + t.note + ' ' + (t.productName || '')).indexOf(q) < 0) return false;
      return true;
    });
  }

  function groupByDate(sorted) {
    var out = [], cur = null;
    sorted.forEach(function (t) {
      if (!cur || cur.date !== t.date) { cur = { date: t.date, items: [], net: 0 }; out.push(cur); }
      cur.items.push(t);
      if (t.type === 'income') cur.net += t.amount; else if (t.type === 'expense') cur.net -= t.amount;
    });
    return out;
  }

  // ---------- Dataset (BR-60) ----------
  var PICK = {
    settings: ['currency', 'setupCompletedAt', 'lastUsedSourceId', 'lastUsedPayer', 'lastExchangeRate', 'lastExportAt', 'backupReminderSnoozedUntil', 'defaultMarketplaceFeeRate', 'lastSaleSourceId'],
    source: ['id', 'name', 'kind', 'cardGroupId', 'isSavings', 'defaultPayer', 'openingBalance', 'openingAsOf', 'isHidden', 'order', 'createdAt', 'updatedAt'],
    group: ['id', 'name', 'limit', 'closingDay', 'specialClosingDay', 'specialClosingLabel', 'paymentDay', 'paymentSourceId', 'primaryCardId', 'opening', 'lastReconciliation'],
    category: ['id', 'type', 'book', 'segment', 'name', 'icon', 'color', 'isSystem', 'isHidden', 'order', 'createdAt', 'updatedAt'],
    tx: TX_FIELDS,
    template: ['id', 'name', 'type', 'book', 'segment', 'categoryId', 'sourceId', 'payer', 'frequency', 'startMonth', 'day', 'shiftIfHoliday', 'amountMode', 'amount', 'priceChange', 'note', 'isActive'],
    occurrence: ['id', 'templateId', 'period', 'dueDate', 'status', 'transactionId', 'handledAt'],
    batch: ['id', 'name', 'shipDate', 'status', 'closing', 'note', 'createdAt', 'updatedAt'],
    pokemon: ['id', 'name', 'kind', 'amount', 'sourceId', 'rakutenMarket', 'payer', 'status', 'resultDate', 'expectedArrivalDate', 'arrivedDate', 'purchaseTransactionId', 'sale', 'note', 'createdAt', 'updatedAt']
  };
  function pick(o, keys) { var r = {}; keys.forEach(function (k) { if (o[k] !== undefined) r[k] = o[k]; }); return r; }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  /** Chỉ giữ trường của §8 (bỏ trường lạ, chống prototype pollution). */
  function normalizeDataset(d) {
    var c = clone(d);
    return {
      app: D.APP_ID, schemaVersion: D.SCHEMA_VERSION,
      settings: Object.assign(D.defaultSettings(), pick(c.settings || {}, PICK.settings)),
      sources: c.sources.map(function (x) { return pick(x, PICK.source); }),
      cardGroups: c.cardGroups.map(function (x) {
        var g = pick(x, PICK.group);
        g.opening = pick(g.opening || {}, ['asOf', 'nextDueDate', 'nextDueAmount', 'used', 'available']);
        g.lastReconciliation = g.lastReconciliation ? pick(g.lastReconciliation, ['enteredAvailable', 'enteredAt']) : null;
        return g;
      }),
      categories: c.categories.map(function (x) { return pick(x, PICK.category); }),
      transactions: c.transactions.map(function (x) {
        var t = pick(x, PICK.tx);
        t.billPayment = t.billPayment ? pick(t.billPayment, ['cardGroupId', 'dueDate']) : null;
        ['sourceId', 'fromSourceId', 'toSourceId', 'categoryId', 'book', 'segment', 'payer', 'dueDate', 'batchId', 'occurrenceId', 'pokemonItemId']
          .forEach(function (k) { if (t[k] === undefined) t[k] = null; });
        if (t.store === undefined) t.store = '';
        if (t.note === undefined) t.note = '';
        if (t.productName === undefined) t.productName = '';            // v2.4 (D-56): thiếu = "" / null
        if (t.quantity === undefined) t.quantity = null;
        t.rakutenMarket = !!t.rakutenMarket;
        return t;
      }),
      templates: c.templates.map(function (x) { var t = pick(x, PICK.template); t.priceChange = t.priceChange ? pick(t.priceChange, ['date', 'newAmount', 'acknowledged']) : null; return t; }),
      occurrences: c.occurrences.map(function (x) { return pick(x, PICK.occurrence); }),
      batches: c.batches.map(function (x) { var b = pick(x, PICK.batch); b.closing = b.closing ? pick(b.closing, ['closedDate', 'customerPaidVnd', 'shipVnVnd', 'exchangeRate']) : null; return b; }),
      pokemonItems: (c.pokemonItems || []).map(function (x) {
        var p = pick(x, PICK.pokemon);
        p.sale = p.sale && typeof p.sale === 'object' ? pick(p.sale, ['date', 'sourceId', 'transactionIds']) : (p.sale === undefined ? null : p.sale);
        return p;
      })
    };
  }

  /** BR-67 (v2.5): chuyển dữ liệu bản ≤ v2.3 sang luồng Hàng VN mới, trên bản sao, trước validateDataset.
   *  Tất định, chạy lại vô hại. @returns {{data, movedBatches: string[]}} (tên các đợt Đang gom đã bỏ). */
  function migrateDataset(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || !Array.isArray(d.transactions) || !Array.isArray(d.batches)) return { data: d, movedBatches: [] };
    var c = clone(d), gone = {}, moved = [];
    c.batches = c.batches.filter(function (b) {
      if (!b || b.status !== 'collecting') return true;
      gone[b.id] = true; moved.push(String(b.name == null ? '' : b.name)); return false;
    });
    c.transactions.forEach(function (t) {
      if (!t || typeof t !== 'object') return;
      if (t.productName === undefined) t.productName = '';
      if (t.quantity === undefined) t.quantity = null;
      var vnExp = t.type === 'expense' && t.book === 'business' && t.segment === 'vn';
      if (vnExp && t.categoryId === VN_GOODS_CATEGORY && t.quantity === null) t.quantity = 1;
      if (vnExp && t.batchId != null && gone[t.batchId]) t.batchId = null;   // D-63: chỉ Chi Hàng VN; giao dịch khác giữ batchId → BR-60 báo lỗi
    });
    return { data: c, movedBatches: moved };
  }

  /** Kiểm tra toàn bộ (BR-60). @returns string[] lỗi (rỗng = hợp lệ). */
  function validateDataset(d) {
    var errs = [];
    function err(m) { errs.push(m); }
    if (!d || typeof d !== 'object' || Array.isArray(d)) return ['File không đúng định dạng sao lưu'];
    if (d.app !== D.APP_ID) {
      if (d.app === 'expense-tracker') return ['Dữ liệu phiên bản cũ không được hỗ trợ (v1)'];
      return ['File không phải dữ liệu của Sổ thu chi'];
    }
    if (d.schemaVersion !== D.SCHEMA_VERSION) {
      return [d.schemaVersion === 1 ? 'Dữ liệu phiên bản cũ không được hỗ trợ' : 'Phiên bản dữ liệu không được hỗ trợ'];
    }
    var arrays = ['sources', 'cardGroups', 'categories', 'transactions', 'templates', 'occurrences', 'batches'];
    for (var i = 0; i < arrays.length; i++) if (!Array.isArray(d[arrays[i]])) return ['Thiếu danh sách "' + arrays[i] + '"'];
    if (d.pokemonItems != null && !Array.isArray(d.pokemonItems)) return ['"pokemonItems" phải là danh sách'];
    if (d.settings != null && (typeof d.settings !== 'object' || Array.isArray(d.settings))) return ['"settings" không hợp lệ'];

    var seen = Object.create(null);
    function uniq(id, label) {
      if (typeof id !== 'string' || !id) { err(label + ': thiếu id'); return false; }
      if (seen[id]) { err(label + ': id bị trùng'); return false; }
      seen[id] = 1; return true;
    }
    var data = d;
    var ix = index(data);
    var srcNames = Object.create(null);
    d.sources.forEach(function (s, k) {
      var L = 'Nguồn #' + (k + 1);
      if (!s || typeof s !== 'object') return err(L + ': không hợp lệ');
      uniq(s.id, L);
      var nm = cleanName(s.name);
      if (!textLength(nm) || textLength(nm) > LIMITS.name) err(L + ': tên không hợp lệ');
      else { var key = nameKey(nm); if (srcNames[key]) err(L + ': tên bị trùng'); srcNames[key] = 1; }
      if (KINDS.indexOf(s.kind) < 0) err(L + ': loại không hợp lệ');
      if (s.kind === 'card') {
        if (!ix.groups[s.cardGroupId]) err(L + ': nhóm thẻ không tồn tại');
        if (s.openingBalance != null || s.openingAsOf != null) err(L + ': thẻ không có số dư đầu kỳ');
      } else {
        if (s.cardGroupId != null) err(L + ': chỉ thẻ mới có nhóm thẻ');
        if (!inRange(s.openingBalance, 0, money.MAX_OPENING)) err(L + ': số dư đầu kỳ không hợp lệ');
        if (!dates.isValidISODate(s.openingAsOf)) err(L + ': ngày đầu kỳ không hợp lệ');
      }
      if (s.defaultPayer != null && PAYERS.indexOf(s.defaultPayer) < 0) err(L + ': người chi mặc định không hợp lệ');
      if (typeof s.isHidden !== 'boolean' || typeof s.isSavings !== 'boolean' || !isInt(s.order)) err(L + ': thiếu trường bắt buộc');
    });
    d.cardGroups.forEach(function (g, k) {
      var L = 'Nhóm thẻ #' + (k + 1);
      if (!g || typeof g !== 'object') return err(L + ': không hợp lệ');
      uniq(g.id, L);
      if (!textLength(cleanName(g.name)) || textLength(cleanName(g.name)) > LIMITS.name) err(L + ': tên không hợp lệ');
      if (!inRange(g.limit, 1, money.MAX_OPENING)) err(L + ': hạn mức không hợp lệ');
      if (!(g.closingDay === 'end' || inRange(g.closingDay, 1, 28))) err(L + ': 締め日 không hợp lệ');
      if (!(g.specialClosingDay == null || inRange(g.specialClosingDay, 1, 28))) err(L + ': 締め日 đặc biệt không hợp lệ');
      if (!inRange(g.paymentDay, 1, 31)) err(L + ': ngày trừ tiền không hợp lệ');
      var ps = ix.sources[g.paymentSourceId];
      if (!ps || ps.kind === 'card') err(L + ': tài khoản trả không hợp lệ');
      var pc = ix.sources[g.primaryCardId];
      if (!pc || pc.kind !== 'card' || pc.cardGroupId !== g.id) err(L + ': thẻ đại diện không hợp lệ');
      var o = g.opening;
      if (!o || typeof o !== 'object' || !dates.isValidISODate(o.asOf) || !inRange(o.used, 0, money.MAX_OPENING) ||
        !inRange(o.available, 0, money.MAX_OPENING) || !inRange(o.nextDueAmount, 0, money.MAX_OPENING) ||
        !(o.nextDueDate == null || dates.isValidISODate(o.nextDueDate))) err(L + ': số đầu kỳ không hợp lệ');
      else {
        var oe = validateCardOpening({ limit: g.limit, used: o.used, available: o.available, nextDueAmount: o.nextDueAmount });
        if (Object.keys(oe).length) err(L + ': ' + (oe.used || oe.nextDueAmount || oe.limit));
        if (o.nextDueAmount > 0 && !o.nextDueDate) err(L + ': thiếu ngày trả kỳ tới');
      }
      if (g.lastReconciliation != null && (typeof g.lastReconciliation !== 'object' || !isInt(g.lastReconciliation.enteredAvailable))) err(L + ': đối chiếu không hợp lệ');
    });
    var catNames = Object.create(null), sysCount = 0;
    d.categories.forEach(function (c, k) {
      var L = 'Danh mục #' + (k + 1);
      if (!c || typeof c !== 'object') return err(L + ': không hợp lệ');
      uniq(c.id, L);
      if (c.type !== 'expense' && c.type !== 'income') err(L + ': loại không hợp lệ');
      if (c.book !== 'family' && c.book !== 'business') err(L + ': sổ không hợp lệ');
      if (c.book === 'family' && c.segment != null) err(L + ': danh mục Gia đình không có mảng');
      if (c.book === 'business' && c.segment !== 'vn' && c.segment !== 'pokemon') err(L + ': mảng không hợp lệ');
      var nm = cleanName(c.name);
      if (!textLength(nm) || textLength(nm) > LIMITS.name) err(L + ': tên không hợp lệ');
      else { var key = c.type + '|' + c.book + '|' + (c.segment || '') + '|' + nameKey(nm); if (catNames[key]) err(L + ': tên bị trùng'); catNames[key] = 1; }
      if (typeof c.icon !== 'string' || !c.icon || textLength(c.icon) > LIMITS.icon) err(L + ': biểu tượng không hợp lệ');
      if (!/^#[0-9A-Fa-f]{6}$/.test(String(c.color))) err(L + ': màu không hợp lệ');
      if (typeof c.isSystem !== 'boolean' || typeof c.isHidden !== 'boolean' || !isInt(c.order)) err(L + ': thiếu trường bắt buộc');
      if (c.isSystem) sysCount++;
    });
    if (!ix.categories[D.REFUND_CATEGORY]) err('Thiếu danh mục hệ thống "Hoàn tiền"');
    d.batches.forEach(function (b, k) {
      var L = 'Đợt #' + (k + 1);
      if (!b || typeof b !== 'object') return err(L + ': không hợp lệ');
      uniq(b.id, L);
      if (!textLength(cleanName(b.name)) || textLength(cleanName(b.name)) > LIMITS.batch) err(L + ': tên không hợp lệ');
      if (BATCH_STATUS.indexOf(b.status) < 0) err(L + ': trạng thái không hợp lệ');
      if (!dates.isValidISODate(b.shipDate)) err(L + ': thiếu hoặc sai ngày gửi');
      if (b.status === 'closed' && !b.closing) err(L + ': thiếu số liệu chốt');
      if (b.closing) {
        var r = validateBatchClosing(b.closing, { mode: 'import' });
        if (!r.ok) err(L + ': số liệu chốt không hợp lệ');
      }
      if (b.note != null && (typeof b.note !== 'string' || textLength(b.note) > LIMITS.note)) err(L + ': ghi chú không hợp lệ');
      if (validateBatchName(b.name, d.batches.slice(0, k), b.id)) err(L + ': tên đợt trùng');   // §8.9, D-62
    });
    var bills = Object.create(null);
    d.transactions.forEach(function (t, k) {
      var L = 'Giao dịch #' + (k + 1);
      if (!t || typeof t !== 'object') return err(L + ': không hợp lệ');
      uniq(t.id, L);
      if (typeof t.amount !== 'number' || !Number.isInteger(t.amount)) { err(L + ': số tiền không hợp lệ'); return; }
      var r = validateTransaction(t, data, { mode: 'import', ix: ix });
      if (!r.ok) { var f = Object.keys(r.errors)[0]; err(L + ': ' + r.errors[f]); }
      if (t.store != null && typeof t.store !== 'string') err(L + ': cửa hàng không hợp lệ');
      if (t.note != null && typeof t.note !== 'string') err(L + ': ghi chú không hợp lệ');
      if (t.billPayment) {
        var key = t.billPayment.cardGroupId + '|' + t.billPayment.dueDate;
        if (bills[key]) err(L + ': hoá đơn đã có giao dịch trả khác');
        bills[key] = 1;
      }
    });
    var occKeys = Object.create(null);
    d.templates.forEach(function (t, k) {
      var L = 'Khoản cố định #' + (k + 1);
      if (!t || typeof t !== 'object') return err(L + ': không hợp lệ');
      uniq(t.id, L);
      var r = validateTemplate(t, data);
      if (!r.ok) { var f = Object.keys(r.errors)[0]; err(L + ': ' + r.errors[f]); }
      if (typeof t.isActive !== 'boolean') err(L + ': thiếu trạng thái bật/tắt');
    });
    d.occurrences.forEach(function (o, k) {
      var L = 'Lần nhắc #' + (k + 1);
      if (!o || typeof o !== 'object') return err(L + ': không hợp lệ');
      uniq(o.id, L);
      if (!ix.templates[o.templateId]) err(L + ': mẫu không tồn tại');
      if (!dates.isValidMonth(o.period) || !dates.isValidISODate(o.dueDate)) err(L + ': kỳ không hợp lệ');
      if (o.status !== 'confirmed' && o.status !== 'skipped') err(L + ': trạng thái không hợp lệ');
      if (o.status === 'confirmed' && !ix.transactions[o.transactionId]) err(L + ': giao dịch không tồn tại');
      var key = o.templateId + '|' + o.period;
      if (occKeys[key]) err(L + ': trùng kỳ'); occKeys[key] = 1;
    });
    d.transactions.forEach(function (t, k) {
      if (t && t.occurrenceId && !d.occurrences.some(function (o) { return o && o.id === t.occurrenceId; })) err('Giao dịch #' + (k + 1) + ': lần nhắc không tồn tại');
    });
    var pkTx = Object.create(null);
    (d.pokemonItems || []).forEach(function (p, k) {
      var L = 'Món Pokemon #' + (k + 1);
      if (!p || typeof p !== 'object') return err(L + ': không hợp lệ');
      uniq(p.id, L);
      if (PK_STATUS.indexOf(p.status) < 0) return err(L + ': trạng thái không hợp lệ');
      if (p.kind === 'purchase' && (p.status === 'awaiting_result' || p.status === 'lost')) err(L + ': trạng thái không hợp với loại Mua hàng');
      var r = validatePokemonItem(p, data, { mode: 'import', ix: ix });
      if (!r.ok) { var f = Object.keys(r.errors)[0]; err(L + ': ' + r.errors[f]); }
      var hasStock = p.status === 'in_stock' || p.status === 'sold';
      if (hasStock) {
        if (!dates.isValidISODate(p.arrivedDate)) err(L + ': thiếu ngày hàng về');
        var pt = ix.transactions[p.purchaseTransactionId];
        if (!pt || pt.pokemonItemId !== p.id) err(L + ': giao dịch mua không tồn tại');
        else pkTx[pt.id] = 1;
      } else if (p.purchaseTransactionId != null) err(L + ': chưa về nhưng có giao dịch mua');
      if (p.status === 'sold') {
        if (!p.sale || typeof p.sale !== 'object') err(L + ': thiếu thông tin bán');
        else {
          if (!dates.isValidISODate(p.sale.date)) err(L + ': ngày bán không hợp lệ');
          var ss = ix.sources[p.sale.sourceId];
          if (!ss || ss.kind === 'card') err(L + ': nguồn nhận tiền không hợp lệ');
          if (!Array.isArray(p.sale.transactionIds) || !p.sale.transactionIds.length) err(L + ': thiếu giao dịch bán');
          else p.sale.transactionIds.forEach(function (id) {
            var st = ix.transactions[id];
            if (!st || st.pokemonItemId !== p.id) err(L + ': giao dịch bán không tồn tại'); else pkTx[id] = 1;
          });
        }
      } else if (p.sale != null) err(L + ': chưa bán nhưng có thông tin bán');
    });
    d.transactions.forEach(function (t, k) {
      if (t && t.pokemonItemId != null && !pkTx[t.id]) err('Giao dịch #' + (k + 1) + ': món Pokemon không tồn tại hoặc không liên kết');
    });
    var st = d.settings || {};
    if (st.lastUsedSourceId != null && !ix.sources[st.lastUsedSourceId]) err('Cài đặt: nguồn dùng lần trước không tồn tại');
    if (st.lastSaleSourceId != null && !ix.sources[st.lastSaleSourceId]) err('Cài đặt: nguồn nhận tiền bán lần trước không tồn tại');
    if (st.defaultMarketplaceFeeRate != null && !(typeof st.defaultMarketplaceFeeRate === 'number' && st.defaultMarketplaceFeeRate >= 0 && st.defaultMarketplaceFeeRate <= 0.5)) err('Cài đặt: tỷ lệ phí sàn không hợp lệ');
    if (st.lastExchangeRate != null && !(typeof st.lastExchangeRate === 'number' && st.lastExchangeRate >= 1 && st.lastExchangeRate <= 1000)) err('Cài đặt: tỷ giá không hợp lệ');
    var sum = 0;
    d.transactions.forEach(function (t) { if (t && isInt(t.amount)) sum += t.amount; });
    if (sum > Number.MAX_SAFE_INTEGER) err('Tổng số tiền vượt giới hạn tính toán');
    return errs;
  }

  ET.domain = {
    LIMITS: LIMITS, TYPES: TYPES, TYPE_LABEL: TYPE_LABEL, PAYERS: PAYERS, PAYER_LABEL: PAYER_LABEL, KINDS: KINDS, KIND_LABEL: KIND_LABEL,
    FREQS: FREQS, MAX_QTY: MAX_QTY, VN_GOODS_CATEGORY: VN_GOODS_CATEGORY, PENDING_BATCH: PENDING_BATCH, isPendingVn: isPendingVn, parseQuantity: parseQuantity, productKey: productKey, BATCH_STATUS: BATCH_STATUS, BATCH_LABEL: BATCH_LABEL, PK_KINDS: PK_KINDS, PK_STATUS: PK_STATUS, PK_KIND_LABEL: PK_KIND_LABEL, PK_LABEL: PK_LABEL, PK_FIELDS: PICK.pokemon,
    nfc: nfc, textLength: textLength, truncate: truncate, cleanText: cleanText, cleanName: cleanName, nameKey: nameKey, foldText: foldText,
    matchesConfirmWord: matchesConfirmWord, looksLikeCardNumber: looksLikeCardNumber, isIso: isIso,
    mapBy: mapBy, index: index, isCardSource: isCardSource, groupOfSource: groupOfSource, needsDueDate: needsDueDate,
    computeDueDate: computeDueDate, openingAsOfFor: openingAsOfFor,
    validateTransaction: validateTransaction, validateSourceName: validateSourceName, validateCardOpening: validateCardOpening,
    validateCategoryInput: validateCategoryInput, validateBatchName: validateBatchName, validateBatchClosing: validateBatchClosing,
    validateTemplate: validateTemplate, validatePokemonItem: validatePokemonItem, validatePokemonSale: validatePokemonSale, compareTx: compareTx, sortTransactions: sortTransactions, sortByOrder: sortByOrder,
    filterTransactions: filterTransactions, groupByDate: groupByDate, normalizeDataset: normalizeDataset, migrateDataset: migrateDataset, validateDataset: validateDataset, clone: clone
  };
})(window.ET = window.ET || {});
