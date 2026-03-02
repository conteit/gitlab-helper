# Technology Stack

**Project:** GitLab Helper
**Researched:** 2026-03-01 (v1.0) / 2026-03-02 (v1.1 addendum)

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

## Capability 1: Admin Permission Bypass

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

## Capability 2: Distributable Deployment ZIP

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

## Capability 3: Build-Time Version Injection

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

## Sources

- Vite `define` config option: https://vite.dev/guide/env-and-mode (HIGH confidence — official Vite docs)
- `git describe` flag reference: https://git-scm.com/docs/git-describe (HIGH confidence — official git docs)
- Vite `define` + execSync community pattern: https://github.com/vitejs/vite/discussions/3058 (MEDIUM confidence — official Vite discussions)
- vite-plugin-package-version (considered, not recommended): https://github.com/smnhgn/vite-plugin-package-version (MEDIUM confidence — reviewed for comparison)
- ZIP portability: universal standard, no source needed (HIGH confidence)

---

*Stack research for: GitLab Helper v1.1 milestone (admin bypass, deployment ZIP, version footer)*
*Researched: 2026-03-02*
