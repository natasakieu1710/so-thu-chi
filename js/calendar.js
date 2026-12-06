/* calendar.js — Ngày làm việc ngân hàng Nhật (BR-23, BR-24). Hàm thuần.
 * holidays: map { 'YYYY-MM-DD': tên }, mặc định ET.HOLIDAYS_JP (đọc lúc gọi). years: các năm có trong lịch. */
(function (ET) {
  'use strict';
  var dates = ET.dates;

  function hol(holidays) { return holidays || ET.HOLIDAYS_JP || {}; }
  function years(holidays, yrs) {
    if (yrs) return yrs;
    if (!holidays) return ET.HOLIDAYS_JP_YEARS || [];
    var s = {};
    Object.keys(holidays).forEach(function (d) { s[d.slice(0, 4)] = 1; });
    return Object.keys(s).map(Number);
  }

  function isWeekend(iso) { var w = dates.weekday(iso); return w === 0 || w === 6; }
  /** 31/12, 01/01, 02/01, 03/01 (01/01 cũng là ngày lễ). */
  function isBankHoliday(iso) { var md = iso.slice(5); return md === '12-31' || md === '01-01' || md === '01-02' || md === '01-03'; }
  function isHoliday(iso, holidays) { return Object.prototype.hasOwnProperty.call(hol(holidays), iso); }
  function isBusinessDay(iso, holidays) { return !isWeekend(iso) && !isBankHoliday(iso) && !isHoliday(iso, holidays); }

  /** Ngày làm việc gần nhất ≥ iso. */
  function nextBusinessDay(iso, holidays) {
    var d = iso, guard = 0;
    while (!isBusinessDay(d, holidays) && guard++ < 40) d = dates.addDays(d, 1);
    return d;
  }

  /** Năm của ngày có nằm ngoài lịch ngày lễ không (AC-07.4). Trả về năm thiếu hoặc null. */
  function missingHolidayYear(iso, holidays, yrs) {
    var y = Number(iso.slice(0, 4));
    return years(holidays, yrs).indexOf(y) >= 0 ? null : y;
  }

  ET.calendar = {
    isWeekend: isWeekend, isBankHoliday: isBankHoliday, isHoliday: isHoliday, isBusinessDay: isBusinessDay,
    nextBusinessDay: nextBusinessDay, missingHolidayYear: missingHolidayYear
  };
})(window.ET = window.ET || {});
