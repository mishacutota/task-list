/* Фокус — логика компактного «виджет-режима» */
(function (global) {
  'use strict';

  var CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var listEl = null;

  function $(sel) { return document.querySelector(sel); }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function todayTasks() {
    var today = Store.todayISO();
    return Store.tasks()
      .filter(function (task) { return !task.done && task.due && task.due <= today; })
      .sort(function (a, b) {
        if (a.due !== b.due) return a.due < b.due ? -1 : 1;
        return a.order - b.order;
      });
  }

  function renderDate() {
    var text = '';
    try {
      text = new Date().toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' });
    } catch (err) {
      text = 'Сегодня';
    }
    $('#wgDate').textContent = text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Сегодня';
  }

  function render() {
    var tasks = todayTasks();
    var today = Store.todayISO();
    var overdue = tasks.filter(function (task) { return task.due < today; }).length;

    $('#wgCount').textContent = String(tasks.length);

    var sub = $('#wgSub');
    if (overdue) {
      sub.innerHTML = '<strong>Просрочено: ' + overdue + '</strong>';
    } else if (tasks.length) {
      sub.textContent = 'Всё под контролем — дедлайны на сегодня в списке ниже.';
    } else {
      sub.textContent = 'На сегодня нет активных задач. Свободно!';
    }

    listEl.innerHTML = '';

    if (!tasks.length) {
      var empty = document.createElement('p');
      empty.className = 'wg-empty';
      empty.textContent = 'Пусто. Добавьте задачу на сегодня ниже ↓';
      listEl.appendChild(empty);
      return;
    }

    tasks.forEach(function (task) {
      var row = document.createElement('div');
      row.className = 'wg-item';
      row.dataset.id = task.id;

      var late = task.due < today;
      row.innerHTML =
        '<button class="wg-check" type="button" aria-label="Отметить выполненной">' + CHECK_SVG + '</button>' +
        '<span class="wg-title">' + escapeHtml(task.title) + '</span>' +
        (late ? '<span class="wg-time">' + escapeHtml(Store.dueLabel(task.due)) + '</span>' : '');

      listEl.appendChild(row);
    });
  }

  function start() {
    listEl = $('#wgList');
    Store.init();
    renderDate();
    Store.subscribe(render);
    render();

    listEl.addEventListener('click', function (event) {
      var check = event.target.closest('.wg-check');
      if (!check) return;
      var row = check.closest('.wg-item');
      if (!row) return;
      if (navigator.vibrate) { try { navigator.vibrate(14); } catch (err) { /* не критично */ } }
      Store.toggle(row.dataset.id);
    });

    $('#wgAdd').addEventListener('submit', function (event) {
      event.preventDefault();
      var input = $('#wgInput');
      var title = input.value.trim();
      if (!title) return;
      Store.add({ title: title, priority: 'med', due: Store.todayISO() });
      input.value = '';
      input.focus();
    });

    if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      global.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* оффлайн недоступен */ });
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})(window);
