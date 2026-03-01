# GitLab Helper

## What This Is

A secure web dashboard that lets developers trigger pre-configured GitLab pipeline actions (scheduled pipelines and manual jobs) they don't have direct access to, using a single super-user token. It provides real-time job-level status visibility with audit logging, user management, and per-action permissions — all deployed as a Dockerized PWA.

## Core Value

Developers can safely trigger specific GitLab pipeline actions without needing elevated GitLab permissions, with full audit trail and access control.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] Proxy scheduled pipeline triggers and manual job plays across multiple GitLab projects via single super-user token
- [ ] Job-level pipeline status visibility with real-time updates (SSE/WebSocket)
- [ ] Card-based dashboard UI showing actions grouped with live pipeline status
- [ ] User authentication via local username/password and LDAP/AD
- [ ] Per-action permission management by admin
- [ ] Admin UI for configuring GitLab projects, actions, users, and permissions
- [ ] Audit logging of all user actions with admin viewing
- [ ] Self-registration with admin approval for action permissions
- [ ] Password management: admin reset → forced change on login, user self-change, no email recovery
- [ ] PWA support for mobile/offline access
- [ ] SQLite storage for low-footprint deployment
- [ ] Docker Compose deployment

### Out of Scope

- Email-based password recovery — admin handles resets manually
- Role-based permissions — per-action granularity is sufficient for medium team
- LDAP group-to-permission mapping — LDAP used for authentication only
- Job log viewing — job-level status is sufficient (running/success/failed)
- GitLab OAuth login — LDAP + local auth covers the use case

## Context

- **Problem:** GitLab's access control doesn't allow fine-grained pipeline action permissions. Developers need to trigger specific scheduled pipelines and play manual jobs but lack the required project-level access.
- **Current workaround:** Asking someone with access to trigger actions, or granting overly broad permissions.
- **Team size:** 15-50 users with 20-50 configured actions across multiple GitLab projects.
- **Single token architecture:** One GitLab API token (super-user) is configured server-side and used to proxy all actions. This avoids distributing credentials and centralizes audit.
- **LDAP/AD:** Organization uses Active Directory for identity. LDAP integration provides SSO-like login experience but permissions remain app-managed.

## Constraints

- **Tech stack**: Node.js (Express or Fastify) backend + React frontend + SQLite
- **Deployment**: Docker Compose on single VM
- **Security**: GitLab API token must never be exposed to the client; all GitLab API calls happen server-side
- **Real-time**: SSE or WebSocket for pipeline status updates
- **PWA**: Service worker for offline shell + installability

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Single super-user token (not per-user tokens) | Simplifies config, centralizes audit, avoids token management per user | — Pending |
| Admin UI for action config (not YAML file) | Easier ongoing management for non-technical admins | — Pending |
| LDAP for auth only (not permission mapping) | Keeps permission model simple, admin assigns per-action | — Pending |
| Per-action permissions (not role-based) | Sufficient granularity for medium team, simpler to implement | — Pending |
| React (not Vue/vanilla) | Larger ecosystem, team familiarity, good for complex dashboards | — Pending |
| SQLite (not Postgres) | Low-footprint, single-file DB, easy Docker deployment | — Pending |
| SSE/WebSocket for status (not polling) | Better UX for real-time pipeline status updates | — Pending |

---
*Last updated: 2026-03-01 after initialization*
