/* Timestamp Generator.
   The value is built from the device clock, so it follows the local time
   zone and daylight-saving rules. Nothing leaves the page. */
(function () {
    'use strict';

    var valueEl = document.getElementById('timestamp-value');
    var timezoneEl = document.getElementById('timezone');
    var formatSelect = document.getElementById('format-select');
    var customRow = document.getElementById('custom-row');
    var customInput = document.getElementById('custom-format');
    var formatLabel = document.getElementById('format-label');
    var presetBtn = document.getElementById('format-presets');
    var errorEl = document.getElementById('format-error');
    var copyBtn = document.getElementById('copy-timestamp');
    var statusEl = document.getElementById('copy-status');

    if (!valueEl || !copyBtn || !statusEl) return;

    /* format-engine:start
       A pattern compiler: no DOM, no storage, no dependencies. The markers
       let a test harness lift this block on its own and run it under node. */
    var TimestampFormat = (function () {
        var MAX_PATTERN = 128;
        var MAX_TOKEN = 5;

        /* English fallbacks. Intl fills these in when it is available, but the
           page must still work where it is not -- and name lookup must never
           throw, whatever the engine reports. */
        var MONTHS_LONG = [
            'January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December'
        ];
        var MONTHS_SHORT = [
            'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
            'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
        ];
        var WEEKDAYS_LONG = [
            'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'
        ];
        var WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

        (function fillNames() {
            try {
                if (typeof Intl === 'undefined' || !Intl.DateTimeFormat) return;
                var longMonth = new Intl.DateTimeFormat('en-US', { month: 'long' });
                var shortMonth = new Intl.DateTimeFormat('en-US', { month: 'short' });
                var longDay = new Intl.DateTimeFormat('en-US', { weekday: 'long' });
                var shortDay = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
                var index;
                for (index = 0; index < 12; index++) {
                    var monthDate = new Date(2000, index, 1);
                    MONTHS_LONG[index] = longMonth.format(monthDate);
                    MONTHS_SHORT[index] = shortMonth.format(monthDate);
                }
                // 2000-01-02 was a Sunday, so getDay() maps straight onto index.
                for (index = 0; index < 7; index++) {
                    var dayDate = new Date(2000, 0, 2 + index);
                    WEEKDAYS_LONG[index] = longDay.format(dayDate);
                    WEEKDAYS_SHORT[index] = shortDay.format(dayDate);
                }
            } catch (e) {
                /* keep the English fallbacks */
            }
        }());

        /* Longest first: matching is greedy, so MM is the month while m is
           the minute. A name takes a case suffix: U is upper, L is lower, and
           no suffix is the title case Intl already returns -- so MMM, MMMU and
           MMML are Dec, DEC and dec. */
        var TOKENS = [
            'MMMMU', 'MMMML', 'EEEEU', 'EEEEL',
            'yyyy', 'MMMM', 'EEEE', 'MMMU', 'MMML', 'EEEU', 'EEEL',
            'MMM', 'EEE', 'zzz', 'ZZZ',
            'yy', 'MM', 'dd', 'HH', 'hh', 'mm', 'ss', 'zz', 'ZZ', 'aU', 'aL',
            'M', 'd', 'H', 'h', 'm', 's', 'z', 'a', 'Z'
        ];
        var TOKEN_MAP = {};
        var tokenIndex;
        for (tokenIndex = 0; tokenIndex < TOKENS.length; tokenIndex++) {
            TOKEN_MAP[TOKENS[tokenIndex]] = true;
        }

        /** Left-pads a value with zeros to width. */
        /* One size rule for every format: as large as the value's own box allows.
       The floor is the longest preset (23), so ms and ISO come out at the same
       size instead of snapping between two, and only a longer pattern shrinks.
       0.62 is this mono face's advance per em, with a little slack. */
    var lastFitLength = -1;
    var lastFitWidth = -1;

    function fitValue() {
        var length = Math.max(valueEl.textContent.length, 23);
        var width = valueEl.clientWidth;
        if (!width) return;
        if (length === lastFitLength && width === lastFitWidth) return;
        lastFitLength = length;
        lastFitWidth = width;
        var rootPx = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
        var size = Math.min(2.75 * rootPx, Math.max(0.75 * rootPx, width / (length * 0.62)));
        valueEl.style.fontSize = size / rootPx + 'rem';
    }

    function pad(value, width) {
            var text = String(value);
            while (text.length < width) text = '0' + text;
            return text;
        }

        /** Minutes east of UTC; getTimezoneOffset counts the other way. */
        function offsetMinutes(date) {
            return -date.getTimezoneOffset();
        }

        /** +05:30 with a ':' separator, +0530 without one. */
        function formatOffset(date, separator) {
            var offset = offsetMinutes(date);
            var absolute = offset < 0 ? -offset : offset;
            var sign = offset < 0 ? '-' : '+';
            return sign + pad(Math.floor(absolute / 60), 2) + separator + pad(absolute % 60, 2);
        }

        /** Splits a name token into its unit and the case it asked for. */
        function splitCase(token) {
            if (token.length < 2) return { unit: token, upper: null };
            var last = token.charAt(token.length - 1);
            if (last === 'U') return { unit: token.slice(0, -1), upper: true };
            if (last === 'L') return { unit: token.slice(0, -1), upper: false };
            return { unit: token, upper: null };
        }

        /** Renders one unit; the case suffixes are applied by the caller. */
        function unitText(token, date) {
            var hours = date.getHours();
            var hour12 = hours % 12;
            if (hour12 === 0) hour12 = 12;

            switch (token) {
            case 'yyyy':
                return pad(date.getFullYear(), 4);
            case 'yy':
                return pad((date.getFullYear() % 100 + 100) % 100, 2);
            case 'MMMM':
                return MONTHS_LONG[date.getMonth()];
            case 'MMM':
                return MONTHS_SHORT[date.getMonth()];
            case 'MM':
                return pad(date.getMonth() + 1, 2);
            case 'M':
                return String(date.getMonth() + 1);
            case 'EEEE':
                return WEEKDAYS_LONG[date.getDay()];
            case 'EEE':
                return WEEKDAYS_SHORT[date.getDay()];
            case 'dd':
                return pad(date.getDate(), 2);
            case 'd':
                return String(date.getDate());
            case 'HH':
                return pad(hours, 2);
            case 'H':
                return String(hours);
            case 'hh':
                return pad(hour12, 2);
            case 'h':
                return String(hour12);
            case 'mm':
                return pad(date.getMinutes(), 2);
            case 'm':
                return String(date.getMinutes());
            case 'ss':
                return pad(date.getSeconds(), 2);
            case 's':
                return String(date.getSeconds());
            case 'zzz':
                return pad(date.getMilliseconds(), 3);
            case 'zz':
                return pad(Math.floor(date.getMilliseconds() / 10), 2);
            case 'z':
                return String(date.getMilliseconds());
            case 'a':
                return hours < 12 ? 'AM' : 'PM';
            case 'Z':
                return formatOffset(date, ':');
            case 'ZZ':
                return formatOffset(date, '');
            case 'ZZZ':
                return offsetMinutes(date) === 0 ? 'Z' : formatOffset(date, ':');
            }
            return token;
        }

        /** Renders one token, applying an upper or lower case suffix if present. */
        function formatToken(token, date) {
            var split = splitCase(token);
            var text = unitText(split.unit, date);
            if (split.upper === true) return text.toUpperCase();
            if (split.upper === false) return text.toLowerCase();
            return text;
        }

        /** Longest token starting at index, or '' when none matches. */
        function matchToken(pattern, index) {
            var length;
            for (length = MAX_TOKEN; length > 0; length--) {
                var candidate = pattern.substr(index, length);
                if (TOKEN_MAP[candidate]) return candidate;
            }
            return '';
        }

        /* Splits a pattern into literal and token parts, or null on a bad
           quote. A doubled quote is one literal quote, inside or outside a
           quoted run, so '' means "'" and 'it''s' means "it's". */
        function tokenize(pattern) {
            var parts = [];
            var literal = '';
            var inQuote = false;
            var index = 0;

            function flush() {
                if (!literal) return;
                parts.push({ text: literal });
                literal = '';
            }

            while (index < pattern.length) {
                var character = pattern.charAt(index);

                if (character === "'") {
                    if (pattern.charAt(index + 1) === "'") {
                        literal += "'";
                        index += 2;
                    } else {
                        inQuote = !inQuote;
                        index += 1;
                    }
                    continue;
                }

                if (inQuote) {
                    literal += character;
                    index += 1;
                    continue;
                }

                var token = matchToken(pattern, index);
                if (token) {
                    flush();
                    parts.push({ token: token });
                    index += token.length;
                } else {
                    literal += character;
                    index += 1;
                }
            }

            if (inQuote) return null;
            flush();
            return parts;
        }

        /* Two tokens mean different things depending on where they sit, and
           guessing wrong produces a plausible but wrong number -- worse than
           an error. Both rules are fixed and documented on the page. */
        function resolveContext(parts) {
            var hasAmPm = false;
            var hasDate = false;
            var firstHour = -1;
            var index;
            var token;

            function isDateUnit(value) {
                return value === 'yyyy' || value === 'yy' ||
                    value === 'MMMM' || value === 'MMM' || value === 'MM' || value === 'M' ||
                    value === 'EEEE' || value === 'EEE' || value === 'dd' || value === 'd';
            }

            for (index = 0; index < parts.length; index++) {
                token = parts[index].token;
                if (!token) continue;
                var unit = splitCase(token).unit;
                if (unit === 'a') hasAmPm = true;
                if (isDateUnit(unit)) hasDate = true;
                if (firstHour === -1 && (unit === 'HH' || unit === 'H' ||
                        unit === 'hh' || unit === 'h')) {
                    firstHour = index;
                }
            }

            for (index = 0; index < parts.length; index++) {
                token = parts[index].token;
                if (!token) continue;

                // A pattern with a date part reads its first lowercase m as the
                // month, so SQL Server's yyyy-mm-ddThh:mm:ss.zzz produces a real
                // ISO timestamp instead of a plausible, wrong one. mm:ss has no
                // date part, so there it stays minute:second.
                var beforeHour = firstHour === -1 || index < firstHour;
                if (hasDate && beforeHour && (token === 'mm' || token === 'm')) {
                    parts[index].token = token === 'mm' ? 'MM' : 'M';
                    continue;
                }

                // A 12-hour clock without AM/PM cannot be read: 05 twice a day
                // is not a timestamp. Until the pattern asks for a, h is 24h.
                if (!hasAmPm && (token === 'hh' || token === 'h')) {
                    parts[index].token = token === 'hh' ? 'HH' : 'H';
                }
            }

            return parts;
        }

        /** Which kinds of unit a pattern uses, one letter each. The shape of a
            format, never its text -- that is what the page is allowed to count. */
        function kindsOf(parts) {
            var seen = {};
            var index;
            for (index = 0; index < parts.length; index++) {
                var token = parts[index].token;
                if (!token) continue;
                var split = splitCase(token);
                var unit = split.unit;
                if (split.upper !== null) seen.c = true;
                if (unit === 'yyyy' || unit === 'yy' || unit === 'MM' || unit === 'M' ||
                        unit === 'dd' || unit === 'd') {
                    seen.y = true;
                } else if (unit === 'MMMM' || unit === 'MMM' ||
                        unit === 'EEEE' || unit === 'EEE') {
                    seen.n = true;
                } else if (unit === 'HH' || unit === 'H' || unit === 'hh' || unit === 'h' ||
                        unit === 'mm' || unit === 'm' || unit === 'ss' || unit === 's') {
                    seen.t = true;
                } else if (unit === 'zzz' || unit === 'zz' || unit === 'z') {
                    seen.z = true;
                } else if (unit === 'Z' || unit === 'ZZ' || unit === 'ZZZ') {
                    seen.o = true;
                } else if (unit === 'a') {
                    seen.a = true;
                }
            }
            return Object.keys(seen).sort().join('');
        }

        /** Compiles a pattern into { ok: false, error } or { ok: true, format }. */
        function compilePattern(pattern) {
            if (typeof pattern !== 'string') {
                return { ok: false, error: 'format must be text', reason: 'text' };
            }
            if (!pattern.trim()) {
                return { ok: false, error: 'format is empty', reason: 'empty' };
            }
            if (pattern.length > MAX_PATTERN) {
                return { ok: false, error: 'format is too long', reason: 'long' };
            }

            var parts = tokenize(pattern);
            if (!parts) {
                return { ok: false, error: 'unclosed quote', reason: 'quote' };
            }
            // A run of three or more of one letter that is not a unit is a typo,
            // not text: 'ddd' is how Java and date-fns spell "Sat", and reading
            // it as dd + d would print the day twice -- a wrong number that
            // looks right. Refusing says so at once.
            var runs = pattern.match(/([A-Za-z])\1{2,}/g) || [];
            for (var r = 0; r < runs.length; r++) {
                if (!TOKEN_MAP[runs[r]]) {
                    return {
                        ok: false,
                        error: 'no unit "' + runs[r] + '"',
                        reason: 'unit'
                    };
                }
            }
            parts = resolveContext(parts);

            return {
                ok: true,
                kinds: kindsOf(parts),
                format: function (date) {
                    var out = '';
                    var index;
                    for (index = 0; index < parts.length; index++) {
                        if (parts[index].token) out += formatToken(parts[index].token, date);
                        else out += parts[index].text;
                    }
                    return out;
                }
            };
        }

        return {
            compilePattern: compilePattern
        };
    }());
    /* format-engine:end */

    /* Presets are patterns too, so the select and the custom box run through
       exactly one code path. ms is 17 digits, seconds 14, iso 23 with a dot. */
    var PRESET_PATTERNS = {
        ms: 'yyyyMMddHHmmsszzz',
        seconds: 'yyyyMMddHHmmss',
        iso: 'yyyy-mm-ddThh:mm:ss.zzz'
    };
    var DEFAULT_CUSTOM = 'yyyy-MM-dd HH:mm:ss';
    var STORAGE_MODE = 'timestamp.format';
    var STORAGE_PATTERN = 'timestamp.customPattern';

    var mode = 'ms';
    var lastPreset = 'ms';
    var customPattern = DEFAULT_CUSTOM;
    var customFormatter = null;
    var customError = '';
    var formatter = null;

    var timezoneName = '';
    try {
        timezoneName = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (e) {
        timezoneName = '';
    }

    var copiedTimer = null;
    var saveTimer = null;
    var holdValue = '';
    var holdUntil = 0;
    var lastValue = '';
    var lastZoneSecond = -1;
    var lastTimezone = '';

    /* One size rule for every format: as large as the value's own box allows.
       The floor is the longest preset (23), so ms and ISO come out at the same
       size instead of snapping between two, and only a longer pattern shrinks.
       0.62 is this mono face's advance per em, with a little slack. */
    var lastFitLength = -1;
    var lastFitWidth = -1;

    function fitValue() {
        var length = Math.max(valueEl.textContent.length, 23);
        var width = valueEl.clientWidth;
        if (!width) return;
        if (length === lastFitLength && width === lastFitWidth) return;
        lastFitLength = length;
        lastFitWidth = width;
        var rootPx = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
        var size = Math.min(2.75 * rootPx, Math.max(0.75 * rootPx, width / (length * 0.62)));
        valueEl.style.fontSize = size / rootPx + 'rem';
    }

    function pad(value, width) {
        var text = String(value);
        while (text.length < width) text = '0' + text;
        return text;
    }

    function formatTimezone(date) {
        var offset = -date.getTimezoneOffset();
        var sign = offset >= 0 ? '+' : '-';
        var absolute = Math.abs(offset);
        var hours = pad(Math.floor(absolute / 60), 2);
        var minutes = pad(absolute % 60, 2);
        var offsetText = 'UTC' + sign + hours + ':' + minutes;
        return timezoneName ? timezoneName + ' (' + offsetText + ')' : offsetText;
    }

    /** Reads a stored string, or null when storage is blocked. */
    function readStored(key) {
        try {
            return localStorage.getItem(key);
        } catch (e) {
            return null;
        }
    }

    /** Writes a stored string. Blocked or full storage keeps the visit working. */
    function writeStored(key, value) {
        try {
            localStorage.setItem(key, value);
        } catch (e) {
            if (!quotaSent) { quotaSent = true; track('timestamp:format_failed', 'quota'); }
            /* storage may be blocked; the choice still applies to this visit */
        }
    }

    function isPreset(value) {
        return value === 'ms' || value === 'seconds' || value === 'iso';
    }

    /** Compiles the active pattern, falling back to ms rather than blank. */
    function applyFormatter() {
        if (mode === 'custom') {
            formatter = customFormatter;
            if (formatter) return;
        } else {
            var preset = TimestampFormat.compilePattern(PRESET_PATTERNS[mode]);
            if (preset.ok) {
                formatter = preset;
                return;
            }
        }
        formatter = TimestampFormat.compilePattern(PRESET_PATTERNS.ms);
    }

    /* One control at a time: the list and the field never share the row. The
       label follows whichever is showing, so it always names what it points at. */
    function syncCustomRow() {
        var custom = mode === 'custom';
        if (customRow) customRow.hidden = !custom;
        if (formatSelect) formatSelect.hidden = custom;
        if (formatLabel) formatLabel.htmlFor = custom ? 'custom-format' : 'format-select';
    }

    /** Sets the error line, the invalid state and the preview in one place. */
    function syncCustomFeedback() {
        if (errorEl) errorEl.textContent = customError;
        if (customInput) {
            if (customError) customInput.setAttribute('aria-invalid', 'true');
            else customInput.removeAttribute('aria-invalid');
        }
    }

    // Namespaced additions. The value is never the pattern: only which kinds of
    // unit it uses, or a bounded copy or storage outcome. The guard keeps local
    // and offline shells (no /e.js) working.
    function track(name, value) {
        try {
            if (typeof window.insights !== 'function') return;
            window.insights(name, value);
        } catch (e) {
            /* the counter is optional; the page never depends on it */
        }
    }
    var copyAttempted = false, copyDone = false, abandonSent = false, quotaSent = false;
    var reportedKinds = {}, reportedBroken = {};

    /* What the counter may know about a pattern: seven letters describing its
       shape (see kindsOf), at most once per distinct shape per page load. */
    function trackKinds(kinds) {
        if (!kinds || reportedKinds[kinds]) return;
        reportedKinds[kinds] = true;
        track('timestamp:pattern', kinds);
    }

    function trackBroken(reason) {
        if (!reason || reportedBroken[reason]) return;
        reportedBroken[reason] = true;
        track('timestamp:pattern_broken', reason);
    }

    /** The last compile failure as one of the four bounded reasons. */
    function brokenReason() {
        var result = TimestampFormat.compilePattern(customPattern);
        return result.ok ? '' : result.reason;
    }

    /** Validates a typed pattern without touching storage. */
    function useCustomPattern(value, quiet) {
        customPattern = value;
        var result = TimestampFormat.compilePattern(value);
        customFormatter = result.ok ? result : null;
        // The message is read after the field it describes, so it repeats the
        // field's name; a bare "unclosed quote" would not say what is wrong.
        customError = result.ok ? '' : 'Custom format: ' + result.error + '.';
        // A restored pattern was already counted when it was typed; only a
        // live edit is an observation worth sending.
        if (result.ok && !quiet) trackKinds(result.kinds);
        syncCustomFeedback();
        applyFormatter();
    }

    /** Saves the visible choice, and only a pattern that compiles. */
    function saveChoice() {
        writeStored(STORAGE_MODE, mode);
        if (mode !== 'custom' || !customFormatter) return;
        writeStored(STORAGE_PATTERN, customPattern);
    }

    function saveChoiceSoon() {
        if (saveTimer) window.clearTimeout(saveTimer);
        saveTimer = window.setTimeout(saveChoice, 250);
    }

    function setStatus(message, isError) {
        statusEl.textContent = message;
        statusEl.classList.toggle('is-error', !!isError);
    }

    function selectValue() {
        try {
            var range = document.createRange();
            range.selectNodeContents(valueEl);
            var selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
        } catch (e) {
            /* Selection is a fallback convenience, not a requirement. */
        }
    }

    /** Copy without the Clipboard API. No prompt, no alert. */
    function legacyCopy(text) {
        var textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '0';
        textarea.style.left = '-9999px';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);

        var copied = false;
        try {
            textarea.focus();
            textarea.select();
            textarea.setSelectionRange(0, text.length);
            copied = document.execCommand('copy');
        } catch (e) {
            copied = false;
        }

        textarea.remove();
        copyBtn.focus();
        return copied;
    }

    /** Resolves true when the browser accepted the clipboard write. */
    function writeToClipboard(text) {
        if (!navigator.clipboard || !navigator.clipboard.writeText) {
            return Promise.resolve(false);
        }
        if (window.isSecureContext === false) {
            return Promise.resolve(false);
        }
        try {
            return navigator.clipboard.writeText(text).then(
                function () { return true; },
                function () { return false; }
            );
        } catch (e) {
            return Promise.resolve(false);
        }
    }

    /** The active format, rendered for the current moment. */
    function currentStamp(date) {
        return formatter ? formatter.format(date) : '';
    }

    function render() {
        var now = new Date();
        var stamp;

        if (holdUntil && Date.now() < holdUntil) {
            stamp = holdValue;
        } else {
            holdUntil = 0;
            stamp = currentStamp(now);
        }

        // A format without milliseconds changes once a second, so skip the
        // DOM write on the other nineteen ticks.
        if (stamp !== lastValue) {
            valueEl.textContent = stamp;
            fitValue();
            // A Tamil-formatted stamp on an English page needs lang (3.1.2).
            if (/[\u0B80-\u0BFF]/.test(stamp)) valueEl.lang = 'ta';
            else valueEl.removeAttribute('lang');
            lastValue = stamp;
        }

        // The zone is the only secondary fact on the page; refresh it once a
        // second rather than on every tick.
        var secondKey = Math.floor(now.getTime() / 1000);
        if (secondKey !== lastZoneSecond) {
            lastZoneSecond = secondKey;
            var timezone = formatTimezone(now);
            if (timezoneEl && timezone !== lastTimezone) {
                timezoneEl.textContent = timezone;
                lastTimezone = timezone;
            }
        }
    }

    function copyNow() {
        copyAttempted = true;
        var value = currentStamp(new Date());

        // Show exactly the value that is about to be copied, and hold it
        // briefly so the number under the status message does not change
        // while the user is reading it.
        valueEl.textContent = value;
        lastValue = value;
        holdValue = value;
        holdUntil = Date.now() + 1400;

        writeToClipboard(value).then(function (copied) {
            if (!copied) copied = legacyCopy(value);

            if (!copied) {
                selectValue();
                track('timestamp:copy', 'denied');
                setStatus('Could not copy — press Ctrl+C (⌘C on Mac).', true);
                return;
            }

            copyDone = true;
            track('timestamp:copy', 'ok');
            setStatus('Copied');
            copyBtn.classList.add('is-copied');
            if (copiedTimer) window.clearTimeout(copiedTimer);
            copiedTimer = window.setTimeout(function () {
                copyBtn.classList.remove('is-copied');
            }, 1400);
        });
    }

    /* Restore before the first paint of a value: a saved custom pattern that
       no longer compiles falls back to ms, so the page is never blank. The
       pattern itself is left in the box so it can be repaired. */
    var storedMode = readStored(STORAGE_MODE);
    if (isPreset(storedMode) || storedMode === 'custom') mode = storedMode;

    var storedPattern = readStored(STORAGE_PATTERN);
    if (typeof storedPattern === 'string' && storedPattern.length <= 128 && storedPattern.trim()) {
        customPattern = storedPattern;
    }

    useCustomPattern(customPattern, true);
    if (mode === 'custom' && !customFormatter) mode = 'ms';
    applyFormatter();

    if (formatSelect) formatSelect.value = mode;
    if (customInput) customInput.value = customPattern;
    syncCustomRow();
    syncCustomFeedback();

    if (formatSelect) {
        formatSelect.addEventListener('change', function () {
            mode = formatSelect.value;
            if (mode !== 'custom') lastPreset = mode;
            // Custom with nothing usable yet: start from the last good pattern
            // so the row never opens on an error or on an empty field.
            if (mode === 'custom' && !customFormatter) {
                useCustomPattern(customPattern || DEFAULT_CUSTOM);
                if (customInput) customInput.value = customPattern;
            }
            track('timestamp:format', mode);
            applyFormatter();
            syncCustomRow();
            syncCustomFeedback();
            saveChoice();
            holdUntil = 0;
            lastValue = '';
            setStatus('');
            render();
            // The list just hid itself; without this the focus goes with it.
            if (mode === 'custom' && customInput) customInput.focus();
        });
    }

    if (presetBtn) {
        presetBtn.addEventListener('click', function () {
            mode = lastPreset || 'ms';
            if (formatSelect) formatSelect.value = mode;
            track('timestamp:format', mode);
            applyFormatter();
            // Unhide before focusing: a hidden select cannot take focus.
            syncCustomRow();
            if (formatSelect) formatSelect.focus();
            syncCustomFeedback();
            saveChoice();
            holdUntil = 0;
            lastValue = '';
            setStatus('');
            render();
        });
    }

    if (customInput) {
        customInput.addEventListener('input', function () {
            mode = 'custom';
            if (formatSelect) formatSelect.value = 'custom';
            useCustomPattern(customInput.value);
            syncCustomRow();
            saveChoiceSoon();
            holdUntil = 0;
            lastValue = '';
            setStatus('');
            render();
        });
        // Leaving the field is a finished choice, not a pending keystroke --
        // and the moment a pattern that did not compile is worth counting, so
        // the page's own error rate is visible without reading what was typed.
        customInput.addEventListener('blur', function () {
            if (saveTimer) window.clearTimeout(saveTimer);
            saveChoice();
            if (customError) trackBroken(brokenReason());
        });
    }

    copyBtn.addEventListener('click', copyNow);

    var timer = null;

    function startTimer() {
        if (timer || document.hidden) return;
        render();
        timer = window.setInterval(render, 50);
    }

    function stopTimer() {
        if (!timer) return;
        window.clearInterval(timer);
        timer = null;
    }

    // The box changed width: the fit has to be worked out again for the same
    // string, so the memo is cleared rather than the size kept.
    window.addEventListener('resize', function () {
        lastFitLength = -1;
        fitValue();
    });

    document.addEventListener('visibilitychange', function () {
        if (document.hidden) stopTimer();
        else startTimer();
    });

    // Tried to copy but never got a successful copy: a once-per-load pain area.
    window.addEventListener('pagehide', function () {
        if (copyAttempted && !copyDone && !abandonSent) {
            abandonSent = true;
            track('timestamp:copy_abandoned');
        }
    });

    // /e.js is a deferred script that comes after this one, so window.insights
    // does not exist yet at this point. Waiting for load is the only order-safe
    // moment to report that the page opened at all.
    if (document.readyState === 'complete') {
        track('timestamp:open');
    } else {
        window.addEventListener('load', function () {
            track('timestamp:open');
        });
    }
    render();
    startTimer();
})();
