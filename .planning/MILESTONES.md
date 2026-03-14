# Milestones

## v1.4 GitLab Instance Monitoring & Artifact Cleanup (Shipped: 2026-03-14)

**Phases completed:** 6 phases, 21 plans, ~40 tasks
**Stats:** 129 commits, 137 files, 22,006 insertions / 137 deletions, 14 days (2026-02-28 → 2026-03-14)
**Git range:** 58db41b..95acd83

**Delivered:** Admins can monitor GitLab instance storage pressure and Sidekiq load in real-time, explore and filter artifacts per project, execute batched bulk cleanup with SSE progress tracking, and review persistent cleanup history across sessions.

**Key accomplishments:**
- Backend GraphQL proxy with GID helpers, rate-limit backoff, and SSE cleanup streaming
- Persistent Health Bar with storage gauge, Sidekiq status dot, and centralised polling lifecycle
- Storage Overview Dashboard with donut chart, top-10 projects bar chart, and budget utilization indicator
- Artifact Explorer with virtual scrolling, filtering, lock detection, CSV export, and NDJSON streaming
- Batched cleanup execution with real-time SSE progress, abort capability, and post-deletion verification polling
- IndexedDB-backed cleanup history with status badges, JSON export, and Safari private-mode fallback

### Known Tech Debt
- `cleanup-executor.test.ts` has pre-existing `afterEach is not defined` ReferenceError — test file partially broken since commit `3bd7143`
- All monitoring routes silently return 404 when `GITLAB_URL`/`GITLAB_TOKEN` env vars are absent — no startup warning for operators
- `/api/admin/monitoring/cleanup/status` route is functional and consumed but was not in the original API inventory documentation
- ARTF-01 and ARTF-06 traceability labels were stale ("Pending" instead of "Complete") — corrected during audit

---

## v1.1 Hardening (Shipped: 2026-03-02)

**Phases completed:** 4 phases, 6 plans, 12 tasks
**Stats:** 55 commits, 39 files, 1,516 insertions / 105 deletions, 3 days (2026-02-28 → 2026-03-02)
**Git range:** b97941c..6b4b887

**Delivered:** Admins implicitly bypass all action permissions, app version is visible in the footer on every page, and operators can generate clean production deployment ZIPs.

**Key accomplishments:**
- Admin session flag bypasses permission join for actions GET/trigger with session destruction on demotion
- Admin dashboard shows all actions with inactive muting; permission panel has pinned "All admin users" row
- Build-time version injection pipeline from git tags through Docker ARG into footer on every page
- Production deployment ZIP generator with heredoc compose, auto-generated secrets, and two-layer secrets guard
- Demoted admin users see session expiry flash message on login redirect
- Gap closure: admin users filtered from permission panel toggles, SUMMARY frontmatter backfilled

### Known Tech Debt
- Unused `ne` import in `backend/src/routes/admin/permissions.ts` (cosmetic)
- Session invalidation fires on both promotion and demotion (broader than documented; safe behavior)
- `build-release.sh` duplicates version computation from `build.sh` inline rather than sourcing it

---

## v1.0 MVP (Shipped: 2026-03-02)

**Phases completed:** 5 phases, 21 plans, 6 tasks

**Key accomplishments:**
- Full Docker Compose infrastructure with SQLite/WAL, secret management, and nginx reverse proxy
- Complete auth system: session-based login, LDAP/AD integration, self-registration, all password flows
- GitLab pipeline proxy with admin action CRUD, per-action permission enforcement, and audit logging
- Real-time card-based dashboard with SSE status updates, responsive mobile layout, and project grouping
- PWA installability with offline fallback, permission-filtered SSE broadcasts, and admin UX polish

**Stats:** 107 commits, 164 files, 7,341 LOC (TypeScript/TSX/CSS), 2 days (2026-02-28 → 2026-03-02)
**Git range:** 918faaf..7073914

### Known Tech Debt
- Audit log ACTION_TYPES filter contains stale event names (4 wrong, 3 missing)
- `GET /api/admin/users/:id` endpoint has no frontend consumer (dead code)
- `AdminAction` types `active: boolean` but API returns `is_active: number` (no runtime impact)
- `AuditLogResponse` types `nextCursor: number` but backend returns `string` (no runtime impact)
- PWA install prompt uses banner instead of auto-fire (functionally equivalent)

---

