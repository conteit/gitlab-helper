# GitLab Helper

## What This Is

A secure web dashboard that lets developers trigger pre-configured GitLab pipeline actions (scheduled pipelines and manual jobs) they don't have direct access to, using a single super-user token. It provides real-time job-level status visibility via SSE with audit logging, user management, and per-action permissions — deployed as a Dockerized PWA with LDAP/AD authentication support.

## Core Value

Developers can safely trigger specific GitLab pipeline actions without needing elevated GitLab permissions, with full audit trail and access control.

## Requirements

### Validated

- ✓ Proxy scheduled pipeline triggers and manual job plays across multiple GitLab projects via single super-user token — v1.0
- ✓ Job-level pipeline status visibility with real-time updates (SSE) — v1.0
- ✓ Card-based dashboard UI showing actions grouped with live pipeline status — v1.0
- ✓ User authentication via local username/password and LDAP/AD — v1.0
- ✓ Per-action permission management by admin — v1.0
- ✓ Admin UI for configuring GitLab projects, actions, users, and permissions — v1.0
- ✓ Audit logging of all user actions with admin viewing — v1.0
- ✓ Self-registration with admin approval for action permissions — v1.0
- ✓ Password management: admin reset → forced change on login, user self-change, no email recovery — v1.0
- ✓ PWA support for mobile/offline access — v1.0
- ✓ SQLite storage for low-footprint deployment — v1.0
- ✓ Docker Compose deployment — v1.0
- ✓ Admin users implicitly bypass action permissions (no manual grants needed) — v1.1
- ✓ Distributable production deployment ZIP (bash generator script, configurable port + image tag/registry, no test LDAP) — v1.1
- ✓ App version displayed in page footer (git tag or tag+SHA for non-tag commits) — v1.1
- ✓ Instance Health Bar — persistent ambient-awareness strip showing storage pressure, Sidekiq load, and cleanup entry point — v1.4
- ✓ Storage & Cleanup Admin Section — overview dashboard with donut chart, top projects by artifact size, Sidekiq status — v1.4
- ✓ Artifact Explorer — project drill-down with filtering, selection, cleanup preview, CSV export — v1.4
- ✓ Cleanup Execution — batched GraphQL artifact deletion with progress tracking, abort capability — v1.4
- ✓ Cleanup Verification — post-deletion storage polling with convergence tracking — v1.4
- ✓ Cleanup History — IndexedDB-backed audit log of all cleanup operations — v1.4
- ✓ Sidekiq Health Monitoring — compound metrics polling with health status indicators — v1.4
- ✓ GraphQL Integration — artifact listing and bulk deletion via GitLab GraphQL API — v1.4

### Active

<!-- Current milestone: v1.5 Renovate Rate Limiting & MR Monitoring -->

- [ ] Renovate Dependency Dashboard integration — monitor rate-limiting status, force-unlock blocked MRs via issue checkbox editing
- [ ] MR Monitoring view — new top-navbar view listing pending MRs across monitored projects
- [ ] Renovate/automated vs standard MR breakdown with counts
- [ ] Draft status and merge readiness indicators (approvals, CI, blockers)
- [ ] JIRA ticket references for non-Renovate MRs (parsed from description)
- [ ] Navigation: action → MR status, MR summary → GitLab project MRs
- [ ] Trigger Renovate cycle via configured action button on the MR view
- [ ] Non-admin access to MR monitoring (configurable)

### Out of Scope

- Email-based password recovery — admin handles resets manually; avoids SMTP config
- Role-based permissions — per-action granularity sufficient for 15-50 users
- LDAP group-to-permission mapping — LDAP used for authentication only
- Job log viewing — job-level status is sufficient (running/success/failed), link to GitLab for details
- GitLab OAuth login — LDAP + local auth covers the use case
- Pipeline variables at trigger time — actions are pre-configured; user-supplied variables defeat security model
- Multi-tenant support — single admin manages all; run second instance if needed
- Version in offline.html — requires post-build script for Vite public/ files; marginal value
- Helm chart / Kubernetes deployment — Docker Compose on single VM covers the use case

## Context

- **Problem:** GitLab's access control doesn't allow fine-grained pipeline action permissions. Developers need to trigger specific scheduled pipelines and play manual jobs but lack the required project-level access.
- **Shipped:** v1.4 GitLab Instance Monitoring & Artifact Cleanup on 2026-03-14 — 17,148 LOC TypeScript/TSX/CSS
- **Tech stack:** Fastify v5 + React 19 + SQLite (WAL mode) + Drizzle ORM + Tailwind CSS v4 + shadcn/ui
- **Deployment:** Docker Compose (nginx frontend, Fastify backend, SQLite volume) with `build-release.sh` for production ZIP generation
- **Team size:** 15-50 users with 20-50 configured actions across multiple GitLab projects
- **Single token architecture:** One GitLab API token (super-user) configured server-side and used to proxy all actions. Centralizes audit.
- **LDAP/AD:** Organization uses Active Directory for identity. LDAP integration provides SSO-like login but permissions remain app-managed.
- **Known tech debt:** See MILESTONES.md for v1.0 and v1.1 tech debt items

## Constraints

- **Tech stack**: Fastify backend + React frontend + SQLite (WAL mode)
- **Deployment**: Docker Compose on single VM
- **Security**: GitLab API token must never be exposed to the client; all GitLab API calls happen server-side
- **Real-time**: SSE for pipeline status updates (not WebSocket — simpler, sufficient)
- **PWA**: Service worker caches static assets only, never API responses

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Single super-user token (not per-user tokens) | Simplifies config, centralizes audit, avoids token management per user | ✓ Good — clean proxy model |
| Admin UI for action config (not YAML file) | Easier ongoing management for non-technical admins | ✓ Good — full CRUD with GitLab discovery |
| LDAP for auth only (not permission mapping) | Keeps permission model simple, admin assigns per-action | ✓ Good — separation works well |
| Per-action permissions (not role-based) | Sufficient granularity for medium team, simpler to implement | ✓ Good — direct and understandable |
| React 19 + Tailwind v4 + shadcn/ui | Modern stack, good DX, consistent component library | ✓ Good |
| SQLite with WAL mode (not Postgres) | Low-footprint, single-file DB, easy Docker deployment | ✓ Good — WAL handles concurrency well |
| SSE (not WebSocket or polling) | Simpler than WS, real-time enough for pipeline status | ✓ Good — reply.hijack() for reliable streaming |
| Fastify v5 (not Express) | Plugin system, schema validation, better TypeScript support | ✓ Good — clean plugin architecture |
| Session-based auth (not JWT) | Instant session invalidation on password reset and permission revocation | ✓ Good — critical for security model |
| Custom migration runner (not drizzle-kit) | Needed trigger DDL that drizzle-kit can't generate | ✓ Good — supports append-only audit enforcement |
| Cursor pagination for audit log | Stable under concurrent inserts, avoids timestamp collisions | ✓ Good |
| Admin bypass via session flag (not role table) | Simple is_admin column, no RBAC overhead for single admin role | ✓ Good — clean bypass model |
| Separate query branch for admin GET /api/actions | Avoids complex OR with NULL join; cleaner separation | ✓ Good |
| Session invalidation on admin demotion | Reuses existing destroyByUserId pattern from user deactivation | ✓ Good — instant access revocation |
| Build-time version injection (not runtime API) | No fetch overhead, works offline, Docker ARG with 'dev' fallback | ✓ Good |
| Heredoc compose generation (not sed/awk on dev compose) | Prevents LDAP depends_on inheritance; clean Stack-compatible output | ✓ Good |
| Two-layer secrets guard in build-release.sh | zipinfo path check + unzip content grep for glpat- tokens | ✓ Good — defense in depth |

## Key Decisions (v1.4)

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| All GitLab API calls proxy through Fastify backend | Token never reaches browser; centralizes audit | ✓ Good |
| Two Zustand stores with explicit start/stop lifecycle | Prevents CPU exhaustion from orphaned timers | ✓ Good |
| IndexedDB for cleanup history (local-first) | PWA-consistent; avoids SQLite schema changes | ✓ Good |
| Storage scan suspended during cleanup | Shares admin token rate-limit budget (2000 req/10 min) | ✓ Good |
| NDJSON streaming for artifact loading | Natural backpressure control with async generators | ✓ Good |
| Absolute byte thresholds for storage gauge | No disk quota API on self-managed GitLab | ✓ Good |

## Current Milestone: v1.5 Renovate Rate Limiting & MR Monitoring

**Goal:** Enable users to monitor merge request status across projects, manage Renovate bot rate-limiting via Dependency Dashboard integration, and provide a unified MR overview with navigation to GitLab and JIRA context.

**Target features:**
- Renovate Dependency Dashboard integration (rate-limit monitoring, force-unlock via checkbox editing)
- MR Monitoring view with Renovate/automated vs standard MR breakdown
- MR detail: draft status, merge readiness, JIRA references, GitLab navigation
- Trigger Renovate cycle action from the MR view
- Non-admin access support (configurable)

---
*Last updated: 2026-03-27 after v1.5 milestone start*
