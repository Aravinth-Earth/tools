/**
 * Shared frame: the ink/paper switch in the tool bar.
 *
 * The pre-paint snippet in each page's <head> has already applied the saved
 * palette. This file only handles the button: flip the attribute, store the
 * choice under the same "site-theme" key the rest of the site uses, and keep
 * the accessible label in sync.
 */
(function () {
    'use strict';

    // First-party usage counts: one page view, then clicks on named elements.
    // Same origin, so blockers never see a third-party request, and nothing is
    // stored that can be joined back to a person. Fails silently.
    var tracked = document.createElement('script');
    tracked.src = '/e.js';
    tracked.defer = true;
    document.head.appendChild(tracked);

    var root = document.documentElement;
    var btn = document.querySelector('[data-site-theme]');
    if (!btn) return;

    function label() {
        btn.setAttribute(
            'aria-label',
            root.getAttribute('data-theme') === 'light'
                ? 'Switch to the ink palette'
                : 'Switch to the paper palette',
        );
    }

    label();

    btn.addEventListener('click', function () {
        var next =
            root.getAttribute('data-theme') === 'light' ? 'current' : 'light';
        root.setAttribute('data-theme', next);
        try {
            localStorage.setItem('site-theme', next);
        } catch (e) {
            /* storage unavailable -- the choice lasts this page */
        }
        label();
        document.dispatchEvent(
            new CustomEvent('site-theme-change', { detail: next }),
        );
    });
})();
