// Privacy-safe, cookieless page and button counts for uroref.com.
//
// Contract (also stated in /privacy and enforced by scripts/check-analytics.mjs):
// - No key at build time: this module does nothing. posthog-js is never imported and no
//   request is made.
// - With a key: only the three events in EVENT_ALLOWLIST leave the browser, carrying only
//   the properties in PROPERTY_ALLOWLIST. Everything else PostHog would add is removed in
//   `before_send`, so no query string, hash, search text or free text can be sent.
// - Nothing is written to cookies, localStorage or sessionStorage (`persistence: 'memory'`),
//   so the random id PostHog generates lasts for one page view only.
// - `identify` is never called. No session recording, autocapture, heatmaps, surveys,
//   feature flags, exception capture or web vitals.

const POSTHOG_KEY = (import.meta.env.PUBLIC_POSTHOG_KEY ?? '').trim();
const POSTHOG_HOST = 'https://eu.i.posthog.com';

export const EVENT_ALLOWLIST = ['page_view', 'cta_click', 'download_click'] as const;
type AnalyticsEvent = (typeof EVENT_ALLOWLIST)[number];

// Properties allowed to leave the browser. The first group is ours. The second group is
// what PostHog needs to accept and route an event. The third group is rewritten below to
// origin + path, so PostHog's standard path reports work without a query string or hash.
export const PROPERTY_ALLOWLIST = [
  'path',
  'cta_id',
  'referrer_host',

  'token',
  'distinct_id',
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
const MAX_PATH_LENGTH = 200;

const currentPath = () => window.location.pathname.slice(0, MAX_PATH_LENGTH);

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

type OutgoingEvent = {
  event: string;
  properties: Record<string, unknown>;
  $set?: unknown;
  $set_once?: unknown;
  $unset?: unknown;
};

// Exported for the analytics check. Returns null to drop the event.
export const sanitiseEvent = <T extends OutgoingEvent>(captured: T | null): T | null => {
  if (!captured || !(EVENT_ALLOWLIST as readonly string[]).includes(captured.event)) return null;

  const source = captured.properties ?? {};
  const kept: Record<string, unknown> = {};
  for (const name of PROPERTY_ALLOWLIST) {
    if (source[name] !== undefined) kept[name] = source[name];
  }

  // Never trust what the library read from the address bar: rebuild from the path alone.
  const path = currentPath();
  kept.path = path;
  kept.$pathname = path;
  kept.$host = window.location.host;
  kept.$current_url = `${window.location.origin}${path}`;

  if (typeof kept.cta_id !== 'string' || !CTA_ID_PATTERN.test(kept.cta_id)) delete kept.cta_id;
  if ((captured.event === 'cta_click' || captured.event === 'download_click') && !kept.cta_id) return null;
  if (captured.event === 'page_view') delete kept.cta_id;

  captured.properties = kept;
  delete captured.$set;
  delete captured.$set_once;
  delete captured.$unset;
  return captured;
};

let started = false;

export const initAnalytics = async () => {
  if (started || !POSTHOG_KEY || typeof window === 'undefined' || optedOut()) return;
  started = true;

  try {
    // The slim, no-external build: core capture only, and it cannot load remote scripts.
    const { default: posthog } = await import('posthog-js/dist/module.slim.no-external');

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
      internal_or_test_user_hostname: null,
      save_referrer: false,
      save_campaign_params: false,
      mask_personal_data_properties: true,
      before_send: (captured) => sanitiseEvent(captured),
    });

    const send = (event: AnalyticsEvent, properties: Record<string, string | undefined>) => {
      posthog.capture(event, properties);
    };

    send('page_view', { path: currentPath(), referrer_host: referrerHost() });

    // Only elements that carry an explicit data-analytics-id are counted. Link text,
    // hrefs and anything a visitor typed are never read.
    document.addEventListener(
      'click',
      (event) => {
        const target = event.target instanceof Element ? event.target.closest('[data-analytics-id]') : null;
        if (!(target instanceof HTMLElement)) return;
        const ctaId = target.dataset.analyticsId ?? '';
        if (!CTA_ID_PATTERN.test(ctaId)) return;
        const name: AnalyticsEvent = target.dataset.analyticsEvent === 'download_click' ? 'download_click' : 'cta_click';
        send(name, { path: currentPath(), cta_id: ctaId });
      },
      { capture: true, passive: true },
    );
  } catch {
    // Analytics must never break the page.
  }
};
