# Architecture Patterns

**Domain:** Admin permission bypass, deployment ZIP packaging, build-time version injection
**Project:** GitLab Helper v1.1 milestone (additive to existing v1.0 architecture)
**Researched:** 2026-03-02
**Confidence:** HIGH — based on direct inspection of the existing codebase

---

## Scope Note

This document focuses exclusively on the three new v1.1 features. The existing v1.0 architecture
(Fastify plugin system, Drizzle ORM, SSE pipeline poller, session-based auth, Docker Compose) is
established and not changing structurally. Only integration points and delta changes are documented.

---

## Existing Architecture Reference (v1.0)

### Relevant Component Map

```
backend/src/
  routes/
    actions.ts          <-- MODIFIED: admin bypass in GET / and POST /:id/trigger
    admin/
      permissions.ts    <-- READ ONLY: no change needed
  middleware/
    require-auth.ts     <-- READ ONLY: no change needed
    require-admin.ts    <-- READ ONLY: no change needed
  services/
    pipeline-poller.ts  <-- READ ONLY: SSE isAdmin bypass already implemented
  db/schema.ts          <-- READ ONLY: users.is_admin column already present

frontend/src/
  components/layout/
    AppLayout.tsx       <-- MODIFIED: add footer with version
  context/
    AuthContext.tsx     <-- READ ONLY: is_admin already surfaced
  vite-env.d.ts         <-- MODIFIED or CREATED: declare __APP_VERSION__ global

frontend/
  vite.config.ts        <-- MODIFIED: add define block for version injection
  Dockerfile            <-- MODIFIED: add ARG APP_VERSION / ENV VITE_APP_VERSION

project root/
  docker-compose.yml    <-- READ ONLY: remains the dev compose
  scripts/
    build-release.sh    <-- CREATED: new file, new directory
```

### Session Shape (already established)
```typescript
interface Session {
  user_id: number
  username: string
  is_admin: boolean         // drives admin bypass — already in session
  auth_source: 'local' | 'ldap'
  must_change_password: boolean
}
```

### SseClient Interface (already established, already handles admin bypass)
```typescript
export interface SseClient {
  send: (data: string) => void;
  isAdmin: boolean;           // already used to bypass permittedActionIds filter
  permittedActionIds: Set<number>;
}
```

---

## Feature 1: Admin Permission Bypass

### Current State vs Required State

The SSE path already implements admin bypass correctly in `pipeline-poller.ts`
`broadcastStatusUpdate` and in the `/stream` handler. The two HTTP routes in `actions.ts` do not.

#### Gap 1: GET /api/actions returns nothing for admins without explicit grants

**File:** `backend/src/routes/actions.ts`, GET `/` handler (approx. lines 74–110)

The query uses an `INNER JOIN` against `userActionPermissions`, which returns zero rows for an
admin who has no explicit grants. The fix branches on `request.session.is_admin` before the query:

```typescript
// BEFORE (existing)
const permitted = db
  .select({ ... })
  .from(actions)
  .innerJoin(
    userActionPermissions,
    and(eq(userActionPermissions.action_id, actions.id),
        eq(userActionPermissions.user_id, userId))
  )
  .where(eq(actions.is_active, 1))
  .all();

// AFTER (required)
const isAdmin = Boolean(request.session.is_admin);
const permitted = isAdmin
  ? db.select({ ... }).from(actions).where(eq(actions.is_active, 1)).all()
  : db.select({ ... }).from(actions)
      .innerJoin(userActionPermissions,
        and(eq(userActionPermissions.action_id, actions.id),
            eq(userActionPermissions.user_id, userId)))
      .where(eq(actions.is_active, 1))
      .all();
```

No schema changes. No middleware changes. One file, one conditional branch.

#### Gap 2: POST /api/actions/:id/trigger blocks admins via DB permission lookup

**File:** `backend/src/routes/actions.ts`, POST `/:id/trigger` handler (approx. lines 181–295)

Current check fetches from `userActionPermissions` and returns 403 if no row found:

```typescript
// BEFORE (existing)
const permission = db.select().from(userActionPermissions)
  .where(and(
    eq(userActionPermissions.user_id, userId),
    eq(userActionPermissions.action_id, actionId)
  ))
  .get();

if (!permission) {
  return reply.status(403).send({ error: 'Forbidden' });
}

// AFTER (required)
const isAdmin = Boolean(request.session.is_admin);
if (!isAdmin) {
  const permission = db.select().from(userActionPermissions)
    .where(and(
      eq(userActionPermissions.user_id, userId),
      eq(userActionPermissions.action_id, actionId)
    ))
    .get();

  if (!permission) {
    return reply.status(403).send({ error: 'Forbidden' });
  }
}
```

No schema changes. No audit log changes (admin trigger is already logged with `action.triggered`).

#### Gap 3: SSE stream — already correct

The `/stream` handler (lines 145–156) already reads `request.session.is_admin` and sets
`client.isAdmin = true`. `broadcastStatusUpdate` already bypasses the `permittedActionIds` filter
for admin clients. No change needed.

### Data Flow After Fix

```
Admin: GET /api/actions
  -> requireAuth (passes — session.user_id present)
  -> isAdmin === true -> query all active actions (no JOIN)
  -> returns full action list

Admin: POST /api/actions/:id/trigger
  -> requireAuth passes
  -> isAdmin === true -> skip permission DB lookup
  -> load action, call GitLab API, write audit log, broadcast SSE
  -> 200 OK

Admin: GET /api/actions/stream (SSE)
  -> already works correctly — no change
```

### Component Changes for Feature 1

| File | Type | Change |
|------|------|--------|
| `backend/src/routes/actions.ts` | MODIFIED | Add `isAdmin` branch in GET `/` and POST `/:id/trigger` |

No schema changes. No new files. No frontend changes.

---

## Feature 2: Distributable Production Deployment ZIP

### Problem Statement

The current `docker-compose.yml` contains a test LDAP service (`osixia/openldap`) inappropriate
for production. It uses `build:` directives (builds from source). Deployers need a self-contained
ZIP with a clean compose file, parameterised port, and pre-configured image references.

### Approach: Bash Generator Script

A single bash script at `scripts/build-release.sh` generates the deployment ZIP at release time.
The production `docker-compose.yml` content lives as a heredoc inside the script — it is the single
source of truth for the production deployment shape, not a committed file.

### Script Interface

```bash
./scripts/build-release.sh [--port PORT] [--tag TAG] [--registry REGISTRY]

# Defaults:
#   --port     80
#   --tag      from git describe --tags --always
#   --registry ghcr.io/your-org (or configured default)

# Output:
#   ./dist/gitlab-helper-<tag>.zip
```

### ZIP Contents

```
gitlab-helper-<tag>.zip
  docker-compose.yml        # Production compose (no ldap, image: refs, parameterised port)
  config.yaml               # Ready-to-edit (copied from config.yaml.example)
  .env.example              # SESSION_SECRET, PORT placeholders
  secrets/
    gitlab_token.example    # Empty placeholder with instructions
  README-deploy.md          # Minimal: prerequisites, steps, first-run credential
```

### Production docker-compose.yml Structure (generated)

```yaml
services:
  backend:
    image: <registry>/gitlab-helper-backend:<tag>
    restart: unless-stopped
    secrets:
      - gitlab_token
    volumes:
      - ./config.yaml:/app/config.yaml:ro
      - sqlite_data:/app/data
    env_file: .env
    expose:
      - "3000"
    healthcheck:
      test: ["CMD", "wget", "--no-verbose", "--tries=1", "--spider", "http://127.0.0.1:3000/api/health"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 10s

  frontend:
    image: <registry>/gitlab-helper-frontend:<tag>
    restart: unless-stopped
    ports:
      - "<port>:80"
    depends_on:
      backend:
        condition: service_healthy

secrets:
  gitlab_token:
    file: ./secrets/gitlab_token

volumes:
  sqlite_data:
```

Differences from dev `docker-compose.yml`:
- `ldap:` service absent
- `backend.depends_on: ldap` absent
- `image:` replaces `build:` for both services
- Port is script-substituted (not hardcoded `80:80`)
- No `ldap` volume

### New Files

| File | Type | Notes |
|------|------|-------|
| `scripts/build-release.sh` | CREATED | Bash generator, `chmod +x` |
| `scripts/` directory | CREATED | New directory at project root |

### Files Not Modified

- `docker-compose.yml` — remains the development compose unchanged
- `config.yaml.example` — used as source for ZIP content (copied, not modified)
- `backend/Dockerfile`, `frontend/Dockerfile` — not modified by this script; built separately by CI

### .gitignore

Add `dist/` and `*.zip` to root `.gitignore` to prevent accidental commit of generated artefacts.

---

## Feature 3: App Version in Page Footer

### Approach: Build-Time Injection via Vite `define`

Version is a build-time constant. No runtime API call, no backend change, no network overhead.
Vite's `define` option replaces `__APP_VERSION__` with a string literal at bundle compilation time.

### Version String Format

Provided by `git describe --tags --always`:
- Tagged commit: `v1.1.0`
- Untagged commit: `v1.1.0-3-gabcd123` (3 commits after tag, short SHA)
- No tags at all: `abcd123` (short SHA only)

The frontend `Dockerfile` receives the version via a build arg at CI/CD image build time.
Local dev falls back to `git describe` run inside `vite.config.ts`.

### Data Flow

```
CI/CD:
  git describe --tags --always -> "v1.1.0"
  docker build --build-arg APP_VERSION=v1.1.0 frontend/
    -> ENV VITE_APP_VERSION=v1.1.0 set in Dockerfile
    -> npm run build (Vite reads VITE_APP_VERSION, injects into bundle)
  Image contains bundle with __APP_VERSION__ = "v1.1.0"

Local dev:
  npm run dev (Vite)
    -> vite.config.ts runs execSync('git describe --tags --always')
    -> __APP_VERSION__ = "v1.1.0-3-gabcd123" (or "dev" if git fails)

Runtime:
  Browser loads bundle
  AppLayout.tsx renders: <footer>v1.1.0</footer>
  No API call, no backend involvement
```

### Files Modified

#### `frontend/vite.config.ts`

Add `define` block. Use `VITE_APP_VERSION` env var first (set by Dockerfile), fall back to
`git describe`:

```typescript
import { execSync } from 'child_process'
import { defineConfig } from 'vite'
// ... existing imports ...

function getGitVersion(): string {
  try {
    return execSync('git describe --tags --always', { encoding: 'utf8' }).trim()
  } catch {
    return 'dev'
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(process.env.VITE_APP_VERSION ?? getGitVersion()),
  },
  plugins: [
    // ... existing plugins unchanged (react, tailwindcss, VitePWA) ...
  ],
  resolve: {
    alias: { '@': '/src' },
  },
})
```

#### `frontend/src/components/layout/AppLayout.tsx`

Add `<footer>` after `<main>`. The layout currently has no footer element.

```tsx
// Existing structure:
<div className="min-h-screen flex flex-col bg-background text-foreground">
  <header>...</header>
  <main className="flex-1">...</main>
  {/* ADD: */}
  <footer className="border-t border-border py-2 text-center text-xs text-muted-foreground">
    v{__APP_VERSION__}
  </footer>
</div>
```

The `__APP_VERSION__` global is used directly — no import needed (it's a Vite `define` constant).

#### `frontend/src/vite-env.d.ts` (check existence first; create or append)

```typescript
/// <reference types="vite/client" />

declare const __APP_VERSION__: string;
```

Check if `vite-env.d.ts` already exists in `frontend/src/`. If it does, append the `declare const`
line. If it does not, create it with the `/// <reference>` line included.

#### `frontend/Dockerfile`

Add `ARG` and `ENV` before the build stage's `npm run build`:

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG APP_VERSION=dev
ENV VITE_APP_VERSION=$APP_VERSION
RUN npm run build

FROM nginx:1.27-alpine AS runtime
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

The `ARG` must be declared in the `build` stage (before `RUN npm run build`). It does not need to
be in the `runtime` stage since it's only needed at compile time.

### Files Modified for Feature 3

| File | Type | Change |
|------|------|--------|
| `frontend/vite.config.ts` | MODIFIED | Add `define: { __APP_VERSION__ }` with git describe fallback |
| `frontend/src/components/layout/AppLayout.tsx` | MODIFIED | Add `<footer>` with version string |
| `frontend/src/vite-env.d.ts` | MODIFIED or CREATED | Declare `__APP_VERSION__: string` global |
| `frontend/Dockerfile` | MODIFIED | Add `ARG APP_VERSION` / `ENV VITE_APP_VERSION` |

---

## Complete Component Change Summary

### Modified

| File | Feature | Change Scope |
|------|---------|-------------|
| `backend/src/routes/actions.ts` | Admin bypass | Add `isAdmin` branch in 2 handlers (~10 lines each) |
| `frontend/src/components/layout/AppLayout.tsx` | Version footer | Add `<footer>` element (~5 lines) |
| `frontend/vite.config.ts` | Version footer | Add `define` block + helper function (~15 lines) |
| `frontend/src/vite-env.d.ts` | Version footer | Add `declare const __APP_VERSION__: string` (1 line) |
| `frontend/Dockerfile` | Version footer | Add `ARG`/`ENV` lines (2 lines) |

### Created

| File | Feature | Notes |
|------|---------|-------|
| `scripts/build-release.sh` | Deployment ZIP | New directory + new bash script |

### Not Modified

| File | Reason |
|------|--------|
| `backend/src/db/schema.ts` | `users.is_admin` already exists |
| `backend/src/middleware/require-auth.ts` | Auth logic unchanged |
| `backend/src/middleware/require-admin.ts` | Admin guard unchanged |
| `backend/src/services/pipeline-poller.ts` | SSE admin bypass already complete |
| `backend/src/routes/admin/permissions.ts` | Permission management UI unchanged |
| `docker-compose.yml` | Remains dev compose; prod compose generated by script |
| `backend/Dockerfile` | No version injection needed in backend |

---

## Recommended Build Order

### Step 1: Admin permission bypass (backend only)

Priority: highest. Delivers immediate user value. Zero risk — two surgical edits, one file.

**Implementation path:**
1. Edit `backend/src/routes/actions.ts`: add `isAdmin` branch to GET `/` handler
2. Edit `backend/src/routes/actions.ts`: add `isAdmin` branch to POST `/:id/trigger` handler
3. Write unit tests for both cases (admin gets all actions, admin can trigger without explicit grant)

**Verification:** Log in as admin, confirm dashboard shows all actions. Confirm trigger works
without prior permission grant.

**Dependencies:** None.

### Step 2: Version footer (frontend + build tooling)

Priority: medium. Self-contained, no backend work, no runtime cost.

**Implementation path:**
1. Check if `frontend/src/vite-env.d.ts` exists; add `declare const __APP_VERSION__: string`
2. Modify `frontend/vite.config.ts`: add `define` block
3. Modify `frontend/src/components/layout/AppLayout.tsx`: add `<footer>` element
4. Modify `frontend/Dockerfile`: add `ARG APP_VERSION` / `ENV VITE_APP_VERSION`

**Verification:** Run `npm run dev` in `frontend/`; check footer shows git describe output.
Run `VITE_APP_VERSION=v1.1.0-test npm run build` to verify env var override.

**Dependencies:** None. Can be done in parallel with Step 1.

### Step 3: Deployment ZIP script

Priority: medium. No backend or frontend code. Requires Step 2 to be settled first
(so the `frontend/Dockerfile` ARG is in place before the script packages it).

**Implementation path:**
1. Create `scripts/` directory
2. Write `scripts/build-release.sh` with arg parsing, heredoc compose template, file assembly, zip
3. Add `dist/` and `*.zip` to root `.gitignore`
4. Test by running the script on a clean checkout and deploying the ZIP to a test VM

**Verification:** Unzip on a machine with Docker Compose; `docker compose up -d`; app should start
without LDAP container; verify no LDAP dependency errors.

**Dependencies:** `frontend/Dockerfile` must have `ARG APP_VERSION` in place (from Step 2).

---

## Anti-Patterns to Avoid

### Anti-Pattern 1: Admin bypass in middleware rather than route handler
**What:** Adding `if (is_admin) return` to `requireAuth` or adding a `skipPermissionIfAdmin`
middleware hook applied globally.
**Why bad:** Permission bypass is an application-level concern, not an authentication concern.
Mixing them makes both harder to test and reason about.
**Instead:** Branch inside `actions.ts` where the permission check lives. Keep middleware lean.

### Anti-Pattern 2: Runtime `/api/version` endpoint for version display
**What:** Backend reads an env var at runtime and returns it via `GET /api/version`.
**Why bad:** Adds a network round-trip for purely static data that is known at build time.
**Instead:** Vite `define` injects the version as a bundle constant. Zero runtime cost.

### Anti-Pattern 3: Committing a separate `docker-compose.prod.yml`
**What:** A separate file committed to the repo alongside `docker-compose.yml`.
**Why bad:** Two compose files diverge over time. Developers make changes to dev compose and
forget to mirror them to the prod version.
**Instead:** The bash script generates prod compose from a heredoc. The script is the single
source of truth for the production deployment shape.

### Anti-Pattern 4: Using `import.meta.env.VITE_APP_VERSION` instead of `define`
**What:** Using the standard Vite env var pattern (`VITE_` prefix, `import.meta.env` access).
**Why bad:** Works, but `import.meta.env` is Vite-specific bundler syntax that leaks into
source files. `define` produces a compile-time constant with no runtime object access.
**Instead:** `define: { __APP_VERSION__: JSON.stringify(...) }` with a TypeScript ambient
declaration. Cleaner, more explicit, and consistent with build-tool-agnostic patterns.

### Anti-Pattern 5: Placing the `ARG APP_VERSION` in the wrong Dockerfile stage
**What:** Declaring `ARG APP_VERSION` in the `runtime` (nginx) stage instead of the `build`
(node) stage.
**Why bad:** The `ARG` must be in scope when `npm run build` runs. In a multi-stage Dockerfile,
`ARG` declarations do not carry across stage boundaries unless re-declared.
**Instead:** Declare `ARG APP_VERSION` and `ENV VITE_APP_VERSION=$APP_VERSION` in the `build`
stage, before the `RUN npm run build` line.

---

## Integration Points

### Admin bypass + SSE consistency
After fixing the two HTTP routes, the full admin experience is consistent:
- GET `/api/actions`: returns all active actions (no JOIN against permissions)
- POST `/:id/trigger`: executes without permission row check
- GET `/api/actions/stream` (SSE): already returns all status updates for admin clients

No further SSE changes needed.

### Admin bypass + permissions management UI
The admin-facing permissions UI (`AdminUsersPage`, `permissionRoutes`) manages
`userActionPermissions` rows for non-admin users. Admin bypass is implicit and invisible in the
UI — no row is written or needed for admins. The permissions panel for an admin user may show
zero explicit grants, which is correct and expected.

### Version string + release ZIP
The `build-release.sh` script uses the `--tag` argument both as the ZIP filename suffix and as
the `APP_VERSION` build arg passed to `docker build` commands in CI (the script itself documents
the CI command to run). Both must agree to avoid version mismatch between the ZIP name and the
version string displayed in the footer.

---

## Sources

All findings are HIGH confidence — based on direct codebase inspection of the installed v1.0
codebase.

- `backend/src/routes/actions.ts`: permission checks in GET `/` (line ~99, INNER JOIN) and
  POST `/:id/trigger` (line ~192, DB lookup)
- `backend/src/services/pipeline-poller.ts`: SSE admin bypass already in `broadcastStatusUpdate`
  and `SseClient.isAdmin`
- `backend/src/routes/actions.ts` (stream handler): lines 145–159, `isAdmin` already set
- `frontend/src/components/layout/AppLayout.tsx`: flex-col layout, no existing footer
- `frontend/vite.config.ts`: existing plugin list (react, tailwindcss, VitePWA); no `define` block
- `frontend/Dockerfile`: two-stage build; no existing `ARG`/`ENV` for version
- `docker-compose.yml`: ldap service present, `80:80` hardcoded, `build:` directives
- Vite `define` API: https://vitejs.dev/config/shared-options.html#define (stable, official)
- Docker multi-stage ARG scoping: https://docs.docker.com/reference/dockerfile/#arg (official)
