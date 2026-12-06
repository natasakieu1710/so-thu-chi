/* ui/dom.js — Tiện ích DOM an toàn XSS: văn bản luôn qua textContent/createTextNode, KHÔNG innerHTML với dữ liệu.
 * Gồm: h() tạo phần tử, toast (aria-live), modal có focus trap + xếp chồng, hộp xác nhận. */
(function (ET) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  /** h('div', {class, testid, onclick, ...}, children). Tag 'svg:xxx' tạo phần tử SVG. */
  function h(tag, attrs, children) {
    var isSvg = tag.indexOf('svg:') === 0;
    var el = isSvg ? document.createElementNS(SVG_NS, tag.slice(4)) : document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.setAttribute('class', v);
      else if (k === 'testid') el.setAttribute('data-testid', v);
      else if (k === 'dataset') Object.keys(v).forEach(function (d) { el.dataset[d] = v[d]; });
      else if (k === 'style' && typeof v === 'object') Object.keys(v).forEach(function (s) {
        if (s.indexOf('--') === 0) el.style.setProperty(s, v[s]); else el.style[s] = v[s];
      });
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (!isSvg && (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected' || k === 'maxLength')) el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    append(el, children);
    return el;
  }

  function append(el, children) {
    if (children == null || children === false) return;
    if (Array.isArray(children)) { for (var i = 0; i < children.length; i++) append(el, children[i]); return; }
    if (children instanceof Node) el.appendChild(children);
    else el.appendChild(document.createTextNode(String(children)));
  }

  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  /** AC-15.1: toast tự ẩn ~3 giây, trong vùng aria-live. */
  function toast(message, kind) {
    var wrap = document.getElementById('toasts');
    if (!wrap) return;
    var t = h('div', { class: 'toast' + (kind === 'error' ? ' toast-error' : ''), testid: kind === 'error' ? 'toast-error' : 'toast' }, message);
    wrap.appendChild(t);
    setTimeout(function () { t.remove(); }, kind === 'error' ? 5000 : 3000);
  }

  // ---------- Modal (xếp chồng, focus trap, Esc, trả focus) ----------
  var stack = [];
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  /**
   * opts: {title, content(Node), testid, className, onRequestClose: () => boolean|Promise<boolean>}
   * @returns {{close: Function, el: HTMLElement}}
   */
  function openModal(opts) {
    var prevFocus = document.activeElement;
    var titleId = 'mt-' + Math.random().toString(36).slice(2, 8);
    var modal = h('div', { class: 'modal ' + (opts.className || ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, testid: opts.testid || 'modal' }, [
      h('div', { class: 'modal-head' }, [
        h('h2', { id: titleId }, opts.title),
        h('button', { class: 'btn-icon', type: 'button', 'aria-label': 'Đóng', testid: 'modal-close', onclick: function () { requestClose(entry); } }, '✕')
      ]),
      opts.content
    ]);
    var backdrop = h('div', { class: 'modal-backdrop' }, modal);
    backdrop.addEventListener('mousedown', function (e) { if (e.target === backdrop) requestClose(entry); });
    modal.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab') return;
      var f = Array.prototype.filter.call(modal.querySelectorAll(FOCUSABLE), function (x) { return x.offsetParent !== null; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    document.body.appendChild(backdrop);
    document.body.classList.add('modal-open');
    var entry = { el: backdrop, modal: modal, prevFocus: prevFocus, opts: opts, closed: false };
    entry.close = function () { closeEntry(entry); };
    stack.push(entry);
    setTimeout(function () {
      var target = modal.querySelector('[data-autofocus]') || modal.querySelector(FOCUSABLE);
      if (target) target.focus();
    }, 0);
    return { close: entry.close, el: modal };
  }

  function closeEntry(entry) {
    if (entry.closed) return;
    entry.closed = true;
    entry.el.remove();
    stack = stack.filter(function (e) { return e !== entry; });
    if (!stack.length) document.body.classList.remove('modal-open');
    if (entry.prevFocus && document.contains(entry.prevFocus) && entry.prevFocus.focus) entry.prevFocus.focus();
    // BUG-102: modal đóng bằng một cú chạm → chặn cú chạm thứ hai (double-tap, chỉ màn cảm ứng) cùng chỗ để nó không rơi xuống thanh điều hướng
    if (lastPointer && Date.now() - lastPointer.t < 600) shield = { x: lastPointer.x, y: lastPointer.y, until: Date.now() + 350 };
  }

  var lastPointer = null, shield = null;
  document.addEventListener('pointerdown', function (e) { lastPointer = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY, t: Date.now() } : null; }, true);
  function swallowEcho(e) {
    if (!shield) return;
    if (Date.now() > shield.until) { shield = null; return; }
    if (Math.abs(e.clientX - shield.x) <= 24 && Math.abs(e.clientY - shield.y) <= 24) { e.preventDefault(); e.stopPropagation(); }
  }
  document.addEventListener('click', swallowEcho, true);

  function requestClose(entry) {
    var fn = entry.opts.onRequestClose;
    if (!fn) { closeEntry(entry); return; }
    Promise.resolve(fn()).then(function (ok) { if (ok !== false) closeEntry(entry); });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && stack.length) { e.preventDefault(); requestClose(stack[stack.length - 1]); }
  });

  function hasOpenModal() { return stack.length > 0; }
  function closeAllModals() { stack.slice().reverse().forEach(closeEntry); }

  /**
   * Hộp xác nhận. opts: {title, message (string|Node), okLabel, danger, requireText, extraButtons:[{label, onClick}]}
   * @returns Promise<boolean>
   */
  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var m, done = function (v) { if (m) m.close(); resolve(v); };
      var okBtn = h('button', { class: 'btn ' + (opts.danger ? 'btn-danger-solid' : 'btn-primary'), type: 'button', testid: 'confirm-ok', onclick: function () { done(true); } }, opts.okLabel || 'Đồng ý');
      var extra = null;
      if (opts.requireText) {
        okBtn.disabled = true;
        var inputId = 'ct-' + Math.random().toString(36).slice(2, 8);
        extra = h('div', { class: 'field' }, [
          h('label', { for: inputId }, 'Gõ ' + opts.requireText + ' để xác nhận'),
          h('input', { id: inputId, class: 'input', type: 'text', autocomplete: 'off', 'data-autofocus': true, testid: 'confirm-input',
            oninput: function (e) { okBtn.disabled = !ET.domain.matchesConfirmWord(e.target.value, opts.requireText); } })
        ]);
      }
      var buttons = [h('button', { class: 'btn', type: 'button', testid: 'confirm-cancel', onclick: function () { done(false); } }, opts.cancelLabel || 'Huỷ')];
      (opts.extraButtons || []).forEach(function (b) {
        buttons.push(h('button', { class: 'btn', type: 'button', testid: b.testid, onclick: b.onClick }, b.label));
      });
      buttons.push(okBtn);
      var body = h('div', null, [
        typeof opts.message === 'string' ? h('p', { class: 'confirm-msg' }, opts.message) : opts.message,
        extra,
        h('div', { class: 'modal-actions' }, buttons)
      ]);
      m = openModal({ title: opts.title, content: body, testid: opts.testid || 'confirm-dialog', className: 'modal-sm',
        onRequestClose: function () { resolve(false); return true; } });
    });
  }

  /** Tải một chuỗi về máy thành file. */
  function downloadText(filename, text, mime) {
    var blob = new Blob([text], { type: (mime || 'application/json') + ';charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: filename, style: { display: 'none' } });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }

  ET.dom = { h: h, clear: clear, append: append, toast: toast, openModal: openModal, hasOpenModal: hasOpenModal,
    closeAllModals: closeAllModals, confirmDialog: confirmDialog, downloadText: downloadText };
})(window.ET = window.ET || {});
