/* Фокус — жесты: свайп по карточке и перетаскивание за ручку */
(function (global) {
  'use strict';

  var SWIPE_TRIGGER = 96;
  var SWIPE_DIRECTION = 10;
  var TAP_SLOP = 8;
  var GAP = 10;

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function getTasks(container) {
    return Array.prototype.slice.call(container.querySelectorAll('.task'));
  }

  /* ------------------------------- свайп ------------------------------- */

  function attachSwipe(li, handlers) {
    var card = li.querySelector('.task-card');
    if (!card) return;

    var startX = 0;
    var startY = 0;
    var dx = 0;
    var active = false;
    var decided = false;
    var horizontal = false;

    function reset() {
      active = false;
      decided = false;
      horizontal = false;
      card.style.transition = '';
      card.style.transform = '';
      li.classList.remove('swipe-right', 'swipe-left');
    }

    card.addEventListener('pointerdown', function (event) {
      if (event.target.closest('.task-check, .task-handle')) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      startX = event.clientX;
      startY = event.clientY;
      dx = 0;
      active = true;
      decided = false;
      horizontal = false;
      card.style.transition = 'none';
    });

    card.addEventListener('pointermove', function (event) {
      if (!active) return;
      var mx = event.clientX - startX;
      var my = event.clientY - startY;

      if (!decided) {
        if (Math.abs(mx) < SWIPE_DIRECTION && Math.abs(my) < SWIPE_DIRECTION) return;
        decided = true;
        horizontal = Math.abs(mx) > Math.abs(my) * 1.2;
        if (!horizontal) { reset(); return; }
        try { card.setPointerCapture(event.pointerId); } catch (err) { /* не критично */ }
      }

      dx = mx;
      var eased = Math.sign(dx) * Math.min(Math.abs(dx), 150);
      card.style.transform = 'translate3d(' + eased + 'px, 0, 0)';
      li.classList.toggle('swipe-right', dx > 30);
      li.classList.toggle('swipe-left', dx < -30);
    });

    function finish(event) {
      if (!active) return;
      var moved = dx;
      var wasDecided = decided;
      var isHorizontal = horizontal;

      try { card.releasePointerCapture(event.pointerId); } catch (err) { /* не критично */ }

      if (!wasDecided || !isHorizontal) {
        reset();
        if (!wasDecided && Math.abs(event.clientX - startX) < TAP_SLOP && Math.abs(event.clientY - startY) < TAP_SLOP) {
          if (handlers.onTap) handlers.onTap();
        }
        return;
      }

      if (Math.abs(moved) >= SWIPE_TRIGGER) {
        var toDone = moved > 0;
        active = false;
        card.style.transition = 'transform 0.22s cubic-bezier(0.4, 0, 1, 1), opacity 0.22s ease';
        card.style.transform = 'translate3d(' + (toDone ? 110 : -110) + '%, 0, 0)';
        card.style.opacity = '0';
        setTimeout(function () {
          if (toDone && handlers.onSwipeDone) handlers.onSwipeDone();
          else if (!toDone && handlers.onSwipeDelete) handlers.onSwipeDelete();
          else reset();
        }, 190);
        return;
      }

      card.style.transition = 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)';
      card.style.transform = '';
      li.classList.remove('swipe-right', 'swipe-left');
      setTimeout(function () { if (!active) card.style.transition = ''; }, 320);
      active = false;
      decided = false;
      horizontal = false;
    }

    card.addEventListener('pointerup', finish);
    card.addEventListener('pointercancel', function (event) {
      if (!active) return;
      reset();
      finish(event);
    });
  }

  /* --------------------------- перетаскивание -------------------------- */

  function attachDrag(li, container, onReorder) {
    var handle = li.querySelector('.task-handle');
    if (!handle || !container) return;

    var items = [];
    var rects = [];
    var fromIndex = -1;
    var targetIndex = -1;
    var startY = 0;
    var dy = 0;
    var dragging = false;

    function clearShifts() {
      items.forEach(function (item, index) {
        if (index === fromIndex) return;
        item.classList.remove('is-shifting');
        item.style.transform = '';
      });
    }

    handle.addEventListener('pointerdown', function (event) {
      event.preventDefault();
      event.stopPropagation();

      items = getTasks(container);
      fromIndex = items.indexOf(li);
      if (fromIndex < 0) return;

      rects = items.map(function (item) { return item.getBoundingClientRect(); });
      startY = event.clientY;
      dy = 0;
      targetIndex = fromIndex;
      dragging = true;

      li.classList.add('is-dragging');
      try { handle.setPointerCapture(event.pointerId); } catch (err) { /* не критично */ }
      if (navigator.vibrate) { try { navigator.vibrate(10); } catch (err) { /* не критично */ } }
    });

    handle.addEventListener('pointermove', function (event) {
      if (!dragging) return;
      dy = event.clientY - startY;

      li.style.transform = 'translate3d(0, ' + dy + 'px, 0) scale(1.02)';

      var origin = rects[fromIndex];
      var centerY = origin.top + origin.height / 2 + dy;
      var target = fromIndex;

      if (dy > 0) {
        for (var i = fromIndex + 1; i < items.length; i++) {
          if (centerY > rects[i].top + rects[i].height / 2) target = i;
          else break;
        }
      } else if (dy < 0) {
        for (var j = fromIndex - 1; j >= 0; j--) {
          if (centerY < rects[j].top + rects[j].height / 2) target = j;
          else break;
        }
      }

      if (target !== targetIndex) {
        targetIndex = target;
        var shift = origin.height + GAP;
        items.forEach(function (item, index) {
          if (index === fromIndex) return;
          var offset = 0;
          if (target > fromIndex && index > fromIndex && index <= target) offset = -shift;
          else if (target < fromIndex && index >= target && index < fromIndex) offset = shift;
          item.classList.add('is-shifting');
          item.style.transform = offset ? 'translate3d(0, ' + offset + 'px, 0)' : '';
        });
      }
    });

    function endDrag(event) {
      if (!dragging) return;
      dragging = false;
      try { handle.releasePointerCapture(event.pointerId); } catch (err) { /* не критично */ }

      li.style.transform = '';
      li.classList.remove('is-dragging');
      clearShifts();

      if (targetIndex === fromIndex || targetIndex < 0) return;

      var ids = items.map(function (item) { return item.dataset.id; });
      var movedId = ids.splice(fromIndex, 1)[0];
      ids.splice(clamp(targetIndex, 0, ids.length), 0, movedId);
      if (onReorder) onReorder(ids);
    }

    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
  }

  global.Gestures = {
    attachSwipe: attachSwipe,
    attachDrag: attachDrag
  };
})(window);
