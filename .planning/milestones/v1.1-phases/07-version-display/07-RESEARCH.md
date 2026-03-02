# Phase 7: Version Display - Research

**Researched:** 2026-03-02
**Domain:** Build-time version injection (Vite define, Docker ARG, git describe)
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Footer placement & style**
- Sticky footer bar at the bottom of every page, always visible even on short pages
- Minimal muted-foreground text — small, unobtrusive, consistent with existing UI tone
- Version string only — no links, no app name, no extra content
- Visible on ALL pages including login, register, and change-password (useful for support/debugging)

**Version string format**
- Tagged commit: `v1.1.0` (exact git tag)
- Untagged commit: `v1.1.0-abc1234` (most recent tag + 7-char short SHA)
- Missing build-arg / local dev: `dev`
- Local development (`npm run dev` without Docker) shows `dev`

**Build injection method**
- Docker build-arg `APP_VERSION` passed to both frontend and backend Dockerfiles
- A wrapper build script (`scripts/build.sh`) computes the version from `git describe`, exports APP_VERSION, then calls `docker compose build`
- Frontend receives it as a Vite env var (VITE_APP_VERSION) baked at build time
- Backend receives it as a build-arg, available at runtime via environment or embedded constant
- docker-compose.yml passes build args to both services

**Backend version exposure**
- Add `version` field to existing `/api/health` endpoint response — no new endpoint
- Log version to stdout at startup for debugging container deployments
- Frontend does NOT fetch version from backend — uses its own build-time value

### Claude's Discretion
- Exact footer height, padding, and typography sizing
- How build script handles edge cases (no git tags, shallow clones)
- Backend environment variable vs embedded constant approach

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| VER-01 | App version is displayed in the main app footer | Footer component added to AppLayout.tsx + auth page layouts; reads `import.meta.env.VITE_APP_VERSION` |
| VER-02 | Version shows git tag on tagged commits (e.g., `v1.1.0`) | `git describe --tags --exact-match` returns bare tag; build script uses this |
| VER-03 | Version shows tag+SHA on non-tag commits (e.g., `v1.1.0-abc1234`) | `git describe --tags --abbrev=7` returns `v1.1.0-N-gSHA`; script reformats to `v1.1.0-SHA` |
| VER-04 | Version is injected at build time via Docker build-arg for CI builds | Dockerfile `ARG APP_VERSION=dev` + `ENV VITE_APP_VERSION=$APP_VERSION`; docker-compose `build.args` |
</phase_requirements>

---

## Summary

Phase 7 is a straightforward build-time version injection pattern with four distinct touch points: a shell build script, two Dockerfiles, docker-compose.yml, and the React frontend. No new libraries are required on either frontend or backend. The entire version string flows from `git describe` at image build time, travels through Docker build-arg → Vite define → JavaScript constant, and surfaces as static text in a footer component.

The only architectural decision requiring care is footer scope. Login, Register, and (per CONTEXT.md) every other page must show the footer — but `LoginPage` and `RegisterPage` currently render their own full-page `min-h-screen` layouts without going through `AppLayout`. This means the footer component must be embedded in each auth page's layout or a new shared wrapper introduced. The simplest approach is a standalone `<AppFooter />` component that both `AppLayout` and each auth page render independently.

The backend version exposure is simple: `process.env.APP_VERSION` (set via Dockerfile `ENV` from the ARG) is read in the health route. Log it once at startup in `index.ts`.

**Primary recommendation:** Use Vite's built-in `import.meta.env.VITE_*` mechanism — no custom `define` needed. Set `VITE_APP_VERSION=dev` as a default in `.env` or `vite.config.ts` for local dev, and inject the real value via Docker build-arg in CI/production builds.

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Vite env vars (`VITE_*`) | Vite 7.3.1 (installed) | Bake string into JS bundle at build time | Official mechanism — no plugins needed |
| `git describe` | system git | Produce version string from tag + commit | Standard git porcelain; works on all platforms |
| Docker `ARG` / `ENV` | Docker Engine | Pass build-time value into image layers | Standard Docker build-time injection |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Bash heredoc / `printf` | Shell built-ins | Build wrapper script | Wraps `git describe` + `docker compose build` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `VITE_APP_VERSION` env var | Vite `define: { __APP_VERSION__: ... }` | Both work; `VITE_*` env vars are the conventional path — TypeScript knows `import.meta.env` shape, no extra config needed |
| Shell build script | Makefile | Make adds a dependency; shell script is zero-dependency |
| Runtime fetch from backend | Build-time injection | Runtime fetch adds latency, a flaky failure mode, and a dependency on backend uptime at page load — requirements explicitly exclude this |

**Installation:** No new packages needed.

---

## Architecture Patterns

### Recommended Project Structure
```
scripts/
└── build.sh               # Compute version + docker compose build

frontend/
├── Dockerfile              # ARG APP_VERSION=dev; ENV VITE_APP_VERSION=$APP_VERSION
├── .env                    # VITE_APP_VERSION=dev  (local dev fallback)
└── src/
    └── components/
        └── layout/
            ├── AppLayout.tsx       # Add <AppFooter /> before closing </div>
            └── AppFooter.tsx       # New: renders version string

backend/
├── Dockerfile              # ARG APP_VERSION=dev; ENV APP_VERSION=$APP_VERSION
└── src/
    ├── index.ts            # log version at startup
    └── routes/
        └── health.ts       # Add version field to response

docker-compose.yml          # build.args: APP_VERSION: ${APP_VERSION:-dev}
```

### Pattern 1: Vite VITE_* Environment Variables (Build-Time)

**What:** Any env var prefixed `VITE_` is statically replaced in the JS bundle by Vite at build time. Accessible as `import.meta.env.VITE_APP_VERSION` in TypeScript. TypeScript autocomplete works via `ImportMetaEnv` augmentation.

**When to use:** When a value is known at build time, constant for the lifetime of the image, and must not require a runtime fetch.

**Example — vite.config.ts (no change needed):**
```typescript
// Vite automatically picks up VITE_* from environment.
// For local dev, define fallback in frontend/.env:
// VITE_APP_VERSION=dev
```

**Example — consuming the value:**
```typescript
// frontend/src/components/layout/AppFooter.tsx
const version = import.meta.env.VITE_APP_VERSION ?? 'dev'
```

**TypeScript augmentation (optional but clean):**
```typescript
// frontend/src/vite-env.d.ts  (already generated by Vite scaffolding)
interface ImportMetaEnv {
  readonly VITE_APP_VERSION: string
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}
```

### Pattern 2: Docker ARG → ENV Chain

**What:** `ARG` declares a build-time variable; `ENV` promotes it to a runtime environment variable visible in subsequent `RUN` steps and in the running container.

**When to use:** Injecting values that vary per image build (version, build number, environment).

**Example — frontend/Dockerfile:**
```dockerfile
FROM node:22-alpine AS build
ARG APP_VERSION=dev
ENV VITE_APP_VERSION=$APP_VERSION
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build          # Vite picks up VITE_APP_VERSION from ENV here

FROM nginx:1.27-alpine AS runtime
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

**Example — backend/Dockerfile (add after existing build tools install):**
```dockerfile
FROM node:22-alpine AS build
# ... existing content unchanged ...
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
# ... rest unchanged ...

FROM node:22-alpine AS runtime
# ... existing content ...
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
# ... rest unchanged ...
```

Note: `ARG` does not persist into the next `FROM` stage automatically — it must be re-declared in the runtime stage.

### Pattern 3: docker-compose.yml build.args

**What:** Compose passes build args to Dockerfile `ARG` directives. The `${VAR:-default}` syntax provides a fallback when the variable is unset in the host environment.

**Example — docker-compose.yml:**
```yaml
services:
  backend:
    build:
      context: ./backend
      args:
        APP_VERSION: ${APP_VERSION:-dev}
    # ... rest of service config ...

  frontend:
    build:
      context: ./frontend
      args:
        APP_VERSION: ${APP_VERSION:-dev}
    # ... rest unchanged ...
```

### Pattern 4: git describe version computation

**What:** `git describe --tags --abbrev=7` produces:
- `v1.1.0` when HEAD is exactly tagged
- `v1.1.0-22-g753f0c9` when HEAD is 22 commits past the tag

The build script strips the commit count to produce `v1.1.0-753f0c9`.

**Example — scripts/build.sh:**
```bash
#!/usr/bin/env bash
set -euo pipefail

# Compute version from git
if git_version=$(git describe --tags --exact-match 2>/dev/null); then
  # HEAD is exactly tagged — use tag verbatim
  APP_VERSION="$git_version"
elif git_version=$(git describe --tags --abbrev=7 2>/dev/null); then
  # Strip middle commit count: v1.1.0-22-gabc1234 -> v1.1.0-abc1234
  APP_VERSION=$(echo "$git_version" | sed 's/-[0-9]*-g/-/')
else
  # No tags at all (fresh repo, shallow clone)
  APP_VERSION="dev"
fi

export APP_VERSION
echo "Building with APP_VERSION=${APP_VERSION}"
docker compose build
```

### Pattern 5: Footer component visible on all pages

**What:** The CONTEXT.md requires the footer on ALL pages — including login and register, which use their own `min-h-screen` layout, not `AppLayout`. The cleanest solution is a small standalone `<AppFooter />` component that each layout includes.

**AppLayout.tsx change:**
```tsx
// Before closing </div> of the min-h-screen container:
<footer className="border-t border-border py-2 text-center">
  <span className="text-xs text-muted-foreground">
    {import.meta.env.VITE_APP_VERSION ?? 'dev'}
  </span>
</footer>
```

Or extract to `AppFooter.tsx` and import in both `AppLayout` and each auth page.

**Auth page change (LoginPage, RegisterPage, ChangePasswordPage):**
Each uses `<div className="min-h-screen flex items-center justify-center ...">`. Convert to a flex-column layout with the footer at the bottom:
```tsx
<div className="min-h-screen flex flex-col bg-background">
  <div className="flex-1 flex items-center justify-center">
    {/* existing centered content */}
  </div>
  <AppFooter />
</div>
```

### Pattern 6: Backend health endpoint + startup log

**Example — backend/src/routes/health.ts:**
```typescript
const APP_VERSION = process.env.APP_VERSION ?? 'dev';

// In healthRoutes:
return reply.send({
  status: 'ok',
  timestamp: new Date().toISOString(),
  version: APP_VERSION,
});
```

**Example — backend/src/index.ts (after server starts listening):**
```typescript
const APP_VERSION = process.env.APP_VERSION ?? 'dev';
// After server.listen():
server.log.info({ version: APP_VERSION }, 'App version');
```

### Anti-Patterns to Avoid

- **Setting VITE_ vars in the runtime nginx stage:** The bundle is already compiled. Setting env vars in the nginx stage has no effect on baked JS. The `ENV VITE_APP_VERSION` must be set before `npm run build` in the build stage.
- **Re-declaring ARG in the same stage after FROM:** `ARG` inherits automatically within a single stage. But a new `FROM` stage resets all ARGs — re-declare before using.
- **Relying on `import.meta.env.VITE_APP_VERSION` without a fallback:** If the build runs without the env var set (e.g., CI without the build script), Vite injects `undefined`. Always use `?? 'dev'` or a `.env` file default.
- **Fetching version from backend:** Explicitly out of scope per requirements and CONTEXT.md.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Version string format | Custom SHA extraction logic | `git describe --tags --abbrev=7` + `sed` | git describe handles all edge cases (merge commits, annotated vs lightweight tags, dirty working tree flag) |
| Build-time constant injection | Custom webpack/rollup plugin | Vite's native `VITE_*` env var mechanism | Already supported, typed via `import.meta.env`, no extra configuration |

**Key insight:** The entire version pipeline is stitchable from standard tools (git, bash sed, Docker ARG, Vite env) — no library needed anywhere in this phase.

---

## Common Pitfalls

### Pitfall 1: ARG not re-declared in multi-stage Dockerfile
**What goes wrong:** `ARG APP_VERSION=dev` declared in the `build` stage is invisible in the `runtime` stage. The runtime container starts with `APP_VERSION` unset, backend reads `'dev'` regardless of what was passed.
**Why it happens:** Docker multi-stage build ARG scoping — each `FROM` starts a fresh ARG namespace.
**How to avoid:** Add `ARG APP_VERSION=dev` (and `ENV APP_VERSION=$APP_VERSION`) in BOTH the build stage AND the runtime stage of backend/Dockerfile.
**Warning signs:** `APP_VERSION=dev` always in health endpoint even after tagged build.

### Pitfall 2: Vite bakes env var at build time, not Docker runtime
**What goes wrong:** Developer adds `ENV VITE_APP_VERSION=v1.0.0` to the nginx runtime stage expecting it to work. The JS bundle was already compiled in the build stage — the runtime ENV has no effect.
**Why it happens:** Vite replaces `import.meta.env.VITE_*` at compile/bundle time, not at page-serve time.
**How to avoid:** The `ENV VITE_APP_VERSION=$APP_VERSION` line must appear BEFORE `RUN npm run build` in the build stage.
**Warning signs:** Footer always shows `dev` or `undefined` despite `docker compose build --build-arg APP_VERSION=v1.0.0`.

### Pitfall 3: git describe on shallow clone
**What goes wrong:** CI pipelines often do `git clone --depth=1`. `git describe` requires tag history and fails with `fatal: No names found, cannot describe anything`.
**Why it happens:** Shallow clones truncate git history — tags that annotate older commits are not fetched.
**How to avoid:** Build script falls back to `'dev'` (with `2>/dev/null` and `||`). CI pipeline should use `git fetch --tags` or `git clone --depth=1 --tags` if exact version strings are required.
**Warning signs:** `APP_VERSION=dev` in CI even on tagged commits.

### Pitfall 4: Footer breaks auth page centering
**What goes wrong:** LoginPage uses `min-h-screen flex items-center justify-center` — adding footer inside that div puts it next to the form rather than at the bottom.
**Why it happens:** Single-axis flex centering centers all children together.
**How to avoid:** Restructure auth page to `flex-col`: outer = `flex flex-col min-h-screen`, inner = `flex-1 flex items-center justify-center`, footer = block-level element after.
**Warning signs:** Footer appears horizontally beside the login form.

### Pitfall 5: `git describe --tags` with no tags
**What goes wrong:** On a fresh repo or one with only annotated tags on branches not reachable from HEAD, `git describe` exits non-zero.
**Why it happens:** `git describe` requires at least one reachable tag.
**How to avoid:** Build script wraps both `--exact-match` and fallback `--tags` calls with `2>/dev/null`; defaults to `'dev'` if both fail.

---

## Code Examples

Verified patterns from Vite official documentation and Docker documentation.

### Vite: Reading VITE_* env var in React component
```typescript
// Source: Vite official docs — https://vitejs.dev/guide/env-and-mode
// VITE_APP_VERSION is replaced at build time with its string value
const version = import.meta.env.VITE_APP_VERSION ?? 'dev'
```

### Vite: TypeScript type augmentation for custom env vars
```typescript
// frontend/src/vite-env.d.ts
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_VERSION: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
```

### Vite: Local dev fallback via .env file
```bash
# frontend/.env
VITE_APP_VERSION=dev
```
This file should be committed (it contains no secrets). `.env.local` should remain gitignored.

### Docker: Full frontend Dockerfile with version injection
```dockerfile
FROM node:22-alpine AS build
ARG APP_VERSION=dev
ENV VITE_APP_VERSION=$APP_VERSION    # Must be set BEFORE npm run build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine AS runtime
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

### Docker: Backend Dockerfile additions (both stages)
```dockerfile
# In the build stage, after existing tools:
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION

# In the runtime stage, after FROM:
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
```

### docker-compose.yml: Passing build args
```yaml
services:
  backend:
    build:
      context: ./backend
      args:
        APP_VERSION: ${APP_VERSION:-dev}
    # ... existing config (restart, secrets, volumes, etc.) unchanged ...

  frontend:
    build:
      context: ./frontend
      args:
        APP_VERSION: ${APP_VERSION:-dev}
    # ... existing config unchanged ...
```

### git describe: version computation in build.sh
```bash
#!/usr/bin/env bash
set -euo pipefail

if git_version=$(git describe --tags --exact-match 2>/dev/null); then
  APP_VERSION="$git_version"
elif git_version=$(git describe --tags --abbrev=7 2>/dev/null); then
  # v1.1.0-22-g753f0c9 -> v1.1.0-753f0c9
  APP_VERSION=$(echo "$git_version" | sed 's/-[0-9]*-g/-/')
else
  APP_VERSION="dev"
fi

export APP_VERSION
echo "Building with APP_VERSION=${APP_VERSION}"
docker compose build
```

### AppFooter component
```tsx
// frontend/src/components/layout/AppFooter.tsx
export function AppFooter() {
  const version = import.meta.env.VITE_APP_VERSION ?? 'dev'
  return (
    <footer className="border-t border-border py-2 text-center">
      <span className="text-xs text-muted-foreground">{version}</span>
    </footer>
  )
}
```

### AppLayout.tsx: Add footer
```tsx
// Add AppFooter import and render after </main> before closing </div>
<footer className="border-t border-border py-2 text-center">
  <span className="text-xs text-muted-foreground">
    {import.meta.env.VITE_APP_VERSION ?? 'dev'}
  </span>
</footer>
```

### Auth page layout restructure (LoginPage pattern)
```tsx
// Outer: flex-col instead of centering everything together
<div className="min-h-screen flex flex-col bg-background">
  {/* Centered form area grows to fill space */}
  <div className="flex-1 flex items-center justify-center">
    <div className="w-full max-w-sm space-y-6">
      {/* ... existing form content unchanged ... */}
    </div>
  </div>
  <AppFooter />
</div>
```

### Backend health.ts: Add version field
```typescript
const APP_VERSION = process.env.APP_VERSION ?? 'dev';

// In healthRoutes GET /api/health success response:
return reply.send({
  status: 'ok',
  timestamp: new Date().toISOString(),
  version: APP_VERSION,
});
```

### Backend index.ts: Startup version log
```typescript
const APP_VERSION = process.env.APP_VERSION ?? 'dev';
// After server.listen() call:
server.log.info({ version: APP_VERSION }, 'App version');
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `process.env` / webpack DefinePlugin | `import.meta.env.VITE_*` | Vite 2.0 (2021) | Standard Vite mechanism; TypeScript-typed via `ImportMetaEnv` |
| Manual version file committed to git | `git describe` at build time | Industry consensus | Version string always matches git history; no manual step |

**Deprecated/outdated:**
- Vite `define: { __APP_VERSION__: JSON.stringify(...) }` in vite.config.ts: Functional but non-standard. `VITE_*` env vars are the conventional mechanism and require no vite.config.ts changes.

---

## Open Questions

1. **`offline.html` version string**
   - What we know: STATE.md flags this as a concern — offline.html is in `public/` and served by the service worker; Vite does not process public/ files with env var replacement
   - What's unclear: Whether support/debugging benefit justifies a post-build substitution step (e.g., `sed -i`)
   - Recommendation: CONTEXT.md and REQUIREMENTS.md both mark this out of scope ("Version in offline.html: marginal value"). Skip it — do not add post-build substitution.

2. **`ChangePasswordPage` layout**
   - What we know: It is reached via `AppLayout` (it's a child route under `PrivateRoute → AppLayout`). Footer added to `AppLayout` will naturally appear there.
   - What's unclear: Nothing — it is already covered by `AppLayout`.
   - Recommendation: No separate handling needed for ChangePasswordPage.

3. **Shallow clone handling in CI**
   - What we know: The build script defaults to `'dev'` if `git describe` fails
   - What's unclear: Whether the project's CI (future Phase 8 work) will use shallow clones
   - Recommendation: Document in build.sh comments that CI needs `git fetch --tags` for accurate version strings. Acceptable failure mode for Phase 7 — defaults gracefully.

---

## Validation Architecture

> `workflow.nyquist_validation` not present in config.json — skipping this section.

---

## Sources

### Primary (HIGH confidence)
- Vite official docs: https://vitejs.dev/guide/env-and-mode — `VITE_*` env var mechanism, `import.meta.env`, TypeScript typing
- Docker official docs: https://docs.docker.com/build/building/build-arguments/ — `ARG` / `ENV` chain in multi-stage builds
- `git describe` man page / git-scm.com: https://git-scm.com/docs/git-describe — `--tags`, `--exact-match`, `--abbrev` flags
- Local verification: `git describe --tags --abbrev=7` on this repo produces `v1.0-22-g753f0c9` — confirms tag exists and format is as expected
- Local verification: Vite 7.3.1 installed in `frontend/node_modules/`

### Secondary (MEDIUM confidence)
- Vite community convention: `VITE_*` preferred over `define:{}` for string constants — consistent across multiple Vite project templates and official create-vite scaffolding

### Tertiary (LOW confidence)
- None

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — verified against installed Vite version and Docker documentation
- Architecture: HIGH — all patterns derived from official Vite and Docker mechanisms; code examples match existing project conventions exactly
- Pitfalls: HIGH — multi-stage ARG scoping is well-documented Docker behavior; build-time-only Vite baking is fundamental to Vite's design

**Research date:** 2026-03-02
**Valid until:** 2026-06-02 (stable tools — Vite env mechanism and Docker ARG are not fast-moving)
