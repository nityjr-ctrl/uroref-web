// Privacy-safe, cookieless analytics, tap/position/colour telemetry, and A/B experiments for uroref.com.
//
// Contract (also stated in /privacy and enforced by scripts/check-analytics.mjs):
// - No key at build time: this module does nothing. posthog-js is never imported and no
//   request is made.
// - With a key: only the events in EVENT_ALLOWLIST leave the browser, carrying only
//   the properties in PROPERTY_ALLOWLIST (plus validated $feature/* flags). Everything else
//   PostHog would add is removed in `before_send`, so no query string, hash, search text
//   or free text can be sent.
// - Nothing is written to cookies, localStorage or sessionStorage (`persistence: 'memory'`),
//   so the random distinct_id and $session_id live in memory for the current page load only.
// - `identify` is never called. No session recording, autocapture, exception capture or
//   external script loading.

const POSTHOG_KEY = (import.meta.env.PUBLIC_POSTHOG_KEY ?? '').trim();
const POSTHOG_HOST = 'https://eu.i.posthog.com';

export const EVENT_ALLOWLIST = [
  '$pageview',
  '$feature_flag_called',
  'cta_click',
  'download_click',
  'ui_tap',
  'rage_tap',
  'scroll_depth',
  'page_engaged',
] as const;
type AnalyticsEvent = (typeof EVENT_ALLOWLIST)[number];

export const PROPERTY_ALLOWLIST = [
  'path',
  'cta_id',
  'store',
  'referrer_host',
  'platform',
  'time_bucket',
  'is_weekend',
  'theme_mode',
  'viewport_band',
  'utm_source',
  'utm_campaign',
  'element_id',
  'element_type',
  'tap_zone',
  'tap_x_pct',
  'tap_y_pct',
  'scroll_y_pct',
  'button_tone',
  'list_index',
  'depth_pct',
  'engaged_bucket',
  '$feature_flag',
  '$feature_flag_response',

  'token',
  'distinct_id',
  '$session_id',
  '$process_person_profile',
  '$lib',
  '$lib_version',
  '$insert_id',
  '$time',

  '$current_url',
  '$pathname',
  '$host',
] as const;

const CTA_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ELEMENT_ID_PATTERN = /^[a-z0-9][a-z0-9_:-]{0,63}$/;
const FLAG_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const FEATURE_PROP_PATTERN = /^\$feature\/[a-z0-9][a-z0-9_-]{0,63}$/;
const UTM_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const MAX_PATH_LENGTH = 200;

const TIME_BUCKETS = new Set(['day_08_17', 'evening_17_22', 'night_22_08']);
const VIEWPORT_BANDS = new Set(['phone_sm', 'phone', 'tablet', 'desktop']);
const THEME_MODES = new Set(['dark', 'light']);
const STORE_KINDS = new Set(['ios', 'android', 'pwa']);
const ELEMENT_TYPES = new Set(['button', 'link', 'cta', 'nav', 'accordion']);
const BUTTON_TONES = new Set(['teal', 'blue', 'red', 'amber', 'green', 'purple', 'dark', 'light', 'transparent']);
const DEPTH_VALUES = new Set([25, 50, 75, 100]);
const ENGAGED_BUCKETS = new Set(['15s', '60s']);
const TAP_ZONES = new Set([
  'top_left', 'top_center', 'top_right',
  'mid_left', 'mid_center', 'mid_right',
  'bot_left', 'bot_center', 'bot_right',
]);

let inMemorySessionId = '';
const getSessionId = () => {
  if (inMemorySessionId) return inMemorySessionId;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    inMemorySessionId = crypto.randomUUID();
  } else {
    const hex = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
    inMemorySessionId = `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-8${hex().slice(1)}-${hex()}${hex()}${hex()}`;
  }
  return inMemorySessionId;
};

const currentPath = () => window.location.pathname.slice(0, MAX_PATH_LENGTH);

const getTimeBucket = (date = new Date()) => {
  const h = date.getHours();
  if (h >= 8 && h < 17) return 'day_08_17';
  if (h >= 17 && h < 22) return 'evening_17_22';
  return 'night_22_08';
};

const getIsWeekend = (date = new Date()) => {
  const day = date.getDay();
  return day === 0 || day === 6;
};

const getViewportBand = () => {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1024;
  if (w < 400) return 'phone_sm';
  if (w < 768) return 'phone';
  if (w < 1024) return 'tablet';
  return 'desktop';
};

const getThemeMode = () => {
  try {
    const root = document.documentElement;
    if (root.classList.contains('light') || root.dataset.theme === 'light') return 'light';
    if (root.classList.contains('dark') || root.dataset.theme === 'dark') return 'dark';
    const bg = getComputedStyle(document.body || root).backgroundColor;
    const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(bg);
    if (m) {
      const lum = (Number(m[1]) * 299 + Number(m[2]) * 587 + Number(m[3]) * 114) / 1000;
      return lum >= 140 ? 'light' : 'dark';
    }
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
};

const readAllowedUtm = () => {
  const out: { utm_source?: string; utm_campaign?: string } = {};
  try {
    const params = new URLSearchParams(window.location.search);
    const src = (params.get('utm_source') ?? '').trim().toLowerCase();
    const cmp = (params.get('utm_campaign') ?? '').trim().toLowerCase();
    if (UTM_PATTERN.test(src)) out.utm_source = src;
    if (UTM_PATTERN.test(cmp)) out.utm_campaign = cmp;
  } catch {}
  return out;
};

// Hostname only, and only for arrivals from another site.
const referrerHost = () => {
  try {
    if (!document.referrer) return undefined;
    const host = new URL(document.referrer).hostname;
    return host && host !== window.location.hostname ? host : undefined;
  } catch {
    return undefined;
  }
};

const optedOut = () => {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };
  const dnt = nav.doNotTrack ?? (window as Window & { doNotTrack?: string }).doNotTrack ?? nav.msDoNotTrack;
  return dnt === '1' || dnt === 'yes' || nav.globalPrivacyControl === true;
};

const classifyTone = (el: HTMLElement): string => {
  try {
    const bg = getComputedStyle(el).backgroundColor;
    const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/.exec(bg);
    if (!m) return 'transparent';
    const r = Number(m[1]);
    const g = Number(m[2]);
    const b = Number(m[3]);
    const a = m[4] === undefined ? 1 : Number(m[4]);
    if (a < 0.08) return 'transparent';
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max - min < 26) {
      return max < 90 ? 'dark' : max > 200 ? 'light' : 'dark';
    }
    if (r > g + 35 && r > b + 35) return g > 125 ? 'amber' : 'red';
    if (r > 180 && g > 120 && b < 95) return 'amber';
    if (g > r + 20 && b > r + 20) return 'teal';
    if (g >= r && g >= b) return b > 140 ? 'teal' : 'green';
    if (b >= r && b >= g) return r > 135 ? 'purple' : 'blue';
    return 'dark';
  } catch {
    return 'transparent';
  }
};

const deriveStore = (el: HTMLElement, ctaId: string): string | undefined => {
  const href = (el.getAttribute('href') ?? '').toLowerCase();
  const text = `${ctaId} ${href}`;
  if (/app-store|apps\.apple|ios/.test(text)) return 'ios';
  if (/google-play|play\.google|android/.test(text)) return 'android';
  if (/\/app\b|pwa|web-app|uroref\.netlify\.app/.test(text)) return 'pwa';
  return undefined;
};

const slugify = (raw: string) =>
  raw
    .toLowerCase()
    .replace(/[^a-z0-9_:-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

const deriveElementId = (el: HTMLElement): string => {
  const explicit = el.dataset.analyticsId ?? el.dataset.testid ?? '';
  if (ELEMENT_ID_PATTERN.test(explicit)) return explicit;
  if (el.id) {
    const slug = slugify(el.id);
    if (ELEMENT_ID_PATTERN.test(slug)) return slug;
  }
  const aria = el.getAttribute('aria-label');
  if (aria) {
    const slug = slugify(aria);
    if (ELEMENT_ID_PATTERN.test(slug)) return slug;
  }
  const tag = el.tagName.toLowerCase();
  const container = el.closest('nav, header, footer, main, section, article');
  const region = container ? container.tagName.toLowerCase() : 'page';
  const siblings = container ? Array.from(container.querySelectorAll('a, button, summary, [role="button"]')) : [];
  const idx = siblings.indexOf(el);
  return `${region}-${tag}-${idx >= 0 ? idx + 1 : 0}`.slice(0, 64);
};

const deriveElementType = (el: HTMLElement): string => {
  if (el.dataset.analyticsId) return 'cta';
  if (el.closest('nav')) return 'nav';
  const tag = el.tagName.toLowerCase();
  if (tag === 'summary') return 'accordion';
  if (tag === 'a') return 'link';
  return 'button';
};

const deriveListIndex = (el: HTMLElement): number | undefined => {
  const container = el.closest('ul, ol, nav, [role="list"], .grid, .cards');
  if (!container) return undefined;
  const item = el.closest('li') ?? el;
  const peers = Array.from(container.children);
  const idx = peers.indexOf(item);
  if (idx >= 0 && idx < 20) return idx + 1;
  return undefined;
};

const computeTapMetrics = (event: MouseEvent) => {
  const vw = Math.max(window.innerWidth || 1, 1);
  const vh = Math.max(window.innerHeight || 1, 1);
  const xPct = Math.max(0, Math.min(100, Math.round((event.clientX / vw) * 100)));
  const yPct = Math.max(0, Math.min(100, Math.round((event.clientY / vh) * 100)));
  const col = xPct < 33 ? 'left' : xPct < 67 ? 'center' : 'right';
  const row = yPct < 33 ? 'top' : yPct < 67 ? 'mid' : 'bot';
  const docH = Math.max(document.documentElement.scrollHeight - vh, 1);
  const scrollPct = Math.max(0, Math.min(100, Math.round((window.scrollY / docH) * 100)));
  return {
    tap_x_pct: xPct,
    tap_y_pct: yPct,
    tap_zone: `${row}_${col}`,
    scroll_y_pct: scrollPct,
  };
};

type OutgoingEvent = {
  event: string;
  properties: Record<string, unknown>;
  $set?: unknown;
  $set_once?: unknown;
  $unset?: unknown;
};

const clampPct = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : undefined;
};

// Exported for the analytics check. Returns null to drop the event.
export const sanitiseEvent = <T extends OutgoingEvent>(captured: T | null): T | null => {
  if (!captured || !(EVENT_ALLOWLIST as readonly string[]).includes(captured.event)) return null;

  const source = captured.properties ?? {};
  const kept: Record<string, unknown> = {};
  for (const name of PROPERTY_ALLOWLIST) {
    if (source[name] !== undefined) kept[name] = source[name];
  }
  for (const [name, value] of Object.entries(source)) {
    if (FEATURE_PROP_PATTERN.test(name) && (typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number')) {
      kept[name] = value;
    }
  }

  // Never trust what the library read from the address bar: rebuild from the path alone.
  const path = currentPath();
  kept.path = path;
  kept.$pathname = path;
  kept.$host = window.location.host;
  kept.$current_url = `${window.location.origin}${path}`;
  if (!kept.$session_id) kept.$session_id = getSessionId();
  kept.platform = 'webpage';

  if (typeof kept.time_bucket !== 'string' || !TIME_BUCKETS.has(kept.time_bucket)) kept.time_bucket = getTimeBucket();
  if (typeof kept.is_weekend !== 'boolean') kept.is_weekend = getIsWeekend();
  if (typeof kept.viewport_band !== 'string' || !VIEWPORT_BANDS.has(kept.viewport_band)) kept.viewport_band = getViewportBand();
  if (typeof kept.theme_mode !== 'string' || !THEME_MODES.has(kept.theme_mode)) kept.theme_mode = getThemeMode();

  if (typeof kept.utm_source !== 'string' || !UTM_PATTERN.test(kept.utm_source)) delete kept.utm_source;
  if (typeof kept.utm_campaign !== 'string' || !UTM_PATTERN.test(kept.utm_campaign)) delete kept.utm_campaign;
  if (typeof kept.store !== 'string' || !STORE_KINDS.has(kept.store)) delete kept.store;
  if (typeof kept.element_type !== 'string' || !ELEMENT_TYPES.has(kept.element_type)) delete kept.element_type;
  if (typeof kept.button_tone !== 'string' || !BUTTON_TONES.has(kept.button_tone)) delete kept.button_tone;
  if (typeof kept.tap_zone !== 'string' || !TAP_ZONES.has(kept.tap_zone)) delete kept.tap_zone;
  if (kept.tap_x_pct !== undefined) kept.tap_x_pct = clampPct(kept.tap_x_pct);
  if (kept.tap_y_pct !== undefined) kept.tap_y_pct = clampPct(kept.tap_y_pct);
  if (kept.scroll_y_pct !== undefined) kept.scroll_y_pct = clampPct(kept.scroll_y_pct);
  if (kept.list_index !== undefined) {
    const li = Number(kept.list_index);
    if (Number.isInteger(li) && li >= 1 && li <= 20) kept.list_index = li;
    else delete kept.list_index;
  }

  if (typeof kept.cta_id !== 'string' || !CTA_ID_PATTERN.test(kept.cta_id)) delete kept.cta_id;
  if (typeof kept.element_id !== 'string' || !ELEMENT_ID_PATTERN.test(kept.element_id)) delete kept.element_id;

  if ((captured.event === 'cta_click' || captured.event === 'download_click') && !kept.cta_id) return null;
  if ((captured.event === 'ui_tap' || captured.event === 'rage_tap') && !kept.element_id) return null;
  if (captured.event === 'scroll_depth') {
    const d = Number(kept.depth_pct);
    if (!DEPTH_VALUES.has(d)) return null;
    kept.depth_pct = d;
  } else {
    delete kept.depth_pct;
  }
  if (captured.event === 'page_engaged') {
    if (typeof kept.engaged_bucket !== 'string' || !ENGAGED_BUCKETS.has(kept.engaged_bucket)) return null;
  } else {
    delete kept.engaged_bucket;
  }
  if (captured.event === '$feature_flag_called') {
    if (typeof kept.$feature_flag !== 'string' || !FLAG_KEY_PATTERN.test(kept.$feature_flag)) return null;
  } else {
    delete kept.$feature_flag;
    delete kept.$feature_flag_response;
  }
  if (captured.event === '$pageview') delete kept.cta_id;

  captured.properties = kept;
  delete captured.$set;
  delete captured.$set_once;
  delete captured.$unset;
  return captured;
};

type PosthogClient = {
  init: (key: string, config: Record<string, unknown>) => void;
  capture: (event: string, properties?: Record<string, unknown>) => void;
  get_distinct_id?: () => string;
};

let started = false;
let client: PosthogClient | null = null;
const flagValues = new Map<string, string | boolean>();
const flagCalledSent = new Set<string>();
const readyListeners = new Set<() => void>();

export const onExperimentsReady = (cb: () => void) => {
  if (typeof cb !== 'function') return () => {};
  readyListeners.add(cb);
  return () => readyListeners.delete(cb);
};

export const getExperimentVariant = (flagKey: string, fallback: string | boolean = 'control'): string | boolean => {
  if (!client || !FLAG_KEY_PATTERN.test(flagKey) || optedOut()) return fallback;
  const val = flagValues.has(flagKey) ? flagValues.get(flagKey)! : fallback;
  if (flagValues.has(flagKey) && !flagCalledSent.has(flagKey)) {
    flagCalledSent.add(flagKey);
    try {
      client.capture('$feature_flag_called', {
        path: currentPath(),
        platform: 'webpage',
        time_bucket: getTimeBucket(),
        is_weekend: getIsWeekend(),
        theme_mode: getThemeMode(),
        viewport_band: getViewportBand(),
        $session_id: getSessionId(),
        $feature_flag: flagKey,
        $feature_flag_response: val,
      });
    } catch {}
  }
  return val;
};

const activeFeatureProps = (): Record<string, string | boolean> => {
  const out: Record<string, string | boolean> = {};
  for (const [k, v] of flagValues.entries()) {
    out[`$feature/${k}`] = v;
  }
  return out;
};

const loadFlags = async (distinctId: string) => {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch(`${POSTHOG_HOST}/flags/?v=2`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: POSTHOG_KEY, distinct_id: distinctId }),
      signal: controller.signal,
    });
    if (!res.ok) return;
    const data = await res.json() as {
      featureFlags?: Record<string, string | boolean>;
      flags?: Record<string, { enabled?: boolean; variant?: string | null }>;
    };
    if (data?.flags && typeof data.flags === 'object') {
      for (const [k, entry] of Object.entries(data.flags)) {
        if (!FLAG_KEY_PATTERN.test(k) || !entry || typeof entry !== 'object') continue;
        const val = typeof entry.variant === 'string' && entry.variant ? entry.variant : Boolean(entry.enabled);
        flagValues.set(k, val);
      }
    } else if (data?.featureFlags && typeof data.featureFlags === 'object') {
      for (const [k, val] of Object.entries(data.featureFlags)) {
        if (FLAG_KEY_PATTERN.test(k) && (typeof val === 'string' || typeof val === 'boolean')) {
          flagValues.set(k, val);
        }
      }
    }
    for (const cb of readyListeners) {
      try { cb(); } catch {}
    }
  } catch {
    // Offline or blocked: stay on fallback variant silently.
  } finally {
    window.clearTimeout(timer);
  }
};

export const initAnalytics = async () => {
  if (started || !POSTHOG_KEY || typeof window === 'undefined' || optedOut()) return;
  started = true;

  try {
    const { default: posthog } = await import('posthog-js/dist/module.slim.no-external');
    client = posthog as unknown as PosthogClient;

    posthog.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
      persistence: 'memory',
      person_profiles: 'identified_only',
      respect_dnt: true,
      autocapture: false,
      rageclick: false,
      capture_pageview: false,
      capture_pageleave: false,
      capture_performance: false,
      capture_dead_clicks: false,
      capture_exceptions: false,
      capture_heatmaps: false,
      enable_heatmaps: false,
      disable_session_recording: true,
      disable_surveys: true,
      disable_surveys_automatic_display: true,
      disable_product_tours: true,
      disable_conversations: true,
      disable_web_experiments: true,
      disable_external_dependency_loading: true,
      disable_scroll_properties: true,
      advanced_disable_flags: true,
      advanced_disable_feature_flags: true,
      advanced_disable_feature_flags_on_first_load: true,
      advanced_disable_toolbar_metrics: true,
      remote_config_refresh_interval_ms: 0,
      internal_or_test_user_hostname: null,
      save_referrer: false,
      save_campaign_params: false,
      mask_personal_data_properties: true,
      before_send: (captured) => sanitiseEvent(captured),
    });

    const distinctId = client.get_distinct_id?.() || getSessionId();
    void loadFlags(distinctId);

    const baseProps = () => ({
      path: currentPath(),
      platform: 'webpage',
      time_bucket: getTimeBucket(),
      is_weekend: getIsWeekend(),
      theme_mode: getThemeMode(),
      viewport_band: getViewportBand(),
      $session_id: getSessionId(),
      ...activeFeatureProps(),
    });

    const send = (event: AnalyticsEvent, properties: Record<string, unknown>) => {
      posthog.capture(event, { ...baseProps(), ...properties });
    };

    send('$pageview', { referrer_host: referrerHost(), ...readAllowedUtm() });

    // Track every tap/click on interactive elements (never reading form/search inputs)
    // plus rage-tap detection and explicit CTA/download attribution.
    let recentTaps: Array<{ x: number; y: number; t: number }> = [];
    document.addEventListener(
      'click',
      (event) => {
        const rawTarget = event.target instanceof Element ? event.target : null;
        if (!rawTarget) return;
        if (rawTarget.closest('input, textarea, select, [data-pagefind-ui], .pagefind-ui')) return;
        const el = rawTarget.closest('a, button, summary, [role="button"], [data-analytics-id]');
        if (!(el instanceof HTMLElement)) return;

        const metrics = computeTapMetrics(event);
        const elementId = deriveElementId(el);
        const elementType = deriveElementType(el);
        const buttonTone = classifyTone(el);
        const listIndex = deriveListIndex(el);

        send('ui_tap', {
          element_id: elementId,
          element_type: elementType,
          button_tone: buttonTone,
          list_index: listIndex,
          ...metrics,
        });

        const now = Date.now();
        recentTaps = recentTaps.filter((tap) => now - tap.t <= 1500 && Math.hypot(tap.x - event.clientX, tap.y - event.clientY) <= 40);
        recentTaps.push({ x: event.clientX, y: event.clientY, t: now });
        if (recentTaps.length >= 3) {
          recentTaps = [];
          send('rage_tap', {
            element_id: elementId,
            tap_zone: metrics.tap_zone,
            tap_x_pct: metrics.tap_x_pct,
            tap_y_pct: metrics.tap_y_pct,
          });
        }

        const ctaTarget = rawTarget.closest('[data-analytics-id]');
        if (ctaTarget instanceof HTMLElement) {
          const ctaId = ctaTarget.dataset.analyticsId ?? '';
          if (CTA_ID_PATTERN.test(ctaId)) {
            const name: AnalyticsEvent = ctaTarget.dataset.analyticsEvent === 'download_click' ? 'download_click' : 'cta_click';
            send(name, {
              cta_id: ctaId,
              store: name === 'download_click' ? deriveStore(ctaTarget, ctaId) : undefined,
              button_tone: buttonTone,
              tap_zone: metrics.tap_zone,
              tap_y_pct: metrics.tap_y_pct,
            });
          }
        }
      },
      { capture: true, passive: true },
    );

    // Scroll depth milestones (25/50/75/100%, once each per page).
    const seenDepths = new Set<number>();
    const checkScroll = () => {
      const vh = Math.max(window.innerHeight || 1, 1);
      const docH = Math.max(document.documentElement.scrollHeight - vh, 0);
      const pct = docH === 0 ? 100 : Math.min(100, Math.round((window.scrollY / docH) * 100));
      for (const milestone of [25, 50, 75, 100]) {
        if (pct >= milestone && !seenDepths.has(milestone)) {
          seenDepths.add(milestone);
          send('scroll_depth', { depth_pct: milestone });
        }
      }
    };
    window.addEventListener('scroll', checkScroll, { passive: true });

    // Visibility-aware engagement milestones (15s and 60s).
    for (const [ms, bucket] of [[15000, '15s'], [60000, '60s']] as const) {
      window.setTimeout(() => {
        if (document.visibilityState === 'visible') {
          send('page_engaged', { engaged_bucket: bucket });
        }
      }, ms);
    }
  } catch {
    // Analytics must never break the page.
  }
};
