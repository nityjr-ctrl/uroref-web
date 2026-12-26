// Analytics privacy gate.
//
// Builds the site twice into a scratch folder (without and with a dummy PostHog key) and
// proves, in a real browser, that:
//   1. without a key no request goes to a PostHog host and no analytics library is fetched;
//   2. with a key only the allowlisted events and properties are sent, no query string or
//      hash from the address bar is in any payload, and nothing is written to cookies,
//      localStorage or sessionStorage;
//   3. Do Not Track switches it off;
//   4. the privacy notice says this website uses PostHog only in a build that does, and
//      describes the app's own usage counts in every build.
// Every non-local request is intercepted, so nothing leaves the machine.
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { chromium } from 'playwright';

const host = '127.0.0.1';
const scratch = path.resolve('node_modules/.cache/analytics-check');
const DUMMY_KEY = 'phc_test';
const SECRET = 'secret-text';
const FRAGMENT = 'frag';
const QUERY = `?q=${SECRET}#${FRAGMENT}`;

const EVENT_ALLOWLIST = new Set([
  '$pageview',
  '$feature_flag_called',
  'cta_click',
  'download_click',
  'ui_tap',
  'rage_tap',
  'scroll_depth',
  'page_engaged',
]);
const PROPERTY_ALLOWLIST = new Set([
  'path', 'cta_id', 'store', 'referrer_host', 'platform', 'time_bucket', 'is_weekend',
  'theme_mode', 'viewport_band', 'utm_source', 'utm_campaign', 'element_id', 'element_type',
  'tap_zone', 'tap_x_pct', 'tap_y_pct', 'scroll_y_pct', 'button_tone', 'list_index',
  'depth_pct', 'engaged_bucket', '$feature_flag', '$feature_flag_response',
  'token', 'distinct_id', '$session_id', '$process_person_profile', '$lib', '$lib_version', '$insert_id', '$time',
  '$current_url', '$pathname', '$host',
]);
const isAllowedProperty = (name) => PROPERTY_ALLOWLIST.has(name) || /^\$feature\/[a-z0-9][a-z0-9_-]{0,63}$/.test(name);
// PostHog drops events from automated browsers (HeadlessChrome in the user agent or its brands, navigator.webdriver). The check
// has to look like an ordinary visitor, otherwise it would pass without sending anything.
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const isPosthogHost = (hostname) => /(^|\.)posthog\.com$/i.test(hostname);

const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
};

const build = (name, key) => {
  const outDir = path.join(scratch, name);
  const env = { ...process.env, PUBLIC_UMAMI_SRC: '', PUBLIC_UMAMI_WEBSITE_ID: '', PUBLIC_POSTHOG_KEY: key };
  const astro = path.resolve('node_modules/astro/bin/astro.mjs');
  const built = spawnSync(process.execPath, [astro, 'build', '--outDir', outDir, '--silent'], { env, encoding: 'utf8' });
  if (built.status !== 0) throw new Error(`astro build (${name}) failed:\n${built.stdout}\n${built.stderr}`);
  const injected = spawnSync(process.execPath, [path.resolve('scripts/inject-analytics.mjs'), outDir], { env, encoding: 'utf8' });
  if (injected.status !== 0) throw new Error(`inject-analytics (${name}) failed:\n${injected.stdout}\n${injected.stderr}`);
  return outDir;
};

const serve = async (root) => {
  const server = createServer(async (request, response) => {
    try {
      let relative = decodeURIComponent(new URL(request.url ?? '/', `http://${host}`).pathname).replace(/^\/+/, '');
      if (!relative || relative.endsWith('/')) relative += 'index.html';
      const target = path.resolve(root, relative);
      if (!target.startsWith(`${root}${path.sep}`)) {
        response.writeHead(403).end('Forbidden');
        return;
      }
      const candidates = path.extname(target) ? [target] : [path.join(target, 'index.html')];
      for (const candidate of candidates) {
        try {
          const body = await readFile(candidate);
          response.writeHead(200, { 'Content-Type': contentTypes[path.extname(candidate).toLowerCase()] ?? 'application/octet-stream' });
          response.end(body);
          return;
        } catch {}
      }
      response.writeHead(404).end('Not found');
    } catch {
      response.writeHead(404).end('Not found');
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, host, resolve);
  });
  return { server, origin: `http://${host}:${server.address().port}` };
};

// PostHog sends JSON, gzip ("compression=gzip-js") or form-encoded base64 ("data=...").
const decodeBody = (url, buffer) => {
  if (!buffer || !buffer.length) return '';
  const attempts = [
    () => gunzipSync(buffer).toString('utf8'),
    () => {
      const form = new URLSearchParams(buffer.toString('utf8'));
      const data = form.get('data');
      if (!data) throw new Error('no data field');
      return Buffer.from(data, 'base64').toString('utf8');
    },
    () => buffer.toString('utf8'),
  ];
  if (!/compression=gzip/.test(url)) attempts.push(attempts.shift());
  for (const attempt of attempts) {
    try {
      const text = attempt();
      JSON.parse(text);
      return text;
    } catch {}
  }
  throw new Error(`Could not decode a PostHog request body sent to ${url}`);
};

// Routes every request: local ones continue, PostHog ones are recorded and answered
// locally, anything else (fonts, app stores) is aborted.
const instrument = async (context, origin) => {
  const posthogRequests = [];
  const scripts = [];
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) {
      if (request.resourceType() === 'script') scripts.push(url.pathname);
      await route.continue();
      return;
    }
    if (isPosthogHost(url.hostname)) {
      posthogRequests.push({ url: request.url(), hostname: url.hostname, pathname: url.pathname, body: request.postDataBuffer() });
      const body = url.pathname.startsWith('/flags')
        ? JSON.stringify({ featureFlags: {}, featureFlagPayloads: {} })
        : '{"status":1}';
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body });
      return;
    }
    await route.abort();
  });
  // Count the click, but stay on the page.
  await context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true });
    Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined, configurable: true });
    document.addEventListener('click', (event) => event.preventDefault());
  });
  return { posthogRequests, scripts };
};

const storageState = async (page, context) => ({
  cookies: (await context.cookies()).map((cookie) => cookie.name),
  documentCookie: await page.evaluate(() => document.cookie),
  local: await page.evaluate(() => Object.keys(window.localStorage)),
  session: await page.evaluate(() => Object.keys(window.sessionStorage)),
});

// The privacy notice covers this website and the app. The app always describes its own use of
// PostHog, in parts marked data-app-usage-notice, so what the notice says about the website is
// read without those parts.
const websiteNotice = (page) => page.locator('main').evaluate((main) => {
  const copy = main.cloneNode(true);
  for (const part of copy.querySelectorAll('[data-app-usage-notice]')) part.remove();
  return copy.textContent ?? '';
});
const appNotice = async (page) => (await page.locator('main [data-app-usage-notice]').allInnerTexts()).join('\n');

const visit = async (context, origin, route, clicks) => {
  const page = await context.newPage();
  await page.goto(`${origin}${route}${QUERY}`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  for (const selector of clicks) {
    await page.locator(selector).first().click({ force: true, noWaitAfter: true });
  }
  // PostHog batches for up to three seconds before sending.
  await page.waitForTimeout(5000);
  return page;
};

const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

let browser;
const servers = [];
try {
  await rm(scratch, { recursive: true, force: true });
  const noKeyDir = build('no-key', '');
  const withKeyDir = build('with-key', DUMMY_KEY);
  browser = await chromium.launch({ headless: true });

  // ── 1. No key ────────────────────────────────────────────────────────────────
  {
    const { server, origin } = await serve(noKeyDir);
    servers.push(server);
    const context = await browser.newContext({ userAgent: USER_AGENT });
    const { posthogRequests, scripts } = await instrument(context, origin);
    const home = await visit(context, origin, '/', ['[data-analytics-id="home-hero-app-store"]']);
    const app = await visit(context, origin, '/app/', ['[data-analytics-id="app-page-app-store"]']);
    const privacy = await visit(context, origin, '/privacy/', []);
    expect(posthogRequests.length === 0, `no key: ${posthogRequests.length} request(s) reached a PostHog host`);
    expect(!scripts.some((script) => /module\.slim|posthog/i.test(script)), `no key: the PostHog library was fetched (${scripts.join(', ')})`);
    for (const [name, page] of [['/', home], ['/app/', app], ['/privacy/', privacy]]) {
      expect(await page.locator('meta[name="uroref-analytics"]').count() === 0, `no key: ${name} carries the analytics marker`);
    }
    expect(!/PostHog/i.test(await websiteNotice(privacy)), 'no key: the privacy notice says this website uses PostHog although it is not running');
    expect(/PostHog/.test(await appNotice(privacy)), 'no key: the privacy notice does not describe the usage counts the app sends to PostHog');
    const state = await storageState(app, context);
    expect(state.cookies.length === 0 && !state.documentCookie, `no key: cookies were set (${state.cookies.join(', ')})`);
    await context.close();
    console.log('No key: zero PostHog requests, library not fetched, no cookies.');
  }

  // ── 2. Dummy key ─────────────────────────────────────────────────────────────
  {
    const { server, origin } = await serve(withKeyDir);
    servers.push(server);
    const context = await browser.newContext({ userAgent: USER_AGENT });
    const { posthogRequests } = await instrument(context, origin);
    const pages = [
      // A store link, a plain CTA and an untagged link (which must not be counted).
      await visit(context, origin, '/app/', ['[data-analytics-id="app-page-app-store"]', '[data-analytics-id="nav-get-app"]', '.site-footer a[href="/privacy/"]']),
      await visit(context, origin, '/', ['[data-analytics-id="home-hero-google-play"]']),
      await visit(context, origin, '/privacy/', []),
    ];

    expect(posthogRequests.length > 0, 'with key: nothing was sent, so the allowlist was not exercised');
    const events = [];
    for (const request of posthogRequests) {
      expect(request.hostname === 'eu.i.posthog.com', `with key: request to unexpected host ${request.hostname}${request.pathname}`);
      expect(!request.url.includes(SECRET) && !request.url.includes(`#${FRAGMENT}`), `with key: query text leaked into a request URL: ${request.url}`);
      const text = decodeBody(request.url, request.body);
      if (!text) continue;
      expect(!text.includes(SECRET), `with key: the query string leaked into a payload sent to ${request.pathname}`);
      expect(!text.includes(`#${FRAGMENT}`) && !text.includes('?q='), `with key: a hash or query leaked into a payload sent to ${request.pathname}`);
      if (request.pathname.startsWith('/flags')) continue;
      const parsed = JSON.parse(text);
      events.push(...(Array.isArray(parsed) ? parsed : Array.isArray(parsed.batch) ? parsed.batch : [parsed]));
    }

    for (const event of events) {
      expect(EVENT_ALLOWLIST.has(event.event), `with key: event "${event.event}" is not on the allowlist`);
      for (const name of Object.keys(event.properties ?? {})) {
        expect(isAllowedProperty(name), `with key: property "${name}" on ${event.event} is not on the allowlist`);
      }
      for (const field of ['$set', '$set_once', '$unset']) {
        expect(event[field] === undefined && event.properties?.[field] === undefined, `with key: ${event.event} carries ${field}`);
      }
      const properties = event.properties ?? {};
      expect(properties.token === DUMMY_KEY, `with key: ${event.event} has an unexpected token`);
      expect(properties.platform === 'webpage', `with key: ${event.event} missing platform=webpage`);
      expect(['day_08_17', 'evening_17_22', 'night_22_08'].includes(properties.time_bucket), `with key: ${event.event} invalid time_bucket`);
      expect(typeof properties.$session_id === 'string' && properties.$session_id.length > 0, `with key: ${event.event} missing $session_id`);
      expect(/^\/[a-z0-9/_-]*$/i.test(properties.path ?? ''), `with key: ${event.event} path is not a bare path: ${properties.path}`);
      expect(properties.$pathname === properties.path, `with key: ${event.event} $pathname differs from path`);
      expect(properties.$current_url === `${origin}${properties.path}`, `with key: ${event.event} $current_url is not origin + path: ${properties.$current_url}`);
    }

    const seen = [...new Set(events.map((event) => `${event.event}:${event.properties?.path}:${event.properties?.cta_id ?? event.properties?.element_id ?? ''}`))].sort();
    for (const required of [
      '$pageview:/app/:',
      '$pageview:/:',
      '$pageview:/privacy/:',
      'cta_click:/app/:nav-get-app',
      'download_click:/:home-hero-google-play',
      'download_click:/app/:app-page-app-store',
      'ui_tap:/app/:app-page-app-store',
      'ui_tap:/app/:nav-get-app',
      'ui_tap:/:home-hero-google-play',
    ]) {
      expect(seen.includes(required), `with key: missing expected event ${required} in ${JSON.stringify(seen)}`);
    }
    const uiTaps = events.filter((event) => event.event === 'ui_tap');
    expect(uiTaps.length >= 4, `with key: expected >=4 ui_tap events (including untagged footer privacy link), saw ${uiTaps.length}`);
    for (const tap of uiTaps) {
      expect(typeof tap.properties?.tap_zone === 'string', 'ui_tap missing tap_zone');
      expect(typeof tap.properties?.tap_x_pct === 'number', 'ui_tap missing tap_x_pct');
      expect(typeof tap.properties?.tap_y_pct === 'number', 'ui_tap missing tap_y_pct');
      expect(typeof tap.properties?.button_tone === 'string', 'ui_tap missing button_tone');
      expect(['dark', 'light'].includes(tap.properties?.theme_mode), 'ui_tap missing theme_mode');
    }
    const downloadPlay = events.find((event) => event.event === 'download_click' && event.properties?.cta_id === 'home-hero-google-play');
    expect(downloadPlay?.properties?.store === 'android', `download_click store expected android, got ${downloadPlay?.properties?.store}`);
    expect(!events.some((event) => (event.event === 'cta_click' || event.event === 'download_click') && event.properties?.path === '/app/' && !['app-page-app-store', 'nav-get-app'].includes(event.properties?.cta_id)), 'untagged link fired cta_click');

    for (const page of pages) {
      const state = await storageState(page, context);
      expect(state.cookies.length === 0 && !state.documentCookie, `with key: cookies were set (${state.cookies.join(', ')} ${state.documentCookie})`);
      expect(state.local.length === 0, `with key: localStorage was written (${state.local.join(', ')})`);
      expect(state.session.length === 0, `with key: sessionStorage was written (${state.session.join(', ')})`);
    }
    expect(/PostHog/.test(await websiteNotice(pages[2])), 'with key: the privacy notice does not describe the PostHog measurement that is running');
    expect(/PostHog/.test(await appNotice(pages[2])), 'with key: the privacy notice does not describe the usage counts the app sends to PostHog');
    await context.close();
    console.log(`Dummy key: ${posthogRequests.length} intercepted request(s), ${events.length} event(s): ${seen.join(' | ')}`);
  }

  // ── 3. Dummy key with Do Not Track ───────────────────────────────────────────
  {
    const { server, origin } = await serve(withKeyDir);
    servers.push(server);
    const context = await browser.newContext({ userAgent: USER_AGENT });
    const { posthogRequests, scripts } = await instrument(context, origin);
    await context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1', configurable: true });
    });
    await visit(context, origin, '/app/', ['[data-analytics-id="app-page-app-store"]']);
    expect(posthogRequests.length === 0, `Do Not Track: ${posthogRequests.length} request(s) reached a PostHog host`);
    expect(!scripts.some((script) => /module\.slim/i.test(script)), 'Do Not Track: the PostHog library was still fetched');
    await context.close();
    console.log('Dummy key with Do Not Track: zero PostHog requests.');
  }
} finally {
  await browser?.close();
  for (const server of servers) await new Promise((resolve) => server.close(resolve));
  await rm(scratch, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`Analytics privacy check failed:\n- ${[...new Set(failures)].join('\n- ')}`);
  process.exit(1);
}
console.log('Analytics privacy check passed.');
