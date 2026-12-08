import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const problems = [];
const pages = [];

const spritePath = path.join(root, 'assets', 'tool-icons.svg');
const sprite = fs.existsSync(spritePath) ? fs.readFileSync(spritePath, 'utf8') : '';
if (!sprite) problems.push('missing assets/tool-icons.svg');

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

function resolveLocal(file, url) {
  const clean = url.split('#')[0].split('?')[0];
  if (!clean || clean.startsWith('http') || clean.startsWith('mailto:') || clean.startsWith('tel:')) return null;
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

if (problems.length) {
  console.error(`${problems.length} problem(s):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`Static checks passed: ${pages.length} pages, ${pages.join(', ')}`);
