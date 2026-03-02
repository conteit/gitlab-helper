# Milestones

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

