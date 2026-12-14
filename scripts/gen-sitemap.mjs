#!/usr/bin/env node
/**
 * Generate sitemap.xml for tools.332321.xyz from tools.json.
 *
 * tools.json is the manifest the index page renders from, so it is the only
 * place that knows which tools exist. Deriving the sitemap from it means a new
 * tool cannot ship without appearing in the sitemap, and a removed tool cannot
 * linger there as a 404.
 *
 * A tool listed in tools.json but missing on disk is an error, not a skip: the
 * sitemap must never advertise a page that does not exist.
 *
 * Usage:
 *   node scripts/gen-sitemap.mjs           write sitemap.xml
 *   node scripts/gen-sitemap.mjs --check   exit 1 if sitemap.xml is stale
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE_URL = 'https://tools.332321.xyz';
const SITEMAP_PATH = path.join(ROOT, 'sitemap.xml');
const MANIFEST_PATH = path.join(ROOT, 'tools.json');

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
if (!Array.isArray(manifest.tools) || manifest.tools.length === 0) {
    throw new Error('tools.json has no tools array');
}

const routes = [''];
for (const tool of manifest.tools) {
    if (!tool.slug) throw new Error(`tool without slug in tools.json: ${JSON.stringify(tool)}`);
    if (!fs.existsSync(path.join(ROOT, tool.slug, 'index.html'))) {
        throw new Error(`tools.json lists "${tool.slug}" but ${tool.slug}/index.html does not exist`);
    }
    routes.push(`${tool.slug}/`);
}
if (fs.existsSync(path.join(ROOT, 'privacy', 'index.html'))) routes.push('privacy/');

/** Last commit date for a page, falling back to mtime.
 *
 * %ad with --date=short is rendered in the local timezone, so the same commit
 * gets yesterday's date on one machine and today's on another -- CI runs in UTC
 * and a laptop in IST, and the two disagreed on every commit made before 05:30.
 * The commit timestamp is read as an epoch and formatted in UTC instead, which
 * is the same answer everywhere.
 */
function lastmod(route) {
    const file = route === '' ? 'index.html' : path.posix.join(route, 'index.html');
    try {
        const out = execFileSync(
            'git',
            ['log', '-1', '--format=%ct', '--', file],
            { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
        ).trim();
        if (/^\d+$/.test(out)) return new Date(Number(out) * 1000).toISOString().slice(0, 10);
    } catch {
        /* not in git yet */
    }
    return fs.statSync(path.join(ROOT, file)).mtime.toISOString().slice(0, 10);
}

const entries = routes.map((route) => {
    const url = `${BASE_URL}/${route}`;
    const priority = route === '' ? '1.0' : '0.7';
    return [
        '  <url>',
        `    <loc>${url}</loc>`,
        `    <lastmod>${lastmod(route)}</lastmod>`,
        `    <priority>${priority}</priority>`,
        '  </url>',
    ].join('\n');
});

const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entries.join('\n'),
    '</urlset>',
    '',
].join('\n');

const current = fs.existsSync(SITEMAP_PATH) ? fs.readFileSync(SITEMAP_PATH, 'utf8') : '';

if (process.argv.includes('--check')) {
    if (current !== xml) {
        console.error('sitemap.xml is stale — run: node scripts/gen-sitemap.mjs');
        process.exit(1);
    }
    console.log(`sitemap.xml is current (${routes.length} URLs)`);
} else {
    fs.writeFileSync(SITEMAP_PATH, xml);
    console.log(`wrote sitemap.xml (${routes.length} URLs)`);
}
