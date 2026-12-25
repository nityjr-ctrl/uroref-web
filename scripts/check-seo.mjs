// Search basics for every indexable page in dist: a unique title and description, a canonical
// that is the page's own final address, structured data that parses, and a sitemap that lists
// exactly those pages.
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve('dist');
const site = 'https://uroref.com';
// Reachable but deliberately not in the sitemap.
const unlisted = new Set(['404.html']);
const errors = [];

const walk = async (dir) => (await Promise.all((await readdir(dir, { withFileTypes: true })).map((entry) => {
  const target = path.join(dir, entry.name);
  return entry.isDirectory() ? walk(target) : [target];
}))).flat();

const pages = (await walk(root)).filter((file) => file.endsWith('.html')).map((file) => path.relative(root, file).replaceAll('\\', '/'));
const seen = { title: new Map(), description: new Map() };
const indexable = new Set();

for (const page of pages) {
  const html = await readFile(path.join(root, page), 'utf8');
  if (/<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html) || unlisted.has(page)) continue;

  const url = `${site}/${page.replace(/index\.html$/, '')}`;
  indexable.add(url);
  const head = html.slice(0, html.search(/<\/head>/i));
  const found = {
    title: head.match(/<title>([^<]+)<\/title>/i)?.[1].trim(),
    description: head.match(/<meta\s+name="description"\s+content="([^"]+)"/i)?.[1].trim(),
  };
  for (const [kind, value] of Object.entries(found)) {
    if (!value) errors.push(`${page}: missing ${kind}`);
    else if (seen[kind].has(value)) errors.push(`${page}: same ${kind} as ${seen[kind].get(value)}`);
    else seen[kind].set(value, page);
  }

  const canonicals = [...head.matchAll(/<link\s+rel="canonical"\s+href="([^"]+)"/gi)].map((match) => match[1]);
  if (canonicals.length !== 1 || canonicals[0] !== url) errors.push(`${page}: canonical is ${canonicals.join(', ') || 'missing'}, expected ${url}`);

  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (!blocks.length) errors.push(`${page}: no structured data`);
  for (const [, json] of blocks) {
    try {
      if (!JSON.parse(json)['@type']) errors.push(`${page}: structured data without @type`);
    } catch (error) {
      errors.push(`${page}: structured data does not parse (${error.message})`);
    }
  }
}

const listed = new Set([...(await readFile(path.join(root, 'sitemap-0.xml'), 'utf8')).matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]));
for (const url of indexable) if (!listed.has(url)) errors.push(`sitemap: missing ${url}`);
for (const url of listed) if (!indexable.has(url)) errors.push(`sitemap: lists ${url}, which is not an indexable page`);

if (errors.length) {
  console.error(`SEO check failed with ${errors.length} issue(s):\n${errors.map((error) => `- ${error}`).join('\n')}`);
  process.exit(1);
}
console.log(`SEO check passed: ${indexable.size} indexable pages, all in the sitemap.`);
