/* Timestamp Generator.
   The value is built from the device clock, so it follows the local time
   zone and daylight-saving rules. Nothing leaves the page. */
(function () {
    'use strict';

    var valueEl = document.getElementById('timestamp-value');
    var humanEl = document.getElementById('human-time');
    var timezoneEl = document.getElementById('timezone');
    var formatSelect = document.getElementById('format-select');
    var customRow = document.getElementById('custom-row');
    var customInput = document.getElementById('custom-format');
    var previewEl = document.getElementById('format-preview-value');
    var errorEl = document.getElementById('format-error');
    var copyBtn = document.getElementById('copy-timestamp');
    var statusEl = document.getElementById('copy-status');

    if (!valueEl || !copyBtn || !statusEl) return;

    /* format-engine:start
       A pattern compiler: no DOM, no storage, no dependencies. The markers
       let a test harness lift this block on its own and run it under node. */
    var TimestampFormat = (function () {
        var MAX_PATTERN = 128;
        var MAX_TOKEN = 4;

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
           the minute. */
        var TOKENS = [
            'yyyy', 'MMMM', 'EEEE',
            'MMM', 'EEE', 'zzz', 'ZZZ',
            'yy', 'MM', 'dd', 'HH', 'hh', 'mm', 'ss', 'zz', 'ZZ',
            'M', 'd', 'H', 'h', 'm', 's', 'z', 'a', 'Z'
        ];
        var TOKEN_MAP = {};
        var tokenIndex;
        for (tokenIndex = 0; tokenIndex < TOKENS.length; tokenIndex++) {
            TOKEN_MAP[TOKENS[tokenIndex]] = true;
        }

        /** Left-pads a value with zeros to width. */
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

        /** Renders one token for a date. */
        function formatToken(token, date) {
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
                if (token === 'a') hasAmPm = true;
                if (isDateUnit(token)) hasDate = true;
                if (firstHour === -1 && (token === 'HH' || token === 'H' ||
                        token === 'hh' || token === 'h')) {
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

        /** Compiles a pattern into { ok: false, error } or { ok: true, format }. */
        function compilePattern(pattern) {
            if (typeof pattern !== 'string') {
                return { ok: false, error: 'format must be text' };
            }
            if (!pattern.trim()) {
                return { ok: false, error: 'format is empty' };
            }
            if (pattern.length > MAX_PATTERN) {
                return { ok: false, error: 'format is too long' };
            }

            var parts = tokenize(pattern);
            if (!parts) {
                return { ok: false, error: 'unclosed quote' };
            }
            parts = resolveContext(parts);

            return {
                ok: true,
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

    var humanFormat = null;
    try {
        humanFormat = new Intl.DateTimeFormat(undefined, {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
        });
    } catch (e) {
        humanFormat = null;
    }

    var copiedTimer = null;
    var saveTimer = null;
    var holdValue = '';
    var holdUntil = 0;
    var lastValue = '';
    var lastHumanSecond = -1;
    var lastTimezone = '';

    function pad(value, width) {
        var text = String(value);
        while (text.length < width) text = '0' + text;
        return text;
    }

    function formatHuman(date) {
        return humanFormat ? humanFormat.format(date) : date.toLocaleString();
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

    /** Shows the custom row only when it is the active format. */
    function syncCustomRow() {
        if (customRow) customRow.hidden = mode !== 'custom';
    }

    /** Sets the error line, the invalid state and the preview in one place. */
    function syncCustomFeedback() {
        if (errorEl) errorEl.textContent = customError;
        if (customInput) {
            if (customError) customInput.setAttribute('aria-invalid', 'true');
            else customInput.removeAttribute('aria-invalid');
        }
    }

    /** Validates a typed pattern without touching storage. */
    function useCustomPattern(value) {
        customPattern = value;
        var result = TimestampFormat.compilePattern(value);
        customFormatter = result.ok ? result : null;
        // The message is read after the field it describes, so it repeats the
        // field's name; a bare "unclosed quote" would not say what is wrong.
        customError = result.ok ? '' : 'Custom format: ' + result.error + '.';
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
            // Anything longer than the two compact presets shrinks: an ISO
            // stamp is 23 characters and would otherwise be clipped on a phone.
            if (stamp.length > 17) valueEl.setAttribute('data-long', '');
            else valueEl.removeAttribute('data-long');
            // A Tamil-formatted stamp on an English page needs lang (3.1.2).
            if (/[\u0B80-\u0BFF]/.test(stamp)) valueEl.lang = 'ta';
            else valueEl.removeAttribute('lang');
            lastValue = stamp;
        }

        // The preview only exists for a custom pattern, and only reflects a
        // pattern that compiles: half a pattern is not a preview.
        if (mode === 'custom' && previewEl) {
            var preview = customFormatter ? customFormatter.format(now) : '—';
            if (preview !== previewEl.textContent) previewEl.textContent = preview;
        }

        // The details section is secondary; refresh it once per second
        // instead of twenty times, and only when the text actually changes.
        var secondKey = Math.floor(now.getTime() / 1000);
        if (secondKey !== lastHumanSecond) {
            lastHumanSecond = secondKey;
            if (humanEl) {
                var human = formatHuman(now);
                humanEl.textContent = human;
                if (/[\u0B80-\u0BFF]/.test(human)) humanEl.lang = 'ta';
                else humanEl.removeAttribute('lang');
            }
            var timezone = formatTimezone(now);
            if (timezoneEl && timezone !== lastTimezone) {
                timezoneEl.textContent = timezone;
                lastTimezone = timezone;
            }
        }
    }

    function copyNow() {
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
                setStatus(
                    'Could not copy automatically. The timestamp is selected — press Ctrl+C (⌘C on Mac).',
                    true
                );
                return;
            }

            setStatus('Copied ' + value + ' — ready to paste.');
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

    useCustomPattern(customPattern);
    if (mode === 'custom' && !customFormatter) mode = 'ms';
    applyFormatter();

    if (formatSelect) formatSelect.value = mode;
    if (customInput) customInput.value = customPattern;
    syncCustomRow();
    syncCustomFeedback();

    if (formatSelect) {
        formatSelect.addEventListener('change', function () {
            mode = formatSelect.value;
            // Custom with nothing usable yet: start from the last good pattern
            // so the row never opens on an error or on an empty field.
            if (mode === 'custom' && !customFormatter) {
                useCustomPattern(customPattern || DEFAULT_CUSTOM);
                if (customInput) customInput.value = customPattern;
            }
            applyFormatter();
            syncCustomRow();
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
        // Leaving the field is a finished choice, not a pending keystroke.
        customInput.addEventListener('blur', function () {
            if (saveTimer) window.clearTimeout(saveTimer);
            saveChoice();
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

    document.addEventListener('visibilitychange', function () {
        if (document.hidden) stopTimer();
        else startTimer();
    });

    render();
    startTimer();
})();
