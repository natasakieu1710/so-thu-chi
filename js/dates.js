/* dates.js — Ngày là chuỗi 'YYYY-MM-DD' theo GIỜ ĐỊA PHƯƠNG (BR-04, BR-05).
 * Không bao giờ dùng new Date('YYYY-MM-DD').toISOString() để lấy ngày. Hàm thuần. */
(function (ET) {
  'use strict';

  var MIN_DATE = '2020-01-01';          // BR-04 (v2)
  var MAX_PLAN_DATE = '2030-12-31';     // BR-04 ngày kế hoạch
  var WD_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  var WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toISODate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  /** now: Date tuỳ chọn (để test). */
  function today(now) { return toISODate(now || new Date()); }

  function parts(iso) { return iso.split('-').map(Number); }

  /** Định dạng đúng và là ngày lịch có thật (loại 2025-02-29, 2026-13-01). */
  function isValidISODate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = parts(s);
    var d = new Date(p[0], p[1] - 1, p[2]);
    return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
  }

  /**
   * Kiểm tra ngày giao dịch theo BR-04. opts.allowFuture cho file nhập (BR-14).
   * @returns {string|null} thông điệp lỗi hoặc null
   */
  function validateTxDate(s, opts) {
    opts = opts || {};
    if (!s) return 'Vui lòng chọn ngày';
    if (!isValidISODate(s)) return 'Ngày không hợp lệ';
    if (s < MIN_DATE) return 'Ngày phải từ 01/01/2020 trở đi';
    if (!opts.allowFuture && s > today(opts.now)) return 'Không được chọn ngày trong tương lai';
    return null;
  }

  function monthKey(iso) { return String(iso).slice(0, 7); }
  function currentMonth(now) { return monthKey(today(now)); }
  function isValidMonth(ym) { return typeof ym === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(ym); }

  function addMonths(ym, n) {
    var p = ym.split('-').map(Number);
    var d = new Date(p[0], p[1] - 1 + n, 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  }

  function addDays(iso, n) {
    var p = parts(iso);
    return toISODate(new Date(p[0], p[1] - 1, p[2] + n));
  }

  /** '2026-12-06' -> '06/12/2026' */
  function formatDate(iso) {
    if (!isValidISODate(iso)) return String(iso || '');
    var p = iso.split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  }

  /** '2026-12-06' -> 'Thứ Bảy, 06/12/2026' (AC-04.2) */
  function formatDayHeading(iso) {
    if (!isValidISODate(iso)) return String(iso || '');
    var p = parts(iso);
    return WEEKDAYS[new Date(p[0], p[1] - 1, p[2]).getDay()] + ', ' + formatDate(iso);
  }

  /** '2026-12' -> 'Tháng 12/2026'; short -> '12/2026' */
  function formatMonth(ym, short) {
    var p = String(ym).split('-');
    return (short ? '' : 'Tháng ') + Number(p[1]) + '/' + p[0];
  }

  /** ISO UTC -> 'dd/MM/yyyy HH:mm' theo giờ máy. */
  function formatDateTime(isoTs) {
    var d = new Date(isoTs);
    if (isNaN(d.getTime())) return '';
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  /** Dấu thời gian cho tên file: 'YYYYMMDD-HHmm' theo giờ máy (AC-12.1). */
  function fileStamp(d) {
    d = d || new Date();
    return '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes());
  }

  /** Ngày kế hoạch (BR-04): hợp lệ, ≥ MIN_DATE, ≤ 31/12/2030. */
  function validatePlanDate(s) {
    if (!s) return 'Vui lòng chọn ngày';
    if (!isValidISODate(s)) return 'Ngày không hợp lệ';
    if (s < MIN_DATE) return 'Ngày phải từ 01/01/2020 trở đi';
    if (s > MAX_PLAN_DATE) return 'Ngày không được sau 31/12/2030';
    return null;
  }

  function daysInMonth(y, m) { return new Date(y, m, 0).getDate(); }   // m: 1..12
  /** Ngày day của tháng ym, kẹp về ngày cuối tháng; day = 'end' -> ngày cuối. */
  function dayOfMonth(ym, day) {
    var p = ym.split('-').map(Number), last = daysInMonth(p[0], p[1]);
    var d = day === 'end' ? last : Math.min(Number(day), last);
    return ym + '-' + pad(d);
  }
  function weekday(iso) { var p = parts(iso); return new Date(p[0], p[1] - 1, p[2]).getDay(); }
  /** '2027-01-04' -> '04/01/2027 (T2)' */
  function formatDateWd(iso) { return formatDate(iso) + ' (' + WD_SHORT[weekday(iso)] + ')'; }
  function formatShort(iso) { var p = String(iso).split('-'); return p[2] + '/' + p[1]; }
  /** Số ngày b − a (theo lịch). */
  function diffDays(a, b) {
    var x = parts(a), y = parts(b);
    return Math.round((Date.UTC(y[0], y[1] - 1, y[2]) - Date.UTC(x[0], x[1] - 1, x[2])) / 86400000);
  }

  ET.dates = {
    MAX_PLAN_DATE: MAX_PLAN_DATE, WD_SHORT: WD_SHORT, validatePlanDate: validatePlanDate, daysInMonth: daysInMonth,
    dayOfMonth: dayOfMonth, weekday: weekday, formatDateWd: formatDateWd, formatShort: formatShort, diffDays: diffDays,
    MIN_DATE: MIN_DATE, WEEKDAYS: WEEKDAYS,
    pad: pad, toISODate: toISODate, today: today, isValidISODate: isValidISODate, validateTxDate: validateTxDate,
    monthKey: monthKey, currentMonth: currentMonth, isValidMonth: isValidMonth, addMonths: addMonths, addDays: addDays,
    formatDate: formatDate, formatDayHeading: formatDayHeading, formatMonth: formatMonth,
    formatDateTime: formatDateTime, fileStamp: fileStamp
  };
})(window.ET = window.ET || {});
