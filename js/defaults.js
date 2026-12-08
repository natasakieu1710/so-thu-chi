/* defaults.js — Dữ liệu mặc định v2 (CLAUDE.md §4, §9). Id cố định, không đổi (danh sách id: docs/dev/ARCHITECTURE.md §10). */
(function (ET) {
  'use strict';
  var B = ET.billing.DEFAULT_GROUPS;

  var APP_ID = 'so-thu-chi';
  var SCHEMA_VERSION = 2;
  var SPECIAL_LABEL = '楽天市場/楽天ペイ/楽天トラベル';

  var COLOR_CHOICES = ['#B45309', '#C2410C', '#B91C1C', '#BE185D', '#A21CAF', '#7C3AED', '#4338CA', '#1D4ED8',
    '#0369A1', '#0E7490', '#0F766E', '#15803D', '#4D7C0F', '#A16207', '#57534E', '#475569'];
  var ICON_CHOICES = ['🏠', '🔥', '💧', '📶', '🛡️', '🛒', '🍜', '🧻', '🧸', '💊', '👕', '🚃', '🎡', '🎁', '🇻🇳', '📚',
    '📦', '💼', '👶', '↩️', '💰', '🛍️', '🚚', '✈️', '🧾', '🎴', '🏷️', '📮', '💴', '☕', '🍺', '🐶', '💇', '🚗', '⛽',
    '🅿️', '📱', '💻', '🎮', '🎵', '📰', '🏥', '🦷', '👓', '🎂', '💐', '🏦', '📈', '🪙', '🔧', '🧹', '🧺', '⭐'];

  // [id, type, book, segment, name, icon, color, isSystem]
  var CATS = [
    ['cat-f-housing', 'expense', 'family', null, 'Nhà ở', '🏠', '#7C3AED'],
    ['cat-f-utilities', 'expense', 'family', null, 'Điện–gas', '🔥', '#C2410C'],
    ['cat-f-water', 'expense', 'family', null, 'Nước', '💧', '#0369A1'],
    ['cat-f-telecom', 'expense', 'family', null, 'Internet–điện thoại', '📶', '#4338CA'],
    ['cat-f-insurance', 'expense', 'family', null, 'Bảo hiểm', '🛡️', '#475569'],
    ['cat-f-supermarket', 'expense', 'family', null, 'Siêu thị', '🛒', '#15803D'],
    ['cat-f-dining', 'expense', 'family', null, 'Ăn ngoài', '🍜', '#B45309'],
    ['cat-f-household', 'expense', 'family', null, 'Đồ dùng gia đình (日用品)', '🧻', '#0E7490'],
    ['cat-f-kids', 'expense', 'family', null, 'Con nhỏ', '🧸', '#BE185D'],
    ['cat-f-health', 'expense', 'family', null, 'Y tế', '💊', '#B91C1C'],
    ['cat-f-clothing', 'expense', 'family', null, 'Quần áo', '👕', '#A21CAF'],
    ['cat-f-transport', 'expense', 'family', null, 'Đi lại', '🚃', '#1D4ED8'],
    ['cat-f-leisure', 'expense', 'family', null, 'Giải trí/du lịch', '🎡', '#0F766E'],
    ['cat-f-gifts', 'expense', 'family', null, 'Quà & hiếu hỷ', '🎁', '#BE185D'],
    ['cat-f-remit', 'expense', 'family', null, 'Gửi về VN (仕送り)', '🇻🇳', '#B91C1C'],
    ['cat-f-education', 'expense', 'family', null, 'Học tập', '📚', '#4D7C0F'],
    ['cat-f-other-exp', 'expense', 'family', null, 'Khác', '📦', '#57534E', true],
    ['cat-f-salary', 'income', 'family', null, 'Lương', '💼', '#15803D'],
    ['cat-f-child-allowance', 'income', 'family', null, '児童手当', '👶', '#0F766E'],
    ['cat-f-refund', 'income', 'family', null, 'Hoàn tiền', '↩️', '#0369A1', true],
    ['cat-f-other-inc', 'income', 'family', null, 'Khác', '💰', '#57534E', true],
    ['cat-vn-purchase', 'expense', 'business', 'vn', 'Mua hàng', '🛍️', '#BE185D', true],
    ['cat-vn-ship-jp', 'expense', 'business', 'vn', 'Ship trong Nhật', '🚚', '#0369A1'],
    ['cat-vn-ship-vn', 'expense', 'business', 'vn', 'Gửi hàng về VN', '✈️', '#1D4ED8', true],
    ['cat-vn-packing', 'expense', 'business', 'vn', 'Đóng gói', '📦', '#A16207'],
    ['cat-vn-other', 'expense', 'business', 'vn', 'Phí khác', '🧾', '#57534E', true],
    ['cat-pk-buy', 'expense', 'business', 'pokemon', 'Mua', '🎴', '#B45309', true],
    ['cat-pk-fee', 'expense', 'business', 'pokemon', 'Phí sàn', '🏷️', '#57534E', true],
    ['cat-pk-ship', 'expense', 'business', 'pokemon', 'Ship', '📮', '#0369A1', true],
    ['cat-pk-sale', 'income', 'business', 'pokemon', 'Bán', '💴', '#15803D', true]
  ];
  var REFUND_CATEGORY = 'cat-f-refund';

  // [id, name, kind, cardGroupId, isSavings]
  var SOURCES = [
    ['src-yucho-h', 'Yucho (chồng)', 'bank', null, false],
    ['src-yucho-w', 'Yucho (vợ)', 'bank', null, true],
    ['src-smbc', 'SMBC', 'bank', null, false],
    ['src-cash', 'Tiền mặt', 'cash', null, false],
    ['src-paypay', 'PayPay', 'ewallet', null, false],
    ['src-rakuten-main', 'Rakuten chính', 'card', 'grp-rakuten', false],
    ['src-rakuten-sub1', 'Rakuten phụ 1', 'card', 'grp-rakuten', false],
    ['src-rakuten-sub2', 'Rakuten phụ 2', 'card', 'grp-rakuten', false],
    ['src-saison', 'Saison', 'card', 'grp-saison', false],
    ['src-amazon', 'Amazon Mastercard', 'card', 'grp-amazon', false],
    ['src-viewsuica', 'View Suica', 'card', 'grp-viewsuica', false]
  ];
  var PRIMARY = { 'grp-rakuten': 'src-rakuten-main', 'grp-saison': 'src-saison', 'grp-amazon': 'src-amazon', 'grp-viewsuica': 'src-viewsuica' };

  function defaultSettings() {
    return { currency: 'JPY', setupCompletedAt: null, lastUsedSourceId: null, lastUsedPayer: null, lastExchangeRate: null,
      lastExportAt: null, backupReminderSnoozedUntil: null, defaultMarketplaceFeeRate: 0.1 };   // lastSaleSourceId (V1.1) tuỳ chọn: chỉ có sau lần bán đầu, để dữ liệu V1 round-trip giống hệt
  }

  function defaultSources(now, today) {
    return SOURCES.map(function (s, i) {
      var card = s[2] === 'card';
      return { id: s[0], name: s[1], kind: s[2], cardGroupId: s[3], isSavings: s[4], defaultPayer: null,
        openingBalance: card ? null : 0, openingAsOf: card ? null : today, isHidden: false, order: i + 1, createdAt: now, updatedAt: now };
    });
  }

  function defaultCardGroups(today) {
    return ['rakuten', 'saison', 'amazon', 'viewsuica'].map(function (k) {
      var g = B[k];
      return { id: g.id, name: g.name, limit: g.limit, closingDay: g.closingDay, specialClosingDay: g.specialClosingDay,
        specialClosingLabel: g.specialClosingLabel, paymentDay: g.paymentDay, paymentSourceId: 'src-yucho-h',
        primaryCardId: PRIMARY[g.id],
        opening: { asOf: today, nextDueDate: null, nextDueAmount: 0, used: 0, available: g.limit },
        lastReconciliation: null };
    });
  }

  function defaultCategories(now) {
    var order = {};
    return CATS.map(function (c) {
      var k = c[1] + c[2] + c[3];
      order[k] = (order[k] || 0) + 1;
      return { id: c[0], type: c[1], book: c[2], segment: c[3], name: c[4], icon: c[5], color: c[6], isSystem: !!c[7],
        isHidden: false, order: order[k], createdAt: now, updatedAt: now };
    });
  }

  function tpl(id, name, type, categoryId, sourceId, freq, startMonth, day, shift, mode, amount, note, priceChange) {
    return { id: id, name: name, type: type, book: 'family', segment: null, categoryId: categoryId, sourceId: sourceId,
      payer: 'husband', frequency: freq, startMonth: startMonth, day: day, shiftIfHoliday: shift, amountMode: mode,
      amount: amount, priceChange: priceChange || null, note: note || '', isActive: true };
  }

  function defaultTemplates(month) {
    return [
      tpl('tpl-salary', 'Lương', 'income', 'cat-f-salary', 'src-yucho-h', 'monthly', month, 20, false, 'variable', null),
      tpl('tpl-rent', 'Tiền nhà', 'expense', 'cat-f-housing', 'src-yucho-h', 'monthly', month, 25, false, 'fixed', 70000),
      tpl('tpl-utilities', 'Điện + gas', 'expense', 'cat-f-utilities', 'src-smbc', 'monthly', month, 20, false, 'variable', null,
        'Thực tế trừ ngày 20–30, một hoá đơn chung'),
      tpl('tpl-water', 'Nước', 'expense', 'cat-f-water', 'src-smbc', 'bimonthly', '2026-12', 1, false, 'variable', null),
      tpl('tpl-jcom', 'J:COM NET 320M + AI Wi-Fi', 'expense', 'cat-f-telecom', 'src-rakuten-main', 'monthly', month, 5, false, 'fixed', 2618,
        'Ngày thẻ ghi nhận do công ty thẻ quyết định — xem 楽天e-NAVI rồi sửa. Lần thu đầu gộp 2 tháng. Golden Week/Tết có thể gộp 2 tháng.',
        { date: null, newAmount: 3718, acknowledged: false }),
      tpl('tpl-rakuten-mobile', 'Rakuten Mobile', 'expense', 'cat-f-telecom', 'src-rakuten-main', 'monthly', month, 12, false, 'fixed', 3278,
        'Phí tháng trước, ghi vào thẻ khoảng ngày 11–13'),
      tpl('tpl-linemo', 'LINEMO (ベストプラン)', 'expense', 'cat-f-telecom', 'src-yucho-w', 'monthly', month, 26, true, 'fixed', 990,
        '2,090円 nếu dùng quá 3GB'),
      tpl('tpl-child-allowance', '児童手当', 'income', 'cat-f-child-allowance', 'src-yucho-h', 'even_months', month, 5, true, 'fixed', 30000,
        'Sau khi nhận, ghi Chuyển sang Yucho (vợ) nếu cần')
    ];
  }

  /** Dataset lần đầu mở app (AC-01.1, AC-21.2). nowIso: ISO UTC; today: 'YYYY-MM-DD' giờ máy. */
  function emptyDataset(nowIso, today) {
    return {
      app: APP_ID, schemaVersion: SCHEMA_VERSION, settings: defaultSettings(),
      sources: defaultSources(nowIso, today), cardGroups: defaultCardGroups(today), categories: defaultCategories(nowIso),
      transactions: [], templates: defaultTemplates(today.slice(0, 7)), occurrences: [], batches: [], pokemonItems: []
    };
  }

  ET.defaults = {
    APP_ID: APP_ID, SCHEMA_VERSION: SCHEMA_VERSION, SPECIAL_LABEL: SPECIAL_LABEL, REFUND_CATEGORY: REFUND_CATEGORY,
    COLOR_CHOICES: COLOR_CHOICES, ICON_CHOICES: ICON_CHOICES, PRIMARY: PRIMARY,
    defaultSettings: defaultSettings, defaultSources: defaultSources, defaultCardGroups: defaultCardGroups,
    defaultCategories: defaultCategories, defaultTemplates: defaultTemplates, emptyDataset: emptyDataset
  };
})(window.ET = window.ET || {});
