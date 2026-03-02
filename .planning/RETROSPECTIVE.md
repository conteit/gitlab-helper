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

## Milestone: v1.1 — Hardening

**Shipped:** 2026-03-02
**Phases:** 4 | **Plans:** 6

### What Was Built
- Admin session flag bypasses permission join for actions GET/trigger with session destruction on demotion
- Admin dashboard shows all actions with inactive muting; permission panel has pinned "All admin users" row
- Build-time version injection pipeline from git tags through Docker ARG into footer on every page
- Production deployment ZIP generator with heredoc compose, auto-generated secrets, two-layer secrets guard
- Gap closure: admin users filtered from permission panel toggles, SUMMARY frontmatter backfilled

### What Worked
- Milestone audit (v1.0 pattern) immediately caught ADMIN-06 cosmetic gap — fixed in Phase 9 before shipping
- Separate query branch pattern for admin vs non-admin actions routes — cleaner than conditional WHERE
- Heredoc compose generation (never modify dev compose) — prevents LDAP depends_on pollution reliably
- Research phase for each phase was thorough — Phase 8 research covered Docker Stack vs Compose differences that saved rework
- Phase 9 gap-closure pattern (from v1.0) scales well — quick polish phases keep milestone quality high

### What Was Inefficient
- Phase 6 SUMMARY frontmatter initially missing requirements_completed — had to backfill in Phase 9
- build-release.sh duplicates version computation from build.sh rather than sourcing it — minor copy-paste debt
- Unused `ne` import left in permissions.ts (cosmetic but caught by audit)

### Patterns Established
- Admin bypass via session flag: `Boolean(request.session.is_admin)` at handler start, separate query branch
- Flash message via `location.state` (ephemeral) — no localStorage cleanup needed
- Pinned row pattern: render outside filteredItems loop so search never hides it
- Filter at state setter (not derived) pattern: `setAllUsers(users.filter(u => !u.is_admin))` ensures bulk ops exclude filtered items
- Heredoc compose generation for deployment artifacts — never sed/awk existing compose files
- Two-layer secrets guard: zipinfo path check + content grep

### Key Lessons
1. Milestone audits continue to catch real gaps — ADMIN-06 would have shipped with admin users appearing as toggleable permission rows
2. SUMMARY frontmatter should be filled during plan execution, not backfilled — add to executor checklist
3. Shared utility extraction (version computation) should happen when the second consumer appears, not retroactively
4. Build-time env injection (Docker ARG → Vite define) is the right pattern for version strings — avoids runtime fetch

### Cost Observations
- Model mix: primarily opus for execution, balanced profile
- Sessions: ~3 sessions across 3 days
- Notable: 6 plans completed in ~22 minutes of execution time — very fast iteration for a hardening milestone

---

## Cross-Milestone Trends

### Process Evolution

| Milestone | Phases | Plans | Key Change |
|-----------|--------|-------|------------|
| v1.0 | 5 | 21 | Baseline — established verification checkpoint pattern |
| v1.1 | 4 | 6 | Gap-closure phases validated; SUMMARY frontmatter gap identified |

### Top Lessons (Verified Across Milestones)

1. Milestone audits consistently catch real gaps — worth the cost every time (v1.0: DASH-04/06, v1.1: ADMIN-06)
2. Gap-closure phases (Phase 5 in v1.0, Phase 9 in v1.1) are a reliable pattern for pre-ship polish
3. Research phases pay for themselves by surfacing platform differences (SSE in v1.0, Docker Stack in v1.1) before execution
