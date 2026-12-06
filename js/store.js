/* Фокус — слой данных: состояние, localStorage, фильтры, статистика. */
(function (global) {
  'use strict';

  var TASKS_KEY = 'focus.tasks.v1';
  var SETTINGS_KEY = 'focus.settings.v1';
  var FILTERS = ['all', 'active', 'today', 'done'];
  var PRIORITIES = ['low', 'med', 'high'];
  var MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

  var listeners = [];
  var state = {
    tasks: [],
    settings: { filter: 'all', query: '' }
  };

  /* ----------------------------- утилиты ----------------------------- */

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function toISODate(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function todayISO() { return toISODate(new Date()); }

  function shiftDays(n) {
    var d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + n);
    return toISODate(d);
  }

  function dayDiff(fromISO, toISOStr) {
    var a = new Date(fromISO + 'T12:00:00');
    var b = new Date(toISOStr + 'T12:00:00');
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function clampText(value, max) {
    if (typeof value !== 'string') return '';
    return value.replace(/\s+/g, ' ').trim().slice(0, max);
  }

  function safeParse(text, fallback) {
    try {
      var value = JSON.parse(text);
      return value === null || value === undefined ? fallback : value;
    } catch (err) {
      return fallback;
    }
  }

  /* --------------------------- нормализация -------------------------- */

  function normalizeTask(raw, index) {
    if (!raw || typeof raw !== 'object') return null;
    var title = clampText(raw.title, 200);
    if (!title) return null;

    var priority = PRIORITIES.indexOf(raw.priority) >= 0 ? raw.priority : 'med';
    var due = (typeof raw.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.due)) ? raw.due : null;

    return {
      id: (typeof raw.id === 'string' && raw.id) ? raw.id : uid(),
      title: title,
      note: typeof raw.note === 'string' ? raw.note.slice(0, 1000) : '',
      priority: priority,
      due: due,
      done: !!raw.done,
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
      completedAt: typeof raw.completedAt === 'number' ? raw.completedAt : null,
      order: typeof raw.order === 'number' ? raw.order : index
    };
  }

  /* ----------------------------- хранение ---------------------------- */

  function readLocal(key) {
    try { return localStorage.getItem(key); } catch (err) { return null; }
  }

  function writeLocal(key, value) {
    try { localStorage.setItem(key, value); return true; } catch (err) { return false; }
  }

  function seedTasks() {
    var now = Date.now();
    return [
      { id: uid(), title: 'Попробовать таск-лист «Фокус»', note: 'Свайп вправо — выполнить, влево — удалить.', priority: 'high', due: todayISO(), done: false, createdAt: now, completedAt: null, order: 0 },
      { id: uid(), title: 'Добавить свою первую задачу', note: '', priority: 'med', due: shiftDays(2), done: false, createdAt: now - 1, completedAt: null, order: 1 },
      { id: uid(), title: 'Установить приложение на телефон', note: 'Меню → «Установить приложение».', priority: 'low', due: null, done: false, createdAt: now - 2, completedAt: null, order: 2 }
    ];
  }

  function load() {
    var rawTasks = readLocal(TASKS_KEY);
    var parsed = rawTasks === null ? null : safeParse(rawTasks, null);

    if (parsed === null) {
      state.tasks = seedTasks();
      persistTasks();
    } else {
      if (!Array.isArray(parsed)) parsed = [];
      state.tasks = parsed.map(normalizeTask).filter(Boolean);
    }

    state.tasks.sort(function (a, b) { return a.order - b.order; });
    state.tasks.forEach(function (task, index) { task.order = index; });

    var rawSettings = safeParse(readLocal(SETTINGS_KEY), {});
    if (rawSettings && typeof rawSettings === 'object') {
      if (FILTERS.indexOf(rawSettings.filter) >= 0) state.settings.filter = rawSettings.filter;
      if (typeof rawSettings.query === 'string') state.settings.query = rawSettings.query.slice(0, 120);
    }
  }

  function persistTasks() {
    return writeLocal(TASKS_KEY, JSON.stringify(state.tasks));
  }

  function persistSettings() {
    return writeLocal(SETTINGS_KEY, JSON.stringify(state.settings));
  }

  function emit() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](); } catch (err) { /* слушатель не должен ломать состояние */ }
    }
  }

  function commit() {
    persistTasks();
    emit();
  }

  /* ------------------------- производные данные ---------------------- */

  function dueBucket(task) {
    if (task.done) return 'done';
    if (!task.due) return 'none';
    var diff = dayDiff(todayISO(), task.due);
    if (diff < 0) return 'overdue';
    if (diff === 0) return 'today';
    if (diff <= 7) return 'soon';
    return 'later';
  }

  function dueLabel(due) {
    if (!due) return '';
    var diff = dayDiff(todayISO(), due);
    if (diff === 0) return 'Сегодня';
    if (diff === 1) return 'Завтра';
    if (diff === -1) return 'Вчера';
    if (diff < 0) return Math.abs(diff) + ' дн. назад';
    if (diff <= 6) return 'Через ' + diff + ' дн.';
    var d = new Date(due + 'T12:00:00');
    return d.getDate() + ' ' + MONTHS[d.getMonth()];
  }

  function isTodayOrOverdue(task) {
    if (!task.due) return false;
    return task.due <= todayISO();
  }

  function matchesQuery(task, query) {
    if (!query) return true;
    var hay = (task.title + ' ' + task.note).toLowerCase();
    return hay.indexOf(query) !== -1;
  }

  function visibleTasks() {
    var filter = state.settings.filter;
    var query = state.settings.query.trim().toLowerCase();

    return state.tasks.filter(function (task) {
      if (filter === 'active' && task.done) return false;
      if (filter === 'done' && !task.done) return false;
      if (filter === 'today' && (task.done || !isTodayOrOverdue(task))) return false;
      return matchesQuery(task, query);
    });
  }

  function stats() {
    var total = state.tasks.length;
    var done = 0;
    var active = 0;
    var overdue = 0;
    var today = 0;
    var todayStr = todayISO();

    state.tasks.forEach(function (task) {
      if (task.done) { done++; return; }
      active++;
      if (task.due === todayStr) today++;
      else if (task.due && task.due < todayStr) overdue++;
    });

    return {
      total: total,
      done: done,
      active: active,
      overdue: overdue,
      today: today,
      pct: total ? Math.round((done / total) * 100) : 0
    };
  }

  function counts() {
    var todayStr = todayISO();
    var result = { all: 0, active: 0, today: 0, done: 0 };
    state.tasks.forEach(function (task) {
      result.all++;
      if (task.done) { result.done++; return; }
      result.active++;
      if (task.due && task.due <= todayStr) result.today++;
    });
    return result;
  }

  /* ------------------------------- API ------------------------------- */

  var Store = {
    init: function () {
      load();
      return state;
    },

    subscribe: function (fn) {
      if (typeof fn === 'function') listeners.push(fn);
      return function () {
        var i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      };
    },

    tasks: function () { return state.tasks.slice(); },
    visible: visibleTasks,
    stats: stats,
    counts: counts,
    settings: function () { return state.settings; },

    get: function (id) {
      for (var i = 0; i < state.tasks.length; i++) {
        if (state.tasks[i].id === id) return state.tasks[i];
      }
      return null;
    },

    add: function (data) {
      var task = normalizeTask({
        title: data && data.title,
        note: data && data.note,
        priority: data && data.priority,
        due: data && data.due,
        done: false,
        createdAt: Date.now()
      }, state.tasks.length);
      if (!task) return null;
      task.id = uid();
      task.order = state.tasks.length;
      state.tasks.push(task);
      commit();
      return task;
    },

    update: function (id, patch) {
      var task = Store.get(id);
      if (!task) return null;
      if (patch) {
        if ('title' in patch) {
          var title = clampText(patch.title, 200);
          if (title) task.title = title;
        }
        if ('note' in patch) task.note = typeof patch.note === 'string' ? patch.note.slice(0, 1000) : '';
        if ('priority' in patch && PRIORITIES.indexOf(patch.priority) >= 0) task.priority = patch.priority;
        if ('due' in patch) {
          task.due = (typeof patch.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(patch.due)) ? patch.due : null;
        }
      }
      commit();
      return task;
    },

    toggle: function (id) {
      var task = Store.get(id);
      if (!task) return null;
      task.done = !task.done;
      task.completedAt = task.done ? Date.now() : null;
      commit();
      return task;
    },

    remove: function (id) {
      for (var i = 0; i < state.tasks.length; i++) {
        if (state.tasks[i].id === id) {
          var removed = state.tasks.splice(i, 1)[0];
          state.tasks.forEach(function (task, index) { task.order = index; });
          commit();
          return { task: removed, index: i };
        }
      }
      return null;
    },

    restore: function (task, index) {
      if (!task) return null;
      var at = Math.max(0, Math.min(typeof index === 'number' ? index : state.tasks.length, state.tasks.length));
      state.tasks.splice(at, 0, task);
      state.tasks.forEach(function (item, i) { item.order = i; });
      commit();
      return task;
    },

    clearCompleted: function () {
      var before = state.tasks.length;
      state.tasks = state.tasks.filter(function (task) { return !task.done; });
      state.tasks.forEach(function (task, index) { task.order = index; });
      if (state.tasks.length !== before) commit();
      return before - state.tasks.length;
    },

    setFilter: function (filter) {
      if (FILTERS.indexOf(filter) < 0 || state.settings.filter === filter) return;
      state.settings.filter = filter;
      persistSettings();
      emit();
    },

    setQuery: function (query) {
      var next = typeof query === 'string' ? query.slice(0, 120) : '';
      if (state.settings.query === next) return;
      state.settings.query = next;
      persistSettings();
      emit();
    },

    /* Ручная сортировка: visibleIds — порядок видимых задач после перетаскивания. */
    reorder: function (visibleIds) {
      if (!visibleIds || !visibleIds.length) return;
      var byId = {};
      state.tasks.forEach(function (task) { byId[task.id] = task; });

      var slots = [];
      state.tasks.forEach(function (task, index) {
        if (visibleIds.indexOf(task.id) !== -1) slots.push(index);
      });

      slots.forEach(function (slot, i) {
        var moved = byId[visibleIds[i]];
        if (moved) state.tasks[slot] = moved;
      });

      state.tasks.forEach(function (task, index) { task.order = index; });
      commit();
    },

    exportJSON: function () {
      return JSON.stringify({
        app: 'focus-tasks',
        version: 1,
        exportedAt: new Date().toISOString(),
        tasks: state.tasks
      }, null, 2);
    },

    importJSON: function (text) {
      var parsed = safeParse(text, null);
      if (!parsed) return { ok: false, reason: 'Файл не похож на JSON' };
      var list = Array.isArray(parsed) ? parsed : parsed.tasks;
      if (!Array.isArray(list)) return { ok: false, reason: 'В файле нет списка задач' };

      var imported = list.map(normalizeTask).filter(Boolean);
      if (!imported.length) return { ok: false, reason: 'Не найдено ни одной задачи' };

      var existing = {};
      state.tasks.forEach(function (task) { existing[task.id] = true; });

      var base = state.tasks.length;
      imported.forEach(function (task, index) {
        if (existing[task.id]) task.id = uid();
        task.order = base + index;
        state.tasks.push(task);
      });

      commit();
      return { ok: true, count: imported.length };
    },

    /* ---------------------------- утилиты ---------------------------- */

    todayISO: todayISO,
    tomorrowISO: function () { return shiftDays(1); },
    dueBucket: dueBucket,
    dueLabel: dueLabel,
    isTodayOrOverdue: isTodayOrOverdue,
    priorityLabel: function (priority) {
      return { low: 'Низкий', med: 'Средний', high: 'Высокий' }[priority] || 'Средний';
    }
  };

  global.Store = Store;
})(window);
