# App preview: retired

The in-browser app preview (`/try/` and the `public/app-demo/` payload) was removed on 29 November 2026 at the owner's instruction, so that the app's content is not served from the website.

- `/try` now redirects to `/app` (Astro redirect in `astro.config.mjs`).
- `npm run check:links` fails the build if `app-demo` appears in `dist`.
- `/app-demo/` no longer exists. Do not republish the app's web payload, bundles or source maps anywhere under `public/`.
- App screens on the site are illustrative mock-ups written for the page, not the app itself.

The payload remains in this repository's earlier git history.
