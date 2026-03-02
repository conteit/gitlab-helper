# Feature Research — v1.1 Milestone

**Domain:** CI/CD Pipeline Proxy Dashboard — Admin Bypass, Deployment Packaging, Version Display
**Researched:** 2026-03-02
**Confidence:** HIGH — All three features are well-understood patterns with direct evidence from the existing codebase. No ambiguous external dependencies.

---

## Scope

This document covers only the three **new** features for v1.1. The full v1.0 feature landscape is in the prior research file. These features are additive, not rewrites.

---

## Table Stakes

Features users and operators expect in any internal tool of this maturity. Missing these = the tool feels unfinished or creates operational friction.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Admin bypass of per-action permissions** | Admin is the system owner. Requiring admins to manually grant themselves access to every action they configure is friction without security benefit — admin already has full CRUD on every action and user | LOW | Already partially implemented: SSE stream (actions.ts:145-157) checks `is_admin` and gives all-action visibility. Trigger route (actions.ts:192-207) still enforces permission table lookup — the bypass is incomplete. Two touch points: GET /api/actions list query and POST /api/actions/:id/trigger permission check |
| **Version visible in app footer** | Operators deploying Docker Compose need to know what version is running without SSH access. Support and audit conversations require "what version are you on?" | LOW | Standard pattern for internal tools. Vite `define` injects a build-time constant; footer component reads it. Git tag is the canonical version identifier (`git describe --tags`). Non-tag builds show `tag+SHA` (e.g., `v1.0.0-3-gabcdef1`) |
| **Distributable production deployment ZIP** | The current docker-compose.yml is a development file (includes `ldap` service, builds from source). Deployers need a clean package they can unzip and run — no source, no test LDAP, pre-configured for their registry and port | MEDIUM | Standard "release artifact" pattern for self-hosted Docker tools. The ZIP contains: a generated docker-compose.yml referencing published image tags, config.yaml.example renamed to config.yaml for editing, secrets/ placeholder, README, and the generator script itself |

---

## Differentiators

Features that meaningfully improve the operator experience beyond baseline expectations.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **Bash generator script for docker-compose.yml** | Deployers often have non-standard ports (8080, 443) or private registries. A parameterized generator (`--port 8443 --registry registry.example.com --tag v1.1.0`) creates a correct compose file without manual YAML editing errors | LOW | `generate-compose.sh` with `--port`, `--image-tag`, `--registry` flags. Outputs to stdout or `-o docker-compose.yml`. Uses `sed` or heredoc substitution — no external dependencies. Idempotent: re-running with different args regenerates safely |
| **`git describe` version format** | Showing `v1.0.0` on tagged releases and `v1.0.0-3-gabcdef1` on dev/pre-release builds gives operators precise reproducibility info without separate build metadata files | LOW | `git describe --tags --always --dirty` in build script. Vite `define: { __APP_VERSION__: JSON.stringify(version) }` injects at build time. TypeScript `declare const __APP_VERSION__: string` for type safety |

---

## Anti-Features

Features that seem natural to add alongside these three but should be explicitly rejected.

| Anti-Feature | Why Requested | Why Problematic | Alternative |
|--------------|---------------|-----------------|-------------|
| **Admin auto-grant on promote** | "When I make someone admin, automatically give them all action permissions" | Pollutes the `user_action_permissions` table with rows that will never be read (bypass is implicit). If user is later demoted from admin, the phantom rows would incorrectly give them access to everything | Implement bypass as a pure code-level check: `if (is_admin) return permitted_result`. Never write permission rows for admin users |
| **Version badge with update-available indicator** | "Show if a newer version is available" | Requires phoning home to a version endpoint or registry. Internal tools must never make unexpected outbound calls. Creates privacy and air-gap deployment concerns | Static build-time version only. Operators check for updates through their own release process |
| **`--env-file` or `.env` baked into the ZIP** | "Pre-populate the `.env` with defaults" | Risks shipping with example secrets that deployers forget to change. The existing pattern (`.env.example` → operator copies to `.env`) is safer | Include `.env.example` in the ZIP, never `.env` |
| **Multi-arch Docker image selection in generator** | "Let the script detect the target platform" | Adds `docker` command dependency to the generator, complicating air-gap use. Multi-arch is handled by the image manifest (linux/amd64, linux/arm64 in the same tag) | Use standard `docker.io/library`-style image reference; Docker pulls correct arch automatically |
| **Version stored in DB** | "Track deployment version in audit log on startup" | Redundant (image tag already pins version), adds a migration per release, and creates false precision (DB might have been migrated from an older version) | Version is a build artifact concern, not a data concern |

---

## Feature Dependencies

```
[Admin Bypass of Permissions]
    └──depends on──> [is_admin field in session] (already present: session.is_admin)
    └──depends on──> [requireAuth middleware] (already present)
    └──modifies──> [GET /api/actions — list query] (currently JOIN-filters by user_action_permissions)
    └──modifies──> [POST /api/actions/:id/trigger — permission check] (currently 403 if no row)
    └──no schema change required (user_action_permissions table unchanged)

[Version Display in Footer]
    └──depends on──> [git tag at build time] (CI must run after tagging)
    └──depends on──> [Vite define config] (vite.config.ts, already controlled)
    └──depends on──> [AppLayout.tsx footer slot] (no footer currently — needs to be added)
    └──no backend changes required

[Deployment ZIP + Generator Script]
    └──depends on──> [published Docker images for backend and frontend] (CI must push before ZIP is created)
    └──depends on──> [config.yaml.example] (already exists in repo root)
    └──depends on──> [secrets/ structure] (already exists with .gitkeep)
    └──no application code changes required — pure packaging artifact
    └──generator script is standalone bash, no Node.js dependency

[Existing: SSE admin visibility]
    └──partially implements admin bypass already (actions.ts:145-157)
    └──new bypass must be consistent with this existing pattern
```

### Dependency Notes

- **Admin bypass does not require a migration.** The `users.is_admin` column and `session.is_admin` already exist. The change is purely in query logic and the trigger-route permission check.
- **SSE already has admin bypass logic.** `actions.ts` lines 145-157 already handle `isAdmin` for SSE stream filtering. The new bypass must mirror this exact pattern for the list query and trigger route to keep behavior consistent.
- **Version display requires footer DOM.** `AppLayout.tsx` currently has no `<footer>` element. A footer needs to be added below the `<main>` flex child. The version string is injected at Vite build time — no API endpoint needed.
- **Generator script is independent.** It has no dependency on the application code. It can be developed, tested, and shipped as a standalone bash script. The only coupling is knowledge of the correct env vars and volume structure for the Docker Compose spec.

---

## Existing Implementation Context

Understanding what already exists prevents redundant work and pitfalls.

### Admin Check — Already in Session

```typescript
// backend/src/middleware/require-admin.ts
if (!request.session.is_admin) {
  return reply.status(403).send({ error: 'Forbidden' });
}

// actions.ts — SSE already does the right thing
const isAdmin = Boolean(request.session.is_admin);
if (isAdmin) {
  permittedActionIds = new Set<number>(); // not used, admin sees all
}
```

The admin bypass for the list query and trigger route must use `request.session.is_admin` in exactly the same way.

### Current List Query — Needs Admin Short-Circuit

```typescript
// Currently: always JOINs user_action_permissions
const permitted = db.select({...})
  .from(actions)
  .innerJoin(userActionPermissions, and(
    eq(userActionPermissions.action_id, actions.id),
    eq(userActionPermissions.user_id, userId)
  ))
  .where(eq(actions.is_active, 1))
  .all();
```

For admin: run `db.select({...}).from(actions).where(eq(actions.is_active, 1)).all()` — no JOIN.

### Current Trigger Route — Needs Admin Short-Circuit

```typescript
// Currently: hard 403 if no permission row
const permission = db.select()
  .from(userActionPermissions)
  .where(and(
    eq(userActionPermissions.user_id, userId),
    eq(userActionPermissions.action_id, actionId)
  )).get();

if (!permission) {
  return reply.status(403).send({ error: 'Forbidden' });
}
```

For admin: skip this block entirely (check `is_admin` before the permission query).

### Vite Version Injection — Standard Pattern

```typescript
// vite.config.ts additions needed:
import { execSync } from 'child_process';

const version = (() => {
  try {
    return execSync('git describe --tags --always --dirty').toString().trim();
  } catch {
    return 'dev';
  }
})();

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  // ...existing plugins
})
```

```typescript
// src/vite-env.d.ts or global.d.ts
declare const __APP_VERSION__: string;
```

### AppLayout — Footer Slot Needed

The current `AppLayout.tsx` has `<div class="min-h-screen flex flex-col">` with `<header>` and `<main class="flex-1">`. A `<footer>` element added after `<main>` will naturally push to the bottom in the flex column. Version text goes here.

### Docker Compose — Development File Has Test LDAP

The existing `docker-compose.yml` includes the `ldap` service (osixia/openldap test container) and builds from local source (`build: ./backend`, `build: ./frontend`). The production compose must:
- Remove `ldap` service entirely
- Replace `build:` directives with `image:` references using a published registry tag
- Keep the `gitlab_token` secret, `sqlite_data` volume, and `config.yaml` mount
- Accept a configurable `ports:` mapping for the frontend nginx

---

## MVP Recommendation for This Milestone

All three features are P1 for this milestone — each was explicitly specified in PROJECT.md Active requirements.

**Build order (dependencies respected):**

1. **Admin permission bypass** — Backend only, no migration, no frontend change. Lowest risk. Verifiable immediately with existing admin session.
2. **Version display** — Frontend only (Vite config + AppLayout footer). No backend change. Independent of bypass.
3. **Deployment ZIP + generator script** — Pure packaging work. Independent of application code changes. Build after images are published.

**Defer (not in this milestone):**
- Audit log export (CSV) — no current demand
- Version-aware update checks — anti-feature (see above)
- Generator UI (web-based) — bash script is sufficient and avoids adding a build-time tool

---

## Sources

- Existing codebase: `backend/src/routes/actions.ts` (lines 74-110, 181-207) — current permission enforcement
- Existing codebase: `backend/src/routes/actions.ts` (lines 144-157) — existing SSE admin bypass pattern
- Existing codebase: `frontend/vite.config.ts` — current Vite plugin configuration
- Existing codebase: `frontend/src/components/layout/AppLayout.tsx` — current layout structure (no footer)
- Existing codebase: `docker-compose.yml` — development compose with test LDAP and local builds
- Vite documentation: `define` option for build-time constant injection (HIGH confidence — standard Vite feature since v2)
- Git documentation: `git describe --tags --always --dirty` format (HIGH confidence — standard git tooling)
- Docker Compose documentation: `image:` vs `build:` service definitions (HIGH confidence — core Compose spec)

---

*Feature research for: GitLab Helper v1.1 milestone*
*Researched: 2026-03-02*
