# Tools

Small, offline, single-page utilities. Target: **https://tools.332321.xyz**

## Structure

```
/
├─ index.html                tools index
├─ tools.json                tool identity source (icon, hue, favicon)
├─ calculator/index.html     first seed tool
├─ reverse-planning/         timeline planner
├─ clock/                    digital clock
├─ countdown/                countdown timer
├─ timestamp/                epoch/format timestamp
├─ today-date/               date in the English and Tamil calendars
├─ decision-helper/          weigh a stalled decision
├─ password-generator/       passwords and passphrases, local
├─ random-number/            numbers and dice from the system RNG
├─ qr-generator/             QR codes from a bundled library
├─ secret-share/             AES-GCM messages, encrypted in the page
├─ splitter-local/           split a bill, no account, no server
├─ daily-planner/            a local task table, kept in the browser
├─ stock-portfolio-split/    holdings and allocation, split visually
├─ teach-me/                 ask a free AI chat to teach you something
├─ simon-game/               the memory sequence game
├─ pulli/                    a quiet dot-sheet loop drawing game
├─ privacy/index.html        shared privacy note
└─ assets/                   tokens, base, themes, a11y, shell, tool icons, favicons, tool themes, tool type
```

## Tool identity

`tools.json` is the source for each tool's icon, hue, favicon and page theme.
Run `npm install` once, then `npm run identity` after changing it. The
generated favicons, `assets/tool-tokens.css` and `assets/tool-themes.css` are
committed; the site itself has no build step. `npm run identity:check` and
`npm run check` run in CI.

## Run locally

```
python3 -m http.server 8080
# http://127.0.0.1:8080/
```

## Move rules

- One tool per folder: `/tool-name/`.
- Each tool is self-contained and works offline.
- The shell provides the bar, footer, palette and "All tools".
- The old `www.332321.xyz/w/<tool>/` paths redirect here after deployment.

## License

AGPL-3.0. See `LICENSE`.
