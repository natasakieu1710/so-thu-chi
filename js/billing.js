/* billing.js — Kỳ chốt & ngày trừ tiền thẻ (BR-20…BR-23, BR-32). Hàm thuần.
 * group (CLAUDE.md §8.4): { closingDay: 1..28|'end', specialClosingDay: 1..28|null, paymentDay: 1..31 }.
 * Cũng nhận dạng cũ trong ARCHITECTURE (closingDay 'EOM', specialClosing:{closingDay}) để adapter QA không vỡ.
 * Ngày vào/ra: chuỗi 'YYYY-MM-DD'. holidays tuỳ chọn, mặc định ET.HOLIDAYS_JP. */
(function (ET) {
  'use strict';
  var dates = ET.dates, calendar = ET.calendar;

  var DEFAULT_GROUPS = {
    rakuten: { id: 'grp-rakuten', name: 'Rakuten', limit: 1000000, closingDay: 'end', specialClosingDay: 25,
      specialClosingLabel: '楽天市場/楽天ペイ/楽天トラベル', paymentDay: 27 },
    saison: { id: 'grp-saison', name: 'Saison', limit: 300000, closingDay: 10, specialClosingDay: null, specialClosingLabel: null, paymentDay: 4 },
    amazon: { id: 'grp-amazon', name: 'Amazon Mastercard', limit: 500000, closingDay: 'end', specialClosingDay: null, specialClosingLabel: null, paymentDay: 26 },
    viewsuica: { id: 'grp-viewsuica', name: 'View Suica', limit: 600000, closingDay: 5, specialClosingDay: null, specialClosingLabel: null, paymentDay: 4 }
  };

  function normDay(d) { return d === 'EOM' || d === 'end' ? 'end' : Number(d); }
  function specialDay(group) {
    if (group.specialClosingDay != null) return group.specialClosingDay;
    if (group.specialClosing && group.specialClosing.closingDay != null) return group.specialClosing.closingDay;
    return null;
  }

  /** Ngày chốt áp dụng cho giao dịch (BR-20). special chỉ có tác dụng khi nhóm có 締め日 đặc biệt. */
  function closingDayFor(group, special) {
    var sp = specialDay(group);
    return normDay(special && sp != null ? sp : group.closingDay);
  }

  /** Kỳ chốt của giao dịch ngày d (BR-21): đúng ngày chốt vẫn thuộc kỳ đó. */
  function closingDateFor(group, d, special) {
    var cd = closingDayFor(group, special);
    var ym = dates.monthKey(d);
    var c = dates.dayOfMonth(ym, cd);
    if (d > c) c = dates.dayOfMonth(dates.addMonths(ym, 1), cd);
    return c;
  }

  /** Ngày trừ tiền (BR-22, BR-23): paymentDay của tháng sau tháng chốt, dời qua ngày nghỉ. */
  function dueDateFor(group, closing, holidays) {
    var raw = dates.dayOfMonth(dates.addMonths(dates.monthKey(closing), 1), group.paymentDay);
    return calendar.nextBusinessDay(raw, holidays);
  }

  function billingFor(group, d, special, holidays) {
    var c = closingDateFor(group, d, special);
    return { closingDate: c, dueDate: dueDateFor(group, c, holidays) };
  }

  /** Gợi ý "ngày trả kỳ tới" lúc nhập số đầu kỳ (AC-01.3): hoá đơn sớm nhất có ngày trừ tiền ≥ asOf. */
  function suggestNextDueDate(group, asOf, holidays) {
    var c = closingDateFor(group, asOf, false);
    var prev = dates.dayOfMonth(dates.addMonths(dates.monthKey(c), -1), closingDayFor(group, false));
    var d0 = dueDateFor(group, prev, holidays);
    return d0 >= asOf ? d0 : dueDateFor(group, c, holidays);
  }

  /** Kỳ trả sau nữa (BR-32): paymentDay của tháng sau tháng nextDueDate, dời theo BR-23. */
  function followingDueDate(group, nextDueDate, holidays) {
    var raw = dates.dayOfMonth(dates.addMonths(dates.monthKey(nextDueDate), 1), group.paymentDay);
    return calendar.nextBusinessDay(raw, holidays);
  }

  /** Phân bổ số đầu kỳ vào hoá đơn (BR-32). @returns [{dueDate, amount}] (bỏ phần = 0) */
  function openingBills(group, holidays) {
    var o = group.opening;
    if (!o || !o.nextDueDate) return [];
    var out = [];
    if (o.nextDueAmount > 0) out.push({ dueDate: o.nextDueDate, amount: o.nextDueAmount });
    var rest = (o.used || 0) - (o.nextDueAmount || 0);
    if (rest > 0) out.push({ dueDate: followingDueDate(group, o.nextDueDate, holidays), amount: rest });
    return out;
  }

  ET.billing = {
    DEFAULT_GROUPS: DEFAULT_GROUPS, closingDayFor: closingDayFor, closingDateFor: closingDateFor, dueDateFor: dueDateFor,
    billingFor: billingFor, suggestNextDueDate: suggestNextDueDate, followingDueDate: followingDueDate, openingBills: openingBills
  };
})(window.ET = window.ET || {});
