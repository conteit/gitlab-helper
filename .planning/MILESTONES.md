# Milestones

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

