# Requirements: GitLab Helper

**Defined:** 2026-03-27
**Core Value:** Developers can safely trigger specific GitLab pipeline actions without needing elevated GitLab permissions, with full audit trail and access control.

## v1.5 Requirements

Requirements for Renovate Rate Limiting & MR Monitoring milestone. Each maps to roadmap phases.

### MR Monitoring

- [ ] **MRMON-01**: User can view a list of open merge requests across all monitored projects in a dedicated MR Monitoring view accessible from top navbar
- [ ] **MRMON-02**: User can see draft status indicator on each MR
- [ ] **MRMON-03**: User can see CI/pipeline status indicator on each MR
- [ ] **MRMON-04**: User can see approval status on each MR (graceful degradation if Premium API unavailable)
- [ ] **MRMON-05**: User can distinguish Renovate/automated MRs from standard developer MRs with separate counts
- [ ] **MRMON-06**: User can see a composite merge readiness indicator (ready/blocked/needs attention) per MR
- [ ] **MRMON-07**: User can click an MR to navigate to its GitLab page
- [ ] **MRMON-08**: User can see MR count badge on action cards with navigation to filtered MR view for that project

### Renovate Dashboard

- [ ] **RENOV-01**: User can view Renovate Dependency Dashboard rate-limited MRs parsed from GitLab issue
- [ ] **RENOV-02**: User can force-unlock rate-limited MRs by ticking checkboxes via GitLab Issues API
- [ ] **RENOV-03**: User can trigger a Renovate cycle via a configured action button on the MR view
- [ ] **RENOV-04**: User can see all Dependency Dashboard section counts (Rate-Limited, Pending Approval, Awaiting Schedule, Errored)
- [ ] **RENOV-05**: User can see a nav badge showing the count of rate-limited Renovate MRs

### JIRA Integration

- [ ] **JIRA-01**: User can see JIRA ticket references extracted from non-Renovate MR descriptions and branch names, linked to JIRA when base URL is configured

### Access Control

- [x] **ACCS-01**: Non-admin users can access MR Monitoring view when enabled via configurable setting (admin always has access)

### Configuration

- [x] **CONF-01**: Admin can configure Renovate bot username(s) for MR classification
- [x] **CONF-02**: Admin can configure JIRA base URL for ticket linking
- [x] **CONF-03**: Admin can configure which projects to monitor for MRs (or default to all action-referenced projects)
- [x] **CONF-04**: Admin can configure the Renovate trigger action to display on the MR view

## Future Requirements

Deferred to v1.5.x or later. Tracked but not in current roadmap.

### MR Enhancements

- **MRENH-01**: Auto-discover Renovate Dependency Dashboard issue by title search (instead of configured IID)
- **MRENH-02**: MR aging/staleness indicators showing days open
- **MRENH-03**: Renovate run history showing recent pipeline runs and outcomes

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Merge or approve MRs from within this tool | Single super-user token architecture — approving/merging as service account removes individual audit trail and bypasses per-user GitLab permissions |
| Real-time MR updates via SSE/webhooks | Requires webhook receiver with public endpoint + per-project configuration — significant operational complexity. Polling with manual refresh is sufficient |
| Writing comments or notes to MRs | Comments would appear as service account, not actual user — misleading audit trail |
| Full MR diff view | Substantial sub-product (diff rendering, syntax highlighting, binary files). GitLab's diff view is already excellent |
| Force-merge blocked MRs | Bypasses pipeline protection rules and approvals — violates security model |
| Renovate auto-configuration/onboarding | Complex, YAML-based, project-specific — out of scope for monitoring dashboard |
| Dependency update changelogs | Requires external registry API calls (npm, PyPI, etc.) — significant complexity for marginal value |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| MRMON-01 | Phase 17 | Pending |
| MRMON-02 | Phase 17 | Pending |
| MRMON-03 | Phase 17 | Pending |
| MRMON-04 | Phase 18 | Pending |
| MRMON-05 | Phase 17 | Pending |
| MRMON-06 | Phase 18 | Pending |
| MRMON-07 | Phase 17 | Pending |
| MRMON-08 | Phase 19 | Pending |
| RENOV-01 | Phase 18 | Pending |
| RENOV-02 | Phase 18 | Pending |
| RENOV-03 | Phase 18 | Pending |
| RENOV-04 | Phase 18 | Pending |
| RENOV-05 | Phase 19 | Pending |
| JIRA-01 | Phase 18 | Pending |
| ACCS-01 | Phase 16 | Complete |
| CONF-01 | Phase 16 | Complete |
| CONF-02 | Phase 16 | Complete |
| CONF-03 | Phase 16 | Complete |
| CONF-04 | Phase 16 | Complete |

**Coverage:**
- v1.5 requirements: 19 total
- Mapped to phases: 19
- Unmapped: 0 ✓

---
*Requirements defined: 2026-03-27*
*Last updated: 2026-03-27 after roadmap creation (phases 16-19 assigned)*
