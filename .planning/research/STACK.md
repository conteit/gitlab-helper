# Technology Stack

**Project:** GitLab Helper
**Researched:** 2026-03-01 (v1.0) / 2026-03-02 (v1.1 addendum) / 2026-03-13 (v1.4 addendum)

---

## v1.4 Addendum — GitLab Instance Monitoring & Artifact Cleanup

This addendum covers only **new capabilities** for the v1.4 milestone. The full prior stack (Fastify v5, React 19, SQLite/WAL, Drizzle ORM, Tailwind CSS v4, shadcn/ui, Docker Compose, nginx, SSE, LDAP/AD auth, session-based auth, cursor pagination, Vite, vite-plugin-pwa) is validated and unchanged.

### New Capabilities and Stack Changes

| Capability | Stack Change | New Dependencies |
|---|---|---|
| Storage charts (donut + bar) | Add recharts via shadcn/ui chart component | `recharts` |
| Artifact virtual scrolling | Add headless virtual list | `@tanstack/react-virtual` |
| Client-side state (Zustand stores) | Add Zustand for cross-component cleanup state | `zustand` |
| Cleanup history (local-first) | Add IndexedDB wrapper | `idb` |
| GitLab GraphQL mutations | Add minimal GraphQL HTTP client | `graphql-request` |
| CSV export | No new package — use built-in `Blob` + `URL.createObjectURL` | None |
| Rate limiting / backoff | No new package — implement custom async utility with `p-limit` (already transitive) | None |
| Backend GitLab REST proxy | No new package — use Fastify's built-in `fetch` (undici) | None |

**Summary: 5 new frontend npm packages for v1.4.**

---

## Capability 1: Storage Charts

### Requirement

Two chart types are needed:
- **Donut chart** on the Overview dashboard: storage breakdown by type (job_artifacts, repository, LFS, packages, etc.)
- **Horizontal bar chart** on the Overview dashboard: top 10 projects by artifact size, clickable bars

### Recommended: shadcn/ui Chart component + recharts

shadcn/ui has a first-class `Chart` component set (ChartContainer, ChartTooltip, ChartConfig) that wraps Recharts with Tailwind-aware theming. Since this project already uses shadcn/ui, this is the natural fit — the styling tokens, color palette, and component conventions are already consistent.

Recharts supports both PieChart (donut via `innerRadius` prop) and BarChart with horizontal layout natively.

**Current versions (verified 2026-03-13):**
- `recharts`: 3.8.0 — supports React 19 (confirmed by maintainers; v3 rewrote state management for compatibility)
- shadcn/ui chart PR #8486 updated chart.tsx to recharts v3

**Why not alternatives:**

| Alternative | Why Not |
|---|---|
| visx (Airbnb) | D3 primitives, high implementation effort; better for bespoke interactive charts, not admin dashboards |
| chart.js via react-chartjs-2 | Canvas-based (not SVG), harder to make accessible and Tailwind-themed; not integrated into shadcn/ui |
| nivo | Beautiful but heavy (~100kB); requires separate theming from shadcn/ui tokens |

**Install (frontend):**
```bash
npm install recharts
```

shadcn/ui chart component is copy-pasted via the shadcn CLI (not a package import), so no additional install is needed for the wrapper layer:
```bash
npx shadcn@latest add chart
```

**Confidence: HIGH** — recharts v3 + shadcn/ui chart component is the officially documented integration path.

---

## Capability 2: Artifact Virtual Scrolling

### Requirement

The Artifact Explorer needs a virtual-scrolled table for projects with thousands of jobs. Items have variable row height (some rows show error state or lock indicators). Rows must support checkbox selection.

### Recommended: @tanstack/react-virtual

**Current version: 3.13.22** (published 2026-03-12, very actively maintained)

`@tanstack/react-virtual` is headless — it provides virtualizer logic and exposes `getVirtualItems()` with absolute positioning. The table markup, checkboxes, and styling stay in full control of the component, which integrates cleanly with Tailwind CSS v4 and shadcn/ui Table patterns.

**Why not react-virtuoso:**

| Criterion | @tanstack/react-virtual | react-virtuoso |
|---|---|---|
| Control over markup | Full (headless) | Partial (provides its own DOM structure) |
| Integration with shadcn/ui Table | Clean — slots into existing table | Needs wrapping workarounds |
| React 19 compatibility | Works; note: set `useFlushSync: false` to suppress console warnings | Not verified for React 19 |
| Bundle size | ~5kB | ~25kB |
| Variable row heights | Supported via `measureElement` | Built-in but less controllable |

**React 19 note:** When using `useVirtualizer` in React 19, pass `useFlushSync: false` option to avoid a harmless console warning about `flushSync` being called inside a lifecycle. The virtualizer works correctly either way.

**Install (frontend):**
```bash
npm install @tanstack/react-virtual
```

**Confidence: HIGH** — official TanStack docs confirm React 19 compatibility; version verified via npm.

---

## Capability 3: Zustand for Cross-Component State

### Requirement

Two Zustand stores are needed:
- `instanceHealthStore` — holds storage breakdown, Sidekiq health, scan timestamp, `isScanning` flag. Consumed by the persistent HealthBar strip and the Overview dashboard simultaneously.
- `cleanupStore` — holds the full cleanup lifecycle state machine (`phase`, `selected`, `progress`, `verification`). Must persist active operation across navigation (user leaves Artifact Explorer during cleanup — operation continues, HealthBar shows progress).

### Why Zustand (not React Context)

React Context works for passing data down a tree but is not designed for:
- State that outlives component mount/unmount (navigation away from Artifact Explorer during active cleanup)
- Subscriptions from spatially distant components (HealthBar lives at layout level; CleanupStore updated from a nested admin route)
- Fine-grained re-render control (only components subscribed to specific slices re-render)

The spec explicitly calls out Zustand for both stores. The stores also match the documented Zustand pattern exactly: actions + slices.

**Current version: 5.0.11** — released 2026-02-01. Built on `useSyncExternalStore` (React 18+), compatible with React 19's concurrent rendering.

**Why not alternatives:**

| Alternative | Why Not |
|---|---|
| Jotai | Atom-based, better for unrelated independent pieces of state; less natural for a state machine with many related fields |
| Redux Toolkit | Overkill — too much boilerplate for two stores in a single-admin tool |
| React Context | Re-renders entire tree on any change; cannot survive navigation without hoisting to root, which pollutes layout |
| Valtio | Proxy-based; good alternative, but Zustand has better TypeScript patterns for the state-machine shape needed |

**Persist middleware:** Zustand's built-in `persist` middleware (from `zustand/middleware`) handles `cleanupStore` persistence to `sessionStorage` for tab-survival of active operations. No extra package.

**Install (frontend):**
```bash
npm install zustand
```

**Confidence: HIGH** — version and React 19 compatibility verified via npm and official GitHub releases.

---

## Capability 4: IndexedDB for Cleanup History

### Requirement

Cleanup history is an append-only log of completed operations with structured data (timestamps, project, artifact counts, size before/after, verification status). It must:
- Survive page reloads and browser restarts (localStorage is ~5MB; history could grow large)
- Support retrieval in reverse-chronological order
- Be clearable or exportable

### Recommended: idb

`idb` (by Jake Archibald) is the standard minimal IndexedDB promise wrapper. 1.19kB brotli'd. No React coupling — pure IndexedDB with promises. No opinions on schema or queries. Exactly what's needed for a simple append-only log with one object store.

**Current version: 8.0.3**

**Why not alternatives:**

| Alternative | Why Not |
|---|---|
| Raw IndexedDB API | Verbose callback-based API; error handling is error-prone; `idb` is the standard thin wrapper |
| Dexie.js | Full ORM with reactive queries, migrations, hooks — heavily over-engineered for an append-only history log |
| localForage | Multiple storage backends abstracted (localStorage → IndexedDB); useful for offline-first apps, unnecessary complexity here |
| idb-keyval | Even simpler key-value only; doesn't support indexes or structured queries needed for sorting/filtering history |

**Install (frontend):**
```bash
npm install idb
```

**Confidence: HIGH** — `idb` is the authoritative minimal IndexedDB wrapper, maintained by the original spec contributor.

---

## Capability 5: GitLab GraphQL Client

### Requirement

The backend needs to:
1. Forward GraphQL queries from the frontend to GitLab's `/api/graphql` endpoint (proxying, injecting the admin token server-side)
2. Execute `bulkDestroyJobArtifacts` mutations in batches from the backend

The GraphQL interaction pattern is simple: POST to a fixed URL with a query string, variables, and an auth header. No schema introspection, no normalized caching, no subscriptions.

### Recommended: graphql-request (backend only)

`graphql-request` is the minimal GraphQL HTTP client: sends a POST with `{ query, variables }` and returns parsed JSON. No client-side cache, no reactive state, no React coupling. Perfect for a Fastify service layer making outbound calls to GitLab.

**Current version: 7.4.0** (last published 3 months ago, stable)

**Why not alternatives:**

| Alternative | Why Not |
|---|---|
| Apollo Client | Full client-side cache, reactive queries, subscriptions — massively over-engineered for server-side proxy calls in Fastify |
| urql | Better suited for browser-side reactive queries; React coupling makes it odd in a Fastify service |
| Raw `fetch` | Valid alternative (GitLab GraphQL is just a POST). `graphql-request` adds typed query helpers and error handling. For batched mutations where error handling matters, the typed wrapper reduces boilerplate |
| Mercurius | Server-side GraphQL framework for Fastify — wrong direction; we're a GraphQL consumer, not a server |

**Why graphql-request lives in the backend, not the frontend:**

The GitLab API token must never be exposed to the browser. All GraphQL calls to GitLab are proxied through Fastify routes. The frontend only calls `/api/*` on the local backend. The frontend has no direct dependency on any GraphQL client.

**Install (backend):**
```bash
npm install graphql-request
```

**Confidence: MEDIUM** — version confirmed via npm search results. `graphql-request` is the well-established choice for server-side minimal GraphQL; the alternative of raw `fetch` is viable but adds boilerplate for error handling across 20-artifact batch mutations.

---

## Capability 6: CSV Export

### Requirement

Export the selected artifact list before deletion as a CSV file (job ID, artifact name, size, created date, pipeline ref).

### Recommended: No new package

Browser-native `Blob` API with `URL.createObjectURL()` is sufficient for client-side CSV generation. The dataset is bounded (thousands of rows at most) — no streaming library is needed.

```typescript
function exportCsv(rows: ArtifactRow[], filename: string): void {
  const header = 'job_id,artifact_name,size_bytes,created_at,ref\n';
  const body = rows.map(r =>
    `${r.jobId},${r.name},${r.sizeBytes},${r.createdAt},${r.ref}`
  ).join('\n');
  const blob = new Blob([header + body], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
```

**Confidence: HIGH** — browser built-in, no version concerns.

---

## Capability 7: Rate Limiting and Batch Backoff

### Requirement

The `CleanupExecutor` dispatches `bulkDestroyJobArtifacts` mutations in batches of 20. It needs:
- Inter-batch delay (configurable, default 500ms)
- Exponential backoff on 429 responses (respect `Retry-After` header if present)
- Concurrency limit of 1 (batches are sequential, not parallel)

### Recommended: Implement as a small custom utility — no new package

The cleanup executor is a simple sequential loop with `await sleep(delay)` between iterations. Backoff on 429 is a straightforward conditional that doubles the delay. This is ~30 lines of TypeScript and does not justify adding `p-retry` or `p-ratelimit`.

```typescript
async function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function withBackoff<T>(
  fn: () => Promise<T>,
  options: { maxRetries: number; baseDelayMs: number }
): Promise<T> {
  let delay = options.baseDelayMs;
  for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt === options.maxRetries) throw err;
      if (isRateLimitError(err)) {
        const retryAfter = extractRetryAfter(err) ?? delay;
        await sleep(retryAfter);
        delay = Math.min(delay * 2, 30_000); // cap at 30s
      } else {
        throw err; // non-rate-limit errors propagate immediately
      }
    }
  }
  throw new Error('unreachable');
}
```

**Why not p-retry or p-ratelimit:**
- `p-retry` is general-purpose retry for any error; the cleanup executor only retries on 429, not on other errors (those are logged and skipped)
- `p-ratelimit` is for sustained API rate limiting with tokens-per-interval; the use case here is simpler: sequential batches with delay
- Both packages are 15-30 lines of utility code; adding them as dependencies creates audit surface and version pinning overhead for no net benefit at this scale

**Confidence: HIGH** — standard pattern, no library needed.

---

## Capability 8: Backend GitLab REST Polling

### Requirement

Backend routes for:
- `GET /api/v4/application/statistics` — instance stats
- `GET /api/v4/projects?statistics=true&per_page=100` — paginated project scan
- `GET /api/v4/sidekiq/compound_metrics` — Sidekiq health
- `GET /api/v4/projects/:id/jobs?per_page=100` — artifact job listing

These are outbound HTTP calls from Fastify to the GitLab instance.

### Recommended: Node.js built-in `fetch` (undici)

Fastify v5 runs on Node.js 18+ where `fetch` is built-in (via undici). No new HTTP client package is needed. The existing codebase already makes outbound calls to GitLab's REST API using the same pattern.

For paginated scanning (projects with 1000+ repos), the backend paginates using GitLab's `X-Next-Page` header or keyset pagination, accumulating results and streaming progress to the frontend via SSE.

**Confidence: HIGH** — no new package; existing pattern in codebase.

---

## What NOT to Add for v1.4

| Do Not Add | Why | Use Instead |
|---|---|---|
| Apollo Client | Full reactive cache + React coupling; massively over-engineered for proxied backend calls | `graphql-request` in backend service layer |
| Dexie.js | ORM-level abstraction for IndexedDB; overkill for an append-only audit log | `idb` (1.19kB) |
| react-window or react-virtualized | Older virtual scroll libraries; react-window is unmaintained | `@tanstack/react-virtual` |
| react-virtuoso | More features but heavier and ties to its own DOM structure | `@tanstack/react-virtual` (headless) |
| D3 directly | Low-level primitive; requires wrapping for React compatibility | recharts (D3-backed, React-native API) |
| chart.js / react-chartjs-2 | Canvas-based; not compatible with Tailwind SVG theming; not integrated with shadcn/ui | recharts via shadcn/ui chart |
| nivo | Heavy (~100kB), separate theming system from Tailwind | recharts via shadcn/ui chart |
| p-retry / p-ratelimit | 30 lines of custom utility code covers the use case exactly | Inline `withBackoff` utility |
| TanStack Query (React Query) | Server state management with caching; introduces a new mental model for what are periodic polling calls with Zustand | Zustand stores + `useEffect` polling hooks |
| Any GraphQL code generation (graphql-codegen) | Requires maintaining schema files and CI step; overkill for 3 queries and 1 mutation | Typed interfaces hand-written in TypeScript |

---

## Version Compatibility

| Package | Version | React Peer | Notes |
|---|---|---|---|
| `recharts` | 3.8.0 | 18, 19 | v3 rewrote for React 19 compatibility; match `react-is` version if issues arise |
| `@tanstack/react-virtual` | 3.13.22 | 18, 19 | Pass `useFlushSync: false` to suppress console warning in React 19 |
| `zustand` | 5.0.11 | 18, 19 | Uses `useSyncExternalStore`; compatible with concurrent rendering |
| `idb` | 8.0.3 | N/A (browser API) | No React dependency; pure IndexedDB promises |
| `graphql-request` | 7.4.0 | N/A (backend) | Node.js / browser fetch; TypeScript types included |

---

## Installation Summary

**Frontend (add to `frontend/package.json`):**
```bash
npm install recharts @tanstack/react-virtual zustand idb
```

**shadcn/ui chart component (copy-paste, not a package import):**
```bash
npx shadcn@latest add chart
```

**Backend (add to `backend/package.json`):**
```bash
npm install graphql-request
```

---

## Sources

- recharts npm: https://www.npmjs.com/package/recharts — version 3.8.0, React 19 compatibility (MEDIUM confidence via search; HIGH confidence via GitHub issue #4558 discussion)
- recharts/recharts React 19 support: https://github.com/recharts/recharts/issues/4558 (MEDIUM confidence — community confirmation)
- shadcn/ui chart component docs: https://ui.shadcn.com/docs/components/chart (HIGH confidence — official docs)
- shadcn/ui recharts v3 PR: https://github.com/shadcn-ui/ui/pull/8486 (HIGH confidence — official PR)
- @tanstack/react-virtual npm: https://www.npmjs.com/package/@tanstack/react-virtual — version 3.13.22 (HIGH confidence)
- TanStack Virtual React 19 issue: https://github.com/TanStack/virtual/issues/743 (MEDIUM confidence — community report)
- zustand GitHub releases: https://github.com/pmndrs/zustand/releases — version 5.0.11 (HIGH confidence — official releases)
- idb npm: https://www.npmjs.com/package/idb — version 8.0.3 (HIGH confidence)
- idb GitHub: https://github.com/jakearchibald/idb (HIGH confidence — official repo)
- graphql-request npm: https://www.npmjs.com/package/graphql-request — version 7.4.0 (HIGH confidence)
- GitLab bulkDestroyJobArtifacts mutation: https://docs.gitlab.com/api/graphql/reference/ (MEDIUM confidence — docs; limit of 20 confirmed via community usage)

---

## v1.1 Addendum — What's New and Why

This addendum covers only the **three new capabilities** in the active milestone. The full v1.0 stack (Fastify v5, React 19, SQLite/WAL, Drizzle ORM, Tailwind CSS v4, shadcn/ui, Docker Compose, nginx, SSE, LDAP/AD auth, session-based auth, cursor pagination) is validated and unchanged.

### New Capabilities Required

| Capability | Stack Change | New Dependencies |
|---|---|---|
| Admin permission bypass | Logic change in existing middleware + query | None |
| Distributable deployment ZIP | Bash generator script | None (uses `zip` CLI, standard on macOS/Linux) |
| Build-time version injection | Vite `define` + Node `child_process.execSync` | None (built-in to Node and Vite) |

**Summary: Zero new npm packages required for v1.1.**

---

## Capability 1 (v1.1): Admin Permission Bypass

### What the Code Currently Does

`/api/actions` (GET) queries `user_action_permissions` with an INNER JOIN — it only returns actions the user has an explicit row for. The trigger route (`POST /:id/trigger`) similarly checks `user_action_permissions` for a matching row before proceeding. Admin users have no bypass; they must manually grant themselves every permission.

```typescript
// Current: actions.ts — requires explicit permission row
const permitted = db
  .select(...)
  .from(actions)
  .innerJoin(
    userActionPermissions,
    and(eq(userActionPermissions.action_id, actions.id), eq(userActionPermissions.user_id, userId))
  )
  .where(eq(actions.is_active, 1))
  .all();
```

### Recommended Approach: Conditional Query in Service Layer

Use the session's `is_admin` flag (already stored in `request.session.is_admin`) to branch at the query level. No schema changes, no new middleware, no new tables.

**For GET /api/actions:**

```typescript
const userId = request.session.user_id;
const isAdmin = Boolean(request.session.is_admin);

const permitted = isAdmin
  ? db.select(...).from(actions).where(eq(actions.is_active, 1)).all()
  : db.select(...).from(actions)
      .innerJoin(userActionPermissions, and(...))
      .where(eq(actions.is_active, 1)).all();
```

**For POST /:id/trigger:**

```typescript
const isAdmin = Boolean(request.session.is_admin);

if (!isAdmin) {
  const permission = db.select().from(userActionPermissions)
    .where(and(eq(userActionPermissions.user_id, userId), eq(userActionPermissions.action_id, actionId)))
    .get();
  if (!permission) return reply.status(403).send({ error: 'Forbidden' });
}
```

### Why Not Alternative Approaches

| Alternative | Why Not |
|---|---|
| Add `admin_bypass` column to `user_action_permissions` | Unnecessary complexity — admin bypass is a role property, not a permission row |
| Create a virtual "all-actions" permission on login | Pollutes the permissions table with synthetic data that must be maintained |
| New middleware layer | Overkill — two query branches in the existing handler is sufficient |
| New DB trigger or view | SQLite views don't reduce application logic; triggers can't branch on session state |

### SSE Stream: Admin Already Has Implicit Bypass

The SSE `/api/actions/stream` already has admin bypass logic:

```typescript
// actions.ts line 145-158 — already correct
const isAdmin = Boolean(request.session.is_admin);
if (isAdmin) {
  permittedActionIds = new Set<number>();  // empty set; broadcastStatusUpdate checks isAdmin flag
} else {
  // load from user_action_permissions
}
const client: SseClient = { send: sender, isAdmin, permittedActionIds };
```

This pattern is the reference implementation. The GET and trigger routes need to match this existing pattern.

### Confidence: HIGH

This is a pure logic change using existing session data and existing Drizzle ORM queries. No external dependencies involved.

---

## Capability 2 (v1.1): Distributable Deployment ZIP

### What "Distributable" Means

A ZIP that an operator can download and run on a fresh VM with only Docker Compose installed. The ZIP contains:

- `docker-compose.yml` (production variant — no test LDAP service)
- `config.yaml.example` (rename to `config.yaml` and fill in)
- `secrets/` directory skeleton (`.gitkeep`, README explaining what goes where)
- `.env.example`
- `README.md` or `DEPLOY.md` with minimal setup instructions

The ZIP does **not** contain source code, `node_modules/`, built assets, or the `ldap/` test service.

### Recommended Approach: Bash Generator Script

A shell script at `scripts/build-deployment-zip.sh` that:

1. Accepts arguments: `--port` (default: `80`) and `--image-tag` (default: `latest`) and optionally `--registry` (default: empty, uses Docker Hub)
2. Generates a production `docker-compose.yml` with the provided port and image references using `sed` or heredoc substitution
3. Assembles the ZIP with `zip` or `tar`
4. Outputs to `dist/gitlab-helper-deployment-<version>.zip`

**Why bash and not Node.js:**

- The operator running this script has no Node.js required — bash is available everywhere Docker Compose is used
- The script is a build/release tool, not application code — it belongs to the dev/CI context
- No dependencies to install or version-pin

**Why zip over tar.gz:**

- ZIP is universally extractable on Windows, macOS, Linux without additional tools
- Operators on Windows can use the built-in File Explorer to unzip

**Script skeleton (illustrative):**

```bash
#!/usr/bin/env bash
set -euo pipefail

PORT="${PORT:-80}"
IMAGE_TAG="${IMAGE_TAG:-latest}"
REGISTRY="${REGISTRY:-}"
VERSION=$(git describe --tags --always 2>/dev/null || echo "dev")

DIST_DIR="dist"
PACKAGE_NAME="gitlab-helper-deployment-${VERSION}"
WORK_DIR="${DIST_DIR}/${PACKAGE_NAME}"

mkdir -p "${WORK_DIR}/secrets"

# Generate production docker-compose.yml (no ldap service)
cat > "${WORK_DIR}/docker-compose.yml" << EOF
services:
  backend:
    image: ${REGISTRY:+${REGISTRY}/}gitlab-helper-backend:${IMAGE_TAG}
    ...
  frontend:
    image: ${REGISTRY:+${REGISTRY}/}gitlab-helper-frontend:${IMAGE_TAG}
    ports:
      - "${PORT}:80"
    ...
EOF

# Copy support files
cp config.yaml.example "${WORK_DIR}/config.yaml.example"
cp .env.example "${WORK_DIR}/.env.example"
touch "${WORK_DIR}/secrets/.gitkeep"

# Package
(cd "${DIST_DIR}" && zip -r "${PACKAGE_NAME}.zip" "${PACKAGE_NAME}")
rm -rf "${WORK_DIR}"

echo "Created: ${DIST_DIR}/${PACKAGE_NAME}.zip"
```

### No New npm Dependencies

`zip` is available on macOS (built-in), Ubuntu/Debian (`apt-get install zip`), and Alpine (`apk add zip`). For CI (GitHub Actions, GitLab CI), it is pre-installed on all major runner images.

### Confidence: HIGH

Standard bash + zip pattern. No research uncertainty.

---

## Capability 3 (v1.1): Build-Time Version Injection

### Requirement

Display in the app footer the current version: git tag (e.g. `v1.1.0`) for tagged commits, or tag+short SHA (e.g. `v1.0.0-g3a4b5c1`) for untagged commits. This is a display-only feature — no backend API call, no database involvement.

### Recommended Approach: Vite `define` + `child_process.execSync`

Inject the version string at build time via Vite's `define` config option. This replaces the identifier `__APP_VERSION__` globally in the compiled bundle with the actual string value. No runtime fetch, no environment variable file, no backend route.

**vite.config.ts change:**

```typescript
import { execSync } from 'child_process';

function getAppVersion(): string {
  try {
    return execSync('git describe --tags --always --dirty', { encoding: 'utf-8' }).trim();
  } catch {
    return 'dev';
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(getAppVersion()),
  },
  // ... rest of config unchanged
});
```

`git describe --tags --always --dirty` behavior:
- Tagged commit: `v1.1.0`
- Untagged commit after a tag: `v1.0.0-3-g3a4b5c1` (3 commits after v1.0.0, short SHA `3a4b5c1`)
- No tags at all: short SHA `3a4b5c1`
- Uncommitted changes present: appends `-dirty`

**TypeScript declaration (add to `frontend/src/vite-env.d.ts`):**

```typescript
declare const __APP_VERSION__: string;
```

This satisfies the TypeScript compiler without importing anything at runtime.

**Usage in footer component:**

```tsx
<footer>v{__APP_VERSION__}</footer>
```

### Why Not Alternatives

| Alternative | Why Not |
|---|---|
| `VITE_APP_VERSION` env var in `.env` | Requires someone to manually update `.env` before each build. Error-prone. |
| `vite-plugin-package-version` | Reads from `package.json` version, which is `0.0.0`. Would require syncing package version with git tags — extra maintenance. The plugin is also an unnecessary dependency when `execSync` is two lines. |
| Backend API endpoint (`/api/version`) | Requires a network round-trip on every page load just to show a static string. Adds a route, adds a React query, adds latency. The string is known at build time — inject it there. |
| `import.meta.env.VITE_APP_VERSION` from `.env.local` | Same problem as env var — manual update required; not git-tag-driven. |
| `vite-plugin-git-revision` | Introduces a dependency for what is a 5-line `execSync` call. Adds a package to maintain and audit. |

### Integration: AppLayout Footer

The AppLayout (`frontend/src/components/layout/AppLayout.tsx`) currently has no footer. Add one inside the existing `min-h-screen flex flex-col` div, after the `<main>`:

```tsx
<footer className="border-t border-border py-3 text-center text-xs text-muted-foreground">
  GitLab Helper {__APP_VERSION__}
</footer>
```

No new component file needed. `__APP_VERSION__` is a global constant replaced at build time — it does not need to be imported.

### Docker Build Integration

The `vite build` command runs inside the frontend Docker build stage. The `.git` directory must be available in the Docker build context for `git describe` to work.

**Check:** Verify `.dockerignore` (if present) does not exclude `.git`. During `docker build`, the build context is sent to the daemon — `.git` adds ~1-2MB for this repo size, which is acceptable.

**If `.git` is excluded in `.dockerignore`:** Pass the version as a build arg instead:

```dockerfile
ARG APP_VERSION=dev
ENV VITE_APP_VERSION=${APP_VERSION}
```

```bash
docker build --build-arg APP_VERSION=$(git describe --tags --always) .
```

Then use `import.meta.env.VITE_APP_VERSION` instead of `__APP_VERSION__`. The `define` approach is simpler if `.git` is available; the build arg is the fallback.

**Recommendation:** Try `define` + execSync first. If `.git` is excluded, switch to build arg. Check `.dockerignore` during implementation.

### Confidence: HIGH

Vite `define` is a stable, documented feature (not experimental). `execSync` is Node.js built-in. The pattern is widely used and confirmed by Vite official docs and multiple community sources.

---

## What NOT to Add for v1.1

| Do Not Add | Why |
|---|---|
| Any npm package for version injection | `execSync` + `define` is two lines; all proposed packages add dependency overhead with no benefit at this scale |
| Role-based access control library (`casl`, `accesscontrol`) | Admin bypass is a single `is_admin` boolean check — not a policy engine problem |
| Separate `docker-compose.prod.yml` maintained in source | Distributable ZIP generates its production compose from the script, not from a tracked file. A committed `prod` override creates drift and confusion. |
| Email/notification on deployment | Out of scope; adds SMTP config complexity |
| A `/api/version` backend route | Version is a build-time constant, not runtime data |
| `archiver` npm package for ZIP creation | The ZIP is created by the bash generator script outside Node.js; no Node package is involved |

---

## v1.0 Stack (Reference — Unchanged)

The following is unchanged from v1.0 and does not need re-validation:

| Technology | Version | Purpose |
|---|---|---|
| Fastify | 5.7.x | HTTP server |
| React | 19.x | Frontend UI |
| Vite | 7.x | Build tool |
| TypeScript | 5.9.x | Type safety |
| better-sqlite3 | 12.6.x | Database |
| Drizzle ORM | 0.45.x | Query builder |
| Tailwind CSS | 4.x | Styling |
| shadcn/ui | CLI-based | Components |
| vite-plugin-pwa | 1.2.x | PWA |
| @fastify/session | 11.x | Sessions |
| @fastify/cookie | 11.x | Cookie parsing |
| ldapts | 8.1.x | LDAP/AD auth |
| argon2 | 0.44.x | Password hashing |
| zod | 4.x | Validation |
| Docker Compose | v2.x | Deployment |

---

## Sources (v1.1)

- Vite `define` config option: https://vite.dev/guide/env-and-mode (HIGH confidence — official Vite docs)
- `git describe` flag reference: https://git-scm.com/docs/git-describe (HIGH confidence — official git docs)
- Vite `define` + execSync community pattern: https://github.com/vitejs/vite/discussions/3058 (MEDIUM confidence — official Vite discussions)
- vite-plugin-package-version (considered, not recommended): https://github.com/smnhgn/vite-plugin-package-version (MEDIUM confidence — reviewed for comparison)
- ZIP portability: universal standard, no source needed (HIGH confidence)

---

*Stack research for: GitLab Helper v1.4 milestone (instance monitoring, artifact cleanup, GraphQL, virtual scroll, charts, IndexedDB history)*
*Researched: 2026-03-13*
