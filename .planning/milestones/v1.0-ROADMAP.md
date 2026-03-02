# Roadmap: GitLab Helper

## Overview

Four phases that build from infrastructure up to the full user-facing product. The foundation establishes secret management and the database schema before any feature code is written. Auth comes next because every route depends on it. The pipeline proxy and admin UI are built together because admin configures what users trigger. The dashboard and real-time status complete the product with what users see and interact with daily.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Foundation** - Docker Compose, SQLite schema with WAL mode, secret management, and logging setup (completed 2026-03-01)
- [x] **Phase 2: Auth and User Lifecycle** - Session-based login, LDAP integration, self-registration, and all password flows (completed 2026-03-01)
- [x] **Phase 3: Pipeline Proxy and Admin** - GitLab action proxying with server-side permission enforcement and full admin UI (completed 2026-03-01)
- [x] **Phase 4: Dashboard and Real-Time** - Action card dashboard, SSE status updates, mobile layout, and PWA (completed 2026-03-01)
- [x] **Phase 5: Gap Closure** - Fix DASH-04/DASH-06 partial requirements, SSE permission filtering, admin password reset UI, and minor cleanups (completed 2026-03-02)

## Phase Details

### Phase 1: Foundation
**Goal**: The application infrastructure is production-ready: secrets managed safely, database schema correct and WAL-configured, and Docker Compose deployable from a single command.
**Depends on**: Nothing (first phase)
**Requirements**: INFR-01, INFR-02
**Success Criteria** (what must be TRUE):
  1. `docker compose up` starts the application with no manual configuration beyond copying `.env.example`
  2. The GitLab API token is never present in any HTTP response, log line, or Docker Compose YAML — only in a Docker secret file
  3. The SQLite database opens in WAL mode and concurrent writes do not produce SQLITE_BUSY errors under load
  4. The audit log table is append-only: insert succeeds, update and delete are rejected at the schema level
**Plans:** 3/3 plans complete
Plans:
- [x] 01-01-PLAN.md — Backend infrastructure (Fastify, SQLite/WAL, Drizzle, config, secrets, Dockerfile)
- [x] 01-02-PLAN.md — Frontend infrastructure (React, Vite, Tailwind v4, shadcn/ui, nginx, Dockerfile)
- [x] 01-03-PLAN.md — Docker Compose integration (compose file, .env, config.yaml, .gitignore, full-stack verification)

### Phase 2: Auth and User Lifecycle
**Goal**: Every user can authenticate and access only what they should — local or LDAP credentials work, password flows are complete, and new users arrive with zero permissions until an admin grants them.
**Depends on**: Phase 1
**Requirements**: AUTH-01, AUTH-02, AUTH-03, AUTH-04, AUTH-05, AUTH-06, AUTH-07, AUTH-08
**Success Criteria** (what must be TRUE):
  1. User can log in with a local username and password and remain logged in across page refreshes
  2. User can log in with Active Directory credentials and an account is created automatically on first login
  3. User can log out from any page and the session is immediately invalidated server-side
  4. New accounts (local self-registered or LDAP first login) have zero action permissions until admin grants them
  5. Admin can reset a local user's password; that user is forced to set a new password on their next login before accessing any page
**Plans:** 5/5 plans complete
Plans:
- [x] 02-01-PLAN.md — Backend auth core (session store, config extensions, migration, auth service, middleware)
- [x] 02-02-PLAN.md — Backend auth routes + LDAP service + admin bootstrap
- [x] 02-03-PLAN.md — Frontend auth (React Router, AuthContext, PrivateRoute, login, register)
- [x] 02-04-PLAN.md — Frontend app shell (AppLayout, UserMenu, change password, dashboard empty state)
- [x] 02-05-PLAN.md — Integration verification checkpoint (human-verify full auth flow)

### Phase 3: Pipeline Proxy and Admin
**Goal**: Admin can configure every GitLab action in the app UI, assign permissions to users, and view the audit trail. Users can trigger only the actions they are permitted to, with every trigger proxied through the server-side token and recorded in the audit log.
**Depends on**: Phase 2
**Requirements**: PIPE-01, PIPE-02, PIPE-03, PIPE-04, PIPE-05, ADMN-01, ADMN-02, ADMN-03, ADMN-04, ADMN-05, ADMN-06
**Success Criteria** (what must be TRUE):
  1. Admin can create, edit, and delete action configurations (scheduled pipeline or manual job) in the admin UI with a custom display name and description
  2. Admin can assign or revoke per-action permissions for any user and grant or revoke admin role
  3. A direct API call to trigger an action without the correct user session returns 403 — authorization is enforced server-side, not just in the UI
  4. User can trigger a permitted action; the action fires against GitLab and is recorded in the audit log with user, action, timestamp, and outcome
  5. Admin can view a paginated, filterable audit log showing all trigger events
**Plans:** 6/6 plans complete
Plans:
- [x] 03-01-PLAN.md — Backend foundation (migration, config, GitLab client, requireAdmin middleware)
- [x] 03-02-PLAN.md — Backend action CRUD, GitLab discovery proxy, and trigger proxy
- [x] 03-03-PLAN.md — Backend admin users, permissions, and audit log routes
- [x] 03-04-PLAN.md — Frontend admin layout, routing, and action management pages
- [x] 03-05-PLAN.md — Frontend admin users page, audit log page with infinite scroll
- [x] 03-06-PLAN.md — Integration verification checkpoint (human-verify full Phase 3)

### Phase 4: Dashboard and Real-Time
**Goal**: Users see a card-based dashboard of their permitted actions with live pipeline status, can trigger actions from mobile, and can install the app as a PWA.
**Depends on**: Phase 3
**Requirements**: DASH-01, DASH-02, DASH-03, DASH-04, DASH-05, DASH-06
**Success Criteria** (what must be TRUE):
  1. User sees only the action cards for actions they have permission to trigger — no other actions are visible or accessible
  2. Each action card shows the current job status (running / success / failed) updated in real time via SSE without a page refresh
  3. The trigger button on a card is disabled while the action is in-flight, and the card shows who last triggered it and when
  4. The dashboard is usable on a phone: cards have large tap targets, layout adapts to small screens, and actions are grouped by project in collapsible sections
  5. The app can be installed as a PWA on mobile and desktop; the service worker caches only static assets and never caches API responses
**Plans:** 4/4 plans complete
Plans:
- [x] 04-01-PLAN.md — Backend: DB migration, pipeline poller, SSE endpoint, nginx SSE config
- [x] 04-02-PLAN.md — Frontend dashboard: ActionCard, grouping, density, controls, SSE hook
- [x] 04-03-PLAN.md — PWA: vite-plugin-pwa, offline page, icons, deferred install prompt
- [ ] 04-04-PLAN.md — Integration verification checkpoint (human-verify full Phase 4)

### Phase 5: Gap Closure
**Goal**: Close all gaps identified by milestone audit — admin can set action categories for dashboard grouping, PWA offline fallback works correctly, SSE respects per-user permissions, and admin can reset user passwords from the UI.
**Depends on**: Phase 4
**Requirements**: DASH-04, DASH-06
**Gap Closure**: Closes gaps from v1.0 audit
**Success Criteria** (what must be TRUE):
  1. Admin can set `category` and `gitlab_project_name` when creating or editing an action, and the dashboard groups actions accordingly
  2. When offline, navigating to any route shows the self-contained offline page (not a broken app shell)
  3. SSE status updates are only delivered to users who have permission for that action — no action ID leakage
  4. Admin can reset a user's password from the Admin Users page via a button (not just curl)
  5. AdminActionsPage imports `relativeTime` from the shared utility instead of defining its own copy
**Plans:** 3/3 plans complete
Plans:
- [x] 05-01-PLAN.md — Backend: SSE permission filtering + categories endpoint
- [ ] 05-02-PLAN.md — Frontend: PWA navigateFallback fix, relativeTime dedup, category combobox
- [ ] 05-03-PLAN.md — Frontend: password reset dialog, badge contrast, action-side PermissionPanel, SSE permissions-changed handler

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation | 3/3 | Complete   | 2026-03-01 |
| 2. Auth and User Lifecycle | 5/5 | Complete   | 2026-03-01 |
| 3. Pipeline Proxy and Admin | 6/6 | Complete   | 2026-03-01 |
| 4. Dashboard and Real-Time | 4/4 | Complete   | 2026-03-01 |
| 5. Gap Closure | 3/3 | Complete   | 2026-03-02 |
