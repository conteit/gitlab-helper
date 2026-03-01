# Project Research Summary

**Project:** GitLab Helper — Pipeline Proxy Dashboard
**Domain:** Secure CI/CD pipeline proxy with per-action permissions, LDAP auth, and audit trail
**Researched:** 2026-03-01
**Confidence:** HIGH (stack and architecture verified against official docs; features inferred from analogous tools; pitfalls verified against OWASP and real-world reports)

## Executive Summary

This project is a self-hosted, internal-developer-portal-style tool that sits between non-privileged users and a GitLab instance, allowing them to trigger pre-configured pipeline actions without holding GitLab credentials. The core security design is a proxy gateway: a single super-user GitLab token lives on the backend only, every trigger request is authenticated and per-action authorized server-side, and a tamper-proof audit log records every action. The tool occupies a gap between "share a GitLab token" and "deploy Rundeck" — no existing open-source tool combines granular per-action permissions, admin-UI-driven configuration, LDAP authentication, and a lightweight self-hosted footprint.

The recommended stack is Node.js 22 LTS with Fastify v5 on the backend, React 19 + Vite 6 + TanStack Router/Query on the frontend, better-sqlite3 for persistence, and ldapts for LDAP/AD authentication. Server-side sessions (not stateless JWTs) are required because admin-forced password resets and access revocations must take effect immediately — a critical requirement that stateless tokens cannot satisfy. Real-time pipeline status is delivered via Server-Sent Events from the backend, which polls GitLab and pushes filtered updates per user; this avoids exposing the GitLab token to the browser while eliminating the complexity of WebSockets for a unidirectional update stream.

The most critical risks are: (1) the GitLab super-user token leaking through error responses, logs, or Docker Compose configuration; (2) authorization enforced only at the UI layer, leaving backend endpoints unguarded; and (3) SQLite write contention caused by missing WAL mode configuration. All three must be addressed in the foundation phases before any feature work begins. The architecture's layered design — routes delegate to services, services delegate to repositories, the GitLab token is isolated to `PipelineService` only — enforces these security constraints structurally.

---

## Key Findings

### Recommended Stack

The backend runs on Node.js 22 LTS with Fastify v5 (3-5x throughput advantage over Express, native TypeScript, built-in Pino logging). SQLite via better-sqlite3 handles all persistence — users, actions, permissions, sessions, and the audit log — with a synchronous API that is 11-24x faster than async wrappers and eliminates callback-ordering race conditions. LDAP authentication is handled by `ldapts` (TypeScript-first, actively maintained); `ldapjs` was decommissioned in May 2024 and must not be used. GitLab API calls use `@gitbeaker/rest` (the official successor to the deprecated `@gitbeaker/node`).

The frontend is React 19 + Vite 6 + TanStack Router (type-safe routes in plain Vite SPA mode) + TanStack Query (server state management) + shadcn/ui on Tailwind v4. SSE connections use the native `EventSource` browser API — no library needed. Sessions are managed via `@fastify/session` with a SQLite session store, issued as `HttpOnly; Secure; SameSite=Strict` cookies. No ORM, no WebSockets, no Passport.js, no Redis are needed for the 15-50 user scale.

**Core technologies:**
- Node.js 22 LTS: Runtime — active LTS until April 2027; required by Fastify v5 and Vite 6
- Fastify v5: HTTP framework — performance, TypeScript-native, plugin ecosystem covers all needs
- better-sqlite3: Persistence — synchronous API, no WAL issues if configured correctly, no external DB needed
- ldapts: LDAP/AD auth — TypeScript-first, actively maintained; ldapjs is decommissioned (do not use)
- @gitbeaker/rest: GitLab API client — official successor; covers all needed GitLab API endpoints
- @fastify/session (SQLite store): Session management — required for instant revocation; JWTs alone are insufficient
- React 19 + Vite 6: Frontend SPA — concurrent features, instant HMR, standard for 2025 React projects
- TanStack Router v1 + TanStack Query v5: Routing and server state — type-safe routes in plain Vite SPA mode
- shadcn/ui + Tailwind v4: UI components — copy-paste, accessible, no lock-in
- vite-plugin-pwa: PWA — zero-config Workbox integration for app shell and installability

### Expected Features

**Must have (table stakes) — v1:**
- Pipeline proxy trigger (scheduled and manual jobs) — core purpose; everything else is secondary
- Server-side per-action permission check — must be enforced in backend middleware, not just UI
- Action card dashboard — visual grid with status badge, trigger button, last-triggered timestamp
- Duplicate trigger prevention — disable button while in-flight; show last triggered time
- User authentication — session-based login/logout; local auth at v1, LDAP in v1.x
- Admin: user management — create, approve registrations, reset passwords, assign permissions
- Admin: action configuration — CRUD for GitLab project/action mappings (display name, type, IDs)
- Audit logging — append-only SQLite writes on every trigger: user, action, timestamp, outcome
- Admin: audit log view — paginated table; no export needed at v1
- Docker Compose deployment — backend + frontend containers with persistent SQLite volume

**Should have (v1.x) — add after MVP is in production:**
- LDAP/AD authentication — org users expect their AD credentials to work
- Self-registration with admin approval — reduces admin burden for account creation
- Real-time SSE status — upgrade from 5-second polling when polling delay or rate limits become noticeable
- Password management flows — self-change, admin reset, forced change on next login
- Actions grouped by project — needed when action count grows past ~15
- PWA service worker — app shell caching and installability when mobile use is confirmed

**Defer (v2+):**
- Audit log CSV export — only valuable when a compliance audit actually occurs
- Action-level tags and search — only needed with 50+ actions
- Multiple GitLab instance support — adds config complexity not currently needed
- External notifications (email, Slack) — SSE covers the in-app case; broker infrastructure is over-engineering for this scale

**Anti-features to avoid building:**
- Email password recovery (SMTP complexity; admin reset covers the use case)
- GitLab OAuth login (mixes auth providers; LDAP already covers org users)
- LDAP group-to-permission mapping (silent permission escalation risk; keep permission management explicit)
- Full GitLab project browser (scope creep; this is a curated proxy, not a GitLab client)
- Pipeline variables at trigger time (defeats the "pre-configured actions" security model)

### Architecture Approach

The system follows a proxy gateway pattern with strict layering: Nginx terminates TLS and proxies `/api/*` to Node.js; the backend handles auth, per-action authorization, GitLab proxying, and SSE; React SPA handles the dashboard and admin UI; SQLite handles all persistence. The architecture enforces three critical security constraints structurally: the GitLab token is isolated to `PipelineService` and never reaches any other module or client; all authorization checks run server-side before the token is used; SSE updates are delivered per-user based on permission records, not broadcast to all connections.

**Major components:**
1. Nginx — TLS termination, static file serving, SSE-aware reverse proxy (`proxy_buffering off` on `/api/events`)
2. Fastify + Middleware layer — session auth, per-action authorization, rate limiting, CORS, helmet
3. Route handlers — thin; delegate to services (auth, actions, admin, audit)
4. Service layer — AuthService, ActionService, PipelineService (token lives here only), AuditService
5. Repository layer — UserRepo, ActionRepo, PermissionRepo, AuditRepo (SQLite access isolated here)
6. SSE Manager — stateful connection registry (`Map<userId, Response>`); broadcasts only to permitted users
7. React SPA — dashboard, admin UI, `useSSE` hook (native `EventSource`), TanStack Router/Query

**Build order dictated by architecture dependencies:**
Schema → Repositories → Auth → Action/Permission model → Pipeline service → SSE manager → Admin routes → React frontend → PWA → Docker Compose

### Critical Pitfalls

1. **GitLab token leakage via logs, error responses, or docker-compose.yml** — Strip credential headers from all logged objects; sanitize error responses before returning to client; use Docker Compose file-based secrets (`/run/secrets/gitlab_token`), never environment variable literals. Address in database/infrastructure foundation before any GitLab API calls are wired.

2. **Authorization enforced only in the UI** — Every action-trigger endpoint must have a server-side `checkPermission(userId, actionId)` middleware that queries the database. Default deny. Write integration tests that assert 403 for unauthorized direct API calls. Address in auth/permissions phase before any endpoint is connected to GitLab.

3. **Server-side sessions required (JWTs alone are insufficient)** — Admin-forced password resets and access revocations must take effect immediately. Stateless JWTs cannot be invalidated without a blocklist. Use `@fastify/session` with SQLite session store; check `forcePasswordChange` flag from the database on every authenticated request. Address in auth phase before user management is built on top.

4. **SQLite WAL mode not enabled** — Default journal mode causes `SQLITE_BUSY` errors under concurrent writes (audit log + session + action triggers). Enable `PRAGMA journal_mode=WAL` and `PRAGMA busy_timeout=5000` on database open. Keep write transactions short — never make network calls inside a `db.transaction()` block. Address in database foundation phase before any feature-level writes.

5. **Unauthenticated SSE endpoint enables connection exhaustion** — Apply the same session auth middleware to SSE endpoints as all other routes. Enforce per-user connection limits (max 3). Implement heartbeat pings with cleanup on `req.on('close', ...)`. Address at the start of the real-time status phase, before any pipeline event logic.

---

## Implications for Roadmap

Based on the combined research, the architecture's build-order dependencies dictate the phase structure. Security constraints must be established before features are added, not retrofitted.

### Phase 1: Foundation — Database, Configuration, and Secret Management

**Rationale:** The repository layer and database schema underpin everything. SQLite WAL configuration, the append-only audit log schema, and Docker Compose secret mounting must be established first. Building these correctly now prevents high-recovery-cost pitfalls (token leakage, mutable audit log, write contention) from being retrofitted later.

**Delivers:** SQLite schema with WAL mode; repository layer (UserRepo, ActionRepo, PermissionRepo, AuditRepo); database migration system; Docker Compose skeleton with file-based secrets for GitLab token; sanitized Pino logging setup; `.env.example` with all required variables.

**Addresses:** Docker Compose deployment (table stakes); audit log immutability; token secret management.

**Avoids:** Pitfall 1 (token in docker-compose.yml), Pitfall 5 (SQLite WAL), Pitfall 7 (mutable audit log).

---

### Phase 2: Authentication and Session Management

**Rationale:** All other routes require authentication. The session strategy (server-side sessions, not stateless JWTs) and LDAP integration are architectural decisions that affect every subsequent phase. Building auth first means all downstream routes can enforce it from the start. The `forcePasswordChange` enforcement pattern must be in place before user management is built.

**Delivers:** Local login/logout with `@fastify/session` + SQLite session store; bcrypt password hashing; Fastify middleware: authenticate, rate-limit on login, helmet, CORS; `forcePasswordChange` flag enforced on every authenticated request (not just login); login form in React with TanStack Router guards.

**Addresses:** User authentication (table stakes); forced password change; admin password reset; session invalidation on revocation.

**Avoids:** Pitfall 3 (LDAP injection — escape all inputs before LDAP filter); Pitfall 9 (JWT invalidation — use server sessions); Pitfall 13 (user enumeration — constant-time responses).

**Research flag:** LDAP integration has known gotchas (connection pooling, LDAPS enforcement, bind-vs-search pattern). This sub-component warrants careful implementation against `ldapts` docs before wiring up.

---

### Phase 3: Action Model, Permissions, and GitLab Proxy

**Rationale:** The permission model and GitLab proxy are the core security-sensitive features. Per-action authorization middleware must be built and tested before any endpoint is connected to the real GitLab API. The GitLab token must be confined to `PipelineService` from the first line of code.

**Delivers:** Action CRUD (admin); per-action permission assignment (admin); server-side `authorize(userId, actionId)` middleware; `PipelineService` with `@gitbeaker/rest` (token isolated here); pipeline schedule trigger and manual job play endpoints; GitLab API client wrapper with 429 retry/backoff logic; `AuditService` writes on every trigger; integration tests asserting 403 for unauthorized trigger requests.

**Addresses:** Pipeline proxy trigger (P1); per-action permission check (P1); audit logging (P1).

**Avoids:** Pitfall 2 (missing backend authorization); Pitfall 1 (token leakage — PipelineService is the only module with token access); Pitfall 8 (GitLab 429 — retry logic built into API client wrapper from the start).

---

### Phase 4: Action Dashboard and Admin UI

**Rationale:** With auth, permissions, and proxy working, the frontend can be built against real endpoints. The React SPA, TanStack Router setup, admin CRUD views, and action card dashboard are all standard React patterns with no novel architectural risk.

**Delivers:** React 19 + Vite 6 + TanStack Router/Query + shadcn/ui + Tailwind v4 setup; action card dashboard (status badge, trigger button, last-triggered timestamp, duplicate-trigger prevention); admin views (user management, action configuration, audit log view); `frontend/api/` centralized fetch layer; polling-based status updates (5-second interval) as the initial implementation of real-time status.

**Addresses:** Card-based dashboard (P1); admin action config (P1); admin user management (P1); admin audit log view (P1); duplicate trigger prevention (P1).

**Avoids:** Anti-pattern of frontend polling GitLab directly (all status comes from backend endpoints).

**Research flag:** This phase is standard React + shadcn/ui patterns. No research needed beyond what STACK.md documents.

---

### Phase 5: Real-Time Status via SSE

**Rationale:** SSE upgrades the polling approach from Phase 4. Separated into its own phase because it introduces a stateful cross-request component (SSE Manager) and specific security concerns (authenticated SSE endpoint, connection limits, memory management) that are easier to verify in isolation.

**Delivers:** SSE Manager (`Map<userId, Response>` with permission-filtered push); Fastify SSE route with session auth middleware applied; `useSSE` hook in React (`EventSource` with auto-reconnect and "reconnecting..." indicator); Nginx `proxy_buffering off` configuration for `/api/events`; per-user connection limit enforcement; heartbeat ping with connection cleanup; server-side GitLab status poller (project-level polling, fan-out to actions).

**Addresses:** Real-time job status (P2); SSE replaces polling from Phase 4.

**Avoids:** Pitfall 4 (unauthenticated SSE — auth middleware applied before any event logic); Pitfall 12 (N×M polling — poll per project, fan out to actions); Anti-pattern 5 (broadcasting to all users — push only to permitted users).

---

### Phase 6: Self-Registration, LDAP, and Password Flows

**Rationale:** These features extend the auth system established in Phase 2. Grouped together because they all touch the user lifecycle. LDAP is the most complex sub-feature (connection pooling, LDAPS enforcement, bind-vs-search).

**Delivers:** Self-registration form with pending state; admin approval queue; LDAP/AD authentication via `ldapts` (bind-based auth, escaped LDAP filters, LDAPS enforced); LDAP users flagged as `authType: ldap` (no local password management for them); self-service password change; "pending approval" message on login for unnapproved users.

**Addresses:** LDAP/AD authentication (P2); self-registration with approval (P2); password management flows (P2).

**Avoids:** Pitfall 3 (LDAP injection — `ldapts` escape on all user input); Pitfall 11 (connection-per-login — connection pooling or persistent bound connection).

**Research flag:** LDAP pooling with `ldapts` should be validated against the library's current API before implementation — the pooling approach has changed between versions.

---

### Phase 7: PWA, Polish, and Production Hardening

**Rationale:** PWA is a progressive enhancement over a working application. Service worker caching must only target static assets, never authenticated API responses — easiest to get right when added last with a clear allowlist.

**Delivers:** `vite-plugin-pwa` with `generateSW` strategy; Web App Manifest (icons, `display: standalone`); service worker caching allowlist (static assets only — JS, CSS, icons, manifest.json); `Cache-Control: no-store` on all `/api/*` routes; cache purge on logout; PWA installability; actions grouped by project (collapsible sections); action descriptions/icons; mobile-responsive card layout.

**Addresses:** PWA installability (P2); actions grouped by project (P2); mobile-optimized layout (P3); action descriptions (P3).

**Avoids:** Pitfall 6 (service worker caching API responses — allowlist-only cache strategy, never `/api/*`).

**Research flag:** Standard vite-plugin-pwa patterns. No research needed beyond STACK.md documentation.

---

### Phase Ordering Rationale

- Phases 1-3 are strictly sequential: schema before repositories, repositories before services, auth before any protected route, permissions before GitLab proxy. No phase can safely begin until its predecessor is complete.
- Phases 4-5 (frontend + SSE) can overlap once Phase 3 endpoints exist; the frontend can use polling from Phase 4 while SSE is built in Phase 5.
- Phase 6 (LDAP + registration) extends Phase 2 auth without touching Phase 3-5 components.
- Phase 7 (PWA + polish) is always last — progressive enhancement requires a working app to enhance.
- Security constraints (token isolation, backend authorization, session strategy, WAL mode) are established in Phases 1-3 and cannot be deferred without incurring high recovery cost.

### Research Flags

Phases needing additional research during planning:
- **Phase 2 (LDAP integration):** `ldapts` connection pooling API, LDAPS configuration, bind-vs-search tradeoffs — verify against current `ldapts` v8 docs before implementation
- **Phase 5 (SSE in Fastify v5):** SSE response API in Fastify differs from Express; verify `reply.raw` vs Fastify streaming patterns against Fastify v5 docs

Phases with standard, well-documented patterns (skip research-phase):
- **Phase 1:** SQLite WAL, Docker Compose secrets — official docs are authoritative and clear
- **Phase 4:** React + TanStack + shadcn/ui — standard stack with excellent documentation
- **Phase 7:** vite-plugin-pwa — zero-config `generateSW` strategy is well documented

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Core technologies verified against official docs. One LOW-confidence item: `fastify-session-better-sqlite3-store` — if stale, implement a ~50-line custom store using better-sqlite3 directly (documented in STACK.md) |
| Features | MEDIUM | No direct competitors exist for this exact niche. Features derived from analogous tools (Rundeck, Port IDP, GitLab CI Dashboard). Core feature set is unambiguous; differentiators validated against comparable tools |
| Architecture | HIGH | Patterns verified against official GitLab API docs, OWASP guidelines, and multiple credible sources. SSE pattern in Fastify v5 needs verification (note in Phase 5 research flag) |
| Pitfalls | HIGH | Security pitfalls verified against OWASP API Security Top 10 2023, GitLab official docs, SQLite official WAL docs. Real-world reports (NestJS SSE memory leak, JWT invalidation) corroborate findings |

**Overall confidence:** HIGH

### Gaps to Address

- **`fastify-session-better-sqlite3-store` maintenance status:** STACK.md rates this LOW confidence. Before Phase 2 begins, verify the package is maintained. If not, implement a custom better-sqlite3 session store — STACK.md documents this is ~50 lines with the synchronous API.
- **`ldapts` connection pooling API in v8:** The pitfalls research recommends pooling but STACK.md notes `ldapts` changed between versions. Validate the pooling pattern against `ldapts` v8.x docs before Phase 6 LDAP implementation.
- **Fastify v5 SSE streaming API:** Architecture research diagrams show Express-style `res.write()`. Fastify v5 uses `reply.raw` for raw streaming. Verify the correct Fastify v5 pattern for SSE before Phase 5.
- **GitLab pipeline schedule vs. manual job distinction:** FEATURES.md notes both `pipeline_schedules/:id/play` and `jobs/:job_id/play` endpoints. During Phase 3 action configuration design, clarify whether admin will need to distinguish between these two action types in the UI and which GitLab IDs to store per action.

---

## Sources

### Primary (HIGH confidence)
- Node.js official release schedule — https://nodejs.org/en/about/previous-releases
- Fastify v5 OpenJS Foundation blog — https://openjsf.org/blog/fastifys-growth-and-success
- better-sqlite3 GitHub — https://github.com/WiseLibs/better-sqlite3
- SQLite WAL mode official docs — https://sqlite.org/wal.html
- Vite 6 official docs — https://vite.dev/guide/
- shadcn/ui Tailwind v4 docs — https://ui.shadcn.com/docs/tailwind-v4
- vite-plugin-pwa GitHub releases — https://github.com/vite-pwa/vite-plugin-pwa/releases
- Zod official docs — https://zod.dev/
- GitLab Pipeline Schedules API — https://docs.gitlab.com/api/pipeline_schedules/
- GitLab Jobs API — https://docs.gitlab.com/api/jobs/
- GitLab Token Overview — https://docs.gitlab.com/security/tokens/
- GitLab Rate Limits — https://docs.gitlab.com/security/rate_limits/
- Docker Compose Secrets official docs — https://docs.docker.com/compose/how-tos/use-secrets/
- better-sqlite3 performance docs — https://github.com/WiseLibs/better-sqlite3/blob/master/docs/performance.md
- OWASP API Security Top 10 2023 — https://owasp.org/API-Security/editions/2023/en/0xa5-broken-function-level-authorization/
- MDN PWA Caching — https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching

### Secondary (MEDIUM confidence)
- ldapjs decommission confirmation — https://npm-compare.com/ldapjs,ldapts
- @gitbeaker/node deprecation — https://www.npmjs.com/package/@gitbeaker/node
- TanStack Router vs React Router comparison — https://betterstack.com/community/comparisons/tanstack-router-vs-react-router/
- SSE vs WebSockets for CI/CD status — https://oneuptime.com/blog/post/2026-01-27-sse-vs-websockets/view
- LDAP injection mechanics — https://www.imperva.com/learn/application-security/ldap-injection/
- SQLite concurrent writes blog — https://tenthousandmeters.com/blog/sqlite-concurrent-writes-and-database-is-locked-errors/
- JWT session invalidation pitfalls — https://ianlondon.github.io/posts/dont-use-jwts-for-sessions/
- Service worker security best practices — https://www.zeepalm.com/blog/service-worker-security-best-practices-2024-guide
- Append-only audit log patterns — https://mattermost.com/blog/compliance-by-design-18-tips-to-implement-tamper-proof-audit-logs/
- GitLab CI Dashboard (larscom) — https://github.com/larscom/gitlab-ci-dashboard
- Rundeck access control — https://docs.rundeck.com/docs/administration/security/authorization.html

### Tertiary (LOW confidence)
- fastify-session-better-sqlite3-store — https://github.com/mrdcvlsc/fastify-session-better-sqlite3-store (small community package; verify maintenance before use)

---

*Research completed: 2026-03-01*
*Ready for roadmap: yes*
