# Pitfalls Research

**Domain:** API proxy dashboard with elevated credentials / CI/CD control plane
**Researched:** 2026-03-02 (updated for v1.1 milestone)
**Confidence:** HIGH (code-verified against existing implementation, security pitfalls cross-referenced with OWASP)

---

## Scope of This Update

This document extends the original v1.0 pitfalls research with pitfalls specific to three v1.1 features being added to the existing Fastify+React+Docker app:

1. **Admin permission bypass** — implicit full access for `is_admin` users in `GET /api/actions` and `POST /api/actions/:id/trigger`
2. **Distributable production deployment ZIP** — bash generator script with configurable port and image tag, no LDAP test container
3. **Build-time version injection** — git tag or tag+SHA displayed in the React footer and `offline.html`

The original v1.0 pitfalls (token leakage, LDAP injection, SSE DoS, SQLite locking, etc.) remain fully applicable.

---

## Critical Pitfalls

### Pitfall A1: Admin Bypass Skips Permission Check but Still Hits Permission Table (Stale Session Race)

**What goes wrong:**
The `is_admin` flag in `request.session` is set at login time and stored in the SQLite session store. If a user's admin status is promoted or demoted via the admin UI while they have an active session, their session still carries the old `is_admin` value until the session expires or they re-authenticate. After the fix, an `is_admin=true` session bypasses the `userActionPermissions` lookup entirely. A demoted admin (now a regular user) can continue to trigger all actions until their session expires.

**Why it happens:**
Session data is cached in the signed session cookie / session store row, not fetched from the `users` table on each request. The demotion path in `PATCH /api/admin/users/:id` updates the DB but has no session invalidation side effect. The existing `is_active=false` path already invalidates sessions (`sessionStore.destroyByUserId`), but `is_admin` demotion may not trigger that same logic.

**Consequences:**
A demoted admin retains elevated access for the full session duration (up to `session.duration_minutes` from config, default 120 minutes). For a security-sensitive proxy to CI/CD pipelines, this is a meaningful window.

**Prevention:**
- When toggling `is_admin` to `false`, call `sessionStore.destroyByUserId(userId)` the same way deactivation does it — force the user to re-authenticate.
- Or re-read `is_admin` from the DB on each request inside `requireAuth` (adds a DB query per request; acceptable since better-sqlite3 is synchronous and cheap).
- Do not rely solely on session-cached `is_admin` for the bypass decision; at minimum invalidate sessions on demotion.

**Detection:**
- Demote an admin in the UI; their existing session should immediately lose access to action triggers. Test: POST to `/api/actions/1/trigger` with the demoted user's session cookie; expect 403.

**Phase to address:**
Admin bypass phase. Invalidation logic must be added in the same code change that implements the bypass — not as a follow-up.

---

### Pitfall A2: Admin Bypass Silently Breaks the `permission_count` Column in the Users Table UI

**What goes wrong:**
`AdminUsersPage.tsx` displays a `permission_count` column sourced from `GET /api/admin/users`. After the bypass is in place, admins will show `permission_count: 0` (or whatever their actual row count is) while implicitly having access to all actions. The column becomes misleading — an admin with 0 explicit grants appears to have no access, but actually has full access.

**Why it happens:**
The `permission_count` value is derived from a `COUNT` join on `userActionPermissions` rows. The bypass is purely runtime logic — no DB change — so the count stays accurate to the permission table, not to effective access.

**Consequences:**
Admins might try to grant themselves explicit permissions to "fix" the apparent zero count, cluttering the permission table. Operators reading the user list may incorrectly assess access. This is a correctness/UX problem, not a security problem, but it will cause confusion in production.

**Prevention:**
- For admin users, display "All actions (admin)" or render the Permissions column as "—" with a tooltip rather than showing a numeric count.
- The frontend `PermissionPanel` should also reflect that admin users have implicit access — either disable the panel for admins or add a header note.
- The backend `GET /api/admin/users` can return an `is_admin` flag (already present in `AdminUser` interface) and the frontend can branch on it.

**Detection:**
Open the Users admin page after granting a user admin role. Their `permission_count` still shows a number that reflects only explicit grants, not implicit access.

**Phase to address:**
Admin bypass phase. Frontend display should be updated in the same phase, not deferred.

---

### Pitfall A3: `GET /api/actions` Returns Inactive Actions for Admins if the Query is Naively Broadened

**What goes wrong:**
The current `GET /api/actions` for regular users applies `.where(eq(actions.is_active, 1))` via the `INNER JOIN` on `userActionPermissions`. When rewriting for admins to skip the join (a `SELECT * FROM actions WHERE is_active = 1`), it is easy to accidentally omit the `is_active` filter, returning inactive/archived actions to admins on the dashboard.

**Why it happens:**
The `is_active` filter is currently part of the `INNER JOIN` condition for regular users. When branching the query for admins, the developer writes the admin path as a plain `db.select().from(actions)` without carrying the `is_active` constraint over.

**Consequences:**
Admins see deactivated/archived actions on the dashboard and can attempt to trigger them. The trigger endpoint separately checks `action.is_active !== 1` and returns 404, so this is an information disclosure and UX confusion issue, not a privilege escalation.

**Prevention:**
- Always include `.where(eq(actions.is_active, 1))` in both the admin and regular-user branches of `GET /api/actions`.
- Write a test: deactivate an action, fetch `/api/actions` as admin, assert the deactivated action is absent.

**Phase to address:**
Admin bypass phase. The `is_active` filter should be explicit in both code paths.

---

### Pitfall A4: Audit Log Does Not Record Admin-Bypassed Triggers Differently

**What goes wrong:**
The trigger endpoint currently logs `action.triggered` for all users. After the bypass, an admin triggering an action will have the same audit log entry as a regular permitted user. There is no way to distinguish "admin triggered without a permission grant" from "user triggered with explicit permission" in the audit trail.

**Why it happens:**
The audit log `detail` JSON is built before the permission check branch is added. The format is hardcoded as `{ action_id, action_name, outcome }` — the bypass condition is invisible in the log.

**Consequences:**
For compliance or incident investigation, knowing whether a trigger came from a bypassed admin is material. Without it, the audit log is less useful.

**Prevention:**
- Add a `via` field to the audit log `detail`: `{ action_id, action_name, outcome, via: 'admin_bypass' | 'permission_grant' }`.
- The existing `auditLog` table uses a freeform `TEXT detail` column, so no schema migration is needed — just update the JSON payload.

**Phase to address:**
Admin bypass phase. Log the bypass path from day one — retrofitting audit fields is expensive when you need to reconstruct historical access.

---

## Critical Pitfalls (Deployment ZIP)

### Pitfall B1: Hardcoded Image Names in the Production Compose File Break Versioned Deployments

**What goes wrong:**
The production `docker-compose.prod.yml` (or equivalent) references images as `backend` and `frontend` — Docker Compose build targets. If the deployer is consuming pre-built images from a registry (the intended use case for a distributable ZIP), those names don't resolve. Conversely, if the file is written to build-from-source, deployers who want to run a specific tagged version can't pin it without editing the file.

**Why it happens:**
The generator script is written with a single mental model (build-on-deploy) when the distribution requirement is to support both pulling from a registry and building locally. The `--image-tag` and `--registry` parameters are added but are only substituted in some places.

**Consequences:**
Deployers who pull the ZIP and run `docker compose up` hit either a build step they didn't expect or an image pull that fails because no registry is configured.

**Prevention:**
- The generator script should produce two distinct modes with a clear flag: `--mode build` (uses `build:` directive with `image:` tag for caching) and `--mode pull` (uses `image: registry/name:tag`, no `build:` directive).
- Default to `--mode pull` for distributable ZIPs since the intent is "download and run", not "download and compile".
- Document in the generated `README.txt` exactly which mode was used and how to switch.

**Detection:**
Run the generated ZIP on a clean machine without the repository. `docker compose up` should start without building Dockerfiles.

**Phase to address:**
Deployment ZIP phase.

---

### Pitfall B2: Generator Script Commits or Bundles `secrets/gitlab_token` Into the ZIP

**What goes wrong:**
The generator script collects all necessary files for a self-contained deployment. If it naively `cp -r` the project directory, it picks up `secrets/gitlab_token` (the actual production token), `.env` (with `SESSION_SECRET`), and `config.yaml` (with LDAP bind credentials). A deployer who receives the ZIP and unpacks it now has every secret.

**Why it happens:**
Generator scripts are written once by the author who understands which files are secrets. The script is then handed to someone else who runs it on their local repo — where the secrets are real. Or the script is run in CI and the ZIP is uploaded as a release artifact.

**Consequences:**
If the ZIP is stored in an artifact repository, shared drive, or uploaded as a GitHub Release asset, credentials leak to anyone with access to that asset.

**Prevention:**
- Explicitly whitelist what goes into the ZIP — do not `cp -r` the project root. The whitelist should be: `docker-compose.prod.yml`, `nginx.conf` (if needed), `config.example.yaml`, `.env.example`, generated `README.txt`, and nothing else.
- The generator script must NOT include `secrets/`, `config.yaml`, `.env`, or `*.local` files.
- Verify with a `zipinfo` check in the script or CI: if any of `secrets/`, `*.env`, `config.yaml` appear in the output archive, fail with an error.

**Detection:**
Generate the ZIP and run `unzip -l output.zip | grep -E 'secrets|\.env|gitlab_token'`. Expect zero results.

**Phase to address:**
Deployment ZIP phase. The whitelist must be the first decision in script design.

---

### Pitfall B3: Port Variable Not Substituted in All Compose Stanzas

**What goes wrong:**
The `PUBLISH_PORT` variable is substituted in the `frontend.ports` stanza (`- "${PUBLISH_PORT:-80}:80"`) but is forgotten in the `healthcheck`, nginx config comments, or any documentation strings embedded in the compose file. Deployers on port 8080 see a compose file that internally says "port 80" in multiple places, creating confusion about which port is canonical.

**Why it happens:**
Port is substituted in the obvious location (the `ports:` key) but overlooked in secondary locations. The nginx `listen 80` directive inside the nginx container is also a fixed port (the container-internal port) — developers mistake this for the published port and change it, breaking the container networking.

**Consequences:**
Minor: documentation confusion and support questions. The app works but new deployers are confused about whether to use 80 or their chosen port in URLs.

**Prevention:**
- Clearly distinguish "published port" (configurable, maps to host) from "container port" (always 80 inside nginx container). The compose `ports:` maps `${PUBLISH_PORT}:80` — the second `80` is the fixed internal port and should never be substituted.
- Add a comment in the generated compose file: `# Published port — change PUBLISH_PORT in .env. Container-internal port 80 is fixed.`

**Phase to address:**
Deployment ZIP phase.

---

### Pitfall B4: `backend.depends_on: ldap` Causes the Production Compose to Fail Without LDAP

**What goes wrong:**
The existing `docker-compose.yml` has `backend.depends_on: ldap`. If the production compose file is derived by editing the development one rather than generated from scratch, that dependency persists. When the deployer runs `docker compose up` without the `ldap` service defined, Docker Compose errors out with "service 'ldap' doesn't exist" or the backend fails its health check waiting for a service that never starts.

**Why it happens:**
Copy-paste from dev compose to prod compose. The `depends_on` key is not obviously wrong — it looks like it might be optional or ignored.

**Consequences:**
Deployment fails on first run for any deployer who does not have an in-compose LDAP container. Since the ZIP is explicitly described as "no test LDAP", this will hit every production deployer.

**Prevention:**
- The generator script must start from a clean production template — never edit the dev compose in-place.
- The production template has no `ldap:` service, no `depends_on: ldap`, and no `ldap/seed.ldif` volume mount.
- Add an explicit comment: `# LDAP is an external service — configure in config.yaml under ldap: block`.

**Detection:**
Run `docker compose -f docker-compose.prod.yml config` on a machine without the `ldap` service defined. The command should succeed without warnings.

**Phase to address:**
Deployment ZIP phase.

---

## Critical Pitfalls (Version Injection)

### Pitfall C1: `import.meta.env.VITE_APP_VERSION` Is `undefined` in `offline.html`

**What goes wrong:**
`offline.html` is a standalone static file in `frontend/public/` — it is served directly by nginx without going through the React app or Vite's module system. Vite only replaces `import.meta.env.VITE_*` variables in files it processes (JS/TS modules). A string like `const version = "%%VITE_APP_VERSION%%"` in `offline.html` will not be substituted by Vite; it will appear literally in the browser.

**Why it happens:**
Developers see that Vite injects `VITE_*` variables into React components and assume the same substitution applies to all files in `public/`. Vite explicitly does NOT process files in `public/` — they are copied verbatim to `dist/`.

**Consequences:**
The offline page displays `%%VITE_APP_VERSION%%` or `undefined` as the version string instead of the actual version. The rest of the app shows the correct version.

**Prevention:**
- Use Vite's `html` plugin hooks (`transformIndexHtml`) to inject the version into `index.html`, not `offline.html`.
- For `offline.html`, use a post-build script (`npm run postbuild`) that runs `sed` or a Node.js script to substitute a placeholder like `__APP_VERSION__` after Vite has built the output.
- Alternatively, use the Vite `vite-plugin-html` plugin to process `offline.html` as a template.
- Verify: after `npm run build`, inspect `dist/offline.html` and confirm it contains the actual version string, not a placeholder.

**Detection:**
After build, run `grep 'APP_VERSION\|undefined\|%%' dist/offline.html`. Any match indicates the substitution did not work.

**Phase to address:**
Version injection phase. The offline page substitution mechanism must be chosen before implementation begins.

---

### Pitfall C2: `git describe` Fails in Docker Build Context (No `.git` Directory)

**What goes wrong:**
The version injection approach runs `git describe --tags --always HEAD` during `npm run build` to get the current version. Docker's build context is sent to the Docker daemon and excludes `.git` by default (or via `.dockerignore`). Inside the Dockerfile `RUN npm run build` step, `git` is not available and/or the `.git` directory is not in the build context, so `git describe` returns an error or empty string. The version is injected as `""` or `"undefined"`.

**Why it happens:**
Local builds work because the developer has `.git` and git installed. The Docker build environment is a clean Alpine container (`node:22-alpine`) with no git installed and no `.git` directory copied.

**Consequences:**
Deployed containers always show an empty or broken version string, making the feature useless for the primary use case (verifying what is deployed).

**Prevention:**
- Inject the version as a build argument into the Docker build: `docker build --build-arg APP_VERSION=$(git describe --tags --always) ...`.
- In `frontend/Dockerfile`, pass the arg through to the npm build step: `ARG APP_VERSION\nENV VITE_APP_VERSION=$APP_VERSION`.
- In the production compose file: `args:\n  APP_VERSION: ${APP_VERSION:-dev}` under `build:` (for build-from-source mode) or set `environment: VITE_APP_VERSION` for pulled images.
- For pulled pre-built images, the version is baked in at CI build time — deployers don't need to set it.
- Add `git` to `.dockerignore` exclusion reasoning: never copy `.git` into the Docker context; instead always pass version as a build arg.

**Detection:**
Build the Docker image without `--build-arg APP_VERSION`, then run the container and check the footer. It should show `dev` (the fallback), not an empty string or error.

**Phase to address:**
Version injection phase. The build arg mechanism must be wired before the Vite env variable is referenced in the component.

---

### Pitfall C3: PWA Service Worker Caches a Stale `index.html` After Version Upgrade

**What goes wrong:**
The Vite PWA plugin (Workbox) caches `index.html` as part of the precache manifest. On deployment of a new version, the old service worker continues serving the cached `index.html` with the old version string to returning users until the service worker update cycle completes. Users see the old version in the footer even after a redeploy, which defeats the point of the version display.

**Why it happens:**
Workbox's precache strategy handles cache invalidation via a content hash in the manifest. If `index.html` is not hashed in the manifest (Workbox has special handling for the navigation fallback), the cached copy may not be invalidated when only the version string changes. The `registerType: 'autoUpdate'` in `vite.config.ts` will eventually update the SW, but there is a window where stale versions are shown.

**Consequences:**
During the deployment window, some users see the old version, others see the new version. This is confusing during incident response ("what version is actually deployed?").

**Prevention:**
- The version should be served from the backend API (`GET /api/health` or a dedicated `GET /api/version`) so it reflects the running container, not the cached frontend asset. The footer then fetches from the API rather than reading `import.meta.env.VITE_APP_VERSION`.
- If build-time injection is preferred (simpler), accept that the version in the footer lags the SW update cycle and document this. The version in the footer reflects the cached bundle, not necessarily the current server.
- A hybrid approach: show the build-time version as a fallback, but overlay with the server-reported version once fetched.

**Detection:**
Deploy a new version. Open the app in a browser that previously visited it. Check the footer version. It should update within one page navigation cycle if `autoUpdate` is configured correctly.

**Phase to address:**
Version injection phase. Decide on API-sourced vs. build-time-injected before writing any code.

---

### Pitfall C4: Version String Displayed to Unauthenticated Users via `offline.html`

**What goes wrong:**
`offline.html` is served without authentication — it is the PWA fallback page and must be accessible without a session. Embedding the version string in `offline.html` means the deployed version is visible to unauthenticated users who are in an offline state or whose request to `/` fails.

**Why it happens:**
The todo explicitly asks for the version on the offline page. The security implication (version exposure to unauthenticated users) is not obvious because the page is "just an error page."

**Consequences:**
Low risk. Version disclosure is a minor information leak — attackers can target known-vulnerable versions. For an internal tool this is negligible. However, for the security-conscious deployment pattern this app uses (single super-user token, CI/CD access), version disclosure in unauthenticated responses should be a conscious decision.

**Prevention:**
- Accept the risk explicitly and document it as an intentional tradeoff — the operational benefit of version visibility outweighs the minor information leak for an internal tool.
- If version disclosure is a concern, omit the version from `offline.html` and only show it on authenticated pages (the in-app footer).
- Do not include the patch-level version (e.g., show `v1.1` not `v1.1.3`) in the unauthenticated page to reduce the specificity of the disclosure.

**Phase to address:**
Version injection phase. The decision about offline.html inclusion should be explicit, not accidental.

---

## Moderate Pitfalls

### Pitfall D1: Admin Bypass Not Reflected in the `notifyPermissionsChanged` SSE Event

**What goes wrong:**
When a user's admin status changes (grant or revoke), the `notifyPermissionsChanged` SSE mechanism (in `pipeline-poller.ts`) is not called. Regular permission changes call `refreshUserSsePermissions` in `permissionRoutes`. Admin promotion does not go through that path — it goes through `PATCH /api/admin/users/:id` which updates `is_admin` in the DB but doesn't trigger an SSE permissions-changed event.

**Consequences:**
An admin who is promoted while on the dashboard does not get an SSE event that refreshes their action list. They must manually reload the page to see all actions. The `permittedActionIds` set on their SSE client object is also stale (the `isAdmin` flag is set at SSE connection time from `request.session.is_admin` — which is session-cached).

**Prevention:**
- When promoting a user to admin, if they have active SSE connections, send a `permissions-changed` event so their dashboard auto-refreshes. The simplest approach is to call `notifyPermissionsChanged(userId, allActionIds)` on promotion.
- When demoting, the session should be destroyed (see Pitfall A1), so this is automatically resolved.

**Phase to address:**
Admin bypass phase. Test: promote a user while their dashboard is open; verify the action list expands without a manual reload.

---

### Pitfall D2: `.env.example` in the ZIP Includes Non-Production Variables

**What goes wrong:**
The dev `.env` includes variables like `LDAP_ADMIN_PASSWORD` (used by the test LDAP container), `NODE_ENV=development`, and possibly debug flags. If the generator script copies `.env` to `.env.example` in the ZIP, deployers see these variables and copy them into their production `.env`.

**Consequences:**
Deployers accidentally run production containers in development mode (reduced security, verbose logging, missing startup checks). Worse, they see LDAP variables that only apply to the bundled test container and get confused about what LDAP config is needed.

**Prevention:**
- Maintain a separate `deploy/.env.example` in the repository with only production-relevant variables: `SESSION_SECRET=`, `PORT=3000`, `PUBLISH_PORT=80`. Add comments for each variable.
- The generator script should use this template, not `.env`.

**Phase to address:**
Deployment ZIP phase.

---

### Pitfall D3: `vite.config.ts` `define` vs `import.meta.env` Version Injection Behaves Differently in Tests and SSR

**What goes wrong:**
Two patterns exist for build-time injection in Vite: `define: { '__APP_VERSION__': ... }` (global constant) and `import.meta.env.VITE_APP_VERSION` (env var). The `define` approach works in all contexts but requires TypeScript declaration (`declare const __APP_VERSION__: string`) to avoid type errors. The `import.meta.env` approach works naturally but the variable appears as `undefined` during Vitest unit tests unless explicitly mocked.

**Why it happens:**
Developers pick whichever pattern they see first in examples. The difference only surfaces when test coverage is added or when server-side rendering is attempted.

**Consequences:**
Minor: either type errors (`__APP_VERSION__` is not defined) or test failures where the version component renders `undefined`.

**Prevention:**
- For this app (pure client-side React, no SSR, Vitest for testing), prefer `import.meta.env.VITE_APP_VERSION` — it integrates naturally with Vite's env system.
- In `vite.config.ts`, set it via `define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(version) }` loaded from `git describe`.
- Add a `VITE_APP_VERSION` entry to TypeScript's `env.d.ts` (or `vite-env.d.ts`) to avoid type errors.
- In Vitest config, set `define: { 'import.meta.env.VITE_APP_VERSION': '"test"' }` so tests get a stable value.

**Phase to address:**
Version injection phase.

---

## Minor Pitfalls

### Pitfall E1: Permission Count Badge Shows for Admin Users on the Users Page

**What goes wrong:**
After the bypass is in place, the Users admin page still shows a numeric `permission_count` for admin users. This count reflects explicit grants only. Admins may have 0 grants but full access, making the UI misleading. There is also no UI indication that "this user is an admin and doesn't need explicit permissions."

**Prevention:**
Render "All (admin)" or a dash `—` for admin users in the Permissions column. Consider disabling the `Permissions` expand button for admin users or showing a tooltip explaining admin bypass. See Pitfall A2.

**Phase to address:**
Admin bypass phase (UI update).

---

### Pitfall E2: ZIP Generator Script Does Not Validate `git describe` Before Running

**What goes wrong:**
The generator script may call `git describe --tags --always` to embed a version in the generated README. On machines with no git, or in repos with no tags, this fails silently or outputs `fatal: not a git repository`. The version is then empty or a git error message embedded in the README.

**Prevention:**
- Guard the call: `VERSION=$(git describe --tags --always 2>/dev/null || echo "unknown")`
- Never embed a version string that is a git error message.

**Phase to address:**
Deployment ZIP phase.

---

### Pitfall E3: `offline.html` Version Injection Requires Separate Post-Build Step Not in `npm run build`

**What goes wrong:**
If `offline.html` version injection is implemented as a post-build sed substitution, it only runs when developers remember to invoke it. The standard `npm run build` command will produce an `offline.html` with an unresolved placeholder if the post-build step is not wired into the `build` script in `package.json`.

**Prevention:**
- Wire the offline.html substitution into `package.json`'s `build` script using `&&`: `"build": "tsc -b && vite build && node scripts/inject-version.js"`.
- The injection script reads `dist/offline.html`, substitutes `__APP_VERSION__`, and writes back.
- Verify in CI that `dist/offline.html` never contains unresolved placeholders.

**Phase to address:**
Version injection phase.

---

## Phase-Specific Warnings

| Phase Topic | Likely Pitfall | Mitigation |
|-------------|---------------|------------|
| Admin bypass backend | Stale session still carries old `is_admin` after demotion | Invalidate session on `is_admin=false` toggle |
| Admin bypass backend | `GET /api/actions` for admin omits `is_active` filter | Explicit `.where(eq(actions.is_active, 1))` in both branches |
| Admin bypass audit log | Trigger log doesn't distinguish bypass vs. explicit grant | Add `via` field to audit log detail JSON |
| Admin bypass SSE | `isAdmin` flag on SSE client is stale after promotion | Call `notifyPermissionsChanged` on admin promotion |
| Admin bypass frontend | Permission count misleading for admins | Show "All (admin)" or "—" for admin users in Users page |
| Deployment ZIP | Secrets accidentally bundled in ZIP | Use explicit file whitelist in generator; never `cp -r` project root |
| Deployment ZIP | `depends_on: ldap` in prod compose | Start from clean production template, never edit dev compose |
| Deployment ZIP | `PUBLISH_PORT` only substituted in ports stanza | Add comments distinguishing container port vs. published port |
| Deployment ZIP | `.env.example` includes dev-only variables | Maintain separate `deploy/.env.example` with production variables only |
| Version injection | `offline.html` is in `public/` — Vite does not process it | Post-build substitution script wired into `npm run build` |
| Version injection | `git describe` unavailable in Docker build context | Pass version as `--build-arg APP_VERSION` to Docker build |
| Version injection | PWA SW serves stale cached version after redeploy | Consider API-sourced version or document the SW update lag |
| Version injection | Version visible on unauthenticated `offline.html` | Accept or omit — document the decision explicitly |

---

## Integration Gotchas (v1.1 Additions)

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| `request.session.is_admin` in bypass | Session value may be stale after admin toggle | Re-fetch from DB on each request, or destroy session on demotion |
| Docker build args | `VITE_APP_VERSION` not set in Dockerfile `ARG` chain | `ARG APP_VERSION` then `ENV VITE_APP_VERSION=$APP_VERSION` before `RUN npm run build` |
| Workbox / VitePWA | Cached `index.html` serves old version post-deploy | Accept SW update lag or source version from backend API |
| Bash generator on macOS | `sed -i` requires extension argument on macOS (`sed -i ''`) vs. Linux (`sed -i`) | Use `perl -pi` or a Node.js replacement script for cross-platform compatibility |
| Docker Compose secrets in prod ZIP | Deployers may not know to run `mkdir secrets && echo token > secrets/gitlab_token` | Include a `setup.sh` first-run script that creates the secrets directory and prompts for the token |

---

## Security Mistakes (v1.1 Additions)

| Mistake | Risk | Prevention |
|---------|------|------------|
| Admin bypass does not destroy sessions on demotion | Demoted admin retains full action access for session lifetime | Call `sessionStore.destroyByUserId` on `is_admin` → false toggle |
| ZIP includes `config.yaml` or `secrets/` | Credentials distributed to all ZIP recipients | Whitelist-only file inclusion in generator script |
| Version string reveals exact patch version on unauthenticated page | Minor version disclosure; attacker can target known-vulnerable builds | Intentional decision: accept for internal tool, or omit from `offline.html` |

---

## "Looks Done But Isn't" Checklist (v1.1 Additions)

- [ ] **Admin bypass:** Admin trigger works — verify demoting a user removes access within the same session (session invalidated on demotion)
- [ ] **Admin bypass:** Admin sees all actions on dashboard — verify deactivated actions are NOT shown (is_active filter present in admin branch)
- [ ] **Admin bypass:** Audit log records trigger — verify log detail includes `via: 'admin_bypass'` for admin triggers
- [ ] **Admin bypass:** SSE connection established — verify newly promoted admin gets action list refresh without page reload
- [ ] **Deployment ZIP:** ZIP generated — verify `unzip -l output.zip` shows no `secrets/`, `config.yaml`, or `.env` files
- [ ] **Deployment ZIP:** `docker compose -f output/docker-compose.prod.yml up` — verify no `ldap` service dependency error
- [ ] **Deployment ZIP:** Port substitution — verify `PUBLISH_PORT=9090 docker compose up` exposes on 9090, not 80
- [ ] **Version injection:** Footer shows version — verify on machine without git (confirms Docker build arg mechanism works)
- [ ] **Version injection:** `offline.html` shows version — verify `grep '__APP_VERSION__' dist/offline.html` returns nothing after build
- [ ] **Version injection:** PWA installed — verify version in footer matches server after deploying a new version (accounts for SW cache)

---

## Sources

**Carried from v1.0 research (HIGH confidence):**
- [OWASP API Security Top 10 2023 — A05: Broken Function Level Authorization](https://owasp.org/API-Security/editions/2023/en/0xa5-broken-function-level-authorization/)
- [Docker Compose Secrets — Official Docs](https://docs.docker.com/compose/how-tos/use-secrets/)
- [SQLite WAL Mode — Official Docs](https://sqlite.org/wal.html)

**v1.1 additions (HIGH confidence — verified against official docs):**
- [Vite Env Variables and Modes — Official Docs](https://vitejs.dev/guide/env-and-mode) — `VITE_*` substitution scope, `define` vs `import.meta.env`
- [Vite Static Asset Handling — public/ directory](https://vitejs.dev/guide/assets#the-public-directory) — files in `public/` are not processed by Vite
- [VitePWA / Workbox precaching — injectManifest](https://vite-pwa-org.netlify.app/guide/) — precache manifest and cache invalidation behavior
- [@fastify/session — Official Docs](https://github.com/fastify/session) — session store interface and destroy methods
- [Docker ARG and ENV interaction — Official Docs](https://docs.docker.com/build/building/variables/) — build args must be declared before use; scoped to build stage

**v1.1 additions (MEDIUM confidence — verified with multiple sources):**
- [Workbox Navigation Preload / cache strategy](https://developer.chrome.com/docs/workbox/navigation-preload) — SW update lifecycle and stale content window
- [git describe behavior in CI](https://git-scm.com/docs/git-describe) — requires tags; fails on shallow clones without `--fetch-depth 0`

---

*Pitfalls research for: GitLab Helper — v1.1 milestone (admin bypass, deployment ZIP, version display)*
*Researched: 2026-03-02*
