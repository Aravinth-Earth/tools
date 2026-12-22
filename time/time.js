/* Time — Clock, Countdown, Timer and Stopwatch in one quiet page.
   No dependencies, no network requests, no build step.
   Helpers adapted from the site's time-zone helper review
   (wall-clock <-> instant conversion, offset, day delta). */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const pad2 = (n) => String(n).padStart(2, '0');
    const clamp01 = (n) => Math.min(1, Math.max(0, n));
    function setRing(el, progress) {
        if (!el) return;
        el.style.strokeDashoffset = (100 - clamp01(progress) * 100).toFixed(2);
    }
    const BROWSER_LOCALE = (navigator.languages && navigator.languages[0]) || navigator.language || undefined;

    /* ---------- language (Tamil / English) ---------------------------------- */
    const STR = {
        en: {
            docTitle: 'Time — clock, countdown, timer and stopwatch',
            docDesc: 'A quiet clock with world times, a countdown to a moment, a duration timer and a stopwatch with laps. Locale-aware, works offline, no tracking.',
            skip: 'Skip to main content',
            pageTitle: 'Time',
            modesAria: 'Time modes',
            clockTab: 'Clock', countdownTab: 'Countdown', timerTab: 'Timer', stopwatchTab: 'Stopwatch',
            noscript: 'Time reads your device clock with JavaScript. Nothing is sent anywhere.',
            seconds: 'Seconds', hour24: '24-hour', timeZone: 'Time zone',
            localTime: 'Local time', localZoneLabel: '{zone} (your time zone)', localSuffix: 'local',
            addCity: 'Add a city', showCities: 'Show cities', closePicker: 'Close city picker',
            worldTitle: 'World clocks', worldEmpty: 'Add a city or time zone to compare times.',
            worldHint: 'Any place sharing a time zone shows the same time — e.g. Rasipuram, Salem or Chennai all use Asia/Kolkata.',
            yourTimeZone: 'Your time zone', worldListAria: 'Saved world clocks',
            cityPlaceholder: 'City or time zone', add: 'Add', suggestAria: 'City suggestions',
            worldAddEmpty: 'Type a city or time zone first.',
            worldNoMatch: 'No match for “{q}”. Try a nearby city or a zone like Asia/Kolkata.',
            worldDuplicate: '{name} is already on the list.',
            worldLimit: 'Up to {n} world clocks. Remove one first.',
            worldAdded: '{name} added.', worldRemoved: '{name} removed.',
            removeCity: 'Remove {name}', tomorrow: 'Tomorrow', yesterday: 'Yesterday',
            selectZoneTitle: 'Choose time zone', zoneSearchPlaceholder: 'Search city or zone', close: 'Close',
            countdownHeading: 'Countdown', noTarget: 'No target yet', setATarget: 'set a target',
            unitDays: 'Days', unitHours: 'Hours', unitMinutes: 'Minutes', unitSeconds: 'Seconds',
            pickDateTime: 'Pick a date & time…', changeTarget: 'Change target', clear: 'Clear',
            in1hour: 'In 1 hour', tomorrow9: 'Tomorrow 9:00', nextMidnight: 'Next midnight',
            quickAria: 'Quick targets',
            countingDown: 'Counting down', timeSince: 'Time since target', targetPrefix: 'Target: ',
            daysRemaining: 'days remaining', hoursRemaining: 'hours remaining', minutesRemaining: 'minutes remaining', secondsRemaining: 'seconds remaining',
            daysSince: 'days since', hoursSince: 'hours since', minutesSince: 'minutes since', secondsSince: 'seconds since',
            finishedAnnounce: 'Countdown finished', labelFinished: '{label} finished',
            dstGap: 'The clock skips that time that day; using {time} instead.',
            dstOverlap: 'That time happens twice that day; using the first one.',
            targetDialogTitle: 'Target date & time', prevMonth: 'Previous month', nextMonth: 'Next month',
            hourLabelShort: 'Hour', minuteLabelShort: 'Minute', now: 'Now', cancel: 'Cancel', setTarget: 'Set target',
            labelOptional: 'Label (optional)', labelPlaceholder: 'New Year, a launch, a call…',
            timeRemaining: 'Time remaining', countdownNoTarget: 'Countdown, no target',
            timerHeading: 'Timer', hourLabel: 'Hours', minuteLabel: 'Minutes', secondsLabel: 'Seconds',
            presetsAria: 'Presets', presetMin: '{n} min',
            start: 'Start', startAgain: 'Start again', pause: 'Pause', resume: 'Resume', reset: 'Reset',
            ready: 'Ready', running: 'Running', paused: 'Paused', timesUp: 'Time’s up',
            soundOn: 'Sound on', soundOff: 'Sound off', chimeHint: 'A soft chime when the time is up.',
            chooseDuration: 'Choose a duration first.',
            stopwatchHeading: 'Stopwatch', stopwatchNotStarted: 'Stopwatch, not started',
            stopwatchAria: 'Stopwatch, {time}', lap: 'Lap', lapsTitle: 'Laps',
            lapEmpty: 'Lap times appear here while the stopwatch runs.',
            lapN: 'Lap {n}', splitLabel: 'Split {time}', totalLabel: 'Total {time}',
            lapAdded: 'Lap {n} added, {time}'
        },
        ta: {
            docTitle: 'நேரம் — கடிகாரம், கவுண்டவுன், டைமர் மற்றும் ஸ்டாப்வாட்ச்',
            docDesc: 'உலக நேரங்களுடன் அமைதியான கடிகாரம், ஒரு குறிப்பிட்ட தருணத்திற்கான கவுண்டவுன், கால அளவு டைமர் மற்றும் சுற்றுகளுடன் ஸ்டாப்வாட்ச். ஆஃப்லைனில் இயங்கும், கண்காணிப்பு இல்லை.',
            skip: 'முதன்மை உள்ளடக்கத்திற்குச் செல்',
            pageTitle: 'நேரம்',
            modesAria: 'நேரப் பயன்முறைகள்',
            clockTab: 'கடிகாரம்', countdownTab: 'கவுண்டவுன்', timerTab: 'டைமர்', stopwatchTab: 'ஸ்டாப்வாட்ச்',
            noscript: 'நேரம் உங்கள் சாதனக் கடிகாரத்தை JavaScript மூலம் படிக்கிறது. எதுவும் எங்கும் அனுப்பப்படுவதில்லை.',
            seconds: 'வினாடிகள்', hour24: '24-மணி', timeZone: 'நேர மண்டலம்',
            localTime: 'உள்ளூர் நேரம்', localZoneLabel: '{zone} (உங்கள் நேர மண்டலம்)', localSuffix: 'உள்ளூர்',
            addCity: 'நகரத்தைச் சேர்', showCities: 'நகரங்களைக் காட்டு', closePicker: 'நகரத் தேர்வை மூடு',
            worldTitle: 'உலகக் கடிகாரங்கள்', worldEmpty: 'நேரங்களை ஒப்பிட ஒரு நகரத்தையோ நேர மண்டலத்தையோ சேர்க்கவும்.',
            worldHint: 'ஒரே நேர மண்டலத்தில் உள்ள எந்த இடமும் ஒரே நேரத்தைக் காட்டும் — எ.கா. ராசிபுரம், சேலம், சென்னை அனைத்தும் Asia/Kolkata.',
            yourTimeZone: 'உங்கள் நேர மண்டலம்', worldListAria: 'சேமித்த உலகக் கடிகாரங்கள்',
            cityPlaceholder: 'நகரம் அல்லது நேர மண்டலம்', add: 'சேர்', suggestAria: 'நகர பரிந்துரைகள்',
            worldAddEmpty: 'முதலில் ஒரு நகரம் அல்லது நேர மண்டலத்தை உள்ளிடவும்.',
            worldNoMatch: '“{q}” என்பதற்குப் பொருத்தம் இல்லை. அருகிலுள்ள நகரத்தையோ Asia/Kolkata போன்ற ஒரு மண்டலத்தையோ முயற்சிக்கவும்.',
            worldDuplicate: '{name} ஏற்கனவே பட்டியலில் உள்ளது.',
            worldLimit: 'அதிகபட்சம் {n} உலகக் கடிகாரங்கள். முதலில் ஒன்றை நீக்கவும்.',
            worldAdded: '{name} சேர்க்கப்பட்டது.', worldRemoved: '{name} நீக்கப்பட்டது.',
            removeCity: '{name} நீக்கு', tomorrow: 'நாளை', yesterday: 'நேற்று',
            selectZoneTitle: 'நேர மண்டலத்தைத் தேர்ந்தெடு', zoneSearchPlaceholder: 'நகரம் அல்லது மண்டலத்தைத் தேடு', close: 'மூடு',
            countdownHeading: 'கவுண்டவுன்', noTarget: 'இலக்கு இன்னும் இல்லை', setATarget: 'இலக்கை அமைக்கவும்',
            unitDays: 'நாட்கள்', unitHours: 'மணி', unitMinutes: 'நிமிடம்', unitSeconds: 'வினாடி',
            pickDateTime: 'தேதி & நேரத்தைத் தேர்ந்தெடு…', changeTarget: 'இலக்கை மாற்று', clear: 'அழி',
            in1hour: '1 மணி நேரத்தில்', tomorrow9: 'நாளை 9:00', nextMidnight: 'அடுத்த நள்ளிரவு',
            quickAria: 'விரைவு இலக்குகள்',
            countingDown: 'எண்ணிக்கை தொடர்கிறது', timeSince: 'இலக்கு கடந்த நேரம்', targetPrefix: 'இலக்கு: ',
            daysRemaining: 'நாட்கள் மீதம்', hoursRemaining: 'மணி நேரம் மீதம்', minutesRemaining: 'நிமிடங்கள் மீதம்', secondsRemaining: 'வினாடிகள் மீதம்',
            daysSince: 'நாட்கள் கடந்தன', hoursSince: 'மணி நேரம் கடந்தது', minutesSince: 'நிமிடங்கள் கடந்தன', secondsSince: 'வினாடிகள் கடந்தன',
            finishedAnnounce: 'கவுண்டவுன் முடிந்தது', labelFinished: '{label} முடிந்தது',
            dstGap: 'அந்த நாளில் அந்த நேரம் இல்லை; அதற்குப் பதிலாக {time} பயன்படுத்தப்படுகிறது.',
            dstOverlap: 'அந்த நேரம் அந்த நாளில் இருமுறை வருகிறது; முதல் நேரம் பயன்படுத்தப்படுகிறது.',
            targetDialogTitle: 'இலக்கு தேதி & நேரம்', prevMonth: 'முந்தைய மாதம்', nextMonth: 'அடுத்த மாதம்',
            hourLabelShort: 'மணி', minuteLabelShort: 'நிமிடம்', now: 'இப்போது', cancel: 'ரத்து', setTarget: 'இலக்கை அமை',
            labelOptional: 'பெயர் (விருப்பத்தேர்வு)', labelPlaceholder: 'புத்தாண்டு, ஒரு தொடக்கம், ஒரு அழைப்பு…',
            timeRemaining: 'மீதமுள்ள நேரம்', countdownNoTarget: 'கவுண்டவுன், இலக்கு இல்லை',
            timerHeading: 'டைமர்', hourLabel: 'மணி', minuteLabel: 'நிமிடம்', secondsLabel: 'வினாடிகள்',
            presetsAria: 'முன்னமைவுகள்', presetMin: '{n} நிமிடம்',
            start: 'தொடங்கு', startAgain: 'மீண்டும் தொடங்கு', pause: 'இடைநிறுத்து', resume: 'தொடர்', reset: 'மீட்டமை',
            ready: 'தயார்', running: 'இயங்குகிறது', paused: 'இடைநிறுத்தப்பட்டது', timesUp: 'நேரம் முடிந்தது',
            soundOn: 'ஒலி இயக்கத்தில்', soundOff: 'ஒலி அணைப்பில்', chimeHint: 'நேரம் முடிந்ததும் மென்மையான ஒலி.',
            chooseDuration: 'முதலில் ஒரு கால அளவைத் தேர்ந்தெடுக்கவும்.',
            stopwatchHeading: 'ஸ்டாப்வாட்ச்', stopwatchNotStarted: 'ஸ்டாப்வாட்ச், தொடங்கவில்லை',
            stopwatchAria: 'ஸ்டாப்வாட்ச், {time}', lap: 'சுற்று', lapsTitle: 'சுற்றுகள்',
            lapEmpty: 'ஸ்டாப்வாட்ச் இயங்கும்போது சுற்று நேரங்கள் இங்கே தோன்றும்.',
            lapN: 'சுற்று {n}', splitLabel: 'பிரிவு {time}', totalLabel: 'மொத்தம் {time}',
            lapAdded: 'சுற்று {n} சேர்க்கப்பட்டது, {time}'
        }
    };
    const urlParams = new URLSearchParams(location.search);
    const forcedLang = urlParams.get('lang');
    const LANG = (forcedLang === 'ta' || forcedLang === 'en')
        ? forcedLang
        : ((BROWSER_LOCALE || 'en').toLowerCase().indexOf('ta') === 0 ? 'ta' : 'en');
    const LOCALE = LANG === 'ta' ? 'ta-IN' : BROWSER_LOCALE;
    function t(key, vars) {
        let s = (STR[LANG] && STR[LANG][key]) || STR.en[key] || key;
        if (vars) {
            Object.keys(vars).forEach((k) => { s = s.replace('{' + k + '}', vars[k]); });
        }
        return s;
    }
    function applyI18n() {
        document.documentElement.lang = LANG;
        document.title = t('docTitle');
        const meta = document.querySelector('meta[name="description"]');
        if (meta) meta.setAttribute('content', t('docDesc'));
        document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.getAttribute('data-i18n')); });
        document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.setAttribute('placeholder', t(el.getAttribute('data-i18n-ph'))); });
        document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria'))); });
        document.querySelectorAll('[data-preset]').forEach((el) => {
            el.textContent = t('presetMin', { n: el.getAttribute('data-preset') });
        });
    }
    const PREFS_KEY = 'time.prefs';
    const CD_KEY = 'time.countdown';
    const TIMER_KEY = 'time.timer';
    const SW_KEY = 'time.stopwatch';

    /* Bounded, first-party telemetry. Never a time, zone, city or typed text. */
    function track(name, value) {
        try {
            if (typeof window.insights === 'function') {
                window.insights(name, value === undefined ? '' : String(value));
            }
        } catch (e) { /* tracker unavailable -- never break the tool */ }
    }
    const _failed = new Set();
    function failOnce(name, value) {
        const key = name + '|' + value;
        if (_failed.has(key)) return;
        _failed.add(key);
        track(name, value);
    }

    /* ---------- storage ---------------------------------------------------- */

    function readJSON(key) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return null;
            const value = JSON.parse(raw);
            return value && typeof value === 'object' ? value : null;
        } catch (e) { return null; }
    }
    function writeJSON(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (e) {
            failOnce('time:fail', 'storage');
            return false;
        }
    }

    /* ---------- time zone helpers ------------------------------------------ */

    const LOCALE_FORMATTERS = new Map();
    function formatter(key, locale, options) {
        let f = LOCALE_FORMATTERS.get(key);
        if (!f) {
            try { f = new Intl.DateTimeFormat(locale, options); }
            catch (e) { f = new Intl.DateTimeFormat(undefined, options); }
            LOCALE_FORMATTERS.set(key, f);
        }
        return f;
    }

    const PARTS_OPTS = {
        hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
    };
    /* Parts arithmetic always reads Latin digits, even when the page locale
       uses another numbering system (Arabic-Indic, Devanagari, ...). */
    const PARTS_LOCALE = 'en-US-u-ca-gregory-nu-latn';
    function partsOf(instantMs, zone) {
        const f = formatter('parts|' + zone, PARTS_LOCALE, Object.assign({ timeZone: zone }, PARTS_OPTS));
        const out = {};
        for (const p of f.formatToParts(new Date(instantMs))) {
            if (p.type !== 'literal') out[p.type] = p.value;
        }
        return {
            year: +out.year, month: +out.month, day: +out.day,
            hour: +out.hour === 24 ? 0 : +out.hour, minute: +out.minute, second: +out.second,
        };
    }
    function utcMs(y, mo, d, h, mi, s) {
        const dt = new Date(0);
        dt.setUTCFullYear(y, mo - 1, d);
        dt.setUTCHours(h || 0, mi || 0, s || 0, 0);
        return dt.getTime();
    }
    function zoneOffsetMs(instantMs, zone) {
        const p = partsOf(instantMs, zone);
        return utcMs(p.year, p.month, p.day, p.hour, p.minute, p.second) -
            Math.floor(instantMs / 1000) * 1000;
    }
    /* Wall clock in an IANA zone -> UTC instant, with its DST resolution.
       Policy: a gap shifts forward by the gap; an overlap takes the earlier
       instant. */
    function wallToInstantInfo(w, zone) {
        const target = utcMs(w.year, w.month, w.day, w.hour, w.minute, w.second || 0);
        const matches = (ms) => {
            const b = partsOf(ms, zone);
            return b.year === w.year && b.month === w.month && b.day === w.day &&
                b.hour === w.hour && b.minute === w.minute && b.second === (w.second || 0);
        };
        const before = zoneOffsetMs(target - 86400000, zone);
        const after = zoneOffsetMs(target + 86400000, zone);
        const cands = [];
        for (const off of [before, after, zoneOffsetMs(target, zone)]) {
            const ms = target - off;
            if (matches(ms) && cands.indexOf(ms) === -1) cands.push(ms);
        }
        if (cands.length === 1) return { ms: cands[0], resolution: 'exact' };
        if (cands.length > 1) return { ms: Math.min.apply(null, cands), resolution: 'overlap' };
        /* Gap: use the pre-transition offset, which shifts forward past it. */
        return { ms: target - Math.min(before, after), resolution: 'gap' };
    }
    function detectHour12(locale) {
        try {
            const r = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions();
            if (typeof r.hour12 === 'boolean') return r.hour12;
            return r.hourCycle === 'h11' || r.hourCycle === 'h12';
        } catch (e) { return false; }
    }
    /* The tool always uses the device's own time zone. */
    const LEGACY_ZONE_NAMES = {
        'Asia/Calcutta': 'Asia/Kolkata', 'Europe/Kiev': 'Europe/Kyiv',
        'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Katmandu': 'Asia/Kathmandu',
        'Asia/Rangoon': 'Asia/Yangon',
    };
    const LOCAL_ZONE = (function () {
        try {
            const raw = new Intl.DateTimeFormat().resolvedOptions().timeZone;
            const z = LEGACY_ZONE_NAMES[raw] || raw;
            if (typeof z === 'string' && z) {
                try { new Intl.DateTimeFormat('en', { timeZone: z }); return z; } catch (e) {}
            }
        } catch (e) { /* fall through */ }
        return 'UTC';
    })();
    function formatOffset(instantMs) {
        try {
            const f = formatter('off|local', LOCALE, { timeZone: LOCAL_ZONE, timeZoneName: 'shortOffset' });
            for (const p of f.formatToParts(new Date(instantMs))) {
                if (p.type === 'timeZoneName') return p.value;
            }
        } catch (e) { /* fall through */ }
        const off = Math.round(zoneOffsetMs(instantMs, LOCAL_ZONE) / 60000);
        const sign = off < 0 ? '-' : '+';
        const abs = Math.abs(off);
        return 'UTC' + sign + pad2(Math.floor(abs / 60)) + ((abs % 60) ? ':' + pad2(abs % 60) : '');
    }

    /* ---------- preferences & state ---------------------------------------- */

    let prefs = { mode: null, h24: null, seconds: true, sound: true };
    let saidOpen = false;

    function loadPrefs() {
        const stored = readJSON(PREFS_KEY);
        if (stored) {
            if (MODES.indexOf(stored.mode) !== -1) prefs.mode = stored.mode;
            if (typeof stored.h24 === 'boolean') prefs.h24 = stored.h24;
            if (typeof stored.seconds === 'boolean') prefs.seconds = stored.seconds;
            if (typeof stored.sound === 'boolean') prefs.sound = stored.sound;
        } else {
            /* Carry over the old clock's saved choices once. */
            const legacy = readJSON('clock.prefs');
            if (legacy) {
                if (typeof legacy.h24 === 'boolean') prefs.h24 = legacy.h24;
                if (typeof legacy.seconds === 'boolean') prefs.seconds = legacy.seconds;
            }
        }
    }
    function savePrefs() {
        writeJSON(PREFS_KEY, {
            mode: prefs.mode, h24: prefs.h24, seconds: prefs.seconds, sound: prefs.sound,
        });
    }
    function effectiveH24() {
        return typeof prefs.h24 === 'boolean' ? prefs.h24 : !detectHour12(LOCALE);
    }

    /* ---------- tabs -------------------------------------------------------- */

    const MODES = ['clock', 'countdown', 'timer', 'stopwatch'];
    const tabEls = Array.from(document.querySelectorAll('[role="tab"]'));
    const panelEls = Array.from(document.querySelectorAll('[role="tabpanel"]'));
    let mode = 'clock';

    function setMode(next, opts) {
        opts = opts || {};
        if (MODES.indexOf(next) === -1) next = 'clock';
        const changed = next !== mode;
        mode = next;
        for (const tab of tabEls) {
            const on = tab.dataset.mode === next;
            tab.setAttribute('aria-selected', on ? 'true' : 'false');
            tab.tabIndex = on ? 0 : -1;
            if (on && opts.focus) tab.focus();
        }
        for (const panel of panelEls) {
            panel.hidden = panel.id !== 'panel-' + next;
        }
        if (!opts.fromHash) {
            const want = '#' + next;
            if (location.hash !== want) {
                try { history.replaceState(null, '', want); } catch (e) { /* file:// */ }
            }
        }
        if (!opts.initial) {
            prefs.mode = next;
            savePrefs();
        }
        if (changed || opts.initial) {
            if (!opts.initial && opts.user) track('time:mode', next);
            lastSecond = -1;
            lastMinute = -1;
            refresh(Date.now());
            fitSoon();
        }
    }
    tabEls.forEach((tab) => {
        tab.addEventListener('click', () => setMode(tab.dataset.mode, { user: true }));
        tab.addEventListener('keydown', (e) => {
            const i = MODES.indexOf(tab.dataset.mode);
            let n = -1;
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % MODES.length;
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i - 1 + MODES.length) % MODES.length;
            else if (e.key === 'Home') n = 0;
            else if (e.key === 'End') n = MODES.length - 1;
            if (n !== -1) {
                e.preventDefault();
                setMode(MODES[n], { focus: true, user: true });
            }
        });
    });

    /* ---------- shared Intl formatting ------------------------------------- */

    function fmt(locale, options, key) {
        return key ? formatter(key, locale, options) : new Intl.DateTimeFormat(locale, options);
    }
    function setLocalized(el, text) {
        el.textContent = text;
        if (LOCALE) el.lang = LOCALE;
    }
    function timeParts(now, zone, h24, seconds, latn) {
        const key = 'clock|' + zone + '|' + h24 + '|' + seconds + '|' + latn;
        let f = LOCALE_FORMATTERS.get(key);
        if (!f) {
            try {
                f = new Intl.DateTimeFormat(LOCALE, {
                    timeZone: zone, hourCycle: h24 ? 'h23' : 'h12',
                    hour: '2-digit', minute: '2-digit',
                    second: seconds ? '2-digit' : undefined,
                    numberingSystem: latn ? 'latn' : undefined,
                });
            } catch (e) {
                f = new Intl.DateTimeFormat('en-GB', {
                    timeZone: zone, hour12: !h24, hour: '2-digit', minute: '2-digit',
                    second: seconds ? '2-digit' : undefined,
                });
            }
            LOCALE_FORMATTERS.set(key, f);
        }
        const out = { hour: '', minute: '', second: '', dayPeriod: '' };
        for (const p of f.formatToParts(new Date(now))) {
            if (p.type in out) out[p.type] = p.value;
        }
        return {
            digits: out.hour + ':' + out.minute + (seconds ? ':' + out.second : ''),
            period: out.dayPeriod || '',
        };
    }

    /* ---------- Clock ------------------------------------------------------- */

    const elClockTime = $('clock-time');
    const elClockPeriod = $('clock-period');
    const elClockAcc = $('clock-accessible');
    const elClockDate = $('clock-date');
    const elClockZoneLabel = $('clock-zone-label');
    const elClockZoneOffset = $('clock-zone-offset');
    const elClockLocalLine = $('clock-local-line');
    const elClockLocalTime = $('clock-local-time');
    const elClockSeconds = $('clock-seconds');
    const elClockH24 = $('clock-h24');
    const elRingS = $('ring-s');
    const elRingM = $('ring-m');
    const elRingH = $('ring-h');
    let lastMinute = -1;
    let lastAccKey = '';

    function openDialog(d) {
        if (typeof d.showModal === 'function') {
            if (!d.open) d.showModal();
        } else {
            d.setAttribute('open', '');
        }
    }
    function closeDialog(d) {
        if (typeof d.close === 'function') {
            if (d.open) d.close();
        } else {
            d.removeAttribute('open');
        }
    }

    function renderClock(now, force) {
        const zone = LOCAL_ZONE;
        const h24 = effectiveH24();
        const showSeconds = prefs.seconds !== false;
        if (elClockSeconds) elClockSeconds.checked = showSeconds;
        if (elClockH24) elClockH24.checked = h24;

        const shown = timeParts(now, zone, h24, showSeconds, true);
        elClockTime.textContent = shown.digits;
        elClockPeriod.textContent = shown.period;
        elClockPeriod.hidden = !shown.period;
        elClockDate.textContent = '';
        const dateStr = fmt(LOCALE, {
            timeZone: zone, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
        }, 'date|' + zone).format(new Date(now));
        setLocalized(elClockDate, dateStr);

        elClockZoneLabel.textContent = zone;
        elClockZoneOffset.textContent = '· ' + formatOffset(now);

        /* Concentric rings: seconds, minutes, 12-hour cycle. */
        const p = partsOf(now, zone);
        if (elRingS) elRingS.style.opacity = showSeconds ? '1' : '0';
        setRing(elRingS, showSeconds ? (p.second + (now % 1000) / 1000) / 60 : 0);
        setRing(elRingM, (p.minute + p.second / 60) / 60);
        setRing(elRingH, ((p.hour % 12) + p.minute / 60) / 12);

        elClockLocalLine.hidden = true;

        const minute = Math.floor(now / 60000);
        if (force || minute !== lastMinute) {
            lastMinute = minute;
            const accKey = zone + '|' + minute;
            if (accKey !== lastAccKey) {
                lastAccKey = accKey;
                const acc = fmt(LOCALE, {
                    timeZone: zone, dateStyle: 'full', timeStyle: 'long',
                }, 'acc|' + zone).format(new Date(now));
                setLocalized(elClockAcc, acc);
            }
        }
    }

    elClockSeconds.addEventListener('change', () => {
        prefs.seconds = elClockSeconds.checked;
        savePrefs();
        track('time:clock_seconds', prefs.seconds ? 'on' : 'off');
        renderClock(Date.now(), true);
        fitSoon();
    });
    elClockH24.addEventListener('change', () => {
        prefs.h24 = elClockH24.checked;
        savePrefs();
        track('time:clock_format', prefs.h24 ? '24' : '12');
        renderClock(Date.now(), true);
    });

    /* ---------- Countdown --------------------------------------------------- */

    const elCdLabel = $('countdown-label');
    const elCdTime = $('countdown-time');
    const elCdDays = $('countdown-days');
    const elCdHours = $('countdown-hours');
    const elCdMinutes = $('countdown-minutes');
    const elCdSeconds = $('countdown-seconds');
    const elCdStatus = $('countdown-status');
    const elCdSummary = $('countdown-summary');
    const elCdTarget = $('countdown-target');
    const elCdTitle = $('countdown-title');
    const elCdAnnounce = $('countdown-announce');
    const elCdEditBtn = $('countdown-edit');
    const elCdQuick = $('countdown-quick');
    const elCdDaysBig = $('countdown-days-big');
    const elCdCaption = $('countdown-days-caption');

    /* Target date & time dialog (calendar + time + zone + label) */
    const elTargetDialog = $('target-dialog');
    const elTargetClose = $('target-dialog-close');
    const elTargetCancel = $('target-cancel');
    const elTargetApply = $('target-apply');
    const elCountdownClear = $('countdown-clear');
    const elCalTitle = $('cal-title');
    const elCalWeekdays = $('cal-weekdays');
    const elCalGrid = $('cal-grid');
    const elCalHour = $('cal-hour');
    const elCalMinute = $('cal-minute');
    const elCalPrev = $('cal-prev');
    const elCalNext = $('cal-next');
    const elCalNow = $('cal-now');
    const picker = { year: 2026, month: 0, day: 1, hour: 0, minute: 0 };

    const cdRings = {
        d: { ring: $('cd-ring-d'), track: $('cd-track-d') },
        h: { ring: $('cd-ring-h'), track: $('cd-track-h') },
        m: { ring: $('cd-ring-m'), track: $('cd-track-m') },
        s: { ring: $('cd-ring-s'), track: $('cd-track-s') },
    };
    const cdUnitEls = {
        d: elCdDays.closest('.unit'),
        h: elCdHours.closest('.unit'),
        m: elCdMinutes.closest('.unit'),
        s: elCdSeconds.closest('.unit'),
    };

    /* Only the units a countdown actually needs get a ring and a tile:
       days -> hours -> minutes -> seconds, largest shown unit first. */
    function paintCountdown(parts, finished) {
        const levels = {
            d: parts.days > 0,
            h: parts.days > 0 || parts.hours > 0,
            m: parts.days > 0 || parts.hours > 0 || parts.minutes > 0,
            s: true,
        };
        Object.keys(cdRings).forEach((k) => {
            if (cdRings[k].ring) cdRings[k].ring.style.display = 'none';
            if (cdRings[k].track) cdRings[k].track.style.display = 'none';
            if (cdUnitEls[k]) cdUnitEls[k].hidden = !levels[k];
        });
        const activeKeys = ['d', 'h', 'm', 's'].filter((k) => levels[k]);
        layoutRings(activeKeys.map((k) => cdRings[k]));
        if (levels.d) setRing(cdRings.d.ring, ((parts.days % 365) + parts.hours / 24) / 365);
        if (levels.h) setRing(cdRings.h.ring, (parts.hours + parts.minutes / 60 + parts.seconds / 3600) / 24);
        if (levels.m) setRing(cdRings.m.ring, (parts.minutes + parts.seconds / 60) / 60);
        setRing(cdRings.s.ring, (parts.seconds + (parts.frac || 0)) / 60);

        const top = levels.d ? parts.days : levels.h ? parts.hours : levels.m ? parts.minutes : parts.seconds;
        const capKey = levels.d ? (finished ? 'daysSince' : 'daysRemaining')
            : levels.h ? (finished ? 'hoursSince' : 'hoursRemaining')
                : levels.m ? (finished ? 'minutesSince' : 'minutesRemaining')
                    : (finished ? 'secondsSince' : 'secondsRemaining');
        if (elCdDaysBig) elCdDaysBig.textContent = pad2(top);
        if (elCdCaption) elCdCaption.textContent = t(capKey);
    }

    let cd = { wall: '', label: '' };
    let cdTargetMs = null;
    let cdResolution = 'exact';
    let cdArmedFor = null;
    let cdAnnouncedFor = null;

    function updateCountdownControls() {
        const hasTarget = cdTargetMs !== null;
        elCdQuick.hidden = hasTarget;
        elCdEditBtn.textContent = t(hasTarget ? 'changeTarget' : 'pickDateTime');
        if (elCdQuick) elCdQuick.setAttribute('aria-hidden', hasTarget ? 'true' : 'false');
    }

    function parseWall(str) {
        const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(str || ''));
        if (!m) return null;
        const w = {
            year: +m[1], month: +m[2], day: +m[3],
            hour: +m[4], minute: +m[5], second: m[6] ? +m[6] : 0,
        };
        if (w.month < 1 || w.month > 12 || w.day < 1 || w.day > 31 || w.hour > 23 || w.minute > 59 || w.second > 59) return null;
        return w;
    }
    function wallValue(w) {
        return w.year + '-' + pad2(w.month) + '-' + pad2(w.day) + 'T' +
            pad2(w.hour) + ':' + pad2(w.minute) + ':' + pad2(w.second);
    }
    function localWallFromDate(d) {
        return wallValue({
            year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(),
            hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds(),
        });
    }

    function loadCountdown() {
        let stored = readJSON(CD_KEY);
        if (!stored) {
            /* Carry over the old countdown tool's saved target once. */
            try {
                const legacy = localStorage.getItem('countdown.target');
                if (legacy && parseWall(legacy)) {
                    stored = { wall: wallValue(parseWall(legacy)), zone: LOCAL_ZONE, label: '' };
                    writeJSON(CD_KEY, stored);
                    track('time:countdown', 'migrated');
                }
            } catch (e) { /* storage unavailable */ }
        }
        if (stored) {
            const w = parseWall(stored.wall);
            if (w) {
                cd.wall = wallValue(w);
                cd.label = String(stored.label || '').slice(0, 60);
            }
        }
    }
    function saveCountdown() {
        writeJSON(CD_KEY, { wall: cd.wall, label: cd.label });
    }
    function recomputeCountdown() {
        const w = parseWall(cd.wall);
        if (w) {
            const info = wallToInstantInfo(w, LOCAL_ZONE);
            cdTargetMs = info.ms;
            cdResolution = info.resolution;
        } else {
            cdTargetMs = null;
            cdResolution = 'exact';
        }
        cdArmedFor = cdTargetMs !== null && cdTargetMs > Date.now() ? cdTargetMs : null;
        cdAnnouncedFor = null;
        if (elCdAnnounce) elCdAnnounce.textContent = '';
    }
    function setCountdownUnits(totalSeconds) {
        const tsec = Math.max(0, Math.floor(Math.abs(totalSeconds)));
        const days = Math.floor(tsec / 86400);
        const hours = Math.floor((tsec % 86400) / 3600);
        const minutes = Math.floor((tsec % 3600) / 60);
        const seconds = tsec % 60;
        elCdDays.textContent = pad2(days);
        elCdHours.textContent = pad2(hours);
        elCdMinutes.textContent = pad2(minutes);
        elCdSeconds.textContent = pad2(seconds);
        return { days: days, hours: hours, minutes: minutes, seconds: seconds };
    }
    function renderCountdown(now) {
        const label = cd.label.trim();
        elCdLabel.hidden = !label;
        elCdLabel.textContent = label;

        if (cdTargetMs === null) {
            setCountdownUnits(0);
            Object.keys(cdRings).forEach((k) => {
                if (cdRings[k].ring) cdRings[k].ring.style.display = 'none';
                if (cdRings[k].track) cdRings[k].track.style.display = 'none';
                if (cdUnitEls[k]) cdUnitEls[k].hidden = false;
            });
            if (elCdDaysBig) elCdDaysBig.textContent = '--';
            if (elCdCaption) elCdCaption.textContent = t('setATarget');
            elCdStatus.textContent = t('noTarget');
            elCdSummary.textContent = '';
            elCdSummary.hidden = true;
            elCdTime.hidden = true;
            elCdTime.setAttribute('aria-label', t('countdownNoTarget'));
            updateCountdownControls();
            fitSoon();
            return;
        }

        elCdTime.hidden = false;
        const diff = cdTargetMs - now;
        const finished = diff <= 0;
        if (finished) {
            const elapsedMs = now - cdTargetMs;
            const parts = setCountdownUnits(Math.floor(elapsedMs / 1000));
            parts.frac = (elapsedMs % 1000) / 1000;
            paintCountdown(parts, true);
            elCdStatus.textContent = t('timeSince');
            elCdTime.setAttribute('aria-label', t('timeSince'));
            if (cdArmedFor === cdTargetMs && cdAnnouncedFor !== cdTargetMs) {
                cdAnnouncedFor = cdTargetMs;
                elCdAnnounce.textContent = label ? t('labelFinished', { label: label }) : t('finishedAnnounce');
                track('time:countdown', 'finished');
            }
        } else {
            const parts = setCountdownUnits(Math.ceil(diff / 1000));
            parts.frac = 0;
            paintCountdown(parts, false);
            elCdStatus.textContent = t('countingDown');
            elCdTime.setAttribute('aria-label', t('timeRemaining'));
        }

        const summary = fmt(LOCALE, {
            dateStyle: 'full', timeStyle: 'medium',
        }, 'cd|local').format(new Date(cdTargetMs));
        elCdSummary.hidden = false;
        elCdSummary.textContent = '';
        elCdSummary.append(t('targetPrefix'));
        const span = document.createElement('span');
        span.textContent = summary;
        if (LOCALE) span.lang = LOCALE;
        elCdSummary.appendChild(span);
        if (cdResolution !== 'exact') {
            const note = document.createElement('span');
            note.className = 'cd-dst-note';
            if (cdResolution === 'gap') {
                const b = partsOf(cdTargetMs, cd.zone);
                note.textContent = ' ' + t('dstGap', { time: pad2(b.hour) + ':' + pad2(b.minute) });
            } else {
                note.textContent = ' ' + t('dstOverlap');
            }
            elCdSummary.appendChild(note);
        }
        updateCountdownControls();
        fitSoon();
    }
    function syncCountdownInputs() {
        elCdTarget.value = cd.wall;
        elCdTitle.value = cd.label;
    }

    /* ---------- countdown target dialog (calendar + time + zone + label) --- */

    let calWeekdayCache = '';
    function renderCalendar() {
        const first = new Date(picker.year, picker.month, 1);
        const daysInMonth = new Date(picker.year, picker.month + 1, 0).getDate();
        if (picker.day > daysInMonth) picker.day = daysInMonth;
        elCalTitle.textContent = fmt(LOCALE, { month: 'long', year: 'numeric' }, 'cal-title|' + LANG).format(first);

        if (calWeekdayCache !== LANG) {
            calWeekdayCache = LANG;
            elCalWeekdays.textContent = '';
            const wdFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'narrow' });
            for (let i = 0; i < 7; i++) {
                const cell = document.createElement('span');
                cell.textContent = wdFmt.format(new Date(2024, 0, 7 + i));
                elCalWeekdays.appendChild(cell);
            }
        }

        const dayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
        const today = new Date();
        const isToday = (d) => d.getDate() === today.getDate() && d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear();
        elCalGrid.textContent = '';
        const frag = document.createDocumentFragment();
        for (let i = 0; i < first.getDay(); i++) {
            const blank = document.createElement('span');
            blank.className = 'cal-day blank';
            blank.setAttribute('aria-hidden', 'true');
            frag.appendChild(blank);
        }
        for (let d = 1; d <= daysInMonth; d++) {
            const date = new Date(picker.year, picker.month, d);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'cal-day' + (isToday(date) ? ' today' : '');
            btn.textContent = String(d);
            btn.setAttribute('aria-label', dayFmt.format(date));
            btn.setAttribute('aria-pressed', (d === picker.day) ? 'true' : 'false');
            btn.addEventListener('click', () => {
                picker.day = d;
                renderCalendar();
                const sel = elCalGrid.querySelector('.cal-day[aria-pressed="true"]');
                if (sel) sel.focus();
            });
            frag.appendChild(btn);
        }
        elCalGrid.appendChild(frag);
    }
    function updateCalendarTime() {
        elCalHour.value = pad2(picker.hour);
        elCalMinute.value = pad2(picker.minute);
    }
    function clampField(input, min, max) {
        const n = Math.floor(Number(input.value));
        const v = isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
        input.value = pad2(v);
        return v;
    }
    function openTargetDialog() {
        const now = new Date();
        if (cd.wall && parseWall(cd.wall)) {
            const w = parseWall(cd.wall);
            picker.year = w.year; picker.month = w.month - 1; picker.day = w.day;
            picker.hour = w.hour; picker.minute = w.minute;
        } else {
            const d = new Date(now.getTime() + 3600000);
            picker.year = d.getFullYear(); picker.month = d.getMonth(); picker.day = d.getDate();
            picker.hour = d.getHours(); picker.minute = d.getMinutes();
        }
        elCdTitle.value = cd.label;
        updateCalendarTime();
        renderCalendar();
        openDialog(elTargetDialog);
        window.setTimeout(() => {
            const sel = elCalGrid.querySelector('.cal-day[aria-pressed="true"]') || elCalGrid.querySelector('.cal-day');
            if (sel) sel.focus();
        }, 30);
    }
    elCalPrev.addEventListener('click', () => {
        picker.month--;
        if (picker.month < 0) { picker.month = 11; picker.year--; }
        renderCalendar();
    });
    elCalNext.addEventListener('click', () => {
        picker.month++;
        if (picker.month > 11) { picker.month = 0; picker.year++; }
        renderCalendar();
    });
    elCalHour.addEventListener('change', () => { picker.hour = clampField(elCalHour, 0, 23); });
    elCalMinute.addEventListener('change', () => { picker.minute = clampField(elCalMinute, 0, 59); });
    elCalNow.addEventListener('click', () => {
        const d = new Date();
        picker.year = d.getFullYear(); picker.month = d.getMonth(); picker.day = d.getDate();
        picker.hour = d.getHours(); picker.minute = d.getMinutes();
        updateCalendarTime();
        renderCalendar();
    });
    elTargetClose.addEventListener('click', () => closeDialog(elTargetDialog));
    elTargetCancel.addEventListener('click', () => closeDialog(elTargetDialog));
    elTargetDialog.addEventListener('click', (e) => {
        if (e.target === elTargetDialog) closeDialog(elTargetDialog);
    });
    elTargetApply.addEventListener('click', () => {
        picker.hour = clampField(elCalHour, 0, 23);
        picker.minute = clampField(elCalMinute, 0, 59);
        cd.wall = wallValue({
            year: picker.year, month: picker.month + 1, day: picker.day,
            hour: picker.hour, minute: picker.minute, second: 0,
        });
        cd.label = elCdTitle.value.slice(0, 60);
        elCdTarget.value = cd.wall;
        saveCountdown();
        recomputeCountdown();
        closeDialog(elTargetDialog);
        renderCountdown(Date.now());
        track('time:countdown', 'set');
    });
    elCountdownClear.addEventListener('click', () => {
        cd = { wall: '', label: '' };
        cdTargetMs = null;
        cdResolution = 'exact';
        cdArmedFor = null;
        cdAnnouncedFor = null;
        elCdTarget.value = '';
        elCdTitle.value = '';
        saveCountdown();
        elCdAnnounce.textContent = '';
        closeDialog(elTargetDialog);
        renderCountdown(Date.now());
        track('time:countdown', 'clear');
    });
    elCdEditBtn.addEventListener('click', () => {
        openTargetDialog();
        track('time:countdown', 'edit');
    });

    elCdQuick.querySelectorAll('[data-quick]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const kind = btn.dataset.quick;
            const d = new Date();
            if (kind === 'hour') {
                const t1 = Math.ceil((Date.now() + 3600000) / 60000) * 60000;
                d.setTime(t1);
            } else if (kind === 'tomorrow') {
                d.setDate(d.getDate() + 1);
                d.setHours(9, 0, 0, 0);
            } else if (kind === 'midnight') {
                d.setHours(24, 0, 0, 0);
            }
            cd.wall = localWallFromDate(d);
            elCdTarget.value = cd.wall;
            saveCountdown();
            recomputeCountdown();
            renderCountdown(Date.now());
            track('time:countdown', 'quick_' + kind);
        });
    });

    /* ---------- Timer ------------------------------------------------------- */

    const elTimerTime = $('timer-time');
    const elTimerStatus = $('timer-status');
    const elTimerForm = $('timer-form');
    const elTimerHours = $('timer-hours');
    const elTimerMinutes = $('timer-minutes');
    const elTimerSeconds = $('timer-seconds');
    const elTimerStart = $('timer-start');
    const elTimerPause = $('timer-pause');
    const elTimerReset = $('timer-reset');
    const elTimerSound = $('timer-sound');
    const tmRings = {
        h: { ring: $('tm-ring-h'), track: $('tm-track-h') },
        m: { ring: $('tm-ring-m'), track: $('tm-track-m') },
        s: { ring: $('tm-ring-s'), track: $('tm-track-s') },
    };

    /* Give each applicable unit its own ring, outermost = largest unit. */
    function layoutRings(active, all) {
        if (all) {
            Object.keys(all).forEach((k) => {
                if (all[k].ring) all[k].ring.style.display = '';
                if (all[k].track) all[k].track.style.display = '';
            });
        }
        const radii = active.length >= 4
            ? [148, 126, 104, 82]
            : active.length === 3 ? [148, 126, 104]
                : active.length === 2 ? [148, 126] : [148];
        active.forEach((entry, i) => {
            if (entry.ring) {
                entry.ring.style.display = '';
                entry.ring.setAttribute('r', radii[i]);
            }
            if (entry.track) {
                entry.track.style.display = '';
                entry.track.setAttribute('r', radii[i]);
            }
        });
    }

    let tm = { state: 'idle', durationMs: 300000, remainingMs: 300000, endAt: 0 };
    let tmError = false;
    let finishTimeout = null;
    let audioCtx = null;

    function loadTimer() {
        const stored = readJSON(TIMER_KEY);
        if (!stored) return;
        const states = ['idle', 'running', 'paused', 'done'];
        const duration = Math.round(Number(stored.durationMs));
        if (!(duration > 0) || duration > 99 * 3600000 + 59 * 60000 + 59000) return;
        tm.durationMs = duration;
        tm.remainingMs = Math.min(duration, Math.max(0, Math.round(Number(stored.remainingMs) || 0)));
        if (states.indexOf(stored.state) === -1) return;
        tm.state = stored.state;
        tm.endAt = Math.round(Number(stored.endAt) || 0);
        if (tm.state === 'running') {
            if (!(tm.endAt > 0) || tm.endAt <= Date.now()) {
                tm.state = 'done';
                tm.remainingMs = 0;
                tm.endAt = 0;
            } else {
                tm.remainingMs = tm.endAt - Date.now();
            }
        } else if (tm.state === 'paused') {
            tm.endAt = 0;
            if (tm.remainingMs <= 0) { tm.state = 'done'; tm.remainingMs = 0; }
        } else if (tm.state === 'done') {
            tm.remainingMs = 0;
            tm.endAt = 0;
        } else {
            tm.remainingMs = tm.durationMs;
            tm.endAt = 0;
        }
    }
    function saveTimer() {
        writeJSON(TIMER_KEY, {
            state: tm.state, durationMs: tm.durationMs,
            remainingMs: tm.remainingMs, endAt: tm.endAt,
        });
    }
    function clampInt(value, min, max) {
        const n = Math.floor(Number(value));
        if (!isFinite(n)) return min;
        return Math.min(max, Math.max(min, n));
    }
    function readDuration() {
        const h = clampInt(elTimerHours.value || 0, 0, 99);
        const m = clampInt(elTimerMinutes.value || 0, 0, 59);
        const s = clampInt(elTimerSeconds.value || 0, 0, 59);
        elTimerHours.value = String(h);
        elTimerMinutes.value = String(m);
        elTimerSeconds.value = String(s);
        return ((h * 60 + m) * 60 + s) * 1000;
    }
    function setDurationInputs(ms) {
        const total = Math.max(0, Math.round(ms / 1000));
        elTimerHours.value = String(Math.floor(total / 3600));
        elTimerMinutes.value = String(Math.floor((total % 3600) / 60));
        elTimerSeconds.value = String(total % 60);
    }
    function formatTimer(ms) {
        const total = Math.max(0, Math.ceil(ms / 1000));
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        return tm.durationMs >= 3600000
            ? pad2(h) + ':' + pad2(m) + ':' + pad2(s)
            : pad2(m) + ':' + pad2(s);
    }
    function updateTimerUI() {
        const ms = tm.state === 'running' ? Math.max(0, tm.endAt - Date.now())
            : tm.state === 'done' ? 0 : tm.remainingMs;
        elTimerTime.textContent = formatTimer(ms);
        /* One ring per active unit: hours (>=1h), minutes (>=1m), seconds always. */
        const hasHours = tm.durationMs >= 3600000;
        const hasMinutes = tm.durationMs >= 60000;
        Object.keys(tmRings).forEach((k) => {
            if (tmRings[k].ring) tmRings[k].ring.style.display = 'none';
            if (tmRings[k].track) tmRings[k].track.style.display = 'none';
        });
        const tmActive = [];
        if (hasHours) tmActive.push(tmRings.h);
        if (hasMinutes) tmActive.push(tmRings.m);
        tmActive.push(tmRings.s);
        layoutRings(tmActive);
        if (hasHours) {
            setRing(tmRings.h.ring, tm.durationMs ? ms / tm.durationMs : 0);
            setRing(tmRings.m.ring, (ms % 3600000) / 3600000);
            setRing(tmRings.s.ring, (ms % 60000) / 60000);
        } else if (hasMinutes) {
            setRing(tmRings.m.ring, tm.durationMs ? ms / tm.durationMs : 0);
            setRing(tmRings.s.ring, (ms % 60000) / 60000);
        } else {
            setRing(tmRings.s.ring, tm.durationMs ? ms / tm.durationMs : 0);
        }
        elTimerTime.classList.toggle('is-done', tm.state === 'done');
        const labels = { idle: t('ready'), running: t('running'), paused: t('paused'), done: t('timesUp') };
        elTimerStatus.textContent = tmError ? t('chooseDuration') : labels[tm.state];
        elTimerStatus.classList.toggle('is-error', tmError);

        const idle = tm.state === 'idle';
        elTimerHours.disabled = !idle;
        elTimerMinutes.disabled = !idle;
        elTimerSeconds.disabled = !idle;
        elTimerForm.querySelectorAll('[data-preset]').forEach((b) => { b.disabled = !idle; });

        elTimerStart.disabled = tm.state === 'running' || tm.state === 'paused';
        elTimerStart.textContent = tm.state === 'done' ? t('startAgain') : t('start');
        elTimerPause.disabled = !(tm.state === 'running' || tm.state === 'paused');
        elTimerPause.textContent = tm.state === 'paused' ? t('resume') : t('pause');
        elTimerReset.disabled = idle;
        elTimerTime.setAttribute('aria-label', tm.state === 'done' ? t('timesUp') : t('timeRemaining'));
    }
    function renderTimer() {
        updateTimerUI();
    }
    function renderSoundButton() {
        elTimerSound.setAttribute('aria-pressed', prefs.sound ? 'true' : 'false');
        elTimerSound.textContent = prefs.sound ? t('soundOn') : t('soundOff');
    }
    function scheduleFinish() {
        if (finishTimeout) { clearTimeout(finishTimeout); finishTimeout = null; }
        if (tm.state !== 'running') return;
        const delay = Math.max(0, tm.endAt - Date.now());
        finishTimeout = setTimeout(() => {
            if (tm.state === 'running' && Date.now() >= tm.endAt) finishTimer();
        }, Math.min(delay + 20, 2147483647));
    }
    function ensureAudio() {
        if (!prefs.sound) return null;
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            if (!audioCtx) audioCtx = new AC();
            if (audioCtx.state === 'suspended') audioCtx.resume();
            return audioCtx;
        } catch (e) {
            failOnce('time:fail', 'audio');
            return null;
        }
    }
    function chime() {
        const ctx = ensureAudio();
        if (!ctx) return;
        try {
            const now = ctx.currentTime;
            const notes = [[0, 660], [0.22, 880], [0.44, 660]];
            for (const pair of notes) {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = pair[1];
                const t = now + pair[0];
                gain.gain.setValueAtTime(0.0001, t);
                gain.gain.exponentialRampToValueAtTime(0.08, t + 0.03);
                gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(t);
                osc.stop(t + 0.22);
            }
        } catch (e) {
            failOnce('time:fail', 'audio');
        }
    }
    function finishTimer() {
        if (finishTimeout) { clearTimeout(finishTimeout); finishTimeout = null; }
        tm.state = 'done';
        tm.remainingMs = 0;
        tm.endAt = 0;
        saveTimer();
        updateTimerUI();
        track('time:timer', 'finished');
        chime();
    }
    function checkTimerFinish() {
        if (tm.state === 'running' && Date.now() >= tm.endAt) finishTimer();
    }

    elTimerForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (tm.state === 'running' || tm.state === 'paused') return;
        if (tm.state === 'idle' || tm.state === 'done') {
            if (tm.state === 'idle') {
                const duration = readDuration();
                if (!(duration > 0)) {
                    tmError = true;
                    updateTimerUI();
                    track('time:timer', 'invalid');
                    return;
                }
                tmError = false;
                tm.durationMs = duration;
            }
            tm.remainingMs = tm.durationMs;
            tm.endAt = Date.now() + tm.durationMs;
            tm.state = 'running';
            ensureAudio();
            saveTimer();
            updateTimerUI();
            scheduleFinish();
            track('time:timer', 'start');
        }
    });
    elTimerPause.addEventListener('click', () => {
        const now = Date.now();
        if (tm.state === 'running') {
            const rem = tm.endAt - now;
            if (rem <= 0) { finishTimer(); return; }
            tm.remainingMs = rem;
            tm.endAt = 0;
            tm.state = 'paused';
            if (finishTimeout) { clearTimeout(finishTimeout); finishTimeout = null; }
            saveTimer();
            updateTimerUI();
            track('time:timer', 'pause');
        } else if (tm.state === 'paused') {
            tm.endAt = now + tm.remainingMs;
            tm.state = 'running';
            ensureAudio();
            saveTimer();
            updateTimerUI();
            scheduleFinish();
            track('time:timer', 'resume');
        }
    });
    elTimerReset.addEventListener('click', () => {
        if (finishTimeout) { clearTimeout(finishTimeout); finishTimeout = null; }
        tm.state = 'idle';
        tm.endAt = 0;
        tmError = false;
        tm.remainingMs = tm.durationMs;
        saveTimer();
        updateTimerUI();
        track('time:timer', 'reset');
    });
    function onDurationChange() {
        if (tm.state !== 'idle') return;
        tmError = false;
        tm.durationMs = readDuration();
        tm.remainingMs = tm.durationMs;
        saveTimer();
        updateTimerUI();
    }
    elTimerHours.addEventListener('change', onDurationChange);
    elTimerMinutes.addEventListener('change', onDurationChange);
    elTimerSeconds.addEventListener('change', onDurationChange);
    elTimerForm.querySelectorAll('[data-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
            if (tm.state !== 'idle') return;
            const mins = clampInt(btn.dataset.preset, 1, 99);
            tmError = false;
            tm.durationMs = mins * 60000;
            tm.remainingMs = tm.durationMs;
            setDurationInputs(tm.durationMs);
            saveTimer();
            updateTimerUI();
            track('time:timer', 'preset');
        });
    });
    elTimerSound.addEventListener('click', () => {
        prefs.sound = !prefs.sound;
        savePrefs();
        renderSoundButton();
        if (prefs.sound) ensureAudio();
        track('time:timer', prefs.sound ? 'sound_on' : 'sound_off');
    });

    /* ---------- Stopwatch --------------------------------------------------- */

    const elSwTime = $('stopwatch-time');
    const elSwStatus = $('stopwatch-status');
    const elSwStart = $('stopwatch-start');
    const elSwPause = $('stopwatch-pause');
    const elSwLap = $('stopwatch-lap');
    const elSwReset = $('stopwatch-reset');
    const elSwLaps = $('stopwatch-laps');
    const elSwEmpty = $('stopwatch-empty');
    const elSwAnnounce = $('stopwatch-announce');
    const swRings = {
        h: { ring: $('sw-ring-h'), track: $('sw-track-h') },
        m: { ring: $('sw-ring-m'), track: $('sw-track-m') },
        s: { ring: $('sw-ring-s'), track: $('sw-track-s') },
    };
    let swLayout = '';

    let sw = { state: 'idle', startedAt: 0, accumulatedMs: 0, laps: [] };
    let swRaf = 0;
    let lastSwText = '';
    const SW_MAX_LAPS = 99;

    function stopwatchElapsed(now) {
        return sw.state === 'running'
            ? sw.accumulatedMs + Math.max(0, now - sw.startedAt)
            : sw.accumulatedMs;
    }
    function formatStopwatch(ms) {
        const totalCs = Math.max(0, Math.floor(ms / 10));
        const cs = totalCs % 100;
        const totalSec = Math.floor(totalCs / 100);
        const s = totalSec % 60;
        const m = Math.floor(totalSec / 60) % 60;
        const h = Math.floor(totalSec / 3600);
        return (h > 0 ? h + ':' + pad2(m) : pad2(m)) + ':' + pad2(s) + '.' + pad2(cs);
    }
    function loadStopwatch() {
        const stored = readJSON(SW_KEY);
        if (!stored) return;
        if (['idle', 'running', 'paused'].indexOf(stored.state) === -1) return;
        const acc = Math.max(0, Math.round(Number(stored.accumulatedMs) || 0));
        const started = Math.max(0, Math.round(Number(stored.startedAt) || 0));
        if (stored.state === 'running' && !(started > 0)) return;
        sw.state = stored.state;
        sw.accumulatedMs = stored.state === 'idle' ? 0 : acc;
        sw.startedAt = stored.state === 'running' ? started : 0;
        if (Array.isArray(stored.laps)) {
            sw.laps = stored.laps
                .filter((l) => l && isFinite(l.splitMs) && isFinite(l.totalMs))
                .slice(-SW_MAX_LAPS)
                .map((l) => ({
                    splitMs: Math.max(0, Math.round(Number(l.splitMs))),
                    totalMs: Math.max(0, Math.round(Number(l.totalMs))),
                }));
        }
    }
    function saveStopwatch() {
        writeJSON(SW_KEY, {
            state: sw.state, startedAt: sw.startedAt,
            accumulatedMs: sw.accumulatedMs, laps: sw.laps,
        });
    }
    function renderStopwatchLaps() {
        elSwLaps.textContent = '';
        elSwEmpty.hidden = sw.laps.length > 0;
        sw.laps.forEach((lap, i) => {
            const li = document.createElement('li');
            li.className = 'lap-item';
            const n = document.createElement('span');
            n.className = 'lap-n';
            n.textContent = t('lapN', { n: i + 1 });
            const split = document.createElement('span');
            split.className = 'lap-split';
            split.textContent = formatStopwatch(lap.splitMs);
            split.setAttribute('aria-label', t('splitLabel', { time: formatStopwatch(lap.splitMs) }));
            const total = document.createElement('span');
            total.className = 'lap-total';
            total.textContent = formatStopwatch(lap.totalMs);
            total.setAttribute('aria-label', t('totalLabel', { time: formatStopwatch(lap.totalMs) }));
            li.append(n, split, total);
            elSwLaps.appendChild(li);
        });
        elSwLaps.scrollTop = elSwLaps.scrollHeight;
    }
    function paintStopwatchTime(now) {
        const elapsed = stopwatchElapsed(now);
        const text = formatStopwatch(elapsed);
        if (text !== lastSwText) {
            lastSwText = text;
            elSwTime.textContent = text;
        }
        /* Minutes + seconds rings; hours ring joins once an hour has passed. */
        const hasHours = elapsed >= 3600000;
        const layoutKey = hasHours ? '3' : '2';
        if (layoutKey !== swLayout) {
            swLayout = layoutKey;
            Object.keys(swRings).forEach((k) => {
                if (swRings[k].ring) swRings[k].ring.style.display = 'none';
                if (swRings[k].track) swRings[k].track.style.display = 'none';
            });
            layoutRings(hasHours ? [swRings.h, swRings.m, swRings.s] : [swRings.m, swRings.s]);
        }
        if (hasHours) setRing(swRings.h.ring, (elapsed % 86400000) / 86400000);
        setRing(swRings.m.ring, (elapsed % 3600000) / 3600000);
        setRing(swRings.s.ring, (elapsed % 60000) / 60000);
    }
    function renderStopwatch(now) {
        paintStopwatchTime(now);
        const labels = { idle: t('ready'), running: t('running'), paused: t('paused') };
        elSwStatus.textContent = labels[sw.state];
        elSwStart.disabled = sw.state !== 'idle';
        elSwPause.disabled = !(sw.state === 'running' || sw.state === 'paused');
        elSwPause.textContent = sw.state === 'paused' ? t('resume') : t('pause');
        elSwLap.disabled = sw.state !== 'running';
        /* Reset only while paused, so a stray tap cannot erase a live run. */
        elSwReset.disabled = sw.state !== 'paused';
        elSwTime.setAttribute('aria-label', sw.state === 'idle'
            ? t('stopwatchNotStarted')
            : t('stopwatchAria', { time: formatStopwatch(stopwatchElapsed(now)) }));
    }
    function swLoop() {
        swRaf = 0;
        if (sw.state !== 'running' || mode !== 'stopwatch' || document.hidden) return;
        paintStopwatchTime(Date.now());
        swRaf = requestAnimationFrame(swLoop);
    }
    function startSwLoop() {
        if (!swRaf && sw.state === 'running' && mode === 'stopwatch' && !document.hidden) {
            swRaf = requestAnimationFrame(swLoop);
        }
    }

    elSwStart.addEventListener('click', () => {
        if (sw.state !== 'idle') return;
        const now = Date.now();
        sw.state = 'running';
        sw.startedAt = now;
        sw.accumulatedMs = 0;
        sw.laps = [];
        saveStopwatch();
        renderStopwatchLaps();
        renderStopwatch(now);
        startSwLoop();
        track('time:stopwatch', 'start');
    });
    elSwPause.addEventListener('click', () => {
        const now = Date.now();
        if (sw.state === 'running') {
            sw.accumulatedMs = stopwatchElapsed(now);
            sw.startedAt = 0;
            sw.state = 'paused';
            saveStopwatch();
            renderStopwatch(now);
            track('time:stopwatch', 'pause');
        } else if (sw.state === 'paused') {
            sw.startedAt = now;
            sw.state = 'running';
            saveStopwatch();
            renderStopwatch(now);
            startSwLoop();
            track('time:stopwatch', 'resume');
        }
    });
    elSwLap.addEventListener('click', () => {
        if (sw.state !== 'running') return;
        const now = Date.now();
        const total = stopwatchElapsed(now);
        const prev = sw.laps.length ? sw.laps[sw.laps.length - 1].totalMs : 0;
        const split = total - prev;
        sw.laps.push({ splitMs: split, totalMs: total });
        if (sw.laps.length > SW_MAX_LAPS) sw.laps.shift();
        saveStopwatch();
        renderStopwatchLaps();
        renderStopwatch(now);
        elSwAnnounce.textContent = t('lapAdded', { n: sw.laps.length, time: formatStopwatch(split) });
        track('time:stopwatch', 'lap');
    });
    elSwReset.addEventListener('click', () => {
        sw = { state: 'idle', startedAt: 0, accumulatedMs: 0, laps: [] };
        saveStopwatch();
        renderStopwatchLaps();
        renderStopwatch(Date.now());
        elSwAnnounce.textContent = '';
        track('time:stopwatch', 'reset');
    });

    /* ---------- master tick ------------------------------------------------- */

    let lastSecond = -1;

    function refresh(now) {
        if (mode === 'clock') renderClock(now, true);
        else if (mode === 'countdown') renderCountdown(now);
        else if (mode === 'timer') renderTimer();
        else if (mode === 'stopwatch') {
            renderStopwatch(now);
            startSwLoop();
        }
        checkTimerFinish();
    }
    function tick() {
        const now = Date.now();
        const sec = Math.floor(now / 1000);
        if (sec !== lastSecond) {
            lastSecond = sec;
            if (mode === 'clock') renderClock(now);
            else if (mode === 'countdown') renderCountdown(now);
            else if (mode === 'timer') renderTimer();
        }
        checkTimerFinish();
    }

    /* ---------- one-view fit -------------------------------------------------- */
    let fitRaf = 0;
    function fitSoon() {
        if (fitRaf) return;
        fitRaf = window.requestAnimationFrame(() => {
            fitRaf = 0;
            fitActivePanel();
        });
    }
    function fitActivePanel() {
        const panel = document.querySelector('.time-panel:not([hidden])');
        if (!panel) return;
        const inst = panel.querySelector('.instrument');
        if (!inst) return;
        inst.style.width = '';
        let guard = 0;
        while (guard++ < 8) {
            const pr = panel.getBoundingClientRect();
            let over = 0;
            for (const el of panel.querySelectorAll('*')) {
                if (el.closest('.suggest-list')) continue;
                /* Children of internally scrollable regions are allowed to
                   extend past their box; the box itself is still checked. */
                const scroller = el.parentElement && el.parentElement.closest('.world, .lap-list, .zone-results, .dialog-card');
                if (scroller && el !== scroller) continue;
                const r = el.getBoundingClientRect();
                if (r.width === 0 && r.height === 0) continue;
                if (r.bottom > pr.bottom + 0.5) over = Math.max(over, r.bottom - pr.bottom);
                if (r.top < pr.top - 0.5) over = Math.max(over, pr.top - r.top);
            }
            if (over <= 0.5) break;
            const cur = inst.getBoundingClientRect().width;
            const next = Math.floor(cur - over - 2);
            if (next >= cur || next < 84) break;
            inst.style.width = next + 'px';
        }
    }

    function init() {
        applyI18n();
        loadPrefs();
        loadCountdown();
        recomputeCountdown();
        loadTimer();
        loadStopwatch();

        syncCountdownInputs();

        elClockSeconds.checked = prefs.seconds !== false;
        elClockH24.checked = effectiveH24();
        renderSoundButton();
        setDurationInputs(tm.durationMs);
        updateTimerUI();

        renderClock(Date.now(), true);
        renderCountdown(Date.now());
        renderStopwatchLaps();
        renderStopwatch(Date.now());
        if (tm.state === 'running') scheduleFinish();

        window.addEventListener('resize', fitSoon);
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(fitSoon).catch(() => {});
        }

        let initial = null;
        const hash = (location.hash || '').replace(/^#/, '');
        if (MODES.indexOf(hash) !== -1) initial = hash;
        else if (prefs.mode) initial = prefs.mode;
        if (initial) setMode(initial, { initial: true, fromHash: MODES.indexOf(hash) !== -1 });
        else setMode('clock', { initial: true });

        window.addEventListener('hashchange', () => {
            const h = (location.hash || '').replace(/^#/, '');
            if (MODES.indexOf(h) !== -1) setMode(h, { fromHash: true });
        });
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                if (mode === 'timer') updateTimerUI();
                return;
            }
            lastSecond = -1;
            lastMinute = -1;
            tick();
            refresh(Date.now());
        });
        window.addEventListener('pagehide', () => {
            if (mode === 'timer') updateTimerUI();
            if (tm.state === 'running') saveTimer();
        });

        /* /e.js is a deferred script that comes after this one, so wait for load. */
        const reportOpen = () => {
            if (saidOpen) return;
            saidOpen = true;
            track('time:open', mode);
        };
        if (document.readyState === 'complete') reportOpen();
        else window.addEventListener('load', reportOpen);

        setInterval(tick, 250);
    }

    init();
})();
