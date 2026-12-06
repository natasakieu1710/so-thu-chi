/* money.js — Tiền 円 là SỐ NGUYÊN. Định dạng kiểu Nhật: phẩy hàng nghìn, chấm thập phân (BR-01…BR-05, BR-09, BR-57).
 * Hàm thuần, không DOM. */
(function (ET) {
  'use strict';

  var MAX_AMOUNT = 99999999;        // BR-01 giao dịch
  var MAX_OPENING = 999999999;      // BR-02 số đầu kỳ / hạn mức
  var MAX_VND = 99999999999;        // BR-56
  var MINUS = '−';             // "−"
  var MSG = {
    empty: 'Vui lòng nhập số tiền',
    notPositive: 'Số tiền phải lớn hơn 0',
    tooLarge: 'Số tiền tối đa là 99,999,999円',
    notDigits: 'Số tiền chỉ gồm chữ số'
  };

  function group(absIntString) { return absIntString.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  function signOf(n, mode) {
    if (mode === 'expense') return n === 0 ? '' : MINUS;
    if (mode === 'income') return n === 0 ? '' : '+';
    if (mode === 'signed') return n < 0 ? MINUS : (n > 0 ? '+' : '');
    if (mode === 'none') return '';
    return n < 0 ? MINUS : '';               // auto
  }

  /** 1280 -> "1,280円". opts.sign: auto|expense|income|signed|none; opts.noSymbol. (BR-05) */
  function formatYen(value, opts) {
    opts = opts || {};
    var n = Math.trunc(Number(value)) || 0;
    var mode = opts.sign || 'auto';
    var abs = group(String(Math.abs(n)));
    return signOf(n, mode) + abs + (opts.noSymbol ? '' : '円');
  }

  /** 5000000 -> "5,000,000₫" */
  function formatVnd(value) {
    var n = Math.trunc(Number(value)) || 0;
    return (n < 0 ? MINUS : '') + group(String(Math.abs(n))) + '₫';
  }

  /** Số có thể thập phân (tỷ giá): 170.5 -> "170.5"; 1000 -> "1,000". */
  function formatDecimal(x) {
    var s = String(x);
    var p = s.split('.');
    return group(p[0]) + (p[1] ? '.' + p[1] : '');
  }

  /** Khi gõ: giữ chữ số, bỏ 0 đầu, nhóm nghìn bằng phẩy. "0012500" -> "12,500"; "000" -> "0". (BR-03) */
  function groupDigits(str) {
    var digits = String(str || '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    return group(digits);
  }

  /** Chuỗi dán có phải số nguyên (có thể nhóm nghìn bằng MỘT loại dấu . , khoảng trắng) không? (BR-03) */
  function isPastableInteger(text) {
    var s = String(text == null ? '' : text).trim();
    return /^\d+$/.test(s) || /^\d{1,3}([.,  ])\d{3}(\1\d{3})*$/.test(s);
  }

  /**
   * Chuỗi/number -> số nguyên trong [min, max]. opts: {min (mặc định 1), max (mặc định MAX_AMOUNT), maxMsg}.
   * @returns {{ok:boolean, value?:number, error?:string}}
   */
  function parseAmount(input, opts) {
    opts = opts || {};
    var min = opts.min == null ? 1 : opts.min;
    var max = opts.max == null ? MAX_AMOUNT : opts.max;
    var maxMsg = opts.maxMsg || (max === MAX_AMOUNT ? MSG.tooLarge : 'Số tiền tối đa là ' + group(String(max)) + (opts.unit || '円'));
    var n;
    if (typeof input === 'number') {
      if (!Number.isFinite(input) || !Number.isInteger(input)) return { ok: false, error: MSG.notDigits };
      n = input;
    } else {
      var s = String(input == null ? '' : input).trim();
      if (s === '') return { ok: false, error: MSG.empty };
      if (/^[-−]/.test(s)) return { ok: false, error: MSG.notPositive };
      if (!isPastableInteger(s)) return { ok: false, error: MSG.notDigits };
      var digits = s.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
      if (digits.length > 15) return { ok: false, error: maxMsg };
      n = parseInt(digits, 10);
    }
    if (n < min) return { ok: false, error: min >= 1 ? MSG.notPositive : 'Số tiền không được âm' };
    if (n > max) return { ok: false, error: maxMsg };
    return { ok: true, value: n };
  }

  /** Ô "có thể để trống = 0" (số đầu kỳ, AC-01.2). */
  function parseOptionalAmount(input, max) {
    var s = String(input == null ? '' : input).trim();
    if (s === '') return { ok: true, value: 0 };
    return parseAmount(s, { min: 0, max: max == null ? MAX_OPENING : max });
  }

  /** Tỷ giá (BR-56): '170', '170.5', '170,5' (≤ 2 chữ số thập phân), 1…1000. Trả về number. */
  function parseRate(input) {
    var s = String(input == null ? '' : input).trim();
    if (s === '') return { ok: false, error: 'Vui lòng nhập tỷ giá' };
    if (!/^\d+([.,]\d{1,2})?$/.test(s)) return { ok: false, error: 'Tỷ giá là số, tối đa 2 chữ số thập phân (vd. 170.5)' };
    var v = Number(s.replace(',', '.'));
    if (!(v >= 1 && v <= 1000)) return { ok: false, error: 'Tỷ giá phải từ 1 đến 1,000' };
    return { ok: true, value: v };
  }

  /** Số có ≤ 2 chữ số thập phân -> số nguyên ×100 (không sai số float). 170.5 -> 17050 */
  function toCents(v) {
    var s = String(v);
    var p = s.split('.');
    var frac = ((p[1] || '') + '00').slice(0, 2);
    return parseInt(p[0], 10) * 100 + parseInt(frac, 10);
  }

  /** Làm tròn nửa đơn vị ra xa 0 (BR-57). */
  function roundHalfAway(x) { return x === 0 ? 0 : Math.sign(x) * Math.round(Math.abs(x)); }

  /** Phần nghìn (số nguyên) -> "42.5%" (BR-09). */
  function formatPermille(permille) {
    var neg = permille < 0, a = Math.abs(permille);
    return (neg ? MINUS : '') + Math.floor(a / 10) + '.' + (a % 10) + '%';
  }

  /** part/total -> phần nghìn làm tròn (số nguyên). total = 0 -> null. */
  function permille(part, total) {
    if (!total) return null;
    return roundHalfAway((part * 1000) / total);
  }

  ET.money = {
    MAX_AMOUNT: MAX_AMOUNT, MAX_OPENING: MAX_OPENING, MAX_VND: MAX_VND, MINUS: MINUS, MSG: MSG,
    formatYen: formatYen, formatVnd: formatVnd, formatDecimal: formatDecimal, groupDigits: groupDigits,
    isPastableInteger: isPastableInteger, parseAmount: parseAmount, parseOptionalAmount: parseOptionalAmount,
    parseRate: parseRate, toCents: toCents, roundHalfAway: roundHalfAway,
    formatPermille: formatPermille, permille: permille
  };
})(window.ET = window.ET || {});
