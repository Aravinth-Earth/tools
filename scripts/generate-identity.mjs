#!/usr/bin/env node
/**
 * Generate per-tool favicons, PNG fallbacks and identity tokens from tools.json.
 *
 *   node scripts/generate-identity.mjs           # write assets + page blocks
 *   node scripts/generate-identity.mjs --check   # fail if anything is stale
 *
 * The site stays static: generated files are committed.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { Resvg } from '@resvg/resvg-js';

const root = process.cwd();
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'tools.json'), 'utf8'));
const spritePath = path.join(root, 'assets', 'tool-icons.svg');
const sprite = fs.readFileSync(spritePath, 'utf8');
const check = process.argv.includes('--check');
const faviconDir = path.join(root, 'assets', 'favicons');
const tokensPath = path.join(root, 'assets', 'tool-tokens.css');
const START = '<!-- identity:start -->';
const END = '<!-- identity:end -->';

const symbols = new Map(
  [...sprite.matchAll(/<symbol\s+id="i-([^"]+)"[^>]*>([\s\S]*?)<\/symbol>/g)].map((m) => [m[1], m[2]]),
);

function hexToRgb(hex) {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
}

function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

function hslToRgb(h, s, l) {
  s /= 100;
  l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rgb = [0, 0, 0];
  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return rgb.map((v) => Math.round((v + m) * 255));
}

function luminance([r, g, b]) {
  return [r, g, b]
    .map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    })
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
}

function contrast(a, b) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function tileFor(tool) {
  const ink = hexToRgb(tool.ink);
  const whiteInk = luminance(ink) > 0.5;
  let best = null;
  for (let l = 40; l <= 72; l += 1) {
    const rgb = hslToRgb(tool.hue, 72, l);
    const ratio = contrast(rgb, ink);
    if (ratio >= 4.5) {
      if (
        best === null ||
        (whiteInk ? l < best.l : l > best.l)
      ) {
        best = { l, rgb, ratio };
      }
    }
  }
  if (!best) {
    for (let l = 40; l <= 72; l += 1) {
      const rgb = hslToRgb(tool.hue, 72, l);
      const ratio = contrast(rgb, ink);
      if (ratio >= 3 && (best === null || ratio > best.ratio)) best = { l, rgb, ratio };
    }
  }
  if (!best) throw new Error(`No readable tile for ${tool.slug}`);
  return best;
}

function faviconSvg(tool, tile) {
  const inner = symbols.get(tool.icon);
  if (!inner) throw new Error(`Missing sprite symbol i-${tool.icon}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="7" fill="${tile.hex}"/>
  <g transform="translate(4 4)" fill="none" stroke="${tool.ink}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${inner}</g>
</svg>
`;
}

function maskSvg(tool) {
  const inner = symbols.get(tool.icon);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>
`;
}

function blockFor(slug, tool, tile) {
  const base = `/assets/favicons/${slug}`;
  const title = tool.shortName.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  return `${START}
<link rel="stylesheet" href="/assets/tool-tokens.css">
<link rel="icon" type="image/svg+xml" href="${base}.svg">
<link rel="icon" type="image/png" sizes="32x32" href="${base}-32.png">
<link rel="icon" type="image/png" sizes="48x48" href="${base}-48.png">
<link rel="apple-touch-icon" sizes="180x180" href="${base}-180.png">
<link rel="mask-icon" href="${base}-mask.svg" color="${tile.hex}">
<meta name="apple-mobile-web-app-title" content="${title}">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f3eee3">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a0c10">
${END}`;
}

function pageFor(slug) {
  return path.join(root, slug, 'index.html');
}

function replaceBlock(html, block) {
  const pattern = new RegExp(`${START}[\\s\\S]*?${END}`);
  if (!pattern.test(html)) throw new Error('identity markers not found');
  return html.replace(pattern, block);
}

const entries = [
  { slug: 'tools', page: path.join(root, 'index.html'), tool: manifest.site },
  { slug: 'tools', page: path.join(root, 'privacy', 'index.html'), tool: manifest.site },
  ...manifest.tools.map((tool) => ({ slug: tool.slug, page: pageFor(tool.slug), tool })),
];

fs.mkdirSync(faviconDir, { recursive: true });

const problems = [];
const tiles = new Map();
for (const entry of entries) {
  const tile = tileFor(entry.tool);
  const tileHex = rgbToHex(tile.rgb);
  const svg = faviconSvg(entry.tool, { ...tile, hex: tileHex });
  const mask = maskSvg(entry.tool);
  const block = blockFor(entry.slug, entry.tool, { ...tile, hex: tileHex });
  tiles.set(entry.slug, { ...tile, hex: tileHex });
  const svgPath = path.join(faviconDir, `${entry.slug}.svg`);
  const maskPath = path.join(faviconDir, `${entry.slug}-mask.svg`);

  if (check) {
    if (!fs.existsSync(svgPath) || fs.readFileSync(svgPath, 'utf8') !== svg) problems.push(`stale ${svgPath}`);
    if (!fs.existsSync(maskPath) || fs.readFileSync(maskPath, 'utf8') !== mask) problems.push(`stale ${maskPath}`);
    const html = fs.readFileSync(entry.page, 'utf8');
    if (!html.includes(block)) problems.push(`stale identity block in ${path.relative(root, entry.page)}`);
  } else {
    fs.writeFileSync(svgPath, svg);
    fs.writeFileSync(maskPath, mask);
    const html = fs.readFileSync(entry.page, 'utf8');
    fs.writeFileSync(entry.page, replaceBlock(html, block));
  }

  for (const size of [32, 48, 180]) {
    const pngPath = path.join(faviconDir, `${entry.slug}-${size}.png`);
    if (check) {
      if (!fs.existsSync(pngPath)) problems.push(`missing ${pngPath}`);
      continue;
    }
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
    fs.writeFileSync(pngPath, png);
  }
}

const siteTile = tiles.get('tools');
const tokens = [
  '/* Generated by scripts/generate-identity.mjs. Do not edit. */',
  `:root { --tool-hue: ${manifest.site.hue}; --tool-ink: ${manifest.site.ink}; --tool-tile: ${siteTile.hex}; }`,
  ...manifest.tools.map((tool) => {
    const tile = tiles.get(tool.slug);
    return `[data-tool="${tool.slug}"] { --tool-hue: ${tool.hue}; --tool-ink: ${tool.ink}; --tool-tile: ${tile.hex}; }`;
  }),
  '',
].join('\n');

if (check) {
  if (!fs.existsSync(tokensPath) || fs.readFileSync(tokensPath, 'utf8') !== tokens) {
    problems.push('stale assets/tool-tokens.css');
  }
} else {
  fs.writeFileSync(tokensPath, tokens);
}

if (check && problems.length) {
  console.error(`${problems.length} stale identity asset(s):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

if (!check) {
  console.log(`Wrote ${entries.length} identity entries and ${entries.length * 3} PNGs.`);
}
