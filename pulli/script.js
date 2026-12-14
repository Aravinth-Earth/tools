/*
 * Pulli — a quiet dot sheet.
 *
 * One rule carries the whole game: a stroke must close around at least one
 * dot without ever crossing itself. Everything else is restraint — no clock,
 * no level, no number on screen. Every loop that closes is stamped into the
 * sheet underneath, and the sheet is kept in this browser between visits.
 *
 * A kolam line is drawn around pulli (dots); this is one small adapted rule
 * from that practice, not the tradition itself.
 */
(function () {
  'use strict';

  var STORE_KEY = 'pulli.sheet.v1';
  var DOTS = 5;                 // dots per side of one cell
  var DOT_MIN = 0.2;            // first dot, as a fraction of the cell
  var DOT_SPAN = 0.6;           // distance from first dot to last
  var MAX_LOOPS = 96;           // a full sheet stops taking loops
  var MIN_POINTS = 5;
  var SAMPLE = 1.5;             // px between recorded points
  var GEOM_EPS = 0.0001;        // cell-normalised tolerance for hit tests

  var root = document.querySelector('.pulli');
  var pad = document.getElementById('sheet-pad');
  var wrap = document.getElementById('sheet-wrap');
  var layer = document.getElementById('sheet-layer');
  var svg = document.getElementById('sheet');
  var gDots = document.getElementById('g-dots');
  var gLoops = document.getElementById('g-loops');
  var ink = document.getElementById('ink');
  var hint = document.getElementById('hint');
  var live = document.getElementById('live');
  var note = document.getElementById('sheet-note');
  var undoBtn = document.getElementById('undo-btn');
  var soundBtn = document.getElementById('sound-btn');
  var saveBtn = document.getElementById('save-btn');
  var aboutBtn = document.getElementById('about-btn');
  var about = document.getElementById('about');
  var aboutClose = document.getElementById('about-close');
  var clearBtn = document.getElementById('clear-btn');
  var shareBtn = document.getElementById('share-btn');
  var ctx = ink.getContext('2d');

  var reducedMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = !!(reducedMq && reducedMq.matches);

  /* ------------------------------------------------------------------ state */

  var state = load() || {
    loops: [],                       // { cell, pts: [[x,y]…] normalised 0..1, dots: [i…] }
    stats: { streak: 0, best: 0 },
    settings: { sound: true },
    view: { scrollTop: 0, active: 0 },
    lastSeen: 0
  };

  // Layout is rebuilt on resize; nothing in `state` depends on it.
  var L = { w: 0, cols: 1, s: 0, g: 12, ox: 0, rows: 0, h: 0 };

  var stroke = null;               // { pts: [{x,y}…] normalised 0..1 }
  var inkColor = '#efe8d9';
  var inkRect = null;              // cached ink bounding rect, refreshed on down/scroll/resize
  var activePointer = null;
  var busy = false;                // an animation owns the canvas
  var animGen = 0;
  var animFrame = 0;
  var saveWarned = false;
  var clearTimer = 0;
  var armed = false;
  var started = false;
  var baseTitle = document.title;
  var sharedMode = false;
  var localState = null;

  try { if (history && 'scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) { /* ignore */ }

  /* --------------------------------------------------------------- storage */

  function isFiniteNum(v) {
    return typeof v === 'number' && isFinite(v);
  }

  function isInt(v) {
    return isFiniteNum(v) && Math.floor(v) === v;
  }

  function coerceCount(v) {
    if (!isFiniteNum(v) || v < 0) return 0;
    return Math.floor(v);
  }

  function validLoop(loop, index) {
    var pts;
    var dots;
    var i;
    var p;
    var d;
    var seen;
    if (!loop || typeof loop !== 'object') return null;
    if (!isInt(loop.cell) || loop.cell < 0) return null;
    if (!Array.isArray(loop.pts) || loop.pts.length < 3) return null;
    pts = [];
    for (i = 0; i < loop.pts.length; i++) {
      p = loop.pts[i];
      if (!Array.isArray(p) || p.length < 2) return null;
      if (!isFiniteNum(p[0]) || !isFiniteNum(p[1])) return null;
      if (p[0] < 0 || p[0] > 1 || p[1] < 0 || p[1] > 1) return null;
      pts.push([p[0], p[1]]);
    }
    if (!Array.isArray(loop.dots)) return null;
    dots = [];
    seen = {};
    for (i = 0; i < loop.dots.length; i++) {
      d = loop.dots[i];
      if (!isInt(d) || d < 0 || d >= DOTS * DOTS) return null;
      if (seen[d]) continue;
      seen[d] = true;
      dots.push(d);
    }
    if (!dots.length) return null;
    // The cell is trusted as data (it records where the loop was placed), but
    // it must be a sane integer; rendering uses it directly.
    return { cell: loop.cell, pts: pts, dots: dots };
  }

  function load() {
    var raw;
    var data;
    var loops;
    var i;
    var loop;
    try {
      raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || !Array.isArray(data.loops)) return null;
      loops = [];
      for (i = 0; i < data.loops.length && loops.length < MAX_LOOPS; i++) {
        loop = validLoop(data.loops[i], i);
        if (loop) loops.push(loop);
      }
      data = {
        loops: loops,
        stats: {
          streak: coerceCount(data.stats && data.stats.streak),
          best: coerceCount(data.stats && data.stats.best)
        },
        settings: {
          sound: !(data.settings && data.settings.sound === false)
        },
        view: {
          scrollTop: coerceCount(data.view && data.view.scrollTop),
          active: coerceCount(data.view && data.view.active)
        },
        lastSeen: coerceCount(data.lastSeen)
      };
      if (data.stats.best < data.stats.streak) data.stats.best = data.stats.streak;
      return data;
    } catch (e) {
      return null;
    }
  }

  function save() {
    if (sharedMode) return false;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      /* storage full or blocked — the sheet lasts this visit */
      if (!saveWarned) {
        saveWarned = true;
        note.textContent = 'This browser refused to store the sheet. It lasts this visit.';
        announce('This browser refused to store the sheet. It lasts this visit.');
      }
      return false;
    }
  }

  function track(event, value) {
    try { if (window.insights) window.insights(event, value); } catch (e) { /* silent */ }
  }
  /* ---------------------------------------------------------------- layout */

  function cellX(c) { return L.ox + (c % L.cols) * (L.s + L.g); }
  function cellY(c) { return L.g + Math.floor(c / L.cols) * (L.s + L.g); }

  function dotXY(i) {
    return {
      x: DOT_MIN + (i % DOTS) * (DOT_SPAN / (DOTS - 1)),
      y: DOT_MIN + Math.floor(i / DOTS) * (DOT_SPAN / (DOTS - 1))
    };
  }

  function refreshInkRect() {
    inkRect = ink.getBoundingClientRect();
  }

  function ensureInkRect() {
    if (!inkRect) inkRect = ink.getBoundingClientRect();
    return inkRect;
  }

  function refreshInkColor() {
    inkColor = (getComputedStyle(root).getPropertyValue('--ink') || '#efe8d9').trim();
  }

  function layout() {
    var cs = getComputedStyle(pad);
    var w = pad.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var cap;
    var s1;
    var s2;
    var s3;
    var cols;
    var s;
    if (!w || w < 120) return false;

    L.g = w < 520 ? 8 : 12;
    // Cell size never shrinks as the viewport widens and never overflows the
    // pad. One column below ~592px content, two up to ~900px, three above
    // ~900px. Cap 292px keeps 3-up viable at ~900px content (3*292 + 2*12 =
    // 900) and makes the 1->2 and 2->3 transitions monotonic (flat at the cap).
    cap = 292;
    s1 = Math.min(cap, Math.floor(w));
    s2 = Math.min(cap, Math.floor((w - L.g) / 2));
    s3 = Math.min(cap, Math.floor((w - L.g * 2) / 3));
    cols = 1;
    s = s1;
    if (s2 >= s) { cols = 2; s = s2; }
    if (s3 >= s) { cols = 3; s = s3; }
    L.cols = cols;
    L.s = s;
    L.w = w;
    L.ox = Math.round((w - (L.cols * L.s + L.g * (L.cols - 1))) / 2);

    var active = state.loops.length;
    L.rows = Math.max(2, Math.floor(active / L.cols) + 1);
    L.h = L.g * 2 + L.rows * L.s + (L.rows - 1) * L.g;

    svg.setAttribute('viewBox', '0 0 ' + L.w + ' ' + L.h);
    layer.style.width = L.w + 'px';
    refreshInkColor();
    refreshInkRect();
    return true;
  }

  /* --------------------------------------------------------------- drawing */

  function mid(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  function round(n) { return Math.round(n * 100) / 100; }

  /* One smooth path: quadratics between midpoints, which keeps a shaky hand
     from turning into a saw blade. */
  function pathData(pts, closed) {
    if (pts.length < 2) return '';
    var start = closed ? mid(pts[pts.length - 1], pts[0]) : pts[0];
    var d = 'M' + round(start.x) + ' ' + round(start.y);
    for (var i = 0; i < pts.length - 1; i++) {
      var m = mid(pts[i], pts[i + 1]);
      d += 'Q' + round(pts[i].x) + ' ' + round(pts[i].y) + ' ' + round(m.x) + ' ' + round(m.y);
    }
    var last = pts[pts.length - 1];
    d += closed
      ? 'Q' + round(last.x) + ' ' + round(last.y) + ' ' + round(start.x) + ' ' + round(start.y) + 'Z'
      : 'L' + round(last.x) + ' ' + round(last.y);
    return d;
  }

  function el(name, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    return node;
  }

  function loopNode(loop) {
    var pts = loop.pts.map(function (p) {
      return { x: cellX(loop.cell) + p[0] * L.s, y: cellY(loop.cell) + p[1] * L.s };
    });
    return el('path', { class: 'loop', d: pathData(pts, true) });
  }

  var dotNodes = {};
  var ringNodes = {};

  function dotKey(cell, dot) { return cell + ':' + dot; }

  function renderScene() {
    var active = state.loops.length;
    var open = active < MAX_LOOPS;
    var frag = document.createDocumentFragment();
    var loops = document.createDocumentFragment();
    var r = Math.max(1.6, L.s * 0.019);
    var c;
    var i;
    var p;
    var dot;
    var ring;
    var key;

    dotNodes = {};
    ringNodes = {};

    for (c = 0; c < L.rows * L.cols; c++) {
      ring = el('rect', {
        class: 'cell-ring' + (c === active && open ? ' live' : ''),
        x: round(cellX(c) + L.s * 0.06),
        y: round(cellY(c) + L.s * 0.06),
        width: round(L.s * 0.88),
        height: round(L.s * 0.88),
        rx: round(L.s * 0.08)
      });
      ringNodes[c] = ring;
      frag.appendChild(ring);
      for (i = 0; i < DOTS * DOTS; i++) {
        p = dotXY(i);
        key = dotKey(c, i);
        dot = el('circle', {
          class: 'dot' + (c === active && open ? ' live' : ''),
          'data-cell': c,
          'data-dot': i,
          cx: round(cellX(c) + p.x * L.s),
          cy: round(cellY(c) + p.y * L.s),
          r: round(r)
        });
        dotNodes[key] = dot;
        frag.appendChild(dot);
      }
    }

    state.loops.forEach(function (loop) {
      loops.appendChild(loopNode(loop));
      loop.dots.forEach(function (di) {
        var node = dotNodes[dotKey(loop.cell, di)];
        if (node) node.classList.add('inked');
      });
    });

    gDots.textContent = '';
    gDots.appendChild(frag);
    gLoops.textContent = '';
    gLoops.appendChild(loops);

    if (!saveWarned) {
      note.textContent = open
        ? 'Kept in this browser. No account, no sync.'
        : 'The sheet is full. Save it, or clear it from About.';
    }
    root.dataset.density = active >= 18 ? '2' : active >= 6 ? '1' : '0';
    undoBtn.disabled = active === 0;
    saveBtn.disabled = active === 0;
  }

  function placeInk() {
    var active = state.loops.length;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    ink.width = Math.round(L.s * dpr);
    ink.height = Math.round(L.s * dpr);
    ink.style.width = L.s + 'px';
    ink.style.height = L.s + 'px';
    ink.style.left = cellX(active) + 'px';
    ink.style.top = cellY(active) + 'px';
    ink.hidden = active >= MAX_LOOPS;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ink.width, ink.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = inkColor;
    inkRect = null;
  }

  function toPx(p) {
    return { x: p.x * L.s, y: p.y * L.s };
  }

  function paintStroke(pts, tail, guide) {
    var list;
    var i;
    var m;
    var last;
    var first;
    var gap;
    ctx.clearRect(0, 0, L.s, L.s);
    if (!pts || !pts.length) return;
    list = tail == null ? pts : pts.slice(0, tail);
    if (!list.length) return;
    ctx.save();
    if (list.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(list[0].x * L.s, list[0].y * L.s);
      for (i = 0; i < list.length - 1; i++) {
        m = mid(toPx(list[i]), toPx(list[i + 1]));
        ctx.quadraticCurveTo(list[i].x * L.s, list[i].y * L.s, m.x, m.y);
      }
      last = list[list.length - 1];
      ctx.lineTo(last.x * L.s, last.y * L.s);
      ctx.stroke();
    } else {
      last = list[0];
    }

    if (guide) {
      first = list[0];
      // A small ring marks where the loop must return.
      ctx.beginPath();
      ctx.arc(first.x * L.s, first.y * L.s, Math.max(4, L.s * 0.022), 0, Math.PI * 2);
      ctx.strokeStyle = inkColor;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([]);
      ctx.stroke();

      if (list.length >= 2) {
        gap = Math.hypot(last.x - first.x, last.y - first.y);
        if (gap <= closeRadiusN()) {
          // While the hand is inside the closing radius, show the chord home.
          ctx.beginPath();
          ctx.moveTo(last.x * L.s, last.y * L.s);
          ctx.lineTo(first.x * L.s, first.y * L.s);
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1;
          ctx.globalAlpha = 0.28;
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
  /* -------------------------------------------------------------- geometry */

  function cross(o, a, b) {
    return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  }

  function sign(v) {
    if (v > GEOM_EPS) return 1;
    if (v < -GEOM_EPS) return -1;
    return 0;
  }

  function onSeg(a, b, c) {
    // c is collinear with a-b: it counts when it lies on the segment (with tolerance).
    return c.x >= Math.min(a.x, b.x) - GEOM_EPS && c.x <= Math.max(a.x, b.x) + GEOM_EPS &&
           c.y >= Math.min(a.y, b.y) - GEOM_EPS && c.y <= Math.max(a.y, b.y) + GEOM_EPS;
  }

  function segmentsCross(a, b, c, d) {
    var o1 = sign(cross(a, b, c));
    var o2 = sign(cross(a, b, d));
    var o3 = sign(cross(c, d, a));
    var o4 = sign(cross(c, d, b));
    if (o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0) {
      return (o1 !== o2) && (o3 !== o4);
    }
    // Collinear overlap and endpoint touching both count as crossing: a stroke
    // must not retrace itself.
    if (o1 === 0 && onSeg(a, b, c)) return true;
    if (o2 === 0 && onSeg(a, b, d)) return true;
    if (o3 === 0 && onSeg(c, d, a)) return true;
    if (o4 === 0 && onSeg(c, d, b)) return true;
    return false;
  }

  function crossesEarlier(pts, upto) {
    var a = pts[upto - 1];
    var b = pts[upto];
    var minX = a.x < b.x ? a.x : b.x;
    var maxX = a.x > b.x ? a.x : b.x;
    var minY = a.y < b.y ? a.y : b.y;
    var maxY = a.y > b.y ? a.y : b.y;
    var j;
    var c;
    var d;
    for (j = 0; j <= upto - 3; j++) {
      c = pts[j];
      d = pts[j + 1];
      if ((c.x < minX && d.x < minX) || (c.x > maxX && d.x > maxX) ||
          (c.y < minY && d.y < minY) || (c.y > maxY && d.y > maxY)) continue;
      if (segmentsCross(a, b, c, d)) return true;
    }
    return false;
  }

  function closingCrosses(pts) {
    var a = pts[pts.length - 1];
    var b = pts[0];
    var minX = a.x < b.x ? a.x : b.x;
    var maxX = a.x > b.x ? a.x : b.x;
    var minY = a.y < b.y ? a.y : b.y;
    var maxY = a.y > b.y ? a.y : b.y;
    var j;
    var c;
    var d;
    for (j = 1; j <= pts.length - 3; j++) {
      c = pts[j];
      d = pts[j + 1];
      if ((c.x < minX && d.x < minX) || (c.x > maxX && d.x > maxX) ||
          (c.y < minY && d.y < minY) || (c.y > maxY && d.y > maxY)) continue;
      if (segmentsCross(a, b, pts[j], pts[j + 1])) return true;
    }
    return false;
  }

  function flattenQuad(a, c, b, step, out) {
    // Sample quadratic a -> c(control) -> b, excluding a (already present) and
    // including b, at roughly `step` cell units between points.
    var dx = a.x - 2 * c.x + b.x;
    var dy = a.y - 2 * c.y + b.y;
    var approx = Math.sqrt(dx * dx + dy * dy);
    var steps = Math.max(2, Math.ceil(approx / step));
    var i;
    var t;
    var mt;
    for (i = 1; i <= steps; i++) {
      t = i / steps;
      mt = 1 - t;
      out.push({
        x: mt * mt * a.x + 2 * mt * t * c.x + t * t * b.x,
        y: mt * mt * a.y + 2 * mt * t * c.y + t * t * b.y
      });
    }
  }

  function renderedPolyline(pts, closed) {
    // The committed path is quadratic-through-midpoints (see pathData). We test
    // this flattened polyline — not the raw input points — so area and dot
    // containment match what the eye sees and what the saved SVG contains.
    var out = [];
    var step = 2 / Math.max(L.s, 120); // ~2px in cell-normalised units
    var start;
    var i;
    var last;
    if (pts.length < 2) return pts.slice();
    start = closed ? mid(pts[pts.length - 1], pts[0]) : pts[0];
    out.push({ x: start.x, y: start.y });
    for (i = 0; i < pts.length - 1; i++) {
      flattenQuad(out[out.length - 1], pts[i], mid(pts[i], pts[i + 1]), step, out);
    }
    last = pts[pts.length - 1];
    if (closed) {
      flattenQuad(out[out.length - 1], last, start, step, out);
      if (out.length > 1) out.pop(); // start is already the first point
    } else {
      out.push({ x: last.x, y: last.y });
    }
    return out;
  }

  function polygonArea(pts) {
    var area = 0;
    var i;
    var j;
    for (i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      area += pts[j].x * pts[i].y - pts[i].x * pts[j].y;
    }
    return Math.abs(area / 2);
  }

  function insidePolygon(pts, p) {
    var inside = false;
    var i;
    var j;
    var yi;
    var yj;
    var x;
    for (i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      yi = pts[i].y;
      yj = pts[j].y;
      if ((yi > p.y) !== (yj > p.y)) {
        x = (pts[j].x - pts[i].x) * (p.y - yi) / (yj - yi) + pts[i].x;
        if (p.x < x) inside = !inside;
      }
    }
    return inside;
  }

  function dotsInside(pts) {
    var out = [];
    var i;
    var d;
    for (i = 0; i < DOTS * DOTS; i++) {
      d = dotXY(i);
      if (insidePolygon(pts, d)) out.push(i);
    }
    return out;
  }

  function clearPreview() {
    var old = gDots.querySelectorAll('.dot.preview');
    var i;
    for (i = 0; i < old.length; i++) old[i].classList.remove('preview');
  }

  function updatePreview() {
    var cell;
    var i;
    var d;
    var elDot;
    var count = 0;
    if (!stroke || stroke.pts.length < 8) return;
    // Throttle to every 3rd recorded point; reuse the raw painted point set
    // as the tentative polygon (cheap, and good enough for a hint).
    if (stroke.pts.length % 3 !== 0) return;
    clearPreview();
    cell = state.loops.length;
    for (i = 0; i < DOTS * DOTS; i++) {
      d = dotXY(i);
      if (insidePolygon(stroke.pts, d)) {
        count += 1;
        elDot = dotNodes[dotKey(cell, i)];
        if (elDot) elDot.classList.add('preview');
      }
    }
    setProgressTitle(count);
  }
  /* ----------------------------------------------------------------- sound */

  var audio = null;
  var PENTA = [0, 2, 4, 7, 9];

  function ensureAudio() {
    if (audio || !state.settings.sound) return audio;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audio = new AC();
    } catch (e) { audio = null; }
    return audio;
  }

  function tone(freq, dur, type, gain, glideTo) {
    if (!state.settings.sound) return;
    var ac = ensureAudio();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume();
    var osc = ac.createOscillator();
    var g = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, ac.currentTime + dur);
    g.gain.setValueAtTime(0.0001, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(gain || 0.07, ac.currentTime + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    osc.connect(g).connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur + 0.02);
  }

  function noteFor(n) {
    var step = PENTA[n % PENTA.length] + 12 * Math.floor(n / PENTA.length);
    if (step > 18) {
      // Past the first octave and a half the reward settles into a slow
      // repeating cycle instead of climbing forever or going flat.
      step = 12 + PENTA[n % PENTA.length];
    }
    return 261.63 * Math.pow(2, step / 12);
  }

  /* ------------------------------------------------------------- the stroke */

  function clamp(v, lo, hi) {
    if (v < lo) return lo;
    if (v > hi) return hi;
    return v;
  }

  function closeRadiusN() {
    // One forgiving closing distance: ~0.13 of the cell, clamped to [22, 40]px.
    // Used for the gap test, the preview cue and the commit decision.
    var s = Math.max(L.s, 1);
    return clamp(0.13, 22 / s, 40 / s);
  }

  function cellPoint(e) {
    var r = ensureInkRect();
    var w = r.width || L.s;
    var h = r.height || L.s;
    return { x: (e.clientX - r.left) / w, y: (e.clientY - r.top) / h };
  }

  function releaseCapture(e) {
    try {
      if (ink.releasePointerCapture) ink.releasePointerCapture(e.pointerId);
    } catch (err) {
      /* capture may already be gone */
    }
  }

  function bumpAnim() {
    animGen += 1;
    if (animFrame) {
      cancelAnimationFrame(animFrame);
      animFrame = 0;
    }
    return animGen;
  }

  function onDown(e) {
    if (busy || stroke || state.loops.length >= MAX_LOOPS) return;
    if (!e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    bumpAnim();
    ensureAudio();
    refreshInkRect();
    stroke = { pts: [cellPoint(e)] };
    activePointer = e.pointerId;
    try { ink.setPointerCapture(e.pointerId); } catch (err) { /* pointer capture is best-effort */ }
    paintStroke(stroke.pts, null, true);
    setProgressTitle(0);
    if (!started) { started = true; track('game', 'start'); }
    e.preventDefault();
  }

  function onMove(e) {
    var p;
    var last;
    var dx;
    var dy;
    var minD;
    if (!stroke || e.pointerId !== activePointer) return;
    p = cellPoint(e);
    last = stroke.pts[stroke.pts.length - 1];
    dx = (p.x - last.x) * L.s;
    dy = (p.y - last.y) * L.s;
    minD = SAMPLE;
    if (stroke.pts.length > 400) minD = SAMPLE * 3;
    else if (stroke.pts.length > 200) minD = SAMPLE * 2;
    if (dx * dx + dy * dy < minD * minD) return;
    if (p.x < 0 || p.y < 0 || p.x > 1 || p.y > 1) return;   // off the cell
    stroke.pts.push(p);
    if (crossesEarlier(stroke.pts, stroke.pts.length - 1)) { retract(); return; }
    paintStroke(stroke.pts, null, true);
    updatePreview();
  }

  function onUp(e) {
    var pts;
    var first;
    var last;
    var clamped;
    var dx;
    var dy;
    var minD;
    var closeR;
    var gap;
    var rendered;
    var dots;
    if (!stroke || e.pointerId !== activePointer || busy) return;
    releaseCapture(e);
    pts = stroke.pts;
    if (pts.length < MIN_POINTS) { abandon(pts, 'Too short.'); return; }

    first = pts[0];
    last = cellPoint(e);
    clamped = { x: clamp(last.x, 0, 1), y: clamp(last.y, 0, 1) };
    dx = (clamped.x - pts[pts.length - 1].x) * L.s;
    dy = (clamped.y - pts[pts.length - 1].y) * L.s;
    minD = 0.5;
    if (dx * dx + dy * dy >= minD * minD) {
      pts.push(clamped);
      if (crossesEarlier(pts, pts.length - 1)) { retract(); return; }
    }

    closeR = closeRadiusN();
    gap = Math.hypot(clamped.x - first.x, clamped.y - first.y);

    // Lifting near the start closes the loop; lifting just short of it is
    // forgiven, because a hand is not a plotter.
    if (gap > closeR) { abandon(pts, 'It did not close at the start.'); return; }
    if (closingCrosses(pts)) { retract(); return; }

    // The closing chord is part of the shape we judge, so test the rendered
    // closed polyline (not the raw stroke) for size and dot containment.
    rendered = renderedPolyline(pts, true);
    if (polygonArea(rendered) < 0.07 * 0.07) { abandon(pts, 'Too small to hold a dot.'); return; }

    dots = dotsInside(rendered);
    if (!dots.length) {
      tone(196, 0.12, 'triangle', 0.04);
      abandon(pts, 'That loop did not hold a dot.');
      return;
    }
    commit(pts, dots);
  }

  function onCancel(e) {
    if (!stroke || e.pointerId !== activePointer) return;
    releaseCapture(e);
    abandon(stroke.pts, 'The stroke was let go.');
  }
  function finishAnim(gen) {
    if (gen !== animGen) return false;
    animFrame = 0;
    busy = false;
    ctx.clearRect(0, 0, L.s, L.s);
    return true;
  }

  function abandon(pts, reason) {
    var start;
    var dur = 240;
    var gen;
    stroke = null;
    activePointer = null;
    clearPreview();
    restoreTitle();
    if (reason) announce(reason);
    if (reduced) {
      bumpAnim();
      busy = false;
      ctx.clearRect(0, 0, L.s, L.s);
      return;
    }
    gen = bumpAnim();
    busy = true;
    start = performance.now();
    (function step(now) {
      var t;
      if (gen !== animGen) return;
      t = Math.min(1, (now - start) / dur);
      ctx.globalAlpha = 1 - t;
      paintStroke(pts, null, false);
      ctx.globalAlpha = 1;
      if (t < 1) {
        animFrame = requestAnimationFrame(step);
      } else {
        finishAnim(gen);
      }
    })(start);
  }

  function retract() {
    var pts;
    var n;
    var start;
    var dur = 280;
    var gen;
    if (!stroke) return;
    pts = stroke.pts;
    n = pts.length;
    stroke = null;
    activePointer = null;
    clearPreview();
    restoreTitle();
    gen = bumpAnim();
    busy = true;
    tone(224, 0.22, 'triangle', 0.05, 112);

    // A crossing ends the clean run, not the sheet.
    state.stats.streak = 0;
    save();
    updateAbout();
    announce('The line crossed itself. Draw it again.');

    if (reduced) {
      finishAnim(gen);
      return;
    }
    start = performance.now();
    (function step(now) {
      var t;
      if (gen !== animGen) return;
      t = Math.min(1, (now - start) / dur);
      paintStroke(pts, Math.max(0, Math.round(n * (1 - t))));
      if (t < 1) {
        animFrame = requestAnimationFrame(step);
      } else {
        finishAnim(gen);
      }
    })(start);
  }
  function scrollToCell(cell) {
    if (!wrap) return;
    var top = cellY(cell);
    var bottom = top + L.s;
    var viewTop = wrap.scrollTop;
    var viewBottom = viewTop + wrap.clientHeight;
    var pad = L.g * 2;
    if (top - pad < viewTop) {
      wrap.scrollTop = Math.max(0, top - pad);
    } else if (bottom + pad > viewBottom) {
      wrap.scrollTop = bottom + pad - wrap.clientHeight;
    }
  }

  function rememberView() {
    if (!state.view) state.view = { scrollTop: 0, active: 0 };
    state.view.scrollTop = wrap ? wrap.scrollTop : 0;
    state.view.active = state.loops.length;
  }

  function restoreView() {
    var cell = state.loops.length;
    var target;
    if (!wrap) return;
    target = cellY(cell) - (wrap.clientHeight - L.s) / 2;
    if (target < 0) target = 0;
    wrap.scrollTop = target;
    rememberView();
  }

  function markResume() {
    var last = state.lastSeen || 0;
    if (!last) return;
    if ((Date.now() - last) > 6 * 60 * 60 * 1000) return;
    root.setAttribute('data-resume', '');
    setTimeout(function () { root.removeAttribute('data-resume'); }, 1200);
  }

  function setProgressTitle(n) {
    document.title = n === 1 ? 'Pulli \u00b7 1 dot' : 'Pulli \u00b7 ' + n + ' dots';
  }

  function restoreTitle() {
    document.title = baseTitle;
  }

  function announce(text) {
    if (live) live.textContent = text;
  }

  function rewardPath(path) {
    var len;
    var start;
    var dur = 280;
    if (!path || reduced) return;
    try { len = path.getTotalLength(); } catch (e) { return; }
    if (!len || !isFinite(len)) return;
    path.style.strokeDasharray = String(len);
    path.style.strokeDashoffset = String(len);
    start = performance.now();
    (function step(now) {
      var t = Math.min(1, (now - start) / dur);
      var ease = 1 - Math.pow(1 - t, 3);
      path.style.strokeDashoffset = String(len * (1 - ease));
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        path.style.strokeDasharray = '';
        path.style.strokeDashoffset = '';
      }
    })(start);
  }

  function commit(pts, dots) {
    var cell;
    var loop;
    var newPath;
    var nextActive;
    var rowsBefore;
    var rowsAfter;
    var i;
    var node;
    var ring;
    stroke = null;
    activePointer = null;
    restoreTitle();
    cell = state.loops.length;
    rowsBefore = L.rows;
    rowsAfter = Math.max(2, Math.floor((cell + 1) / L.cols) + 1);
    if (rowsAfter !== rowsBefore || L.s <= 0) {
      if (!layout()) return;
    }
    loop = {
      cell: cell,
      pts: pts.map(function (p) { return [p.x, p.y]; }),
      dots: dots
    };
    state.loops.push(loop);
    state.stats.streak += 1;
    state.stats.best = Math.max(state.stats.best, state.stats.streak);

    tone(noteFor(state.stats.streak - 1), 0.34, 'sine', 0.06);
    tone(noteFor(state.stats.streak - 1) * 1.5, 0.5, 'sine', 0.022);
    if (state.settings.sound && typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(10); } catch (e) { /* vibration is optional */ }
    }

    nextActive = state.loops.length;
    if (rowsAfter !== rowsBefore) {
      // New row: rebuild once so the grid grows.
      if (!layout()) { save(); updateAbout(); return; }
      renderScene();
      placeInk();
    } else {
      // Common case: append the new loop and advance the live cell in place.
      gLoops.appendChild(loopNode(loop));
      ring = ringNodes[cell];
      if (ring) ring.classList.remove('live');
      for (i = 0; i < DOTS * DOTS; i++) {
        node = dotNodes[dotKey(cell, i)];
        if (node) node.classList.remove('live');
      }
      for (i = 0; i < dots.length; i++) {
        node = dotNodes[dotKey(cell, dots[i])];
        if (node) node.classList.add('inked');
      }
      if (nextActive < MAX_LOOPS) {
        ring = ringNodes[nextActive];
        if (ring) ring.classList.add('live');
        for (i = 0; i < DOTS * DOTS; i++) {
          node = dotNodes[dotKey(nextActive, i)];
          if (node) node.classList.add('live');
        }
      }
      if (!saveWarned) {
        note.textContent = nextActive < MAX_LOOPS
          ? 'Kept in this browser. No account, no sync.'
          : 'The sheet is full. Save it, or clear it from About.';
      }
      root.dataset.density = nextActive >= 18 ? '2' : nextActive >= 6 ? '1' : '0';
      undoBtn.disabled = false;
      saveBtn.disabled = false;
      placeInk();
    }

    newPath = gLoops.lastChild;
    scrollToCell(cell);
    rememberView();
    hint.hidden = true;

    track('loop', dots.length);
    updateAbout();
    announce(dots.length === 1
      ? 'Loop closed around one dot.'
      : 'Loop closed around ' + dots.length + ' dots.');
    rewardPath(newPath);
    save();
  }
  /* ---------------------------------------------------------------- actions */

  function undo() {
    if (!state.loops.length) return;
    bumpAnim();
    busy = false;
    if (stroke) {
      stroke = null;
      activePointer = null;
    }
    ctx.clearRect(0, 0, L.s, L.s);
    state.loops.pop();
    state.stats.streak = 0;
    if (layout()) { renderScene(); placeInk(); scrollToCell(state.loops.length); rememberView(); }
    tone(180, 0.16, 'triangle', 0.04, 140);
    save();
    updateAbout();
    announce('Undone. Those dots are blank again.');
  }

  function disarmClear(announceIt) {
    if (clearTimer) {
      clearTimeout(clearTimer);
      clearTimer = 0;
    }
    if (!armed) return;
    armed = false;
    clearBtn.textContent = 'Clear the sheet';
    if (announceIt) announce('Clear cancelled.');
  }

  function clearSheet() {
    if (!state.loops.length) { announce('The sheet is already blank.'); return; }
    if (!armed) {
      armed = true;
      clearBtn.textContent = 'Really clear it?';
      if (clearTimer) clearTimeout(clearTimer);
      clearTimer = setTimeout(function () {
        disarmClear(false);
      }, 4000);
      announce('Press clear again to erase the sheet.');
      return;
    }
    disarmClear(false);
    bumpAnim();
    busy = false;
    if (stroke) {
      stroke = null;
      activePointer = null;
    }
    ctx.clearRect(0, 0, L.s, L.s);
    state.loops = [];
    state.stats = { streak: 0, best: 0 };
    if (layout()) { renderScene(); placeInk(); scrollToCell(state.loops.length); rememberView(); }
    save();
    updateAbout();
    tone(160, 0.3, 'sine', 0.05, 90);
    announce('The sheet is blank again.');
  }
  function shareSheet() {
    var loops;
    var max;
    var sheet;
    var url;
    var ta;
    var ok = false;
    if (sharedMode) { adoptShared(); return; }
    if (!state.loops.length) return;
    max = (window.PulliShare && window.PulliShare.MAX_LOOPS_FOR_LINK) || state.loops.length;
    loops = state.loops.slice(0, Math.min(max, state.loops.length));
    sheet = { loops: loops.map(function (loop) {
      return { cell: loop.cell, pts: loop.pts.map(function (p) { return [p[0], p[1]]; }), dots: loop.dots.slice() };
    }) };
    try {
      url = window.PulliShare.linkFor(sheet);
    } catch (e) {
      announce('Could not make a link for this sheet.');
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        announce('Link copied. It carries the first ' + loops.length + (loops.length === 1 ? ' loop.' : ' loops.'));
      }, function () {
        fallbackCopyLink(url, loops.length);
      });
      return;
    }
    fallbackCopyLink(url, loops.length);
  }

  function fallbackCopyLink(url, count) {
    var ta;
    var ok = false;
    try {
      ta = document.createElement('textarea');
      ta.value = url;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) { ok = false; }
    if (ok) {
      announce('Link copied. It carries the first ' + count + (count === 1 ? ' loop.' : ' loops.'));
    } else {
      try { location.hash = url.slice(url.indexOf('#')); } catch (e2) { /* ignore */ }
      announce('Could not copy the link; it is in the address bar.');
    }
  }

  function readSharedHash() {
    if (!window.PulliShare || !window.PulliShare.read) return null;
    try { return window.PulliShare.read(); } catch (e) { return null; }
  }

  function enterSharedMode(sharedSheet) {
    var loops = [];
    var i;
    var loop;
    if (!sharedMode) localState = state;
    sharedMode = true;
    for (i = 0; i < sharedSheet.loops.length && loops.length < MAX_LOOPS; i++) {
      loop = validLoop(sharedSheet.loops[i], i);
      if (loop) loops.push(loop);
    }
    state = {
      loops: loops,
      stats: { streak: 0, best: 0 },
      settings: localState ? localState.settings : { sound: true },
      view: { scrollTop: 0, active: loops.length },
      lastSeen: 0
    };
    if (layout()) { renderScene(); placeInk(); restoreView(); }
    ink.hidden = true;
    if (shareBtn) { shareBtn.textContent = 'Save a copy'; shareBtn.disabled = loops.length === 0; }
    undoBtn.disabled = true;
    saveBtn.disabled = loops.length === 0;
    note.textContent = 'A shared sheet, read only. Nothing here is saved.';
    announce('A shared sheet, read only.');
  }

  function leaveSharedMode() {
    var raw;
    var next;
    if (!sharedMode) return;
    sharedMode = false;
    next = localState || load() || { loops: [], stats: { streak: 0, best: 0 }, settings: { sound: true }, view: { scrollTop: 0, active: 0 }, lastSeen: 0 };
    state = next;
    localState = null;
    if (shareBtn) { shareBtn.textContent = 'Share sheet'; }
    if (layout()) { renderScene(); placeInk(); }
    updateAbout();
    saveBtn.disabled = state.loops.length === 0;
    undoBtn.disabled = state.loops.length === 0;
    if (shareBtn) shareBtn.disabled = state.loops.length === 0;
    hint.hidden = state.loops.length > 0;
    if (state.loops.length) restoreView();
  }

  function adoptShared() {
    var ownRaw = null;
    var own;
    var key;
    var msg;
    if (!sharedMode) return;
    try { ownRaw = localStorage.getItem(STORE_KEY); } catch (e) { ownRaw = null; }
    own = null;
    if (ownRaw) {
      try { own = JSON.parse(ownRaw); } catch (e2) { own = null; }
    }
    if (own && Array.isArray(own.loops) && own.loops.length > 0) {
      key = 'pulli.sheet.shared.v1';
      msg = 'Saved a copy under a separate shared key. Your own sheet was left alone.';
    } else {
      key = STORE_KEY;
      msg = 'Saved a copy as your sheet.';
    }
    try {
      localStorage.setItem(key, JSON.stringify({
        loops: state.loops,
        stats: { streak: 0, best: 0 },
        settings: (localState && localState.settings) || { sound: true },
        view: { scrollTop: 0, active: state.loops.length },
        lastSeen: Date.now()
      }));
      announce(msg);
    } catch (e) {
      announce('This browser refused to store the copy.');
    }
  }

  function syncFromHash() {
    var shared = readSharedHash();
    if (shared && shared.sheet && Array.isArray(shared.sheet.loops)) {
      enterSharedMode(shared.sheet);
      return true;
    }
    if (sharedMode) leaveSharedMode();
    return false;
  }

  function saveSvg() {
    var copy = svg.cloneNode(true);
    var text;
    var blob;
    var url;
    var a;
    copy.setAttribute('width', String(L.w));
    copy.setAttribute('height', String(L.h));
    // Ink and kumkum travel with the file: an SVG opened elsewhere has no
    // site tokens to inherit from.
    Array.prototype.forEach.call(copy.querySelectorAll('.loop'), function (p) {
      p.setAttribute('stroke', '#17140e');
      p.setAttribute('stroke-width', '2.6');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
      p.setAttribute('fill', 'none');
    });
    Array.prototype.forEach.call(copy.querySelectorAll('.dot'), function (d) {
      d.setAttribute('fill', d.classList.contains('inked') ? '#a3341f' : '#b9ad96');
    });
    Array.prototype.forEach.call(copy.querySelectorAll('.cell-ring'), function (r) {
      r.parentNode.removeChild(r);
    });
    var bg = el('rect', { x: 0, y: 0, width: L.w, height: L.h, fill: '#f7f0e2' });
    copy.insertBefore(bg, copy.firstChild);

    text = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      new XMLSerializer().serializeToString(copy);
    blob = new Blob([text], { type: 'image/svg+xml' });
    url = URL.createObjectURL(blob);
    a = document.createElement('a');
    a.href = url;
    a.download = 'pulli-sheet.svg';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    announce('Sheet saved as an SVG file.');
  }

  function updateAbout() {
    document.getElementById('st-loops').textContent = String(state.loops.length);
    document.getElementById('st-dots').textContent = String(
      state.loops.reduce(function (n, l) { return n + l.dots.length; }, 0)
    );
    document.getElementById('st-streak').textContent = String(state.stats.streak);
    document.getElementById('st-best').textContent = String(state.stats.best);
  }

  function openAbout() {
    about.hidden = false;
    aboutBtn.setAttribute('aria-expanded', 'true');
    updateAbout();
    aboutClose.focus();
  }

  function closeAbout() {
    about.hidden = true;
    aboutBtn.setAttribute('aria-expanded', 'false');
    aboutBtn.focus();
  }

  function toggleSound() {
    state.settings.sound = !state.settings.sound;
    soundBtn.textContent = state.settings.sound ? 'Sound on' : 'Sound off';
    soundBtn.setAttribute('aria-pressed', String(state.settings.sound));
    if (state.settings.sound) tone(392, 0.14, 'sine', 0.05);
    save();
  }
  /* ----------------------------------------------------------------- wiring */

  function cancelStroke() {
    if (!stroke) return;
    var pts = stroke.pts;
    try {
      if (activePointer !== null && ink.releasePointerCapture) ink.releasePointerCapture(activePointer);
    } catch (err) { /* capture may already be gone */ }
    abandon(pts, 'The stroke was let go.');
  }

  ink.addEventListener('pointerdown', onDown);
  ink.addEventListener('pointermove', onMove);
  ink.addEventListener('pointerup', onUp);
  ink.addEventListener('pointercancel', onCancel);
  ink.addEventListener('lostpointercapture', onCancel);
  ink.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  undoBtn.addEventListener('click', undo);
  saveBtn.addEventListener('click', saveSvg);
  soundBtn.addEventListener('click', toggleSound);
  clearBtn.addEventListener('click', clearSheet);
  aboutBtn.addEventListener('click', function () {
    if (about.hidden) openAbout(); else closeAbout();
  });
  aboutClose.addEventListener('click', closeAbout);
  about.addEventListener('click', function (e) { if (e.target === about) closeAbout(); });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!about.hidden) { closeAbout(); return; }
      if (stroke) { cancelStroke(); }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z') && about.hidden) {
      e.preventDefault();
      undo();
    }
  });

  document.addEventListener('site-theme-change', function () {
    refreshInkColor();
    ctx.strokeStyle = inkColor;
    if (stroke && !busy) paintStroke(stroke.pts, null, true);
  });

  if (reducedMq) {
    var onReducedChange = function (e) {
      reduced = !!e.matches;
    };
    if (reducedMq.addEventListener) reducedMq.addEventListener('change', onReducedChange);
    else if (reducedMq.addListener) reducedMq.addListener(onReducedChange);
  }

  window.addEventListener('scroll', function () {
    refreshInkRect();
  }, true);

  if (wrap) {
    wrap.addEventListener('scroll', function () {
      rememberView();
    });
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (stroke) cancelStroke();
      state.lastSeen = Date.now();
      // Flush the save, but never clobber a fuller sheet that was written
      // after this page loaded.
      try {
        var raw = localStorage.getItem(STORE_KEY);
        if (raw) {
          var stored = JSON.parse(raw);
          if (stored && Array.isArray(stored.loops) && stored.loops.length > state.loops.length) {
            return;
          }
        }
      } catch (e) { /* if we cannot read it, fall through to save */ }
      save();
    }
  });

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var hadStroke = stroke ? stroke.pts.slice() : null;
      if (busy) {
        // A resize moves the canvas; stop any fade/retract so it cannot paint
        // over the new cell.
        bumpAnim();
        busy = false;
      }
      if (layout()) {
        renderScene();
        placeInk();
        if (hadStroke && stroke) {
          paintStroke(stroke.pts, null, true);
        }
      } else {
        refreshInkRect();
      }
    }, 160);
  });
  /* ------------------------------------------------------------------ boot */

  function boot() {
    if (!layout()) return;
    renderScene();
    placeInk();
    updateAbout();
    soundBtn.textContent = state.settings.sound ? 'Sound on' : 'Sound off';
    soundBtn.setAttribute('aria-pressed', String(state.settings.sound));
    saveBtn.disabled = state.loops.length === 0;
    hint.hidden = state.loops.length > 0;
    if (state.loops.length) { restoreView(); markResume(); }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
