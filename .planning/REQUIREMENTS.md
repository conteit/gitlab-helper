# Requirements: GitLab Helper

**Defined:** 2026-03-02
**Core Value:** Developers can safely trigger specific GitLab pipeline actions without needing elevated GitLab permissions, with full audit trail and access control.

## v1.1 Requirements

Requirements for v1.1 Hardening release. Each maps to roadmap phases.

### Admin Permissions

- [x] **ADMIN-01**: Admin users can trigger any action without explicit permission grants
- [x] **ADMIN-02**: Admin users see all actions on the dashboard regardless of permission table
- [x] **ADMIN-03**: Demoting an admin invalidates their active session immediately
- [x] **ADMIN-04**: Users admin table shows "All (admin)" instead of permission count for admin users
- [x] **ADMIN-05**: Permission expand panel is hidden for admin users on the users page
- [x] **ADMIN-06**: Action permission list shows a disabled, always-selected "All admin users" entry instead of listing admin users individually

### Version Display

- [x] **VER-01**: App version is displayed in the main app footer
- [x] **VER-02**: Version shows git tag on tagged commits (e.g., `v1.1.0`)
- [x] **VER-03**: Version shows tag+SHA on non-tag commits (e.g., `v1.1.0-abc1234`)
- [x] **VER-04**: Version is injected at build time via Docker build-arg for CI builds

### Deployment Packaging

- [x] **DEPLOY-01**: Bash generator script produces production `docker-compose.yml` with configurable port
- [x] **DEPLOY-02**: Generator script accepts image tag and registry parameters for Docker image references
- [x] **DEPLOY-03**: Production compose includes only frontend, backend, and nginx gateway (no test LDAP)
- [x] **DEPLOY-04**: ZIP contains example `config.yml` and secrets skeleton
- [x] **DEPLOY-05**: Generator script validates output ZIP has no secrets-like paths (zipinfo check)

## Future Requirements

Deferred to future release. Tracked but not in current roadmap.

### Audit Enhancements

- **AUDIT-01**: Audit log marks admin bypass triggers with `via: admin_bypass` field

### Deployment Enhancements

- **DEPLOY-06**: Automated CI pipeline for building and publishing Docker images
- **DEPLOY-07**: Version tagging automation (tag triggers image build + ZIP generation)

## Out of Scope

| Feature | Reason |
|---------|--------|
| Version in offline.html | Requires post-build script for Vite public/ files; marginal value |
| API-sourced version endpoint | Build-time injection sufficient; avoids runtime fetch overhead |
| Role-based admin levels | Single admin role sufficient for 15-50 user teams |
| Helm chart / Kubernetes deployment | Docker Compose on single VM covers the use case |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| ADMIN-01 | Phase 6 | Complete (06-01) |
| ADMIN-02 | Phase 6 | Complete (06-01) |
| ADMIN-03 | Phase 6 | Complete (06-01) |
| ADMIN-04 | Phase 6 | Complete (06-02) |
| ADMIN-05 | Phase 6 | Complete (06-02) |
| ADMIN-06 | Phase 6 | Complete (06-02) |
| VER-01 | Phase 7 | Complete (07-02) |
| VER-02 | Phase 7 | Complete |
| VER-03 | Phase 7 | Complete |
| VER-04 | Phase 7 | Complete |
| DEPLOY-01 | Phase 8 | Complete |
| DEPLOY-02 | Phase 8 | Complete |
| DEPLOY-03 | Phase 8 | Complete |
| DEPLOY-04 | Phase 8 | Complete |
| DEPLOY-05 | Phase 8 | Complete |

**Coverage:**
- v1.1 requirements: 15 total
- Mapped to phases: 15
- Unmapped: 0

---
*Requirements defined: 2026-03-02*
*Last updated: 2026-03-02 after plan 06-02 completion*
