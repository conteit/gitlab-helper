# Feature Research

**Domain:** CI/CD Pipeline Proxy Dashboard / Developer Self-Service Operations Portal
**Researched:** 2026-03-01
**Confidence:** MEDIUM — Core features derived from comparable tools (Rundeck, GitLab CI Dashboard, Jenkins Operations Center, Port IDP) and GitLab API capabilities. No direct competitor in this exact niche (GitLab pipeline proxy with per-action permissions + LDAP + audit). Extrapolated from analogous tools.

---

## Feature Landscape

### Table Stakes (Users Expect These)

Features users assume exist. Missing these = product feels incomplete or untrustworthy.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Trigger pipeline action** | Core purpose — if this doesn't work reliably, nothing else matters | LOW | POST to GitLab API (`/projects/:id/pipeline_schedules/:id/play` or `/projects/:id/jobs/:id/play`) via server-side proxy |
| **Action status visibility (running/success/failed)** | Users need to know if trigger worked and whether to wait or retry | MEDIUM | Poll or SSE-push GitLab job status; must survive page reload |
| **Prevent duplicate triggers** | Without this, users spam-click on slow pipelines; cited directly in CONCEPT.md | LOW | Disable button when action is in-flight; show last triggered timestamp |
| **User authentication (login/logout)** | No auth = no audit trail and token exposure risk | LOW | Session cookie + bcrypt password hash; table stakes for any internal tool |
| **Per-user, per-action access control** | Users must only see/trigger actions they're permitted for | MEDIUM | Enforced server-side on every proxy request; not just UI hiding |
| **Admin can manage users** | Without this, no one can approve registrations or reset passwords | MEDIUM | List users, approve/reject pending, reset password, assign/revoke action permissions |
| **Admin can configure actions** | Without this, every new pipeline action requires a deployment | MEDIUM | CRUD for actions (project, type: scheduled/manual, display name, icon) |
| **Audit log of all triggered actions** | Compliance expectation for any privileged-action proxy; also cited in CONCEPT.md | LOW | Append-only log: timestamp, user, action, outcome |
| **Admin can view audit log** | If only a file exists, admin can't use it without SSH access | LOW | Paginated table view in admin UI; filter by user/date/action |
| **User self-registration** | Without this, admin must manually create every account | LOW | Registration form → pending state → admin approves before first login |
| **Admin approval for new accounts** | Prevents unauthorized access after registration | LOW | Pending queue with approve/reject; user notified via UI on next login attempt |
| **Password change (self-service)** | Users need to manage their own credentials | LOW | Current password verification + new password; applies to local auth only |
| **Admin password reset** | No email recovery → admin is the recovery path | LOW | Admin sets temporary password; user forced to change on next login |
| **Forced password change on first login** | After admin reset, old temporary password must not persist | LOW | Flag on user record; middleware intercepts and redirects to change form |
| **LDAP/AD authentication** | Organization uses AD; users expect their org credentials to work | MEDIUM | ldapjs or similar; bind as user to verify credentials; no LDAP group sync needed |
| **Card-based action dashboard** | Operators/developers expect a visual grid, not a raw list | LOW | React cards with action name, current status badge, and trigger button |
| **Docker Compose deployment** | Ops expectation for single-VM internal tools | LOW | Backend + frontend containers with persistent SQLite volume |

### Differentiators (Competitive Advantage)

Features that set the product apart. Not required, but make the product significantly better.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **Real-time job status via SSE** | Pipeline status updates without manual refresh; users know instantly when job completes | MEDIUM | SSE over polling is lighter weight and avoids hammering GitLab API; one stream per active user |
| **PWA installability** | Users can add to home screen on mobile/desktop; feels like a native operations app | LOW | manifest.json + service worker for app shell caching; actual pipeline data remains network-first |
| **Actions grouped by project/category** | With 20-50 actions across multiple projects, flat list is unusable | LOW | Group cards in collapsible sections; stored as metadata on action config |
| **Last triggered timestamp + triggered-by user** | Gives team situational awareness: "was this already triggered today? by whom?" | LOW | Show on each action card; sourced from audit log |
| **Admin-configurable action display name and description** | Non-technical admins can label "deploy-staging" as "Deploy to Staging Environment" | LOW | Free-text fields on action config in admin UI |
| **Self-registration with access request** | User registers AND requests specific action permissions in one flow; admin sees what access was requested, not just a bare account | MEDIUM | Registration form includes optional "I need access to: [checkbox of actions]"; shows in admin approval queue |
| **Pending approval state shown on login** | User who registered but not yet approved gets a clear message, not a generic error | LOW | Friendly "your account is pending admin approval" UI state |
| **Audit log export (CSV)** | Compliance teams often need audit records outside the app | LOW | Server-side CSV generation from SQLite; useful once a compliance requirement surfaces |
| **Mobile-optimized card layout** | Field teams may use tablets or phones to trigger pipeline actions | LOW | Responsive grid with large tap targets; already implied by PWA requirement |

### Anti-Features (Commonly Requested, Often Problematic)

Features that seem good but create problems. Build these and you'll regret it.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| **Email-based password recovery** | Standard pattern for web apps | Requires SMTP config, credential storage, email template maintenance, and is a social engineering attack vector; team is small enough that admin reset covers all cases | Admin password reset with forced change on next login (already in PROJECT.md Out of Scope) |
| **GitLab OAuth login** | "SSO with GitLab" sounds convenient | Requires GitLab OAuth app config, adds OAuth callback complexity, token refresh cycles, and gives GitLab permission check — but users already have LDAP; mixing auth providers creates confusion and split login UX | LDAP for org users + local auth for service/admin accounts |
| **LDAP group-to-permission mapping** | "Auto-assign permissions based on AD group" sounds like less admin work | GitLab's access model doesn't map to GitLab pipeline actions; AD groups change for HR reasons unrelated to pipeline access; silent permission escalation is a security risk | Admin explicitly assigns per-action permissions; LDAP is auth-only |
| **Role-based access control (RBAC)** | "Roles like Developer/Lead" seem cleaner than per-action | For 20-50 actions and 15-50 users, roles create a mapping problem: some Developers need some Lead actions, leading to role proliferation or over-permissioning | Per-action permissions are more granular and harder to accidentally over-grant |
| **Job log streaming (full log output)** | "Show me the logs" is natural for developers | Full log streaming requires proxying potentially MB-scale GitLab job logs, buffering, ANSI rendering, and creates a support burden when logs contain sensitive data | Show job-level status (running/success/failed) with a direct link to GitLab for full logs |
| **Pipeline variables/parameters at trigger time** | Power users want to pass `-e DEPLOY_ENV=staging` at trigger time | Arbitrary variable injection defeats the purpose of pre-configured actions; users could trigger unintended behavior; breaks the "operator knows exactly what will run" guarantee | Actions are pre-configured with fixed variables; if a variant is needed, admin creates a second action |
| **Notification/alerting (email, Slack, webhooks)** | "Notify me when job finishes" is natural | Requires broker infrastructure (SMTP, webhook delivery, retry), secrets for external services, and creates false urgency; SSE already gives real-time in-app status | SSE real-time status in dashboard covers the use case; external notification is v2+ if validated |
| **Multi-tenant (multiple teams, namespaced actions)** | "What if we want other teams to use this?" | Adds namespace isolation, per-tenant admin, cross-tenant user conflicts; over-engineers a 15-50 user tool | Single admin manages all users and actions; if multi-tenant is truly needed, run a second instance |
| **Full GitLab project browser** | "Let me see all my projects and pipelines" | Turns the tool from a curated proxy into a GitLab client, which already exists; scope creep that dilutes the security model | Only show admin-configured actions; no browsing of GitLab projects outside config |

---

## Feature Dependencies

```
[User Auth (local or LDAP)]
    └──required by──> [Action Dashboard]
    └──required by──> [Audit Logging]
    └──required by──> [Per-Action Permission Check]

[Admin User Management]
    └──requires──> [User Auth]
    └──required by──> [Self-Registration Approval]
    └──required by──> [Password Reset Flow]

[Action Configuration (admin)]
    └──required by──> [Action Dashboard]
    └──required by──> [Per-Action Permission Assignment]
    └──required by──> [Audit Log (action reference)]

[Per-Action Permission Check]
    └──requires──> [Action Configuration]
    └──requires──> [User Auth]
    └──required by──> [Pipeline Proxy Trigger]

[Pipeline Proxy Trigger]
    └──required by──> [Real-Time Status (SSE)]
    └──required by──> [Audit Log entry]
    └──required by──> [Duplicate Trigger Prevention]

[Real-Time Status (SSE)]
    └──enhances──> [Duplicate Trigger Prevention]
    └──enhances──> [Last-Triggered Display on Card]

[Audit Log]
    └──enhances──> [Last-Triggered Display on Card]
    └──required by──> [Admin Audit Log View]

[Self-Registration]
    └──required by──> [Admin Approval Queue]
    └──feeds──> [User Auth] (after approval)

[LDAP Auth]
    └──conflicts──> [Password Change (for LDAP users)]
    (LDAP users authenticate against AD; local password management doesn't apply)
```

### Dependency Notes

- **Per-Action Permission Check requires Action Configuration:** Permissions are assigned to specific configured actions; the action must exist before it can be permissioned.
- **Pipeline Proxy Trigger requires Per-Action Permission Check:** The GitLab API token must only be used after confirming the authenticated user has permission for that specific action. This check MUST be server-side.
- **LDAP Auth conflicts with local Password Management:** LDAP-authenticated users must not have local password change flows; their credentials are managed in AD. The app should track whether a user is ldap-sourced vs local.
- **Real-Time Status (SSE) enhances Duplicate Trigger Prevention:** If the card shows live "running" status, users won't re-trigger. Without SSE, duplicate prevention relies more heavily on explicit UI locking.
- **Self-Registration feeds User Auth only after admin approval:** The registration flow must not allow login until admin explicitly approves; pending state must be enforced in the auth middleware.

---

## MVP Definition

### Launch With (v1)

Minimum to validate the tool's core value: developers can safely trigger pre-configured actions without elevated GitLab permissions.

- [ ] **User authentication** — login/logout with session; local users only at MVP (LDAP adds complexity, can ship after)
- [ ] **Per-action permission model** — DB schema and server-side enforcement; don't skip even for MVP
- [ ] **Admin can create/manage actions** — CRUD UI for configuring GitLab actions (project, type, GitLab IDs)
- [ ] **Admin can create/manage users** — Create users, assign/revoke action permissions
- [ ] **Action dashboard** — Card grid showing actions user can trigger, with current status
- [ ] **Pipeline proxy trigger** — Server-side GitLab API call; token never exposed to client
- [ ] **Duplicate trigger prevention** — Button disabled while action is in-flight; last triggered time shown
- [ ] **Pipeline status polling or SSE** — At MVP, polling every 5s is acceptable; SSE is upgrade
- [ ] **Audit logging** — Write to SQLite on every trigger; include user, action, timestamp, outcome
- [ ] **Admin audit log view** — Paginated table; no export needed at v1
- [ ] **Docker Compose deployment** — Containerized; SQLite persisted via volume

### Add After Validation (v1.x)

Add when MVP is in production and core workflow is confirmed working.

- [ ] **Self-registration with admin approval** — Trigger: admin manually creating every account becomes a bottleneck
- [ ] **LDAP authentication** — Trigger: org LDAP users complain about separate password; already planned
- [ ] **Real-time SSE for status** — Trigger: polling creates noticeable delay or GitLab API rate limit concerns
- [ ] **Password management flows** — Self-change, admin reset, forced change; trigger: MVP ships with admin-only user creation
- [ ] **Actions grouped by project** — Trigger: action count grows past ~15 and flat list becomes unwieldy
- [ ] **PWA service worker** — Trigger: mobile use is validated; adds app shell caching and installability

### Future Consideration (v2+)

Defer until v1 is proven and specific demand exists.

- [ ] **Audit log CSV export** — Defer: only valuable when a compliance audit actually happens
- [ ] **Self-registration with access request** — Defer: advanced workflow; v1.x covers basic registration
- [ ] **Action-level tags/search** — Defer: only needed with 50+ actions
- [ ] **Multiple GitLab instance support** — Defer: current need is one instance; adds config complexity

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Pipeline proxy trigger | HIGH | LOW | P1 |
| Per-action permission check (server-side) | HIGH | LOW | P1 |
| Action dashboard (card UI) | HIGH | LOW | P1 |
| Current status display | HIGH | MEDIUM | P1 |
| Duplicate trigger prevention | HIGH | LOW | P1 |
| User authentication | HIGH | LOW | P1 |
| Admin action configuration | HIGH | MEDIUM | P1 |
| Admin user management | HIGH | MEDIUM | P1 |
| Audit logging | HIGH | LOW | P1 |
| Admin audit log view | MEDIUM | LOW | P1 |
| Docker Compose deployment | HIGH | LOW | P1 |
| Self-registration with approval | MEDIUM | MEDIUM | P2 |
| LDAP authentication | MEDIUM | MEDIUM | P2 |
| Password management flows | MEDIUM | LOW | P2 |
| Real-time SSE status | MEDIUM | MEDIUM | P2 |
| PWA service worker + manifest | MEDIUM | LOW | P2 |
| Actions grouped by project | MEDIUM | LOW | P2 |
| Last triggered by (on card) | LOW | LOW | P2 |
| Audit log CSV export | LOW | LOW | P3 |
| Mobile-optimized layout | LOW | LOW | P3 |
| Action-level description/icon | LOW | LOW | P3 |

**Priority key:**
- P1: Must have for launch (core safety, core value, compliance baseline)
- P2: Should have, add when possible (usability and org integration)
- P3: Nice to have, future consideration

---

## Competitor Feature Analysis

No direct competitors exist for this exact niche (GitLab pipeline proxy + per-action permissions + audit + LDAP). Closest analogues:

| Feature | Rundeck | GitLab CI Dashboard (larscom) | Port IDP | Our Approach |
|---------|---------|-------------------------------|----------|--------------|
| Pipeline/job triggering | Yes (generic jobs) | Yes (restart/cancel pipelines) | Yes (via backend pipeline) | Yes, scoped to pre-configured actions only |
| Per-action permissions | Yes (ACL policy files) | No (read-only or full write token) | Yes (RBAC via portal config) | Yes, per-action, admin-assigned via UI |
| Auth: local users | Yes | No | Yes | Yes |
| Auth: LDAP/AD | Enterprise only | No | Yes | Yes (planned) |
| Audit logging | Yes (file-based) | No | Yes | Yes (SQLite, admin-viewable) |
| Admin UI for action config | Limited | No (env vars / yaml) | Yes | Yes (full CRUD) |
| Self-registration with approval | No | No | Yes (complex workflow) | Yes (simple queue) |
| Real-time status | No | Polling-based | Yes | SSE (planned) |
| PWA / mobile | No | No | No | Yes |
| Self-hosted, lightweight | Yes (JVM overhead) | Yes (Go binary) | No (SaaS) | Yes (Node + SQLite + Docker) |
| GitLab-specific | No | Yes | Partial | Yes (GitLab API only) |
| Single super-user token | No (per-user tokens common) | Yes (single token) | Configurable | Yes |

**Key gap we fill:** None of the existing tools combine per-action granular permissions + admin UI-driven configuration + LDAP auth + per-action audit log in a lightweight self-hosted GitLab-specific package. Rundeck is the closest in spirit but requires Enterprise for LDAP, is JVM-based, and is generic (not GitLab-specific). This tool occupies the gap between "share a token" and "deploy Rundeck."

---

## Sources

- [GitLab CI Dashboard (larscom) — GitHub](https://github.com/larscom/gitlab-ci-dashboard) — Feature list from README
- [GitLab Pipelines API Docs](https://docs.gitlab.com/api/pipelines/) — Pipeline trigger and status endpoints
- [GitLab Pipeline Schedules API](https://docs.gitlab.com/api/pipeline_schedules/) — Schedule play endpoint
- [GitLab Jobs API](https://docs.gitlab.com/api/jobs/) — Manual job play endpoint
- [Rundeck Security & Compliance](https://www.rundeck.com/security-and-compliance) — Audit trail and RBAC features
- [Rundeck Access Control Docs](https://docs.rundeck.com/docs/administration/security/authorization.html) — ACL policy model
- [Port Internal Developer Portal](https://www.port.io/) — Self-service action patterns and IDP feature landscape
- [Harness IDP — Pipeline Backend](https://developer.harness.io/docs/internal-developer-portal/flows/harness-pipeline/) — Pattern: proxy pipeline trigger via API key, user without direct access
- [Internal Developer Platform — Components](https://internaldeveloperplatform.org/what-is-an-internal-developer-platform/) — Self-service workflow table stakes
- [SSE vs WebSockets for CI/CD status (2026)](https://oneuptime.com/blog/post/2026-01-27-sse-vs-websockets/view) — SSE is correct choice for server-to-client pipeline status push
- [CI/CD Audit Trails Best Practices — Prefactor](https://prefactor.tech/blog/audit-trails-in-ci-cd-best-practices-for-ai-agents) — Audit log design patterns
- [PWA Best Practices — MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Best_practices) — Manifest, service worker, installability requirements
- [Least Privilege in CI/CD — hoop.dev](https://hoop.dev/blog/least-privilege-in-a-secure-ci-cd-pipeline/) — Server-side permission enforcement pattern

---

*Feature research for: GitLab Pipeline Proxy Dashboard*
*Researched: 2026-03-01*
