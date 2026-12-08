/* app.js — Khởi động, định tuyến (hash), trạng thái phiên, đồng bộ nhiều tab (AC-22.5). */
(function (ET) {
  'use strict';
  var h = ET.dom.h, dom = ET.dom, dates = ET.dates;

  ET.APP_VERSION = '2.2.0-dev';

  var ROUTES = {
    home: { title: 'Trang chủ', month: false, fab: true, render: function (app) { return ET.views.home(app); } },
    history: { title: 'Lịch sử', month: true, fab: true, render: function (app) { return ET.views.history(app); } },
    reports: { title: 'Báo cáo', month: true, fab: false, render: function (app) { return ET.reports.view(app); } },
    business: { title: 'Kinh doanh', month: false, fab: true, render: function (app) { return ET.business.view(app); } },
    settings: { title: 'Cài đặt', month: false, fab: false, render: function (app) { return ET.settingsView.view(app); } }
  };

  function boot() {
    var storage = ET.storage.createStorage();
    var loaded = storage.load();
    if (loaded.status === 'corrupt') { renderCorrupt(storage, loaded); return; }
    start(storage, loaded.status === 'ok' ? loaded.data : null, loaded.movedBatches);
  }

  /** BR-67: câu thông báo chuyển đợt Đang gom (dùng khi mở app và trong tóm tắt nhập file). */
  function movedMessage(names) {
    return 'Đã chuyển ' + names.length + ' đợt Đang gom (' + names.join(', ') + ') về Hàng chờ gửi';
  }

  function start(storage, data, movedBatches) {
    var firstRun = !data;
    var repo = ET.repository.createRepository(storage, data);
    var app = {
      repo: repo,
      state: { route: 'home', month: dates.currentMonth(), filters: ET.views.emptyFilters(), report: null, reportOpts: {}, settingsPage: null,
        businessTab: 'vn', pokemonTab: 'awaiting_result', openBill: null, openBatch: null, txLimit: 0 },
      render: render,
      go: function (route) { if (location.hash !== '#/' + route) location.hash = '#/' + route; else render(); },
      openAdd: function (type) {
        if (app.state.route === 'business' && app.state.businessTab === 'pokemon' && !type) { ET.pokemonUI.openItemForm(app, null); return; }   // V1.1: + ở tab Pokemon = thêm món
        if (app.state.route === 'business' && !type) { ET.business.openGoods(app); return; }   // AC-02.4 v2.5: + ở tab Hàng VN = Thêm hàng
        ET.txForm.open(app, null, { type: type });
      },
      movedMessage: movedMessage,
      openEdit: function (id) { ET.txForm.open(app, id); },
      clearFilters: function (silent) { app.state.filters = ET.views.emptyFilters(); app.state.txLimit = 0; if (!silent) render(); },
      showFiltered: function (partial) { app.state.filters = Object.assign(ET.views.emptyFilters(), partial); app.state.txLimit = 0; app.go('history'); },
      openReport: function (id, opts) { app.state.report = id; app.state.reportOpts = opts || {}; app.state.openBill = null; if (app.state.route === 'reports') { render(); window.scrollTo(0, 0); } else app.go('reports'); },
      doExport: function () {
        var out = repo.exportBackup();
        dom.downloadText(out.filename, out.json, 'application/json');
        dom.toast('Đã xuất dữ liệu: ' + out.filename);
      }
    };
    ET.app = app;

    var shell = buildShell(app);
    document.getElementById('root').replaceChildren(shell.root);

    function parseRoute() {
      var r = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
      return ROUTES[r] ? r : 'home';
    }

    function render(opts) {
      opts = opts || {};
      var route = app.state.route = parseRoute();
      var def = ROUTES[route];
      shell.setRoute(route, def);
      var scrollY = window.scrollY;
      shell.view.replaceChildren(def.render(app));
      if (opts.keepFocus) {
        var el = document.getElementById(opts.keepFocus) || document.querySelector('#root [data-testid="' + opts.keepFocus + '"]');
        if (el) {
          el.focus();
          if (el.tagName === 'INPUT' && (el.type === 'search' || el.type === 'text')) { try { var l = el.value.length; el.setSelectionRange(l, l); } catch (e) { /* ignore */ } }
        }
        window.scrollTo(0, scrollY);
      }
    }

    var lastRoute = null;
    window.addEventListener('hashchange', function () {
      var r = parseRoute();
      if (r !== lastRoute) { app.state.txLimit = 0; window.scrollTo(0, 0); }
      lastRoute = r;
      render();
      shell.focusTitle();
    });
    repo.onChange(function () {
      var a = document.activeElement;
      render({ keepFocus: a && shell.view.contains(a) ? (a.id || a.getAttribute('data-testid')) : null });
    });

    window.addEventListener('storage', function (e) {
      if (e.key !== ET.storage.KEY && e.key !== null) return;
      var r = storage.load();
      if (r.status === 'ok') { repo.reloadFrom(r.data); dom.toast('Dữ liệu vừa được cập nhật từ một tab khác'); }
      else if (r.status === 'empty') { location.reload(); }
      else { dom.closeAllModals(); renderCorrupt(storage, r); }
    });

    document.addEventListener('keydown', function (e) {
      if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.metaKey && !e.altKey && !dom.hasOpenModal()) {
        var t = e.target, tag = t && t.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
        e.preventDefault(); app.openAdd();
      }
    });

    if (repo.initError) dom.toast(repo.initError, 'error');
    if (!storage.isPersistent()) dom.toast('Trình duyệt đang chặn lưu trữ — dữ liệu sẽ mất khi đóng trang.', 'error');
    lastRoute = parseRoute();
    render();
    if (movedBatches && movedBatches.length) dom.toast(movedMessage(movedBatches));
    if (firstRun) ET.setup.open(app);                        // AC-01.1
  }

  function buildShell(app) {
    var NAV = [['home', '🏠', 'Trang chủ'], ['history', '📒', 'Lịch sử'], ['reports', '📊', 'Báo cáo'], ['business', '📦', 'Kinh doanh'], ['settings', '⚙️', 'Cài đặt']];
    var links = {};
    var nav = h('nav', { class: 'nav', 'aria-label': 'Điều hướng chính', testid: 'nav' }, [
      h('div', { class: 'brand' }, [h('span', { class: 'brand-logo', 'aria-hidden': 'true' }, '円'), h('span', null, 'Sổ thu chi')]),
      h('ul', { class: 'nav-list' }, NAV.map(function (n) {
        var a = h('a', { href: '#/' + n[0], class: 'nav-link', testid: 'nav-' + n[0] }, [h('span', { class: 'nav-ico', 'aria-hidden': 'true' }, n[1]), h('span', { class: 'nav-text' }, n[2])]);
        links[n[0]] = a;
        return h('li', null, a);
      }))
    ]);
    var title = h('h1', { class: 'page-title', tabindex: '-1', testid: 'page-title' });
    var monthSlot = h('div', { class: 'month-slot' });
    var addBtn = h('button', { type: 'button', class: 'btn btn-primary btn-add', testid: 'add-btn', onclick: function () { app.openAdd(); }, 'aria-keyshortcuts': 'N' }, '+ Thêm giao dịch');
    var view = h('main', { class: 'view', id: 'view', testid: 'view' });
    var fab = h('button', { type: 'button', class: 'fab', 'aria-label': 'Thêm giao dịch', testid: 'fab-add', onclick: function () { app.openAdd(); } }, '+');
    var root = h('div', { class: 'app' }, [
      h('a', { href: '#view', class: 'skip-link', onclick: function (e) { e.preventDefault(); title.focus(); } }, 'Bỏ qua tới nội dung'),
      nav,
      h('div', { class: 'content' }, [h('header', { class: 'topbar' }, [title, monthSlot, addBtn]), view]),
      fab
    ]);
    function setRoute(route, def) {
      Object.keys(links).forEach(function (k) {
        links[k].classList.toggle('active', k === route);
        if (k === route) links[k].setAttribute('aria-current', 'page'); else links[k].removeAttribute('aria-current');
      });
      title.textContent = def.title;
      document.title = def.title + ' · Sổ thu chi';
      monthSlot.replaceChildren(def.month ? ET.components.monthPicker(app.state.month, function (m) {
        app.state.month = m; app.state.txLimit = 0; app.state.openBill = null;
        app.render({ keepFocus: document.activeElement ? document.activeElement.getAttribute('data-testid') : null });
      }) : '');
      fab.classList.toggle('hidden', !def.fab);
      addBtn.classList.toggle('hidden', !def.fab);
    }
    return { root: root, view: view, setRoute: setRoute, focusTitle: function () { title.focus(); } };
  }

  /** AC-22.3: dữ liệu hỏng / không hỗ trợ — không ghi đè. */
  function renderCorrupt(storage, loaded) {
    var root = document.getElementById('root');
    root.replaceChildren(h('main', { class: 'corrupt', testid: 'corrupt-screen' }, h('div', { class: 'card corrupt-card' }, [
      h('div', { class: 'empty-ico', 'aria-hidden': 'true' }, '⚠️'),
      h('h1', null, 'Không đọc được dữ liệu'),
      h('p', null, 'Dữ liệu lưu trong trình duyệt bị hỏng hoặc thuộc phiên bản không được hỗ trợ. Ứng dụng chưa thay đổi gì. Bạn có thể tải bản dữ liệu thô về máy để cứu, sau đó đặt lại app.'),
      h('details', null, [h('summary', null, 'Chi tiết lỗi'), h('ul', { class: 'error-list' }, (loaded.errors || []).slice(0, 10).map(function (e) { return h('li', null, e); }))]),
      h('div', { class: 'btn-row' }, [
        h('button', { type: 'button', class: 'btn btn-primary', testid: 'corrupt-download', onclick: function () {
          dom.downloadText('so-thu-chi-du-lieu-tho-' + dates.fileStamp() + '.txt', loaded.raw || storage.readRaw() || '', 'text/plain');
        } }, 'Tải bản dữ liệu thô về máy'),
        h('button', { type: 'button', class: 'btn btn-danger-solid', testid: 'corrupt-reset', onclick: function () {
          dom.confirmDialog({ title: 'Đặt lại app', danger: true, okLabel: 'Đặt lại', requireText: 'XOA', testid: 'confirm-corrupt-reset',
            message: 'Dữ liệu hỏng sẽ bị xoá và app trở về trạng thái ban đầu. Hãy chắc chắn bạn đã tải bản dữ liệu thô nếu cần.' })
            .then(function (ok) { if (!ok) return; storage.clear(); location.hash = '#/home'; location.reload(); });
        } }, 'Đặt lại app')
      ])
    ])));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.ET = window.ET || {});
