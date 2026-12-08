/* storage.js — Lớp lưu trữ localStorage (US-22). Một khoá chứa toàn bộ dataset, định dạng trùng file sao lưu (§8).
 * - Dữ liệu hỏng / phiên bản không hỗ trợ: KHÔNG ghi đè, trả 'corrupt' kèm bản thô (AC-22.3, BR-60)
 * - Ghi thất bại: trả lỗi để repository giữ nguyên trạng thái (AC-22.2)
 * - v1 (khoá 'expense-tracker:v1') không bị đọc, không bị xoá (BR-60, ARCHITECTURE §9.2). */
(function (ET) {
  'use strict';
  var domain = ET.domain;

  var KEY = 'so-thu-chi:v2';
  var LEGACY_KEY = 'expense-tracker:v1';
  var MAX_FILE_BYTES = 10 * 1024 * 1024;

  /** Chuỗi JSON -> chuyển bản cũ (BR-67) -> validate (BR-60) -> chuẩn hoá. @returns {{ok:true, data, movedBatches}|{ok:false, errors:string[]}} */
  function parseDataset(text) {
    var obj;
    try { obj = JSON.parse(text); } catch (e) { return { ok: false, errors: ['File không phải JSON hợp lệ'] }; }
    var m = domain.migrateDataset(obj);
    var errs = domain.validateDataset(m.data);
    if (errs.length) return { ok: false, errors: errs };
    return { ok: true, data: domain.normalizeDataset(m.data), movedBatches: m.movedBatches };
  }

  function memoryBackend() {
    var m = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; },
      _dump: m
    };
  }

  function createStorage(backend) {
    var be = backend, persistent = true;
    if (!be) {
      try {
        be = window.localStorage;
        be.setItem('__stc_probe__', '1'); be.removeItem('__stc_probe__');
      } catch (e) { persistent = false; be = memoryBackend(); }
    }

    function load() {
      var raw;
      try { raw = be.getItem(KEY); } catch (e) { return { status: 'corrupt', raw: '', errors: ['Không đọc được bộ nhớ trình duyệt: ' + e.message] }; }
      if (raw == null) return { status: 'empty' };
      var r = parseDataset(raw);
      if (!r.ok) return { status: 'corrupt', raw: raw, errors: r.errors };
      if (r.movedBatches.length) {                                  // BR-67: ghi lại dữ liệu đã chuyển (nguyên tử), báo một lần
        var w = save(r.data);
        if (!w.ok) return { status: 'corrupt', raw: raw, errors: [w.error] };
      }
      return { status: 'ok', data: r.data, movedBatches: r.movedBatches };
    }

    function save(data) {
      try { be.setItem(KEY, JSON.stringify(data)); return { ok: true }; }
      catch (e) { return { ok: false, error: 'Không lưu được dữ liệu (bộ nhớ trình duyệt đầy hoặc bị chặn). Thay đổi chưa được lưu.' }; }
    }

    function readRaw() { try { return be.getItem(KEY); } catch (e) { return null; } }
    function readLegacy() { try { return be.getItem(LEGACY_KEY); } catch (e) { return null; } }
    function clear() { try { be.removeItem(KEY); } catch (e) { /* ignore */ } }

    return { load: load, save: save, clear: clear, readRaw: readRaw, readLegacy: readLegacy, isPersistent: function () { return persistent; } };
  }

  ET.storage = { KEY: KEY, LEGACY_KEY: LEGACY_KEY, MAX_FILE_BYTES: MAX_FILE_BYTES, parseDataset: parseDataset, createStorage: createStorage, memoryBackend: memoryBackend };
})(window.ET = window.ET || {});
