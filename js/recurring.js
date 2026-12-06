/* recurring.js — Khoản cố định (BR-50…BR-54). Lần nhắc CHƯA xử lý không lưu: tính ra từ mẫu. Hàm thuần. */
(function (ET) {
  'use strict';
  var dates = ET.dates, calendar = ET.calendar;

  /** Mẫu có áp dụng cho tháng ym không (BR-50). */
  function appliesTo(t, ym) {
    if (ym < t.startMonth) return false;
    if (t.frequency === 'monthly') return true;
    if (t.frequency === 'even_months') return Number(ym.slice(5)) % 2 === 0;
    if (t.frequency === 'bimonthly') {
      var a = t.startMonth.split('-').map(Number), b = ym.split('-').map(Number);
      return ((b[0] - a[0]) * 12 + (b[1] - a[1])) % 2 === 0;
    }
    return false;
  }

  /** Ngày đến hạn của kỳ ym (BR-50). */
  function dueDateOf(t, ym, holidays) {
    var d = dates.dayOfMonth(ym, t.day);
    return t.shiftIfHoliday ? calendar.nextBusinessDay(d, holidays) : d;
  }

  /** Số tiền của lần đến hạn (BR-53). null = kiểu Thay đổi chưa có số. */
  function amountFor(t, dueDate) {
    if (t.priceChange && t.priceChange.date && t.priceChange.newAmount && dueDate >= t.priceChange.date) return t.priceChange.newAmount;
    return t.amountMode === 'fixed' ? t.amount : (t.amount || null);
  }

  /** Mốc sớm nhất được nhắc (BR-52): max(ngày 1 của tháng bắt đầu, ngày cài đặt). */
  function earliest(t, setupDate) {
    var a = t.startMonth + '-01';
    return setupDate && setupDate > a ? setupDate : a;
  }

  /**
   * Các lần nhắc chưa xử lý có ngày đến hạn ≤ today (AC-11.1). setupDate: 'YYYY-MM-DD' (null → không có lần nhắc quá khứ trước hôm nay).
   * @returns [{template, period, dueDate, amount, overdueDays}] sắp theo ngày.
   */
  function pending(data, today, setupDate, holidays) {
    var done = Object.create(null);
    data.occurrences.forEach(function (o) { done[o.templateId + '|' + o.period] = 1; });
    var out = [];
    data.templates.forEach(function (t) {
      if (!t.isActive) return;
      // BR-52 v2.1: mốc có thể theo từng mẫu (hàm t → mốc đầu kỳ của nguồn của mẫu)
      var base = (typeof setupDate === 'function' ? setupDate(t) : setupDate) || today;
      var from = earliest(t, base);
      var ym = from.slice(0, 7), end = today.slice(0, 7), guard = 0;
      while (ym <= end && guard++ < 240) {
        if (appliesTo(t, ym) && !done[t.id + '|' + ym]) {
          var due = dueDateOf(t, ym, holidays);
          if (due >= from && due <= today) out.push({ template: t, period: ym, dueDate: due, amount: amountFor(t, due), overdueDays: dates.diffDays(due, today) });
        }
        ym = dates.addMonths(ym, 1);
      }
    });
    return out.sort(function (a, b) { return a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0; });
  }

  /** n lần đến hạn kế tiếp có ngày ≥ fromDate (AC-10.4). */
  function nextDues(t, fromDate, n, holidays) {
    var out = [], ym = (fromDate > t.startMonth + '-01' ? fromDate : t.startMonth + '-01').slice(0, 7);
    ym = dates.addMonths(ym, -1);
    for (var i = 0; i < 60 && out.length < n; i++) {
      if (appliesTo(t, ym)) {
        var d = dueDateOf(t, ym, holidays);
        if (d >= fromDate && d >= t.startMonth + '-01') out.push({ period: ym, dueDate: d, amount: amountFor(t, d) });
      }
      ym = dates.addMonths(ym, 1);
    }
    return out;
  }

  /** Ngày bắt đầu nhắc đổi giá: D − 1 tháng (cùng ngày; không có thì cuối tháng trước) (AC-12.1). */
  function priceChangeNoticeFrom(dateD) {
    var prevYm = dates.addMonths(dateD.slice(0, 7), -1);
    return dates.dayOfMonth(prevYm, Number(dateD.slice(8)));
  }
  function priceChangeReminders(data, today) {
    return data.templates.filter(function (t) {
      var pc = t.priceChange;
      return t.isActive && pc && pc.date && pc.newAmount && !pc.acknowledged && today >= priceChangeNoticeFrom(pc.date);
    });
  }

  /** Lần trước của mẫu (gợi ý "Lần trước: 8,540円", AC-11.2). */
  function lastAmount(data, templateId) {
    var best = null;
    data.occurrences.forEach(function (o) {
      if (o.templateId !== templateId || o.status !== 'confirmed') return;
      var tx = data.transactions.find(function (x) { return x.id === o.transactionId; });
      if (tx && (!best || o.period > best.period)) best = { period: o.period, amount: tx.amount };
    });
    return best ? best.amount : null;
  }

  ET.recurring = {
    appliesTo: appliesTo, dueDateOf: dueDateOf, amountFor: amountFor, pending: pending, nextDues: nextDues,
    priceChangeNoticeFrom: priceChangeNoticeFrom, priceChangeReminders: priceChangeReminders, lastAmount: lastAmount
  };
})(window.ET = window.ET || {});
