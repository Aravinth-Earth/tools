/* Clock — state, time engine, faces, world clocks and ambience.
   No dependencies, no network requests, no build step. */
document.addEventListener('DOMContentLoaded', () => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const reducedMotion = !!(window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    const FACES = [
        { id: 'classic', label: 'Classic' },
        { id: 'minimal', label: 'Minimal' },
        { id: 'flip', label: 'Flip' },
        { id: 'analog', label: 'Analog' },
        { id: 'neon', label: 'Neon' },
    ];
    const AMBIENTS = ['off', 'time', 'dark', 'light'];
    const BACKGROUNDS = ['off', 'stars', 'matrix'];
    const SOUNDS = ['off', 'rain', 'brown'];
    const PREFS_KEY = 'clock.prefs';
    const PREFS_VERSION = 2;
    const MAX_CITIES = 6;
    const SIZE_MIN = 30;
    const SIZE_MAX = 100;
    const LEGACY_KEYS = ['clock.is24HourFormat', 'clock.colorMode', 'clock.fontSize'];

    /* Explicit, namespaced telemetry. Never a time, a city name or typed text —
       only bounded categories and outcomes. The guard keeps local/offline
       shells (no /e.js) working; failOnce stops a broken storage/audio path
       from firing on every tick. */
    function track(name, value) {
        typeof window.insights === 'function' && window.insights(name, value);
    }
    const sentOnce = new Set();
    function failOnce(name, value) {
        const key = name + ':' + value;
        if (sentOnce.has(key)) return;
        sentOnce.add(key);
        track(name, value);
    }
    let settingsOpened = false, settingsChanged = false, abandonSent = false;

    // Static city list — enough to be useful, small enough to keep offline.
    const CITIES = [
        ['New York', 'America/New_York'], ['Los Angeles', 'America/Los_Angeles'],
        ['Chicago', 'America/Chicago'], ['Denver', 'America/Denver'],
        ['Phoenix', 'America/Phoenix'], ['Toronto', 'America/Toronto'],
        ['Vancouver', 'America/Vancouver'], ['Mexico City', 'America/Mexico_City'],
        ['São Paulo', 'America/Sao_Paulo'], ['Buenos Aires', 'America/Argentina/Buenos_Aires'],
        ['London', 'Europe/London'], ['Dublin', 'Europe/Dublin'],
        ['Paris', 'Europe/Paris'], ['Berlin', 'Europe/Berlin'],
        ['Madrid', 'Europe/Madrid'], ['Rome', 'Europe/Rome'],
        ['Amsterdam', 'Europe/Amsterdam'], ['Stockholm', 'Europe/Stockholm'],
        ['Warsaw', 'Europe/Warsaw'], ['Istanbul', 'Europe/Istanbul'],
        ['Moscow', 'Europe/Moscow'], ['Cairo', 'Africa/Cairo'],
        ['Lagos', 'Africa/Lagos'], ['Nairobi', 'Africa/Nairobi'],
        ['Johannesburg', 'Africa/Johannesburg'], ['Dubai', 'Asia/Dubai'],
        ['Doha', 'Asia/Qatar'], ['Riyadh', 'Asia/Riyadh'],
        ['Tehran', 'Asia/Tehran'], ['Karachi', 'Asia/Karachi'],
        ['Delhi', 'Asia/Kolkata'], ['Mumbai', 'Asia/Kolkata'],
        ['Kolkata', 'Asia/Kolkata'], ['Chennai', 'Asia/Kolkata'],
        ['Colombo', 'Asia/Colombo'], ['Dhaka', 'Asia/Dhaka'],
        ['Kathmandu', 'Asia/Kathmandu'], ['Bangkok', 'Asia/Bangkok'],
        ['Jakarta', 'Asia/Jakarta'], ['Singapore', 'Asia/Singapore'],
        ['Kuala Lumpur', 'Asia/Kuala_Lumpur'], ['Hong Kong', 'Asia/Hong_Kong'],
        ['Shanghai', 'Asia/Shanghai'], ['Beijing', 'Asia/Shanghai'],
        ['Seoul', 'Asia/Seoul'], ['Tokyo', 'Asia/Tokyo'],
        ['Osaka', 'Asia/Tokyo'], ['Taipei', 'Asia/Taipei'],
        ['Manila', 'Asia/Manila'], ['Sydney', 'Australia/Sydney'],
        ['Melbourne', 'Australia/Melbourne'], ['Brisbane', 'Australia/Brisbane'],
        ['Perth', 'Australia/Perth'], ['Auckland', 'Pacific/Auckland'],
        ['Honolulu', 'Pacific/Honolulu'],
    ];

    /* Common names that no IANA zone ID carries, so free text still works. */
    const CITY_ALIASES = [
        ['Kyiv', 'Europe/Kyiv'], ['Kyiv', 'Europe/Kiev'],
        ['Bengaluru', 'Asia/Kolkata'], ['Bangalore', 'Asia/Kolkata'],
        ['Bombay', 'Asia/Kolkata'], ['Madras', 'Asia/Kolkata'],
        ['Saigon', 'Asia/Ho_Chi_Minh'], ['Ho Chi Minh', 'Asia/Ho_Chi_Minh'],
        ['Rangoon', 'Asia/Yangon'], ['Peking', 'Asia/Shanghai'],
        ['Canton', 'Asia/Shanghai'], ['Geneva', 'Europe/Zurich'],
        ['Munich', 'Europe/Berlin'], ['Frankfurt', 'Europe/Berlin'],
        ['Hamburg', 'Europe/Berlin'], ['Cologne', 'Europe/Berlin'],
        ['The Hague', 'Europe/Amsterdam'], ['Rotterdam', 'Europe/Amsterdam'],
        ['Washington', 'America/New_York'], ['Boston', 'America/New_York'],
        ['Miami', 'America/New_York'], ['Atlanta', 'America/New_York'],
        ['San Francisco', 'America/Los_Angeles'], ['Seattle', 'America/Los_Angeles'],
        ['Houston', 'America/Chicago'], ['Dallas', 'America/Chicago'],
    ];

    const DEFAULTS = Object.freeze({
        h24: true, seconds: true, date: true, face: 'classic', size: 100,
        ambient: 'off', wallpaper: 'off', sound: 'off', speak: false,
        wake: true, cities: [],
    });

    const els = {
        clock: $('clock'), faceShell: $('face-shell'), dateLine: $('date-line'),
        stage: $('main-content'), worldStrip: $('world-strip'), accessibleTime: $('accessible-time'),
        wallpaper: $('wallpaper'), toolbar: $('toolbar'), status: $('status'),
        settingsButton: $('settings-button'), settingsPanel: $('settings-panel'),
        closeSettings: $('close-settings'), toggleFullscreen: $('toggle-fullscreen'),
        helpButton: $('help-button'), helpDialog: $('help-dialog'), closeHelp: $('close-help'),
        faceLabel: $('face-label'), facePrev: $('face-prev'), faceNext: $('face-next'),
        faceGrid: $('face-grid'), copyLink: $('copy-link'),
        cityInput: $('city-input'), cityOptions: $('city-options'), addCity: $('add-city'),
        cityFeedback: $('city-feedback'),
        format24: $('format-24'), showSeconds: $('show-seconds'), showDate: $('show-date'),
        ambientMode: $('ambient-mode'), wallpaperMode: $('wallpaper-mode'),
        soundMode: $('sound-mode'), speakHour: $('speak-hour'), wakeLock: $('wake-lock'),
        fontSize: $('font-size'), fontSizeValue: $('font-size-value'), resetButton: $('reset-button'),
    };

    let prefs = { ...DEFAULTS, cities: [] };
    let currentFace = null;
    let flipSignature = null;
    let flipCells = [];
    let analogHands = null;
    let secondTurns = 0;
    let lastSecond = -1;
    let worldNodes = new Map();
    let lastAmbient = '';
    let tickTimer = null;
    const formatterCache = new Map();

    const pad = (n) => String(n).padStart(2, '0');
    const clamp = (n, min, max) => Math.min(max, Math.max(min, Number(n) || min));
    // `size` is the share of the available box the digits may fill, not a
    // pixel value, so the clock scales with the window and with fullscreen.
    const clampSize = (n) => Math.round(clamp(n, SIZE_MIN, SIZE_MAX));
    const validFace = (v) => FACES.some((f) => f.id === v);
    const validTimeZone = (v) => {
        if (typeof v !== 'string' || !v) return false;
        try { new Intl.DateTimeFormat('en', { timeZone: v }); return true; }
        catch (e) { return false; }
    };

    /* ---------- storage, hash and validation ---------------------------- */

    /* Matching is accent- and case-insensitive so "sao paulo" finds
       "São Paulo" and "KYIV" finds a zone. */
    const norm = (value) => String(value || '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

    function labelForZone(zone) {
        const hit = CITIES.find((c) => c[1] === zone);
        if (hit) return hit[0];
        const last = zone.split('/').pop();
        return last ? last.replace(/_/g, ' ') : zone;
    }

    /* Every zone the browser knows, keyed by its city segment, so a city
       outside the short list above still resolves instead of being refused. */
    let zoneIndex = null;
    function cityIndex() {
        if (zoneIndex) return zoneIndex;
        let zones = [];
        try {
            if (typeof Intl.supportedValuesOf === 'function') {
                zones = Intl.supportedValuesOf('timeZone');
            }
        } catch (e) { zones = []; }
        if (!zones.length) zones = CITIES.map((c) => c[1]);
        zoneIndex = new Map();
        for (const zone of zones) {
            const key = norm(zone.split('/').pop());
            if (key && !zoneIndex.has(key)) zoneIndex.set(key, zone);
        }
        // Aliases win only where no zone carries the name, and only when the
        // zone they point at actually exists in this browser.
        for (const [name, zone] of CITY_ALIASES) {
            const key = norm(name);
            if (key && !zoneIndex.has(key) && validTimeZone(zone)) zoneIndex.set(key, zone);
        }
        return zoneIndex;
    }

    /* Returns { zone, name } or null. */
    function resolveZone(input) {
        const raw = String(input || '').trim();
        if (!raw) return null;
        const key = norm(raw);

        const named = CITIES.find((c) => norm(c[0]) === key);
        if (named) return { zone: named[1], name: named[0] };

        const listed = CITIES.find((c) =>
            norm(c[1]) === key || norm(c[1].replace(/\//g, ' ')) === key);
        if (listed) return { zone: listed[1], name: listed[0] };

        const direct = raw.replace(/\s+/g, '_');
        if (validTimeZone(direct)) return { zone: direct, name: labelForZone(direct) };

        const found = cityIndex().get(key);
        if (found) {
            // Keep the spelling the visitor typed; "Osaka" should not turn
            // into "Tokyo" just because they share a zone.
            const name = raw.replace(/\s+/g, ' ')
                .replace(/(^|\s)(\p{L})/gu, (m, sp, ch) => sp + ch.toUpperCase());
            return { zone: found, name };
        }
        return null;
    }

    /* Cities are stored as { zone, name }: the zone decides the time, the
       name decides the label, and the same zone is never listed twice. */
    function normalizeCities(value) {
        const out = [];
        if (!Array.isArray(value)) return out;
        for (const entry of value) {
            const zone = typeof entry === 'string' ? entry
                : (entry && typeof entry === 'object') ? entry.zone : null;
            if (!validTimeZone(zone) || out.some((c) => c.zone === zone)) continue;
            if (out.length >= MAX_CITIES) break;
            const name = (entry && typeof entry === 'object' && typeof entry.name === 'string')
                ? entry.name.trim() : '';
            out.push({ zone, name: name || labelForZone(zone) });
        }
        return out;
    }

    function migrateLegacy() {
        try {
            if (localStorage.getItem(PREFS_KEY)) return;
            const h = localStorage.getItem('clock.is24HourFormat');
            const c = localStorage.getItem('clock.colorMode');
            const s = localStorage.getItem('clock.fontSize');
            if (h === null && c === null && s === null) return;
            const out = { ...DEFAULTS, cities: [] };
            if (h !== null) out.h24 = h === 'true';
            if (c === 'pitch-dark') out.ambient = 'dark';
            else if (c === 'classic-white') out.ambient = 'light';
            else if (c === 'dynamic-color') out.ambient = 'time';
            if (s !== null) out.size = clampSize(s);
            localStorage.setItem('clock.prefs', JSON.stringify(out));
            LEGACY_KEYS.forEach((key) => localStorage.removeItem(key));
        } catch (e) { /* storage unavailable — defaults are fine */ }
    }

    function readHash() {
        const out = {};
        let q;
        try { q = new URLSearchParams(location.hash.replace(/^#/, '')); }
        catch (e) { return out; }
        const h = q.get('h');
        if (h === '24' || h === '12') out.h24 = h === '24';
        const face = q.get('face');
        if (validFace(face)) out.face = face;
        // `fit` replaced the old pixel `size`; old links simply get the
        // default fill rather than a stale ceiling.
        const fit = q.get('fit');
        if (fit !== null && /^\d+$/.test(fit)) out.size = clampSize(fit);
        if (q.get('sec') === '0' || q.get('sec') === '1') out.seconds = q.get('sec') === '1';
        if (q.get('date') === '0' || q.get('date') === '1') out.date = q.get('date') === '1';
        const amb = q.get('amb');
        if (AMBIENTS.includes(amb)) out.ambient = amb;
        const bg = q.get('bg');
        if (BACKGROUNDS.includes(bg)) out.wallpaper = bg;
        const snd = q.get('snd');
        if (SOUNDS.includes(snd)) out.sound = snd;
        if (q.get('voice') === '1') out.speak = true;
        if (q.get('voice') === '0') out.speak = false;
        if (q.get('wake') === '0') out.wake = false;
        if (q.get('wake') === '1') out.wake = true;
        // Always written by writeHash, so an empty value means "no cities"
        // rather than "keep whatever this visitor had saved".
        if (q.has('xc')) {
            out.cities = normalizeCities(q.get('xc').split(',').filter(Boolean));
        }
        return out;
    }

    function loadPrefs() {
        const out = { ...DEFAULTS, cities: [] };
        try {
            const raw = localStorage.getItem(PREFS_KEY);
            if (raw) {
                const obj = JSON.parse(raw);
                if (obj && typeof obj === 'object') {
                    ['h24', 'seconds', 'date', 'speak', 'wake'].forEach((k) => {
                        if (typeof obj[k] === 'boolean') out[k] = obj[k];
                    });
                    if (validFace(obj.face)) out.face = obj.face;
                    if (AMBIENTS.includes(obj.ambient)) out.ambient = obj.ambient;
                    if (BACKGROUNDS.includes(obj.wallpaper)) out.wallpaper = obj.wallpaper;
                    if (SOUNDS.includes(obj.sound)) out.sound = obj.sound;
                    // A stored size from before the fit rework was a fixed
                    // pixel value, so it is dropped rather than read as a
                    // percentage. PREFS_VERSION marks the new meaning.
                    if (obj.pv === PREFS_VERSION && obj.size !== undefined) {
                        out.size = clampSize(obj.size);
                    }
                    if (Array.isArray(obj.cities)) out.cities = normalizeCities(obj.cities);
                }
            }
        } catch (e) { failOnce('clock:prefs_failed', 'parse'); /* corrupt data — fall back to defaults */ }
        Object.assign(out, readHash());
        return out;
    }

    function savePrefs() {
        try {
            localStorage.setItem(PREFS_KEY, JSON.stringify({ ...prefs, pv: PREFS_VERSION }));
        } catch (e) { failOnce('clock:prefs_failed', 'quota'); /* private mode — the page still works */ }
    }

    function writeHash() {
        const q = new URLSearchParams();
        q.set('h', prefs.h24 ? '24' : '12');
        q.set('face', prefs.face);
        q.set('fit', String(prefs.size));
        q.set('sec', prefs.seconds ? '1' : '0');
        q.set('date', prefs.date ? '1' : '0');
        q.set('amb', prefs.ambient);
        q.set('bg', prefs.wallpaper);
        q.set('snd', prefs.sound);
        if (prefs.speak) q.set('voice', '1');
        if (!prefs.wake) q.set('wake', '0');
        q.set('xc', prefs.cities.map((c) => c.zone).join(','));
        try {
            history.replaceState(null, '', location.pathname + location.search + '#' + q.toString());
        } catch (e) { /* file:// or restricted context */ }
    }

    function commit() { settingsChanged = true; savePrefs(); writeHash(); }

    function announce(message) {
        els.status.textContent = '';
        setTimeout(() => { els.status.textContent = message; }, 20);
    }

    /* ---------- time ---------------------------------------------------- */

    function getParts(now, zone) {
        const key = zone || 'local';
        let fmt = formatterCache.get(key);
        if (!fmt) {
            const opts = {
                year: 'numeric', month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
            };
            if (zone) opts.timeZone = zone;
            fmt = new Intl.DateTimeFormat('en-GB', opts);
            formatterCache.set(key, fmt);
        }
        const out = {};
        for (const part of fmt.formatToParts(now)) {
            if (part.type !== 'literal') out[part.type] = part.value;
        }
        return {
            year: Number(out.year), month: Number(out.month), day: Number(out.day),
            h: Number(out.hour) % 24, m: Number(out.minute), s: Number(out.second),
        };
    }

    function display(now) {
        const p = getParts(now, null);
        const hour = prefs.h24 ? p.h : (p.h % 12 || 12);
        return {
            hh: pad(hour), mm: pad(p.m), ss: pad(p.s),
            ampm: prefs.h24 ? '' : (p.h >= 12 ? 'PM' : 'AM'), local: p,
        };
    }

    const dateFormatter = new Intl.DateTimeFormat(undefined, {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    });
    const spokenFormatter = new Intl.DateTimeFormat(undefined, {
        weekday: 'long', hour: 'numeric', minute: '2-digit',
        day: 'numeric', month: 'long', year: 'numeric',
    });

    // Tamil script in a date means the element needs its own lang, or a
    // screen reader reads it with English phonetics (WCAG 3.1.2).
    var TAMIL = /[\u0B80-\u0BFF]/;

    function updateDate(now) {
        els.dateLine.hidden = !prefs.date;
        if (prefs.date) {
            var text = dateFormatter.format(now);
            els.dateLine.textContent = text;
            if (TAMIL.test(text)) els.dateLine.lang = 'ta';
            else els.dateLine.removeAttribute('lang');
        }
    }

    function updateAccessibleTime(now, d) {
        els.accessibleTime.dateTime = now.toISOString();
        els.accessibleTime.textContent = spokenFormatter.format(now) +
            (d.ampm ? ' ' + d.ampm : '');
    }

    /* Fit the clock to the space the stage gives it.
       The digits are measured once at a probe size, so the rendered size is
       proportional to that, on both axes, for every face — digital text, flip
       cells and the analog dial are all em/size driven. Nothing is re-measured
       unless the box or the shape of the content changed, so the once-a-second
       tick stays cheap. */
    let fitSignature = '';

    /* Everything in the stage except the face: the date line and the chips.
       Their height is what the clock cannot use. */
    function stageExtras() {
        let total = 0;
        for (const child of els.stage.children) {
            if (child === els.faceShell || child.hidden) continue;
            const cs = getComputedStyle(child);
            if (cs.display === 'none') continue;
            total += child.offsetHeight +
                (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
        }
        return total;
    }

    function fitClock(force) {
        const pct = clampSize(prefs.size) / 100;
        const stageW = els.stage.clientWidth;
        const stageH = els.stage.clientHeight;
        if (!stageW || !stageH) return;
        const extras = stageExtras();
        const boxW = stageW;
        const boxH = Math.max(0, stageH - extras);
        const signature = [stageW, stageH, extras, prefs.face, pct,
            prefs.seconds ? 1 : 0, prefs.h24 ? 1 : 0, prefs.date ? 1 : 0,
            prefs.cities.length].join('|');
        if (!force && signature === fitSignature) return;
        fitSignature = signature;
        if (boxW < 8 || boxH < 8) return;

        const PROBE = 100;
        els.clock.style.setProperty('--clock-size', PROBE + 'px');
        // max-content + no shrink keeps the measurement on layout (away from
        // the flip animation's transforms) and stops the flex container from
        // clamping the probe to its own width.
        els.clock.style.width = 'max-content';
        els.clock.style.flex = '0 0 auto';
        const probeW = els.clock.offsetWidth || PROBE;
        const probeH = els.clock.offsetHeight || PROBE;
        els.clock.style.width = '';
        els.clock.style.flex = '';

        // 0.96 leaves a little air at the edges.
        const scale = Math.min(boxW * pct / probeW, boxH * pct / probeH) * 0.96;
        const size = Math.max(12, Math.min(640, Math.floor(PROBE * scale)));
        els.clock.style.setProperty('--clock-size', size + 'px');

        // One corrective pass: if the probe was taken before the face or the
        // font had settled, the rendered box is the truth, so shrink to it
        // rather than leave the digits spilling out of the stage.
        els.clock.style.width = 'max-content';
        els.clock.style.flex = '0 0 auto';
        const realW = els.clock.offsetWidth;
        const realH = els.clock.offsetHeight;
        els.clock.style.width = '';
        els.clock.style.flex = '';
        if (realW > boxW || realH > boxH) {
            const fix = Math.min(boxW / realW, boxH / realH);
            els.clock.style.setProperty('--clock-size',
                Math.max(12, Math.floor(size * fix)) + 'px');
        }
    }

    /* ---------- faces --------------------------------------------------- */

    function prepareFace(id) {
        currentFace = id;
        flipSignature = null;
        flipCells = [];
        analogHands = null;
        secondTurns = 0;
        lastSecond = -1;
        els.clock.className = 'clock face-' + id;
        fitSignature = '';
        if (id === 'analog') {
            let ticks = '';
            for (let i = 0; i < 60; i++) {
                const major = i % 5 === 0;
                ticks += '<line class="tick' + (major ? ' tick-major' : '') +
                    '" x1="100" y1="' + (major ? 12 : 16) + '" x2="100" y2="' +
                    (major ? 24 : 22) + '" transform="rotate(' + (i * 6) + ' 100 100)"/>';
            }
            els.clock.innerHTML = '<svg class="analog" viewBox="0 0 200 200" aria-hidden="true">' +
                '<circle class="dial" cx="100" cy="100" r="94"/>' +
                '<circle class="inner" cx="100" cy="100" r="86"/>' + ticks +
                '<line id="hand-hour" class="hand hand-hour" x1="100" y1="112" x2="100" y2="58"/>' +
                '<line id="hand-minute" class="hand hand-minute" x1="100" y1="114" x2="100" y2="30"/>' +
                '<line id="hand-second" class="hand hand-second" x1="100" y1="120" x2="100" y2="24"/>' +
                '<circle class="pin" cx="100" cy="100" r="5"/></svg>';
            analogHands = {
                hour: $('hand-hour'), minute: $('hand-minute'), second: $('hand-second'),
            };
        } else {
            els.clock.textContent = '';
        }
    }

    function digitalMarkup(d) {
        const sep = '<span class="sep">:</span>';
        let html = '<span class="digit">' + d.hh + '</span>' + sep +
            '<span class="digit">' + d.mm + '</span>';
        if (prefs.seconds) html += sep + '<span class="digit">' + d.ss + '</span>';
        if (d.ampm) html += '<span class="ampm">' + d.ampm + '</span>';
        return html;
    }

    function flipText(d) {
        return d.hh + ':' + d.mm + (prefs.seconds ? ':' + d.ss : '') +
            (d.ampm ? ' ' + d.ampm : '');
    }

    function updateFlip(d) {
        const text = flipText(d);
        const signature = text.length + '|' + prefs.seconds + '|' + (d.ampm ? '1' : '0');
        if (flipSignature !== signature) {
            flipSignature = signature;
            flipCells = [];
            els.clock.textContent = '';
            for (const ch of text) {
                if (/\d/.test(ch)) {
                    const cell = document.createElement('span');
                    cell.className = 'flip-cell';
                    const cur = document.createElement('span');
                    cur.className = 'flip-current';
                    cur.textContent = ch;
                    const nxt = document.createElement('span');
                    nxt.className = 'flip-next';
                    nxt.textContent = ch;
                    cell.append(cur, nxt);
                    els.clock.appendChild(cell);
                    flipCells.push({ el: cell, current: cur, next: nxt, value: ch, timer: null });
                } else {
                    const st = document.createElement('span');
                    st.className = 'flip-static';
                    st.textContent = ch === ' ' ? '\u00a0' : ch;
                    els.clock.appendChild(st);
                    flipCells.push(null);
                }
            }
        }
        for (let i = 0; i < text.length; i++) {
            const cell = flipCells[i];
            if (!cell || cell.value === text[i]) continue;
            if (cell.timer) {
                clearTimeout(cell.timer);
                cell.el.classList.remove('flipping');
            }
            cell.value = text[i];
            cell.next.textContent = text[i];
            cell.el.classList.add('flipping');
            cell.timer = setTimeout(() => {
                cell.current.textContent = text[i];
                cell.el.classList.remove('flipping');
                cell.timer = null;
            }, reducedMotion ? 0 : 330);
        }
    }

    function updateAnalog(now) {
        if (!analogHands) return;
        const p = getParts(now, null);
        if (p.s < lastSecond) secondTurns += 360;
        lastSecond = p.s;
        analogHands.hour.style.transform = 'rotate(' + ((p.h % 12) * 30 + p.m * 0.5) + 'deg)';
        analogHands.minute.style.transform = 'rotate(' + (p.m * 6 + p.s * 0.1) + 'deg)';
        analogHands.second.style.transform = 'rotate(' + (secondTurns + p.s * 6) + 'deg)';
    }

    /* ---------- world clocks -------------------------------------------- */

    function offsetLabel(now, p) {
        const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.h, p.m, p.s);
        const diff = Math.round((asUTC - Math.floor(now.getTime() / 1000) * 1000) / 60000);
        const abs = Math.abs(diff);
        return 'UTC' + (diff < 0 ? '-' : '+') + pad(Math.floor(abs / 60)) + ':' + pad(abs % 60);
    }

    function rebuildWorld() {
        els.worldStrip.textContent = '';
        worldNodes = new Map();
        if (!prefs.cities.length) {
            // A real control, not a paragraph that reads like a dead button.
            const add = document.createElement('button');
            add.type = 'button';
            add.className = 'world-empty';
            add.textContent = 'Add a city';
            add.setAttribute('aria-label', 'Add a city to compare time zones');
            els.worldStrip.appendChild(add);
            return;
        }
        prefs.cities.forEach(({ zone, name: label }) => {
            const chip = document.createElement('div');
            chip.className = 'world-chip';
            const dot = document.createElement('span');
            dot.className = 'world-dot';
            const name = document.createElement('span');
            name.className = 'world-name';
            name.textContent = label;
            const time = document.createElement('span');
            time.className = 'world-time';
            const offset = document.createElement('span');
            offset.className = 'world-offset';
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'world-remove';
            remove.textContent = '\u00d7';
            remove.setAttribute('aria-label', 'Remove ' + label);
            remove.dataset.tz = zone;
            chip.append(dot, name, time, offset, remove);
            els.worldStrip.appendChild(chip);
            worldNodes.set(zone, { dot, time, offset });
        });
    }

    function updateWorld(now) {
        if (!prefs.cities.length) return;
        for (const { zone } of prefs.cities) {
            const node = worldNodes.get(zone);
            if (!node) continue;
            const p = getParts(now, zone);
            const hour = prefs.h24 ? p.h : (p.h % 12 || 12);
            node.time.textContent = pad(hour) + ':' + pad(p.m);
            node.offset.textContent = offsetLabel(now, p);
            const cls = (p.h >= 8 && p.h < 21) ? 'good'
                : ((p.h >= 6 && p.h < 8) || (p.h >= 21 && p.h < 23)) ? 'meh' : 'bad';
            node.dot.className = 'world-dot ' + cls;
            node.dot.title = cls === 'good' ? 'Good time to call'
                : cls === 'meh' ? 'Possibly too early or late' : 'Likely asleep';
        }
    }

    /* Answer city actions where the person is looking: the panel's own line
       when it is open, the hidden live region when it is not. */
    function cityFeedback(message, isError) {
        if (els.cityFeedback) {
            els.cityFeedback.textContent = message;
            els.cityFeedback.classList.toggle('is-error', !!isError);
        }
        if (!els.settingsPanel || els.settingsPanel.hidden) announce(message);
    }

    function populateCityOptions() {
        els.cityOptions.textContent = '';
        for (const [label, zone] of CITIES) {
            const option = document.createElement('option');
            option.value = label;
            option.label = zone;
            els.cityOptions.appendChild(option);
        }
    }

    /* ---------- ambience, wallpaper, audio, wake lock -------------------- */

    function applyAmbient(now) {
        let value = prefs.ambient;
        if (value === 'time') {
            const h = getParts(now, null).h;
            value = (h >= 5 && h < 8) ? 'dawn'
                : (h >= 8 && h < 17) ? 'day'
                    : (h >= 17 && h < 20) ? 'dusk' : 'night';
        }
        if (lastAmbient !== value) {
            document.body.dataset.ambient = value;
            lastAmbient = value;
            restartWallpaper();
        }
    }

    let raf = null;
    let ctx = null;
    let cw = 0;
    let ch = 0;
    let stars = [];
    let drops = [];

    function cssColor(name) {
        return getComputedStyle(document.body).getPropertyValue(name).trim() || '#ffffff';
    }

    function resizeCanvas() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        cw = window.innerWidth;
        ch = window.innerHeight;
        els.wallpaper.width = Math.floor(cw * dpr);
        els.wallpaper.height = Math.floor(ch * dpr);
        els.wallpaper.style.width = cw + 'px';
        els.wallpaper.style.height = ch + 'px';
        ctx = els.wallpaper.getContext('2d');
        if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function seedWallpaper() {
        if (prefs.wallpaper === 'stars') {
            const count = Math.min(320, Math.max(60, Math.floor(cw * ch / 7000)));
            stars = Array.from({ length: count }, () => ({
                x: Math.random() * cw, y: Math.random() * ch,
                r: Math.random() * 1.3 + 0.3, a: Math.random() * 0.5 + 0.2,
                sp: Math.random() * 2 + 0.5, ph: Math.random() * 6.28,
            }));
        } else if (prefs.wallpaper === 'matrix') {
            const glyphs = '01アイウエオカキクケコサシスセソタチツテト';
            drops = Array.from({ length: Math.ceil(cw / 16) }, (_, i) => ({
                x: i * 16, y: Math.random() * ch, speed: 1 + Math.random() * 2.5,
                len: 8 + Math.floor(Math.random() * 14),
                chars: Array.from({ length: 28 }, () => glyphs[Math.floor(Math.random() * glyphs.length)]),
            }));
        }
    }

    function drawWallpaper(ts) {
        if (!ctx) return;
        ctx.clearRect(0, 0, cw, ch);
        const ink = cssColor('--stage-ink');
        const accent = cssColor('--stage-accent');
        if (prefs.wallpaper === 'stars') {
            const time = (ts || 0) / 1000;
            ctx.fillStyle = ink;
            for (const s of stars) {
                ctx.globalAlpha = s.a * (0.6 + 0.4 * Math.sin(time * s.sp + s.ph));
                ctx.beginPath();
                ctx.arc(s.x, s.y, s.r, 0, 6.283);
                ctx.fill();
            }
            ctx.globalAlpha = 1;
        } else if (prefs.wallpaper === 'matrix') {
            ctx.font = '14px monospace';
            ctx.textBaseline = 'top';
            for (const d of drops) {
                for (let i = 0; i < d.len; i++) {
                    const y = d.y - i * 16;
                    if (y < -16 || y > ch) continue;
                    ctx.globalAlpha = Math.max(0, 0.5 - i * 0.045);
                    ctx.fillStyle = i === 0 ? ink : accent;
                    ctx.fillText(d.chars[(i + Math.floor(d.y / 16)) % d.chars.length], d.x, y);
                }
                d.y += d.speed * 16 / 60;
                if (d.y - d.len * 16 > ch) {
                    d.y = -Math.random() * ch * 0.4;
                    d.speed = 1 + Math.random() * 2.5;
                }
            }
            ctx.globalAlpha = 1;
        }
        if (!reducedMotion && document.visibilityState === 'visible') {
            raf = requestAnimationFrame(drawWallpaper);
        }
    }

    function restartWallpaper() {
        if (raf) { cancelAnimationFrame(raf); raf = null; }
        if (prefs.wallpaper === 'off' || document.visibilityState !== 'visible') {
            if (ctx) ctx.clearRect(0, 0, cw, ch);
            return;
        }
        resizeCanvas();
        seedWallpaper();
        if (reducedMotion) drawWallpaper(0);
        else raf = requestAnimationFrame(drawWallpaper);
    }

    let audioCtx = null;
    let noiseSource = null;
    let noiseGain = null;
    let audioPending = false;

    function ensureAudio() {
        if (!audioCtx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            try { audioCtx = new AC(); } catch (e) { return null; }
        }
        return audioCtx;
    }

    function stopSound(fade) {
        if (noiseGain && audioCtx) {
            const t = audioCtx.currentTime;
            noiseGain.gain.cancelScheduledValues(t);
            noiseGain.gain.setValueAtTime(noiseGain.gain.value, t);
            noiseGain.gain.linearRampToValueAtTime(0, t + (fade ? 0.4 : 0.01));
        }
        const old = noiseSource;
        noiseSource = null;
        noiseGain = null;
        if (old) setTimeout(() => { try { old.stop(); } catch (e) { /* already stopped */ } }, fade ? 500 : 20);
    }

    function startSound(kind) {
        const ac = ensureAudio();
        if (!ac) return;
        stopSound(false);
        const len = Math.floor(ac.sampleRate * 2);
        const buffer = ac.createBuffer(1, len, ac.sampleRate);
        const data = buffer.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
            const white = Math.random() * 2 - 1;
            if (kind === 'brown') {
                last = (last + 0.02 * white) / 1.02;
                data[i] = last * 3.5;
            } else {
                data[i] = white * 0.6;
            }
        }
        const src = ac.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const filter = ac.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = kind === 'rain' ? 2200 : 900;
        const gain = ac.createGain();
        gain.gain.value = 0;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ac.destination);
        src.start();
        gain.gain.linearRampToValueAtTime(kind === 'rain' ? 0.12 : 0.16, ac.currentTime + 1.2);
        noiseSource = src;
        noiseGain = gain;
    }

    function applySound(start) {
        if (prefs.sound === 'off') {
            stopSound(true);
            audioPending = false;
            return;
        }
        if (!start) { audioPending = true; return; }
        const ac = ensureAudio();
        if (!ac) { failOnce('clock:sound_failed', 'unavailable'); return; }
        if (ac.state === 'suspended') { failOnce('clock:sound_failed', 'blocked');
            audioPending = true;
            ac.resume().then(() => {
                if (prefs.sound !== 'off') startSound(prefs.sound);
                audioPending = false;
            }).catch(() => {});
            announce('Click anywhere to enable sound.');
        } else {
            startSound(prefs.sound);
        }
    }

    function unlockAudio() {
        if (!audioPending) return;
        const ac = ensureAudio();
        if (!ac) return;
        audioPending = false;
        if (ac.state === 'suspended') {
            ac.resume().then(() => {
                if (prefs.sound !== 'off') startSound(prefs.sound);
            }).catch(() => {});
        } else if (prefs.sound !== 'off') {
            startSound(prefs.sound);
        }
    }

    let wakeLockObj = null;
    async function updateWakeLock() {
        const want = prefs.wake && !!document.fullscreenElement;
        if (!want) {
            if (wakeLockObj) {
                try { await wakeLockObj.release(); } catch (e) { /* already released */ }
                wakeLockObj = null;
            }
            return;
        }
        if (wakeLockObj || !navigator.wakeLock) {
            failOnce('clock:wake_failed', 'unsupported'); return;
        }
        try {
            wakeLockObj = await navigator.wakeLock.request('screen');
            wakeLockObj.addEventListener('release', () => { wakeLockObj = null; });
        } catch (e) { failOnce('clock:wake_failed', 'denied'); /* denied or unsupported — silently degrade */ }
    }

    let lastSpoken = '';
    function maybeSpeak(now, d) {
        if (!prefs.speak || !('speechSynthesis' in window)) return;
        if (d.local.m !== 0 || d.local.s !== 0) return;
        const key = now.getFullYear() + '-' + now.getMonth() + '-' + now.getDate() + '-' + d.hh;
        if (key === lastSpoken) return;
        lastSpoken = key;
        const text = prefs.h24
            ? 'It is ' + d.hh + ' ' + d.mm + '.'
            : 'It is ' + d.hh + ' ' + d.mm + ' ' + d.ampm + '.';
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 0.9;
        window.speechSynthesis.speak(utterance);
    }

    /* ---------- render & tick ------------------------------------------- */

    function render(now) {
        const d = display(now);
        if (currentFace !== prefs.face) prepareFace(prefs.face);
        if (prefs.face === 'analog') updateAnalog(now);
        else if (prefs.face === 'flip') updateFlip(d);
        else els.clock.innerHTML = digitalMarkup(d);
        updateDate(now);
        updateWorld(now);
        updateAccessibleTime(now, d);
        applyAmbient(now);
        maybeSpeak(now, d);
        fitClock();
    }

    function scheduleTick() {
        clearTimeout(tickTimer);
        const delay = 1000 - (Date.now() % 1000) + 8;
        tickTimer = setTimeout(() => {
            render(new Date());
            scheduleTick();
        }, delay);
    }

    function resync() {
        render(new Date());
        scheduleTick();
    }

    /* ---------- controls ------------------------------------------------- */

    function syncControls() {
        els.format24.checked = prefs.h24;
        els.showSeconds.checked = prefs.seconds;
        els.showDate.checked = prefs.date;
        els.fontSize.value = String(prefs.size);
        els.fontSizeValue.textContent = prefs.size + '%';
        els.ambientMode.value = prefs.ambient;
        els.wallpaperMode.value = prefs.wallpaper;
        els.soundMode.value = prefs.sound;
        els.speakHour.checked = prefs.speak;
        els.wakeLock.checked = prefs.wake;
        const face = FACES.find((f) => f.id === prefs.face);
        els.faceLabel.textContent = face ? face.label : 'Classic';
        els.faceGrid.querySelectorAll('button').forEach((button) => {
            button.setAttribute('aria-pressed', String(button.dataset.face === prefs.face));
        });
    }

    function chooseFace(id) {
        if (!validFace(id)) return;
        if (prefs.face !== id) track('clock:face', id);
        prefs.face = id;
        syncControls();
        prepareFace(id);
        render(new Date());
        commit();
    }

    function cycleFace(direction) {
        const index = FACES.findIndex((f) => f.id === prefs.face);
        const next = FACES[(index + direction + FACES.length) % FACES.length];
        chooseFace(next.id);
    }

    function cycleAmbient() {
        const index = AMBIENTS.indexOf(prefs.ambient);
        prefs.ambient = AMBIENTS[(index + 1) % AMBIENTS.length];
        syncControls();
        applyAmbient(new Date());
        commit();
    }

    function cycleWallpaper() {
        const index = BACKGROUNDS.indexOf(prefs.wallpaper);
        prefs.wallpaper = BACKGROUNDS[(index + 1) % BACKGROUNDS.length];
        syncControls();
        restartWallpaper();
        commit();
    }

    function setSettings(open) {
        if (open) settingsOpened = true;
        els.settingsPanel.hidden = !open;
        els.settingsButton.setAttribute('aria-expanded', String(open));
        if (open) els.closeSettings.focus();
        else els.settingsButton.focus();
    }

    function openHelp() {
        if (typeof els.helpDialog.showModal === 'function') els.helpDialog.showModal();
        else els.helpDialog.setAttribute('open', '');
    }

    function closeHelp() {
        if (typeof els.helpDialog.close === 'function' && els.helpDialog.open) els.helpDialog.close();
        else els.helpDialog.removeAttribute('open');
    }

    async function toggleFullscreen() {
        try {
            if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
            else await document.exitFullscreen();
        } catch (e) {
            announce('Fullscreen is not available here.');
        }
    }

    /* In fullscreen the toolbar is hidden so only the clock and the date are
       on screen. Any pointer or key movement brings it back for a moment. */
    let peekTimer = null;
    function peekControls() {
        if (!document.body.classList.contains('fullscreen')) return;
        document.body.classList.add('show-controls');
        clearTimeout(peekTimer);
        peekTimer = setTimeout(() => {
            if (els.settingsPanel.hidden) document.body.classList.remove('show-controls');
        }, 2600);
    }

    async function copyLink() {
        writeHash();
        const url = location.href;
        try {
            await navigator.clipboard.writeText(url);
            track('clock:link_copy', 'ok');
            announce('Link copied to clipboard.');
        } catch (e) {
            const temp = document.createElement('textarea');
            temp.value = url;
            temp.style.position = 'fixed';
            temp.style.opacity = '0';
            document.body.appendChild(temp);
            temp.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (err) { /* ignore */ }
            temp.remove();
            track('clock:link_copy', ok ? 'ok' : 'denied');
            announce(ok ? 'Link copied to clipboard.' : 'Copy failed — use the address bar.');
        }
    }

    function addCityFromInput() {
        const query = els.cityInput.value.trim();
        if (!query) { track('clock:world_failed', 'empty'); cityFeedback('Type a city or time zone first.', true); return; }
        const hit = resolveZone(query);
        if (!hit) {
            track('clock:world_failed', 'nomatch');
            cityFeedback('No match for \u201c' + query + '\u201d. Try a city name, ' +
                'or a zone such as Europe/Vienna.', true);
            return;
        }
        const existing = prefs.cities.find((c) => c.zone === hit.zone);
        if (existing) {
            track('clock:world_failed', 'duplicate');
            els.cityInput.value = '';
            cityFeedback(norm(existing.name) === norm(hit.name)
                ? existing.name + ' is already shown.'
                : hit.name + ' keeps the same time as ' + existing.name + '.', true);
            return;
        }
        if (prefs.cities.length >= MAX_CITIES) {
            track('clock:world_failed', 'limit');
            cityFeedback('Six cities is the limit. Remove one first.', true);
            return;
        }
        prefs.cities.push(hit);
        track('clock:world', 'add');
        els.cityInput.value = '';
        rebuildWorld();
        render(new Date());
        commit();
        cityFeedback(hit.name + ' added.');
    }

    function resetPrefs() {
        prefs = { ...DEFAULTS, cities: [] };
        savePrefs();
        writeHash();
        syncControls();
        applyAmbient(new Date());
        restartWallpaper();
        applySound(false);
        updateWakeLock();
        rebuildWorld();
        prepareFace(prefs.face);
        render(new Date());
        cityFeedback('');
        announce('Settings reset to defaults.');
    }

    function applyHashState() {
        const beforeFace = prefs.face, beforeH24 = prefs.h24;
        Object.assign(prefs, readHash());
        if (prefs.face !== beforeFace) track('clock:face', prefs.face);
        if (prefs.h24 !== beforeH24) track('clock:format', prefs.h24 ? '24' : '12');
        syncControls();
        applyAmbient(new Date());
        restartWallpaper();
        applySound(false);
        updateWakeLock();
        rebuildWorld();
        prepareFace(prefs.face);
        render(new Date());
        commit();
    }

    function bind() {
        els.settingsButton.addEventListener('click', () => setSettings(els.settingsPanel.hidden));
        els.closeSettings.addEventListener('click', () => setSettings(false));
        els.helpButton.addEventListener('click', openHelp);
        els.closeHelp.addEventListener('click', closeHelp);
        els.toggleFullscreen.addEventListener('click', toggleFullscreen);
        els.copyLink.addEventListener('click', copyLink);
        els.faceLabel.addEventListener('click', () => cycleFace(1));
        els.facePrev.addEventListener('click', () => cycleFace(-1));
        els.faceNext.addEventListener('click', () => cycleFace(1));
        els.resetButton.addEventListener('click', resetPrefs);

        els.faceGrid.addEventListener('click', (e) => {
            const button = e.target.closest('button[data-face]');
            if (button) chooseFace(button.dataset.face);
        });

        els.format24.addEventListener('change', (e) => {
            prefs.h24 = e.target.checked;
            track('clock:format', prefs.h24 ? '24' : '12');
            render(new Date()); commit();
        });
        els.showSeconds.addEventListener('change', (e) => {
            prefs.seconds = e.target.checked; render(new Date()); commit();
        });
        els.showDate.addEventListener('change', (e) => {
            prefs.date = e.target.checked; render(new Date()); commit();
        });
        els.fontSize.addEventListener('input', (e) => {
            prefs.size = clampSize(e.target.value);
            els.fontSizeValue.textContent = prefs.size + '%';
            fitClock(true);
            commit();
        });
        els.ambientMode.addEventListener('change', (e) => {
            prefs.ambient = e.target.value;
            track('clock:ambient', prefs.ambient);
            applyAmbient(new Date()); commit();
        });
        els.wallpaperMode.addEventListener('change', (e) => {
            prefs.wallpaper = e.target.value;
            track('clock:wallpaper', prefs.wallpaper);
            restartWallpaper(); commit();
        });
        els.soundMode.addEventListener('change', (e) => {
            prefs.sound = e.target.value;
            track('clock:sound', prefs.sound);
            applySound(true); commit();
        });
        els.speakHour.addEventListener('change', (e) => {
            prefs.speak = e.target.checked; lastSpoken = ''; commit();
        });
        els.wakeLock.addEventListener('change', (e) => {
            prefs.wake = e.target.checked; updateWakeLock(); commit();
        });

        els.addCity.addEventListener('click', addCityFromInput);
        els.cityInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); addCityFromInput(); }
        });
        els.worldStrip.addEventListener('click', (e) => {
            const empty = e.target.closest('.world-empty');
            if (empty) {
                setSettings(true);
                els.cityInput.focus();
                return;
            }
            const button = e.target.closest('.world-remove');
            if (!button) return;
            const zone = button.dataset.tz;
            const gone = prefs.cities.find((c) => c.zone === zone);
            prefs.cities = prefs.cities.filter((c) => c.zone !== zone);
            track('clock:world', 'remove');
            rebuildWorld();
            render(new Date());
            commit();
            if (gone) cityFeedback(gone.name + ' removed.');
        });

        // The site palette switch drops the clock's own colour override so it
        // follows the site again. Registered once, not once per key press.
        document.addEventListener('site-theme-change', () => {
            if (prefs.ambient === 'off') return;
            prefs.ambient = 'off';
            syncControls();
            applyAmbient(new Date());
            commit();
        });

        document.addEventListener('fullscreenchange', () => {
            const on = !!document.fullscreenElement;
            track('clock:fullscreen', on ? 'on' : 'off');
            document.body.classList.toggle('fullscreen', on);
            document.body.classList.remove('show-controls');
            fitClock(true);
            updateWakeLock();
        });

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                resync();
                restartWallpaper();
                updateWakeLock();
            } else {
                if (raf) { cancelAnimationFrame(raf); raf = null; }
            }
        });
        // Started (opened settings) but never finished (no setting applied):
        // a once-per-load pain-area ratio, not a duration or a person.
        window.addEventListener('pagehide', () => {
            if (settingsOpened && !settingsChanged && !abandonSent) {
                abandonSent = true;
                track('clock:settings_abandoned');
            }
        });
        window.addEventListener('focus', resync);
        window.addEventListener('hashchange', applyHashState);
        window.addEventListener('resize', () => { fitClock(); restartWallpaper(); });

        // The fit follows the box it lives in, not just window resize events.
        if (window.ResizeObserver) {
            new ResizeObserver(() => fitClock()).observe(els.faceShell);
        }
        document.addEventListener('pointermove', peekControls, { passive: true });

        document.addEventListener('pointerdown', unlockAudio);
        document.addEventListener('keydown', (e) => {
            unlockAudio();
            peekControls();
            if (e.altKey || e.ctrlKey || e.metaKey) return;
            const target = e.target;
            if (target && (target.matches('input, select, textarea') || target.isContentEditable)) return;
            if (els.helpDialog.open && e.key !== 'Escape') return;
            const key = e.key.toLowerCase();
            if (key === '?' || (key === '/' && e.shiftKey)) { e.preventDefault(); openHelp(); }
            else if (key === 'escape') { closeHelp(); if (!els.settingsPanel.hidden) setSettings(false); }
            else if (key === 'f') { e.preventDefault(); toggleFullscreen(); }
            else if (key === 's') { e.preventDefault(); setSettings(els.settingsPanel.hidden); }
            else if (key === 'c') { e.preventDefault(); copyLink(); }
            else if (key === 'a') { e.preventDefault(); cycleAmbient(); }
            else if (key === 'b') { e.preventDefault(); cycleWallpaper(); }
            else if (/^[1-5]$/.test(key)) { e.preventDefault(); chooseFace(FACES[Number(key) - 1].id); }
            else if (key === 'arrowleft' && (target === document.body || target === els.clock)) {
                e.preventDefault(); cycleFace(-1);
            } else if (key === 'arrowright' && (target === document.body || target === els.clock)) {
                e.preventDefault(); cycleFace(1);
            }
        });
    }

    /* ---------- boot ----------------------------------------------------- */

    migrateLegacy();
    prefs = loadPrefs();
    track('clock:open', prefs.face);
    syncControls();
    populateCityOptions();
    rebuildWorld();
    applyAmbient(new Date());
    restartWallpaper();
    applySound(false);
    updateWakeLock();
    prepareFace(prefs.face);
    render(new Date());
    writeHash();
    scheduleTick();
    bind();

    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => fitClock(true));
    }
});
