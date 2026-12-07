#!/usr/bin/env node
/**
 * Live SEO check of the production site (or any origin serving the build).
 *
 *   npm run seo:live                         # https://eyfayapi.net
 *   node scripts/check-live-seo.mjs --base http://localhost:4323
 *
 * Read-only: GET requests without following redirects. Fails (exit 1) when an
 * indexing signal regresses; prints an inventory table either way.
 *   - host variants (http, www) answer 301 to https://eyfayapi.net/ (live only)
 *   - robots.txt allows crawling and names the sitemap
 *   - every sitemap URL: 200, no noindex (meta or X-Robots-Tag), self canonical
 *   - legacy / retired URLs: redirect documents (meta refresh + canonical to the
 *     target), never noindex
 *   - placeholder project pages: "noindex, follow" (intentional, owner-gated)
 *   - an unknown path answers 404
 */
const args = process.argv.slice(2);
const baseArg = args.includes('--base') ? args[args.indexOf('--base') + 1] : undefined;
const base = (baseArg ?? 'https://eyfayapi.net').replace(/\/$/, '');
const PROD = 'https://eyfayapi.net';
const live = base === PROD;

const failures = [];
const rows = [];
const fail = (msg) => failures.push(msg);
const attr = (html, re) => html.match(re)?.[1] ?? null;

async function get(url) {
  const res = await fetch(url, { redirect: 'manual', headers: { 'user-agent': 'eyfa-seo-check' } });
  const html = (res.headers.get('content-type') ?? '').includes('html') ? await res.text() : '';
  return {
    status: res.status,
    location: res.headers.get('location'),
    xRobots: res.headers.get('x-robots-tag'),
    robots: attr(html, /<meta name="robots" content="([^"]*)"/),
    canonical: attr(html, /<link rel="canonical" href="([^"]*)"/),
    refresh: attr(html, /<meta http-equiv="refresh" content="0; url=([^"]*)"/),
    html,
  };
}

function record(path, r, intended, issue = '') {
  rows.push({
    path,
    status: r.status,
    to: r.location ?? r.refresh ?? '',
    robots: r.robots ?? r.xRobots ?? '',
    canonical: r.canonical ?? '',
    intended,
    issue,
  });
  if (issue) fail(`${path}: ${issue}`);
}

// 1. Host and protocol variants (only meaningful against production).
if (live) {
  for (const variant of [
    'http://eyfayapi.net/',
    'https://www.eyfayapi.net/',
    'http://www.eyfayapi.net/',
  ]) {
    const r = await get(variant);
    record(
      variant,
      r,
      '301 → https://eyfayapi.net/',
      r.status === 301 && r.location === `${PROD}/` ? '' : `expected 301 → ${PROD}/`,
    );
  }
}

// 2. robots.txt
{
  const res = await fetch(`${base}/robots.txt`);
  const body = await res.text();
  const ok =
    res.status === 200 &&
    !/^Disallow:\s*\/\s*$/m.test(body) &&
    body.includes(`Sitemap: ${PROD}/sitemap-index.xml`);
  rows.push({
    path: '/robots.txt',
    status: res.status,
    to: '',
    robots: '',
    canonical: '',
    intended: 'allow + sitemap',
    issue: ok ? '' : 'robots.txt blocks or lacks sitemap',
  });
  if (!ok) fail('robots.txt blocks crawling or lacks the Sitemap line');
}

// 3. Sitemap URLs = canonical, indexable 200 pages.
const index = await (await fetch(`${base}/sitemap-index.xml`)).text();
const sitemapUrls = [];
for (const [, loc] of index.matchAll(/<loc>([^<]+)<\/loc>/g)) {
  const xml = await (await fetch(loc.replace(PROD, base))).text();
  for (const [, u] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) sitemapUrls.push(u);
}
if (sitemapUrls.length === 0) fail('sitemap lists no URLs');
for (const url of sitemapUrls) {
  const path = url.replace(PROD, '');
  const r = await get(base + path);
  const issue =
    r.status !== 200
      ? `status ${r.status}`
      : r.robots || r.xRobots
        ? `robots "${r.robots ?? r.xRobots}" on a sitemap URL`
        : r.canonical !== url
          ? `canonical ${r.canonical} ≠ ${url}`
          : r.refresh
            ? 'sitemap URL is a redirect document'
            : '';
  record(path, r, 'index (sitemap)', issue);
}

// 4. Legacy and retired URLs: plain redirect documents.
const REDIRECTS = {
  '/index.html': null, // the homepage file itself: 200, canonical → /
  '/anaEkran.html': '/',
  '/about.html': '/hakkimizda/',
  '/projeler.html': '/projeler/',
  '/faaliyet.html': '/hakkimizda/',
  '/faaliyetler/': '/hakkimizda/',
  '/faaliyetlerimiz/': '/hakkimizda/',
};
for (const [path, to] of Object.entries(REDIRECTS)) {
  const r = await get(base + path);
  if (to === null) {
    record(
      path,
      r,
      'duplicate → canonical /',
      r.status === 200 && r.canonical === `${PROD}/` ? '' : 'expected 200 with canonical /',
    );
    continue;
  }
  const issue =
    r.status !== 200 || r.refresh !== to
      ? `expected redirect document → ${to}`
      : r.canonical !== PROD + to
        ? `canonical ${r.canonical} ≠ ${PROD + to}`
        : r.robots || r.xRobots
          ? `redirect document carries robots "${r.robots ?? r.xRobots}"`
          : '';
  record(path, r, `redirect → ${to}`, issue);
}

// 5. Trailing-slash variant of a section (GitHub Pages: 301 to the directory;
//    `astro preview` does not redirect, so this is checked live only).
if (live) {
  const r = await get(`${base}/hakkimizda`);
  record(
    '/hakkimizda',
    r,
    '301 → /hakkimizda/',
    r.status === 301 && /\/hakkimizda\/$/.test(r.location ?? '')
      ? ''
      : 'expected 301 to the trailing-slash URL',
  );
}

// 6. Placeholder project pages: intentionally noindex (owner has not confirmed names).
const projectsHtml = (await get(`${base}/projeler/`)).html;
const projectPaths = [
  ...new Set([...projectsHtml.matchAll(/href="(\/projeler\/proje-\d+\/)"/g)].map((m) => m[1])),
];
for (const path of projectPaths) {
  const r = await get(base + path);
  const issue =
    r.status !== 200
      ? `status ${r.status}`
      : r.robots !== 'noindex, follow' && !sitemapUrls.includes(PROD + path)
        ? `robots "${r.robots}" but not in the sitemap`
        : '';
  record(path, r, r.robots ? 'noindex, follow (intentional)' : 'index', issue);
}

// 7. Unknown paths are real 404s (no soft 404).
{
  const r = await get(`${base}/bu-sayfa-yok-seo-check/`);
  record(
    '/bu-sayfa-yok-seo-check/',
    r,
    '404',
    r.status === 404 ? '' : `expected 404, got ${r.status}`,
  );
}

console.table(rows);
if (failures.length) {
  console.error(`\n${failures.length} SEO check(s) failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nAll live SEO checks passed for ${base} (${rows.length} URLs).`);
