# Requirements: GitLab Helper

**Defined:** 2026-03-01
**Core Value:** Developers can safely trigger specific GitLab pipeline actions without needing elevated GitLab permissions, with full audit trail and access control.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Authentication

- [x] **AUTH-01**: User can log in with username and password and maintain a server-side session
- [x] **AUTH-02**: User can log out from any page
- [x] **AUTH-03**: User can change their own password (local accounts only)
- [x] **AUTH-04**: Admin can reset any local user's password to a temporary one
- [x] **AUTH-05**: User is forced to change password on next login after admin reset
- [x] **AUTH-06**: User can log in via LDAP/AD credentials (auto-creates account on first login)
- [x] **AUTH-07**: New local user can self-register (feature can be disabled via config)
- [x] **AUTH-08**: Newly registered or LDAP-first-login users start with zero action permissions

### Pipeline Actions

- [x] **PIPE-01**: User can trigger a pre-configured scheduled pipeline via server-side proxy
- [x] **PIPE-02**: User can play a pre-configured manual job via server-side proxy
- [x] **PIPE-03**: Per-action permission check enforced server-side on every request
- [x] **PIPE-04**: Trigger button disabled while action is in-flight (duplicate prevention)
- [x] **PIPE-05**: Last triggered timestamp and triggered-by user shown on action card

### Dashboard

- [x] **DASH-01**: Card-based action dashboard showing only user's permitted actions
- [x] **DASH-02**: Each card shows job-level status (running/success/failed) with visual badge
- [x] **DASH-03**: Real-time status updates via SSE (per-user, permission-filtered)
- [x] **DASH-04**: Actions grouped by project/category with collapsible sections
- [x] **DASH-05**: Mobile-responsive card layout with large tap targets
- [x] **DASH-06**: PWA with manifest.json and service worker for installability

### Admin

- [x] **ADMN-01**: Admin can create, edit, and delete action configurations
- [x] **ADMN-02**: Admin can set custom display name and description for each action
- [x] **ADMN-03**: Admin can list users and manage their accounts
- [x] **ADMN-04**: Admin can assign and revoke per-action permissions for users
- [x] **ADMN-05**: Admin can view paginated audit log with filters (user, date, action)
- [x] **ADMN-06**: Admin can grant or revoke admin role for any user

### Infrastructure

- [x] **INFR-01**: Application deploys via Docker Compose with persistent SQLite volume
- [x] **INFR-02**: GitLab API token stored server-side only, never exposed to client

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Notifications

- **NOTF-01**: User receives in-app notification when triggered action completes
- **NOTF-02**: Optional Slack/webhook notification on action completion

### Compliance

- **COMP-01**: Audit log CSV export for compliance reporting
- **COMP-02**: Configurable audit log retention policy

### Advanced Actions

- **ACTN-01**: Support multiple GitLab instances with separate tokens
- **ACTN-02**: Action-level tags and search for large action sets (50+)

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Email-based password recovery | Admin handles resets; avoids SMTP config and social engineering risk |
| GitLab OAuth login | LDAP + local auth covers the use case; avoids OAuth complexity |
| LDAP group-to-permission mapping | LDAP is auth-only; per-action permissions managed in-app |
| Role-based access control (RBAC) | Per-action granularity sufficient for 15-50 users |
| Job log streaming | Show status only; link to GitLab for full logs |
| Pipeline variables at trigger time | Actions are pre-configured; user-supplied variables defeat security model |
| Multi-tenant support | Single admin manages all; run second instance if needed |
| Full GitLab project browser | Only admin-configured actions shown; not a GitLab client |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| INFR-01 | Phase 1 | Complete |
| INFR-02 | Phase 1 | Complete |
| AUTH-01 | Phase 2 | Complete |
| AUTH-02 | Phase 2 | Complete |
| AUTH-03 | Phase 2 | Complete |
| AUTH-04 | Phase 2 | Complete |
| AUTH-05 | Phase 2 | Complete |
| AUTH-06 | Phase 2 | Complete |
| AUTH-07 | Phase 2 | Complete |
| AUTH-08 | Phase 2 | Complete |
| PIPE-01 | Phase 3 | Complete |
| PIPE-02 | Phase 3 | Complete |
| PIPE-03 | Phase 3 | Complete |
| PIPE-04 | Phase 3 | Complete |
| PIPE-05 | Phase 3 | Complete |
| ADMN-01 | Phase 3 | Complete |
| ADMN-02 | Phase 3 | Complete |
| ADMN-03 | Phase 3 | Complete |
| ADMN-04 | Phase 3 | Complete |
| ADMN-05 | Phase 3 | Complete |
| ADMN-06 | Phase 3 | Complete |
| DASH-01 | Phase 4 | Complete |
| DASH-02 | Phase 4 | Complete |
| DASH-03 | Phase 4 | Complete |
| DASH-04 | Phase 5 | Complete |
| DASH-05 | Phase 4 | Complete |
| DASH-06 | Phase 5 | Complete |

**Coverage:**
- v1 requirements: 27 total
- Mapped to phases: 27
- Unmapped: 0
- Complete: 25
- Pending (gap closure): 2 (DASH-04, DASH-06)

---
*Requirements defined: 2026-03-01*
*Last updated: 2026-03-01 after roadmap creation — traceability complete*
