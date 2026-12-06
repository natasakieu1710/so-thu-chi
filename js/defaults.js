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
    ['cat-vn-purchase', 'expense', 'business', 'vn', 'Mua hàng', '🛍️', '#BE185D'],
    ['cat-vn-ship-jp', 'expense', 'business', 'vn', 'Ship trong Nhật', '🚚', '#0369A1'],
    ['cat-vn-ship-vn', 'expense', 'business', 'vn', 'Gửi hàng về VN', '✈️', '#1D4ED8'],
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
    ['src-cash', 'Tiền mặt', 'cash', null, false]
  ];
  var PRIMARY = {};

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

  function defaultCardGroups(today) { return []; }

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

  function defaultTemplates(month) { return []; }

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
