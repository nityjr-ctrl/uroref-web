// The homepage and /about/ are static files in public/, so they never pass through
// src/layouts/Base.astro. Copy the structured data from the built /app/ page into them, so the
// facts about UroRef are written once, in src/data/schema.ts.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const distDir = resolve(process.argv[2] ?? 'dist');
const placeholder = '<!-- structured-data -->';
const wanted = { 'index.html': ['Organization', 'WebSite', 'MobileApplication'], 'about/index.html': ['Organization', 'WebSite'] };

const reference = await readFile(resolve(distDir, 'app/index.html'), 'utf8');
const blocks = new Map();
for (const [tag, json] of reference.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
  blocks.set(JSON.parse(json)['@type'], tag);
}

for (const [page, types] of Object.entries(wanted)) {
  const missing = types.filter((type) => !blocks.has(type));
  if (missing.length) throw new Error(`Structured data missing from the built /app/ page: ${missing.join(', ')}`);
  const path = resolve(distDir, page);
  const html = await readFile(path, 'utf8');
  if (!html.includes(placeholder)) throw new Error(`Missing ${placeholder} in ${page}`);
  await writeFile(path, html.replace(placeholder, () => types.map((type) => blocks.get(type)).join('\n')), 'utf8');
  console.log(`Injected structured data into dist/${page}: ${types.join(', ')}`);
}
