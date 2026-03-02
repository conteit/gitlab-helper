# Project Retrospective

*A living document updated after each milestone. Lessons feed forward into future planning.*

## Milestone: v1.0 — MVP

**Shipped:** 2026-03-02
**Phases:** 5 | **Plans:** 21

### What Was Built
- Docker Compose infrastructure with SQLite/WAL, secret management, nginx reverse proxy
- Complete auth system: session-based login, LDAP/AD, self-registration, all password flows
- GitLab pipeline proxy with admin action CRUD, per-action permissions, audit logging
- Real-time card dashboard with SSE, responsive mobile layout, project/category grouping
- PWA with offline fallback, permission-filtered SSE, admin password reset UI

### What Worked
- Phase-based incremental approach — each phase built cleanly on the previous one
- Integration verification checkpoints (phases 2, 3, 4) caught type and wiring issues early
- Milestone audit identified real gaps (DASH-04, DASH-06) that Phase 5 closed before shipping
- Fastify plugin system made clean separation between auth, admin, and user routes
- ref-stable callback pattern for SSE hooks avoided stale closure bugs across React renders

### What Was Inefficient
- Some decisions logged redundantly in STATE.md (duplicate entries from different phase labels)
- Phase 4 verification plan (04-04) was created but summary indicates it ran into issues requiring manual fixes
- Audit log filter event names drifted from backend values during Phase 3 and weren't caught until milestone audit

### Patterns Established
- `buildServer()` factory pattern for testable Fastify apps
- flatMap table row pattern for inline expansion panels in table UIs
- ref-stable callback pattern for EventSource hooks (avoids re-subscription on callback change)
- Cursor pagination on integer IDs for stable concurrent pagination
- Pipeline poller → SSE broadcast → permission-filtered delivery chain
- Docker healthcheck: use 127.0.0.1 not localhost on Alpine (musl IPv6 resolution)

### Key Lessons
1. Integration verification checkpoints are worth the cost — they surface type mismatches and wiring bugs before the next phase depends on them
2. Milestone audits catch real gaps — DASH-04/DASH-06 would have shipped incomplete without the audit
3. Hardcoded filter/enum values in frontend should reference a shared source of truth to prevent drift
4. SSE permission filtering at connect time (not broadcast time) avoids per-broadcast DB queries
5. Tailwind v4 CSS-first config has gotchas — multi-line @theme values silently ignored

### Cost Observations
- Model mix: primarily opus for execution, balanced profile
- Sessions: ~6 sessions across 2 days
- Notable: 21 plans completed in approximately 2 calendar days — rapid iteration

---

## Cross-Milestone Trends

### Process Evolution

| Milestone | Phases | Plans | Key Change |
|-----------|--------|-------|------------|
| v1.0 | 5 | 21 | Baseline — established verification checkpoint pattern |

### Top Lessons (Verified Across Milestones)

1. (To be updated after v1.1)
