import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const html = await readFile(new URL('index.html', root), 'utf8');
const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];

test('page has one descriptive heading and canonical metadata', () => {
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
  assert.match(html, /<h1>[^<]*Android expense tracker/i);
  assert.equal(canonical, 'https://your-spendra.vercel.app/');
  assert.ok(html.includes(`property="og:url" content="${canonical}"`));
  assert.match(html, /<meta name="description" content="[^"]+"/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image"/);
  for (const name of ['twitter:title', 'twitter:description', 'twitter:image', 'twitter:image:alt']) {
    assert.ok(html.includes(`name="${name}" content="`), `Missing ${name}`);
  }
});

test('app structured data is valid and references existing assets', async () => {
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(json);
  const app = JSON.parse(json);
  assert.equal(app['@type'], 'SoftwareApplication');
  assert.equal(app.url, canonical);
  for (const asset of [app.image, ...app.screenshot]) {
    assert.ok(asset.startsWith(canonical));
    await access(new URL(asset.slice(canonical.length), root));
  }
});

test('sitemap lists the canonical page', async () => {
  const sitemap = await readFile(new URL('sitemap.xml', root), 'utf8');
  assert.ok(sitemap.includes(`<loc>${canonical}</loc>`));
  assert.match(sitemap, /xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/);
});

test('robots file allows crawling and points to the sitemap', async () => {
  const robots = await readFile(new URL('robots.txt', root), 'utf8');
  assert.match(robots, /User-agent: \*/i);
  assert.match(robots, /Allow: \//i);
  assert.ok(robots.includes(`Sitemap: ${canonical}sitemap.xml`));
});

test('images have alt text and headings include a third level', () => {
  for (const [img] of html.matchAll(/<img\b[^>]*>/g)) {
    assert.match(img, /\balt="[^"]+"/, `Missing descriptive alt text: ${img}`);
  }
  assert.match(html, /<h2\b/);
  assert.match(html, /<h3\b/);
});

test('in-page links have matching targets', () => {
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
  for (const [, target] of html.matchAll(/(?:href|xlink:href)="#([^"]+)"/g)) {
    assert.ok(ids.has(target), `Missing target: ${target}`);
  }
});
