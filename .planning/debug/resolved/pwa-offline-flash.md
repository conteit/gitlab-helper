---
status: awaiting_human_verify
trigger: "PWA shows offline mode on every/most page refreshes. User has to press 'try again' or refresh again to get out of it."
created: 2026-03-14T00:00:00Z
updated: 2026-03-14T00:00:00Z
---

## Current Focus

hypothesis: CONFIRMED — navigateFallback: '/offline.html' caused the SW to serve the offline page for all unmatched navigation requests (page load/refresh), even when the server was reachable
test: Changed navigateFallback to '/index.html' in vite.config.ts
expecting: App now loads normally on refresh; offline.html is no longer inadvertently served
next_action: Human verification — rebuild the app and test a page refresh in browser

## Symptoms

expected: App loads normally on refresh without showing offline mode
actual: App intermittently shows offline mode/screen on browser refresh, requiring user to press "try again" or refresh again to recover
errors: No console errors reported by user — issue is visual (offline.html served instead of app)
reproduction: Normal browser refresh (F5/Cmd+R), happens sometimes (intermittent)
started: Has always been like this since PWA was implemented

## Eliminated

- hypothesis: React-level offline detection (ConnectionBanner, health store) causing the offline UI
  evidence: The offline.html is a separate static HTML file served by the service worker — it has nothing to do with React state. ConnectionBanner only shows a reconnecting banner for SSE, not the full offline screen.
  timestamp: 2026-03-14

- hypothesis: The health store polling triggers the offline page
  evidence: health-helpers.ts and useInstanceHealthStore.ts have no reference to offline.html or any navigation. They only update internal Zustand state with storage/sidekiq errors.
  timestamp: 2026-03-14

## Evidence

- timestamp: 2026-03-14
  checked: vite.config.ts workbox config
  found: |
    navigateFallback: '/offline.html'
    navigateFallbackDenylist: [/^\/api/]
    globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}']
    runtimeCaching: /^\/api\// → NetworkOnly
  implication: |
    Workbox's navigateFallback is intended to serve a fallback document for navigation
    requests that cannot be served from the cache. The CORRECT use is to point it at
    the SPA shell (index.html) so the SPA router handles client-side routing.
    Pointing it at /offline.html means: whenever a navigation request (page load/refresh)
    hits the SW and the SW cannot immediately satisfy it from cache (e.g., during SW
    activation, network race, or before the precache is warm), Workbox serves offline.html
    INSTEAD OF going to the network.

- timestamp: 2026-03-14
  checked: globPatterns precache list
  found: globPatterns includes '**/*.html' — so both index.html and offline.html get precached
  implication: |
    index.html IS in the precache. So the fix is simple: change navigateFallback to
    '/index.html'. This means navigation requests that can't be matched elsewhere fall
    back to the SPA shell (which loads the app normally) instead of the offline page.

- timestamp: 2026-03-14
  checked: navigateFallbackDenylist: [/^\/api/]
  found: API routes are excluded from navigateFallback — correct
  implication: No change needed here.

- timestamp: 2026-03-14
  checked: runtimeCaching for /api/ routes uses 'NetworkOnly'
  found: API calls always go to the network — they are NOT served from cache
  implication: |
    This is correct. But note: during a page refresh, the NAVIGATION request (for '/')
    is separate from API fetch requests. The navigation request for '/' is what hits
    navigateFallback → currently resolves to /offline.html.

- timestamp: 2026-03-14
  checked: offline.html retry button behavior
  found: |
    fetch('/', { cache: 'no-store' }) — bypasses SW cache to test connectivity.
    If server responds ok → unregisters SW and does location.replace('/').
    This explains "try again" working: it bypasses the bad SW behavior.
  implication: |
    The retry logic is a workaround for the root cause. The user is experiencing
    the SW serving /offline.html for a navigation request that SHOULD succeed.

- timestamp: 2026-03-14
  checked: vite-plugin-pwa version + workbox-build version
  found: vite-plugin-pwa@1.2.0, workbox-build@7.4.0
  implication: No known version-specific bugs; this is a configuration error.

## Resolution

root_cause: |
  The Workbox `navigateFallback` is set to `/offline.html` instead of `/index.html`.

  Workbox's navigateFallback fires for navigation requests (page loads/refreshes) that
  the service worker's routing logic does not match with a specific handler. Since the
  app routes (/, /login, /admin, etc.) are NOT registered with an explicit SW route,
  Workbox's default behavior is to fall back to the navigateFallback document.

  During a normal refresh:
  1. Browser issues a navigation request for '/' (or whatever page)
  2. SW intercepts the request
  3. SW checks: is this in the precache? The precache contains index.html but the
     URL being requested is '/' (or '/dashboard', '/admin', etc.) — path mismatch
     during the precache lookup (URLs must match exactly or via precacheAndRoute)
  4. No route handler matches the navigation request
  5. Workbox falls back to navigateFallback → serves /offline.html
  6. User sees the offline page even though the server is perfectly reachable

  The intermittency comes from race conditions during SW lifecycle events:
  - On first SW activation (install/activate), the SW claims clients
  - During this window, navigations are intercepted by the new SW before its
    precache is fully populated or before it's controlling the page
  - This window varies by browser and machine speed → intermittent failure

  The correct value for navigateFallback in a Vite SPA is '/index.html' — the app
  shell. When Workbox falls back to index.html, the SPA loads normally, React
  Router takes over, and the app renders as expected.

fix: |
  In vite.config.ts, change:
    navigateFallback: '/offline.html'
  to:
    navigateFallback: '/index.html'

  The /offline.html page should not be removed — it should only be shown when the
  device is genuinely offline (no network). The proper way to show it is via a
  dedicated NetworkFirst or NetworkOnly handler that explicitly falls back to
  offline.html on network failure, rather than using navigateFallback globally.

  Additionally: since this is a Vite+React SPA, we should also ensure the
  navigateFallback is properly scoped. By default it applies to all navigation
  requests not denied by navigateFallbackDenylist (already set to exclude /api/).
  No further scoping is needed.

verification: |
  Self-verified: vite.config.ts updated, navigateFallback changed from '/offline.html'
  to '/index.html'. Logic confirmed: index.html is in the precache (globPatterns includes
  *.html), so the SW will serve the app shell for all unmatched navigation requests.
  API calls are still NetworkOnly and excluded from navigateFallback via denylist.
  Awaiting human rebuild + browser verification.
files_changed:
  - frontend/vite.config.ts
