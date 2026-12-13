import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const problems = [];
const pages = [];

const spritePath = path.join(root, 'assets', 'tool-icons.svg');
const sprite = fs.existsSync(spritePath) ? fs.readFileSync(spritePath, 'utf8') : '';
if (!sprite) problems.push('missing assets/tool-icons.svg');

const manifestPath = path.join(root, 'tools.json');
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;
if (!manifest) problems.push('missing tools.json');

function pngSize(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.name.endsWith('.html')) out.push(full);
  }
  return out;
}

function textOf(html) {
  let out = '';
  let inTag = false;
  for (const ch of html) {
    if (ch === '<') inTag = true;
    else if (ch === '>') inTag = false;
    else if (!inTag) out += ch;
  }
  return out.trim();
}

function rel(f) {
  return path.relative(root, f).split(path.sep).join('/');
}

/* Paths the site serves from the edge rather than from this repository.
   /e.js is the first-party usage counter: a Worker route answers it on each
   host, so there is no file to find here and none should be added. */
const SERVED_AT_THE_EDGE = new Set(['/e.js']);

function resolveLocal(file, url) {
  const clean = url.split('#')[0].split('?')[0];
  if (!clean || clean.startsWith('http') || clean.startsWith('mailto:') || clean.startsWith('tel:')) return null;
  if (SERVED_AT_THE_EDGE.has(clean)) return null;
  let target = clean.startsWith('/') ? path.join(root, clean) : path.resolve(path.dirname(file), clean);
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
  return target;
}

for (const file of walk(root)) {
  const html = fs.readFileSync(file, 'utf8');
  const page = rel(file);
  pages.push(page);

  if (!/<title>\s*\S[\s\S]*?<\/title>/i.test(html)) problems.push(`${page}: missing title`);
  if (!/<html[^>]*\slang=/i.test(html)) problems.push(`${page}: missing lang`);
  if (!/<meta[^>]+name="description"[^>]+content="[^"]+"/i.test(html)) problems.push(`${page}: missing meta description`);

  const h1 = [...html.matchAll(/<h1\b/gi)].length;
  if (h1 !== 1) problems.push(`${page}: expected one h1, found ${h1}`);

  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) problems.push(`${page}: duplicate id "${id}"`);
    seen.add(id);
  }

  for (const m of html.matchAll(/<a\b[^>]*href="([^"]+)"/gi)) {
    const target = resolveLocal(file, m[1]);
    if (target && !fs.existsSync(target)) problems.push(`${page}: broken link ${m[1]}`);
  }
  for (const m of html.matchAll(/<link\b[^>]*href="([^"]+\.css)"/gi)) {
    if (/^https?:/i.test(m[1])) problems.push(`${page}: external stylesheet ${m[1]}`);
    const target = resolveLocal(file, m[1]);
    if (target && !fs.existsSync(target)) problems.push(`${page}: missing stylesheet ${m[1]}`);
  }
  for (const m of html.matchAll(/<script\b[^>]*src="([^"]+)"/gi)) {
    if (/^https?:/i.test(m[1])) problems.push(`${page}: external script ${m[1]}`);
    const target = resolveLocal(file, m[1]);
    if (target && !fs.existsSync(target)) problems.push(`${page}: missing script ${m[1]}`);
  }
  for (const m of html.matchAll(/<img\b([^>]*)>/gi)) {
    if (!/\salt\s*=/i.test(m[1])) problems.push(`${page}: image without alt`);
    const src = (m[1].match(/src="([^"]+)"/i) || [])[1];
    if (src && !/^https?:/i.test(src)) {
      const target = resolveLocal(file, src);
      if (target && !fs.existsSync(target)) problems.push(`${page}: missing image ${src}`);
    }
  }
  for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
    const name = /aria-label="[^"]+"|title="[^"]+"/i.test(m[1]) || textOf(m[2]);
    if (!name) problems.push(`${page}: button without a name`);
  }
  if (/<script[^>]+(?:goatcounter|posthog|plausible|gtag|analytics)/i.test(html)) {
    problems.push(`${page}: analytics script found`);
  }
  for (const m of html.matchAll(/<use\b[^>]*href="\/assets\/tool-icons\.svg#([^"]+)"/gi)) {
    if (!sprite.includes(`id="${m[1]}"`)) problems.push(`${page}: missing icon symbol ${m[1]}`);
  }
}

if (!fs.existsSync(path.join(root, 'index.html'))) problems.push('missing root index.html');

if (manifest) {
  const favDir = path.join(root, 'assets', 'favicons');
  const tokensPath = path.join(root, 'assets', 'tool-tokens.css');
  const tokens = fs.existsSync(tokensPath) ? fs.readFileSync(tokensPath, 'utf8') : '';
  if (!tokens) problems.push('missing assets/tool-tokens.css');

  const entries = [
    { slug: 'tools', page: 'index.html' },
    { slug: 'tools', page: 'privacy/index.html' },
    ...manifest.tools.map((tool) => ({ slug: tool.slug, page: `${tool.slug}/index.html`, tool })),
  ];

  for (const entry of entries) {
    const pagePath = path.join(root, entry.page);
    if (!fs.existsSync(pagePath)) {
      problems.push(`identity: missing page ${entry.page}`);
      continue;
    }
    const html = fs.readFileSync(pagePath, 'utf8');
    if (!html.includes(`/assets/favicons/${entry.slug}.svg`)) {
      problems.push(`${entry.page}: missing ${entry.slug} favicon block`);
    }
    if (!html.includes('/assets/tool-tokens.css')) {
      problems.push(`${entry.page}: missing tool tokens`);
    }
    if (entry.tool && !html.includes('/assets/tool-themes.css')) {
      problems.push(`${entry.page}: missing tool themes`);
    }
    if (!html.includes('name="apple-mobile-web-app-title"')) {
      problems.push(`${entry.page}: missing apple mobile title`);
    }
    if (entry.tool && !new RegExp(`data-tool="${entry.slug}"`).test(html)) {
      problems.push(`${entry.page}: missing data-tool="${entry.slug}"`);
    }
    if (entry.tool && !tokens.includes(`[data-tool="${entry.slug}"]`)) {
      problems.push(`tool-tokens.css: missing ${entry.slug}`);
    }

    for (const suffix of ['.svg', '-32.png', '-48.png', '-180.png', '-mask.svg']) {
      const file = path.join(favDir, `${entry.slug}${suffix}`);
      if (!fs.existsSync(file)) problems.push(`${entry.page}: missing assets/favicons/${entry.slug}${suffix}`);
    }
    for (const [suffix, expected] of [['-32.png', 32], ['-48.png', 48], ['-180.png', 180]]) {
      const file = path.join(favDir, `${entry.slug}${suffix}`);
      if (!fs.existsSync(file)) continue;
      const size = pngSize(file);
      if (!size) problems.push(`${entry.page}: ${suffix} is not a PNG`);
      else if (size.width !== expected || size.height !== expected) {
        problems.push(`${entry.page}: ${suffix} is ${size.width}x${size.height}, expected ${expected}x${expected}`);
      }
    }
  }
}

if (problems.length) {
  console.error(`${problems.length} problem(s):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`Static checks passed: ${pages.length} pages, ${pages.join(', ')}`);
