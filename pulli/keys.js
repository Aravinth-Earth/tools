/* pulli/keys.js — keyboard input shim for Pulli.
 *
 * This is a COMPATIBILITY SHIM, not a first-class input path. The game in
 * script.js only listens for pointer events on the #ink canvas, so this file
 * synthesises PointerEvents from keyboard input and dispatches them on that
 * same canvas, leaving the real game logic untouched. A first-class keyboard
 * input path inside script.js (driving the stroke state directly) would be
 * better: it would avoid the fragile coordinate mapping, the synthetic
 * pointerId/capture dance, and the timing assumptions around animations.
 */
(function () {
  'use strict';
  if (window.PulliKeys) return;

  var toggleBtn = null;
  var helpP = null;
  var cursor = null;
  var penMode = false;
  var penDown = false;
  var penX = 0;
  var penY = 0;
  var strokeStart = null;
  var lastDispatched = null;
  var cooldownUntil = 0;
  var live = null;
  var ink = null;
  var about = null;
  var main = null;
  var wrap = null;
  var morePanel = null;
  var moreBtn = null;
  var lastAnnounced = null;
  var lastMoveCell = null;

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if (document.getElementById('pulli-keys-style')) return;
    var s = document.createElement('style');
    s.id = 'pulli-keys-style';
    s.textContent =
      '.pen-cursor{position:fixed;width:12px;height:12px;border:2px solid #c8a06e;' +
      'border-radius:50%;pointer-events:none;z-index:5;box-sizing:border-box;' +
      'transform:translate(-50%,-50%);}';
    if (document.head) document.head.appendChild(s);
  }

  function injectUI() {
    main = $('main-content');
    if (!main) return;
    if ($('keys-toggle')) {
      toggleBtn = $('keys-toggle');
      helpP = $('keys-help');
      if (toggleBtn && !toggleBtn.getAttribute('aria-describedby')) toggleBtn.setAttribute('aria-describedby', 'keys-help');
      return;
    }
    var hint = $('hint');
    // Visually-hidden help stays at the top of main (invisible, harmless).
    helpP = document.createElement('p');
    helpP.id = 'keys-help';
    helpP.className = 'visually-hidden';
    helpP.textContent =
      'Use the arrow keys to move the pen by 8 pixels (hold Shift for 2). ' +
      'Space or Enter presses the pen down or lifts it. c returns to the ' +
      'start point and closes the loop. Escape lifts without committing.';
    if (hint && hint.parentNode === main) {
      main.insertBefore(helpP, hint);
    } else {
      main.insertBefore(helpP, main.firstChild);
    }

    // Toggle lives in the pill bar, before the About button, as an equal pill.
    var barInner = document.querySelector('.pulli-bar-inner');
    var aboutBtn = $('about-btn');
    toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.id = 'keys-toggle';
    toggleBtn.dataset.e = 'pulli:keyboard';
    toggleBtn.className = 'pill';
    toggleBtn.textContent = 'Keyboard';
    toggleBtn.setAttribute('aria-label', 'Keyboard pen');
    toggleBtn.setAttribute('aria-pressed', 'false');
    toggleBtn.setAttribute('aria-keyshortcuts',
      'ArrowUp ArrowDown ArrowLeft ArrowRight Space Enter c Escape');
    toggleBtn.setAttribute('aria-describedby', 'keys-help');
    if (barInner && aboutBtn && aboutBtn.parentNode === barInner) {
      barInner.insertBefore(toggleBtn, aboutBtn);
    } else if (barInner) {
      barInner.appendChild(toggleBtn);
    } else if (main) {
      main.appendChild(toggleBtn);
    }
    toggleBtn.addEventListener('click', function () {
      setPenMode(!penMode);
    });
  }

  function initPen() {
    ink = $('ink');
    live = $('live');
    about = $('about');
    main = $('main-content');
    wrap = $('sheet-wrap');
    morePanel = $('more-panel');
    moreBtn = $('more-btn');
    if (!ink) return;
    var r = ink.getBoundingClientRect();
    penX = r.width / 2;
    penY = r.height / 2;
  }

  function announce(text) {
    if (!live) return;
    if (text === lastAnnounced || live.textContent === text) {
      lastAnnounced = text;
      return;
    }
    lastAnnounced = text;
    live.textContent = text;
  }

  function gridCell(x, y) {
    var r = ink.getBoundingClientRect();
    var w = r.width || 1;
    var h = r.height || 1;
    var fx = x / w;
    var fy = y / h;
    var col = Math.round((fx - 0.2) / 0.15);
    var row = Math.round((fy - 0.2) / 0.15);
    if (col < 0) col = 0;
    if (col > 4) col = 4;
    if (row < 0) row = 0;
    if (row > 4) row = 4;
    return {
      key: col + ',' + row,
      text: (col + 1) + ' across, ' + (row + 1) + ' down'
    };
  }

  function dotGridTerms(x, y) {
    return gridCell(x, y).text;
  }

  function updateCursor() {
    if (!cursor) return;
    var r = ink.getBoundingClientRect();
    cursor.style.left = (r.left + penX) + 'px';
    cursor.style.top = (r.top + penY) + 'px';
  }

  function createCursor() {
    if (cursor) return;
    cursor = document.createElement('div');
    cursor.className = 'pen-cursor';
    cursor.style.position = 'fixed';
    cursor.style.width = '12px';
    cursor.style.height = '12px';
    cursor.style.border = '2px solid #c8a06e';
    cursor.style.borderRadius = '50%';
    cursor.style.pointerEvents = 'none';
    cursor.style.boxSizing = 'border-box';
    cursor.style.zIndex = '5';
    cursor.style.transform = 'translate(-50%, -50%)';
    document.body.appendChild(cursor);
    updateCursor();
  }

  function removeCursor() {
    if (cursor && cursor.parentNode) cursor.parentNode.removeChild(cursor);
    cursor = null;
  }

  function toClient() {
    var r = ink.getBoundingClientRect();
    return { x: r.left + penX, y: r.top + penY };
  }

  function dispatch(type, px, py) {
    if (!ink) return;
    var cx = (px == null ? penX : px);
    var cy = (py == null ? penY : py);
    var r = ink.getBoundingClientRect();
    var pt = { x: r.left + cx, y: r.top + cy };
    var opts = {
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      bubbles: true,
      cancelable: true,
      clientX: pt.x,
      clientY: pt.y,
      view: window
    };
    if (type === 'pointerdown') { opts.button = 0; opts.buttons = 1; }
    if (type === 'pointermove') { opts.buttons = penDown ? 1 : 0; }
    if (type === 'pointerup') { opts.button = 0; opts.buttons = 0; }
    var ev;
    try {
      ev = new PointerEvent(type, opts);
    } catch (err) {
      // Extremely old browsers: fall back to a plain Event. The game reads
      // clientX/clientY/pointerId, which may be absent, but this path is a
      // last resort only.
      ev = document.createEvent('Event');
      ev.initEvent(type, true, true);
    }
    try { ink.dispatchEvent(ev); } catch (err2) { /* ignore */ }
  }

  function setPenMode(on) {
    penMode = !!on;
    if (toggleBtn) toggleBtn.setAttribute('aria-pressed', penMode ? 'true' : 'false');
    if (penMode) {
      initPen();
      createCursor();
      lastMoveCell = gridCell(penX, penY).key;
      if (wrap && wrap.focus) {
        try { wrap.focus({ preventScroll: true }); } catch (err) { wrap.focus(); }
      }
      announce('Pen ready. ' + dotGridTerms(penX, penY));
    } else {
      if (penDown) {
        announce('Pen up. ' + dotGridTerms(penX, penY));
        dispatch('pointercancel');
        penDown = false;
        cooldownUntil = Date.now() + 300;
      }
      removeCursor();
      announce('Pen off.');
    }
    if (window.PulliKeys) window.PulliKeys.mode = penMode;
  }

  function togglePenMode(on) {
    setPenMode(typeof on === 'boolean' ? on : !penMode);
  }

  function movePen(dx, dy) {
    if (!penMode) return;
    if (Date.now() < cooldownUntil) return;
    var r = ink.getBoundingClientRect();
    var newX = penX + dx;
    var newY = penY + dy;
    if (newX < 0) newX = 0;
    if (newY < 0) newY = 0;
    if (newX > r.width) newX = r.width;
    if (newY > r.height) newY = r.height;
    penX = newX;
    penY = newY;
    updateCursor();
    if (penDown) {
      if (strokeStart) {
        var d = Math.hypot(penX - strokeStart.x, penY - strokeStart.y);
        if (d >= 6) { dispatch('pointermove'); lastDispatched = { x: penX, y: penY }; }
      } else {
        dispatch('pointermove'); lastDispatched = { x: penX, y: penY };
      }
    }
    var cell = gridCell(penX, penY);
    if (cell.key !== lastMoveCell) {
      lastMoveCell = cell.key;
      announce(cell.text + (penDown ? ', pen down' : ', pen up'));
    }
  }

  function handleSpace() {
    if (!penMode) return;
    if (Date.now() < cooldownUntil) return;
    if (penDown) {
      announce('Pen up. ' + dotGridTerms(penX, penY));
      dispatch('pointerup');
      penDown = false;
      cooldownUntil = Date.now() + 300;
    } else {
      strokeStart = { x: penX, y: penY };
      dispatch('pointerdown');
      lastDispatched = { x: penX, y: penY };
      penDown = true;
      lastMoveCell = gridCell(penX, penY).key;
      announce('Pen down. ' + dotGridTerms(penX, penY));
    }
  }

  function handleArrow(key, shift) {
    if (!penMode) return;
    if (Date.now() < cooldownUntil) return;
    var step = shift ? 2 : 8;
    var dx = 0;
    var dy = 0;
    if (key === 'ArrowLeft') dx = -step;
    else if (key === 'ArrowRight') dx = step;
    else if (key === 'ArrowUp') dy = -step;
    else if (key === 'ArrowDown') dy = step;
    movePen(dx, dy);
  }

  function handleClose() {
    if (!penMode || !penDown) return;
    if (Date.now() < cooldownUntil) return;
    var startX = penX;
    var startY = penY;
    var endX = strokeStart.x;
    var endY = strokeStart.y;
    var steps = 6;
    var i;
    for (i = 1; i <= steps; i++) {
      var t = i / steps;
      penX = startX + (endX - startX) * t;
      penY = startY + (endY - startY) * t;
      updateCursor();
      var dd = Math.hypot(penX - strokeStart.x, penY - strokeStart.y);
      if (dd >= 6) { dispatch('pointermove'); lastDispatched = { x: penX, y: penY }; }
    }
    var lp = lastDispatched || strokeStart;
    dispatch('pointerup', lp.x, lp.y);
    penDown = false;
    cooldownUntil = Date.now() + 300;
  }

  function handleEscape() {
    if (!penMode) return;
    if (penDown) {
      announce('Pen up. ' + dotGridTerms(penX, penY));
      dispatch('pointercancel');
      penDown = false;
      cooldownUntil = Date.now() + 300;
    }
  }

  function isTextInput(el) {
    if (!el) return false;
    var tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return !!el.isContentEditable;
  }

  function isActivatable(el) {
    if (!el || el === document.body || el === document.documentElement || el === wrap) return false;
    var tag = el.tagName;
    if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY' ||
        tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return true;
    var role = el.getAttribute && el.getAttribute('role');
    return role === 'button' || role === 'link' || role === 'checkbox' ||
      role === 'menuitem' || role === 'tab';
  }

  function dialogOwns(el) {
    if (!el) return false;
    if (about && !about.hidden && about.contains(el)) return true;
    if (morePanel && moreBtn && moreBtn.getAttribute('aria-expanded') === 'true') {
      if (morePanel.contains(el) || el === moreBtn) return true;
    }
    return false;
  }

  function keyHandler(e) {
    if (!penMode) return;
    var active = document.activeElement;
    if (isTextInput(active)) return;
    if (dialogOwns(active)) return;

    var key = e.key;
    var isArrow = (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown');
    if (isArrow) {
      if (Date.now() < cooldownUntil) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      handleArrow(key, e.shiftKey);
      return;
    }
    if (key === ' ' || key === 'Spacebar' || key === 'Enter') {
      if (isActivatable(active)) return;
      if (Date.now() < cooldownUntil) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      handleSpace();
      return;
    }
    if (key === 'c' || key === 'C') {
      if (Date.now() < cooldownUntil) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      handleClose();
      return;
    }
    if (key === 'Escape') {
      if (!penDown) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      handleEscape();
      return;
    }
  }

  function init() {
    injectStyles();
    injectUI();
    initPen();
    // keep cursor in sync on scroll/resize
    window.addEventListener('scroll', function () { updateCursor(); }, true);
    window.addEventListener('resize', function () { updateCursor(); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  document.addEventListener('keydown', keyHandler, true);
  window.addEventListener('blur', function () {
    if (penMode) setPenMode(false);
  });

  window.PulliKeys = {
    mode: false,
    activate: function () { setPenMode(true); },
    deactivate: function () { setPenMode(false); },
    toggle: togglePenMode
  };
})();
