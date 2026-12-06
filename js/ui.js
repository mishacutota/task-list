/* Фокус — рендер интерфейса: статистика, фильтры, список, тост, шторки */
(function (global) {
  'use strict';

  var CHECK_SVG = '<svg class="check-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var HANDLE_SVG = '<svg class="handle-icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="5" cy="3" r="1.4"/><circle cx="11" cy="3" r="1.4"/><circle cx="5" cy="8" r="1.4"/><circle cx="11" cy="8" r="1.4"/><circle cx="5" cy="13" r="1.4"/><circle cx="11" cy="13" r="1.4"/></svg>';

  var GROUP_ORDER = ['overdue', 'today', 'soon', 'later', 'none', 'done'];
  var GROUP_TITLE = {
    overdue: 'Просрочено',
    today: 'Сегодня',
    soon: 'Скоро',
    later: 'Позже',
    none: 'Без даты',
    done: 'Выполнено'
  };
  var EMPTY_TEXT = {
    all: ['Всё чисто', 'Добавьте первую задачу — поле ввода внизу экрана.'],
    active: ['Активных задач нет', 'Все дела закрыты. Отличная работа!'],
    today: ['На сегодня пусто', 'Ни одной задачи с дедлайном на сегодня.'],
    done: ['Пока ничего не выполнено', 'Отметьте задачу кружком слева, и она появится здесь.'],
    search: ['Ничего не найдено', 'Попробуйте изменить запрос или сбросить поиск.']
  };
  var RING_LEN = 2 * Math.PI * 52;

  var el = {};

  function $(sel) { return document.querySelector(sel); }

  function init() {
    el.list = $('#taskList');
    el.empty = $('#emptyState');
    el.emptyIcon = $('#emptyIcon');
    el.emptyTitle = $('#emptyTitle');
    el.emptyText = $('#emptyText');
    el.ringBar = $('#ringBar');
    el.pct = $('#statPct');
    el.statActive = $('#statActive');
    el.statToday = $('#statToday');
    el.statOverdue = $('#statOverdue');
    el.filters = $('#filters');
    el.heroDate = $('#heroDate');
    el.toast = $('#toast');
    el.toastText = $('#toastText');
    el.toastAction = $('#toastAction');
    el.backdrop = $('#sheetBackdrop');

    if (el.ringBar) {
      el.ringBar.style.strokeDasharray = String(RING_LEN);
      el.ringBar.style.strokeDashoffset = String(RING_LEN);
    }
    renderDate();
  }

  function renderDate() {
    if (!el.heroDate) return;
    var text;
    try {
      text = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
    } catch (err) {
      text = '';
    }
    el.heroDate.textContent = text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
  }

  /* ----------------------------- статистика ---------------------------- */

  function renderStats(stats) {
    if (el.pct) el.pct.textContent = stats.pct + '%';
    if (el.statActive) el.statActive.textContent = String(stats.active);
    if (el.statToday) el.statToday.textContent = String(stats.today);
    if (el.statOverdue) el.statOverdue.textContent = String(stats.overdue);

    if (el.ringBar) {
      var offset = RING_LEN * (1 - stats.pct / 100);
      el.ringBar.style.strokeDashoffset = String(offset);
    }
  }

  /* ------------------------------ фильтры ------------------------------ */

  function renderChips(counts, active) {
    if (!el.filters) return;
    var chips = el.filters.querySelectorAll('.chip');
    for (var i = 0; i < chips.length; i++) {
      var chip = chips[i];
      var key = chip.getAttribute('data-filter');
      chip.classList.toggle('is-active', key === active);
      var badge = chip.querySelector('.chip-count');
      if (badge) badge.textContent = String(counts[key] || 0);
    }
  }

  /* ------------------------------- список ------------------------------ */

  function duePill(task) {
    if (!task.due) return '';
    var bucket = Store.dueBucket(task);
    var cls = 'pill';
    if (bucket === 'overdue') cls += ' pill--overdue';
    else if (bucket === 'today') cls += ' pill--today';
    else if (bucket === 'soon') cls += ' pill--soon';
    return '<span class="' + cls + '">' + escapeHtml(Store.dueLabel(task.due)) + '</span>';
  }

  function priorityPill(task) {
    if (task.priority === 'med') return '';
    var cls = task.priority === 'high' ? 'pill pill--overdue' : 'pill pill--soon';
    return '<span class="' + cls + '">' + escapeHtml(Store.priorityLabel(task.priority)) + '</span>';
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function createTaskEl(task) {
    var li = document.createElement('li');
    li.className = 'task' + (task.done ? ' is-done' : '');
    li.dataset.id = task.id;
    li.dataset.priority = task.priority;

    var notePill = task.note ? '<span class="pill pill--note">Заметка</span>' : '';
    var meta = duePill(task) + priorityPill(task) + notePill;

    li.innerHTML =
      '<div class="task-bg task-bg--done"><span>Выполнить</span></div>' +
      '<div class="task-bg task-bg--del"><span>Удалить</span></div>' +
      '<div class="task-card">' +
        '<button class="task-check" type="button" aria-label="' + (task.done ? 'Вернуть в работу' : 'Отметить выполненной') + '">' + CHECK_SVG + '</button>' +
        '<div class="task-main">' +
          '<p class="task-title">' + escapeHtml(task.title) + '</p>' +
          (meta ? '<div class="task-meta">' + meta + '</div>' : '') +
        '</div>' +
        '<button class="task-handle" type="button" aria-label="Перетащить задачу">' + HANDLE_SVG + '</button>' +
      '</div>';

    return li;
  }

  function renderList(tasks, emptyKind) {
    if (!el.list) return [];
    el.list.innerHTML = '';

    if (!tasks.length) {
      showEmpty(emptyKind);
      return [];
    }

    hideEmpty();

    var buckets = {};
    var order = [];
    tasks.forEach(function (task) {
      var key = Store.dueBucket(task);
      if (!buckets[key]) { buckets[key] = []; order.push(key); }
      buckets[key].push(task);
    });

    order.sort(function (a, b) { return GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b); });

    var created = [];
    order.forEach(function (key) {
      var group = document.createElement('section');
      group.className = 'group group--' + key;

      var head = document.createElement('div');
      head.className = 'group-head';
      head.innerHTML = '<h2 class="group-title">' + GROUP_TITLE[key] + '</h2>' +
        '<span class="group-count">' + buckets[key].length + '</span>' +
        '<span class="group-line"></span>';

      var ul = document.createElement('ul');
      ul.className = 'task-list';
      buckets[key].forEach(function (task) {
        var li = createTaskEl(task);
        ul.appendChild(li);
        created.push(li);
      });

      group.appendChild(head);
      group.appendChild(ul);
      el.list.appendChild(group);
    });

    return created;
  }

  function showEmpty(kind) {
    if (!el.empty) return;
    var data = EMPTY_TEXT[kind] || EMPTY_TEXT.all;
    el.emptyIcon.textContent = kind === 'search' ? '🔍' : (kind === 'done' ? '🏁' : '🌤');
    el.emptyTitle.textContent = data[0];
    el.emptyText.textContent = data[1];
    el.empty.hidden = false;
  }

  function hideEmpty() {
    if (el.empty) el.empty.hidden = true;
  }

  /* -------------------------------- тост ------------------------------- */

  var toastTimer = null;
  var toastHandler = null;

  function toast(message, actionLabel, onAction) {
    if (!el.toast) return;
    if (toastTimer) clearTimeout(toastTimer);
    if (toastHandler) el.toastAction.removeEventListener('click', toastHandler);

    el.toastText.textContent = message;

    if (actionLabel && onAction) {
      el.toastAction.textContent = actionLabel;
      el.toastAction.hidden = false;
      toastHandler = function () {
        hideToast();
        onAction();
      };
      el.toastAction.addEventListener('click', toastHandler);
    } else {
      el.toastAction.hidden = true;
      toastHandler = null;
    }

    el.toast.hidden = false;
    requestAnimationFrame(function () { el.toast.classList.add('is-open'); });

    toastTimer = setTimeout(hideToast, actionLabel ? 5200 : 2600);
  }

  function hideToast() {
    if (!el.toast) return;
    el.toast.classList.remove('is-open');
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    setTimeout(function () {
      if (!el.toast.classList.contains('is-open')) el.toast.hidden = true;
    }, 340);
  }

  /* ------------------------------- шторки ------------------------------ */

  var sheetTimer = null;

  function closeSheets() {
    var sheets = document.querySelectorAll('.sheet');
    for (var i = 0; i < sheets.length; i++) sheets[i].classList.remove('is-open');
    if (el.backdrop) el.backdrop.classList.remove('is-open');
    document.body.classList.remove('is-locked');
    if (sheetTimer) clearTimeout(sheetTimer);
    sheetTimer = setTimeout(function () {
      sheetTimer = null;
      if (document.querySelector('.sheet.is-open')) return;
      for (var j = 0; j < sheets.length; j++) sheets[j].hidden = true;
      if (el.backdrop) el.backdrop.hidden = true;
    }, 340);
  }

  function openSheet(id) {
    var sheet = document.getElementById(id);
    if (!sheet) return;

    /* отменяем отложенное скрытие, иначе затемнение исчезнет под открытой шторкой */
    if (sheetTimer) { clearTimeout(sheetTimer); sheetTimer = null; }

    var sheets = document.querySelectorAll('.sheet');
    for (var i = 0; i < sheets.length; i++) {
      if (sheets[i] === sheet) continue;
      sheets[i].classList.remove('is-open');
      sheets[i].hidden = true;
    }

    if (el.backdrop) el.backdrop.hidden = false;
    document.body.classList.add('is-locked');
    sheet.hidden = false;
    requestAnimationFrame(function () {
      if (el.backdrop) el.backdrop.classList.add('is-open');
      sheet.classList.add('is-open');
    });
  }

  function haptic(ms) {
    if (navigator.vibrate) {
      try { navigator.vibrate(ms || 12); } catch (err) { /* не критично */ }
    }
  }

  global.UI = {
    init: init,
    renderDate: renderDate,
    renderStats: renderStats,
    renderChips: renderChips,
    renderList: renderList,
    toast: toast,
    hideToast: hideToast,
    openSheet: openSheet,
    closeSheets: closeSheets,
    haptic: haptic,
    escapeHtml: escapeHtml
  };
})(window);
