// The homepage and /about are static files in public/, so they never pass through
// src/layouts/Base.astro. When the build was made with PUBLIC_POSTHOG_KEY, copy the bundled
// analytics script tag from a Base-layout page into them. Without the key nothing is added.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const distDir = resolve(process.argv[2] ?? 'dist');
const referencePage = resolve(distDir, 'privacy/index.html');
const staticPages = ['index.html', 'about/index.html'].map((page) => resolve(distDir, page));

const marker = /<meta\s+name="uroref-analytics"\s+content="posthog-cookieless"\s*\/?>/;
const scriptTag = /<script type="module" src="\/_astro\/Analytics\.astro[^"]*\.js"><\/script>/;

const reference = await readFile(referencePage, 'utf8');
if (!marker.test(reference)) {
  console.log('Analytics key not set at build time: static pages left without analytics.');
  process.exit(0);
}

const tag = reference.match(scriptTag)?.[0];
if (!tag) {
  throw new Error(`Analytics is enabled but its script tag was not found in ${referencePage}`);
}

for (const page of staticPages) {
  const html = await readFile(page, 'utf8');
  if (scriptTag.test(html)) continue;
  if (!/<\/head>/i.test(html)) throw new Error(`No </head> in ${page}`);
  await writeFile(page, html.replace(/<\/head>/i, `${tag}\n</head>`), 'utf8');
  console.log(`Injected analytics script into ${page}`);
}
