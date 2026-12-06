/* Фокус — логика приложения: события, шторки, установка PWA */
(function (global) {
  'use strict';

  var listEl = null;
  var editingId = null;
  var editPriority = 'med';
  var composerPriority = 'med';
  var deferredPrompt = null;
  var searchTimer = null;

  function $(sel) { return document.querySelector(sel); }

  /* ------------------------------- рендер ------------------------------ */

  function render() {
    var settings = Store.settings();
    var tasks = Store.visible();
    var emptyKind = settings.query.trim() ? 'search' : settings.filter;

    UI.renderStats(Store.stats());
    UI.renderChips(Store.counts(), settings.filter);

    var items = UI.renderList(tasks, emptyKind);
    items.forEach(attachGestures);
  }

  function attachGestures(li) {
    var id = li.dataset.id;

    Gestures.attachSwipe(li, {
      onTap: function () { openEdit(id); },
      onSwipeDone: function () {
        Store.toggle(id);
        UI.haptic(18);
      },
      onSwipeDelete: function () { deleteTask(id); }
    });

    Gestures.attachDrag(li, listEl, function (ids) {
      Store.reorder(ids);
      UI.haptic(10);
    });
  }

  /* ------------------------------- задачи ------------------------------ */

  function toggleTask(id, checkEl) {
    UI.haptic(14);
    if (checkEl) checkEl.classList.add('is-pop');
    setTimeout(function () { Store.toggle(id); }, checkEl ? 170 : 0);
  }

  function deleteTask(id) {
    var task = Store.get(id);
    if (!task) return;
    var result = Store.remove(id);
    UI.haptic(12);
    if (!result) return;
    UI.toast('«' + shorten(task.title) + '» удалена', 'Отменить', function () {
      Store.restore(result.task, result.index);
      UI.toast('Задача восстановлена');
    });
  }

  function shorten(text) {
    return text.length > 26 ? text.slice(0, 26) + '…' : text;
  }

  /* ------------------------------ шторки ------------------------------- */

  function openEdit(id) {
    var task = Store.get(id);
    if (!task) return;
    editingId = id;
    editPriority = task.priority;

    $('#editTitle').value = task.title;
    $('#editNote').value = task.note;
    $('#editDue').value = task.due || '';
    syncSeg('#editPrio', editPriority);
    UI.openSheet('editSheet');
  }

  function syncSeg(selector, value) {
    var buttons = document.querySelectorAll(selector + ' .seg-btn');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle('is-active', buttons[i].getAttribute('data-prio') === value);
    }
  }

  function saveEdit() {
    if (!editingId) return;
    var title = $('#editTitle').value.trim();
    if (!title) {
      UI.toast('Название не может быть пустым');
      return;
    }
    Store.update(editingId, {
      title: title,
      note: $('#editNote').value.trim(),
      priority: editPriority,
      due: $('#editDue').value || null
    });
    editingId = null;
    UI.closeSheets();
    UI.toast('Сохранено');
  }

  /* ------------------------------ установка ---------------------------- */

  function isStandalone() {
    return global.matchMedia('(display-mode: standalone)').matches || global.navigator.standalone === true;
  }

  function updateInstallButton() {
    var btn = $('#installBtn');
    if (!btn) return;
    btn.hidden = isStandalone() || !deferredPrompt;
  }

  function requestInstall() {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function (choice) {
        if (choice && choice.outcome === 'accepted') UI.toast('Приложение установлено');
        deferredPrompt = null;
        updateInstallButton();
      });
      return;
    }
    UI.openSheet('helpSheet');
  }

  /* ------------------------------- экспорт ----------------------------- */

  function exportTasks() {
    var data = Store.exportJSON();
    var blob = new Blob([data], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'focus-tasks-' + Store.todayISO() + '.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    UI.toast('Файл с задачами сохранён');
  }

  function importTasks(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var result = Store.importJSON(String(reader.result || ''));
      if (result.ok) UI.toast('Добавлено задач: ' + result.count);
      else UI.toast(result.reason);
    };
    reader.onerror = function () { UI.toast('Не удалось прочитать файл'); };
    reader.readAsText(file);
  }

  /* ------------------------------- события ----------------------------- */

  function bindEvents() {
    listEl.addEventListener('click', function (event) {
      var check = event.target.closest('.task-check');
      if (!check) return;
      var li = check.closest('.task');
      if (li) toggleTask(li.dataset.id, check);
    });

    document.addEventListener('click', function (event) {
      var btn = event.target.closest('.chip');
      if (btn && btn.hasAttribute('data-filter')) {
        Store.setFilter(btn.getAttribute('data-filter'));
      }
    });

    var search = $('#searchInput');
    search.addEventListener('input', function () {
      $('#searchClear').hidden = !search.value;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { Store.setQuery(search.value); }, 120);
    });

    $('#searchClear').addEventListener('click', function () {
      search.value = '';
      $('#searchClear').hidden = true;
      Store.setQuery('');
      search.focus();
    });

    var composer = $('#composer');
    var newTitle = $('#newTitle');
    var addBtn = $('#addBtn');

    newTitle.addEventListener('input', function () {
      addBtn.disabled = !newTitle.value.trim();
    });

    composer.addEventListener('submit', function (event) {
      event.preventDefault();
      var title = newTitle.value.trim();
      if (!title) return;
      Store.add({
        title: title,
        priority: composerPriority,
        due: $('#newDue').value || null
      });
      newTitle.value = '';
      $('#newDue').value = '';
      addBtn.disabled = true;
      UI.haptic(14);
      newTitle.focus();
    });

    $('#prioPicker').addEventListener('click', function (event) {
      var btn = event.target.closest('.seg-btn');
      if (!btn) return;
      composerPriority = btn.getAttribute('data-prio');
      syncSeg('#prioPicker', composerPriority);
    });

    $('#editPrio').addEventListener('click', function (event) {
      var btn = event.target.closest('.seg-btn');
      if (!btn) return;
      editPriority = btn.getAttribute('data-prio');
      syncSeg('#editPrio', editPriority);
    });

    $('#editSave').addEventListener('click', saveEdit);
    $('#editDueClear').addEventListener('click', function () { $('#editDue').value = ''; });
    $('#editDelete').addEventListener('click', function () {
      var id = editingId;
      editingId = null;
      UI.closeSheets();
      if (id) deleteTask(id);
    });

    $('#menuBtn').addEventListener('click', function () {
      $('#menuInstall').hidden = isStandalone() || !deferredPrompt;
      UI.openSheet('menuSheet');
    });

    $('#installBtn').addEventListener('click', requestInstall);
    $('#menuInstall').addEventListener('click', function () {
      UI.closeSheets();
      setTimeout(requestInstall, 260);
    });
    $('#menuHelp').addEventListener('click', function () {
      UI.closeSheets();
      setTimeout(function () { UI.openSheet('helpSheet'); }, 260);
    });
    $('#menuExport').addEventListener('click', function () {
      UI.closeSheets();
      exportTasks();
    });
    $('#menuImport').addEventListener('click', function () { $('#importFile').click(); });
    $('#importFile').addEventListener('change', function (event) {
      importTasks(event.target.files && event.target.files[0]);
      event.target.value = '';
    });
    $('#menuClearDone').addEventListener('click', function () {
      UI.closeSheets();
      var removed = Store.clearCompleted();
      UI.toast(removed ? 'Удалено выполненных: ' + removed : 'Выполненных задач нет');
    });

    document.querySelectorAll('[data-close-sheet]').forEach(function (node) {
      node.addEventListener('click', function () { UI.closeSheets(); });
    });

    $('#sheetBackdrop').addEventListener('click', function () { UI.closeSheets(); });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') UI.closeSheets();
    });

    global.addEventListener('beforeinstallprompt', function (event) {
      event.preventDefault();
      deferredPrompt = event;
      updateInstallButton();
    });

    global.addEventListener('appinstalled', function () {
      deferredPrompt = null;
      updateInstallButton();
      UI.toast('Приложение установлено 🎉');
    });
  }

  /* --------------------------------- старт ----------------------------- */

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    global.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* оффлайн недоступен */ });
    });
  }

  function start() {
    listEl = $('#taskList');
    Store.init();
    UI.init();
    bindEvents();
    updateInstallButton();
    Store.subscribe(render);
    render();

    if (location.search.indexOf('action=add') !== -1) {
      setTimeout(function () { $('#newTitle').focus(); }, 220);
    }

    registerServiceWorker();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})(window);
