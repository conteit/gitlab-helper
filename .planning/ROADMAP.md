# Roadmap: GitLab Helper

## Milestones

- ✅ **v1.0 MVP** — Phases 1-5 (shipped 2026-03-02)
- ✅ **v1.1 Hardening** — Phases 6-9 (shipped 2026-03-02)
- ✅ **v1.4 GitLab Instance Monitoring & Artifact Cleanup** — Phases 10-15 (shipped 2026-03-14)
- 🚧 **v1.5 Renovate Rate Limiting & MR Monitoring** — Phases 16-19 (in progress)

## Phases

<details>
<summary>✅ v1.0 MVP (Phases 1-5) — SHIPPED 2026-03-02</summary>

- [x] Phase 1: Foundation (3/3 plans) — completed 2026-03-01
- [x] Phase 2: Auth and User Lifecycle (5/5 plans) — completed 2026-03-01
- [x] Phase 3: Pipeline Proxy and Admin (6/6 plans) — completed 2026-03-01
- [x] Phase 4: Dashboard and Real-Time (4/4 plans) — completed 2026-03-01
- [x] Phase 5: Gap Closure (3/3 plans) — completed 2026-03-02

</details>

<details>
<summary>✅ v1.1 Hardening (Phases 6-9) — SHIPPED 2026-03-02</summary>

- [x] Phase 6: Admin Permission Bypass (2/2 plans) — completed 2026-03-02
- [x] Phase 7: Version Display (2/2 plans) — completed 2026-03-02
- [x] Phase 8: Production Deployment ZIP (1/1 plan) — completed 2026-03-02
- [x] Phase 9: v1.1 Polish (1/1 plan) — completed 2026-03-02

</details>

<details>
<summary>✅ v1.4 GitLab Instance Monitoring & Artifact Cleanup (Phases 10-15) — SHIPPED 2026-03-14</summary>

- [x] Phase 10: Backend Proxy & API Foundation (3/3 plans) — completed 2026-03-13
- [x] Phase 11: State Stores & Health Bar (4/4 plans) — completed 2026-03-13
- [x] Phase 12: Storage Overview Dashboard (4/4 plans) — completed 2026-03-14
- [x] Phase 13: Artifact Explorer (4/4 plans) — completed 2026-03-14
- [x] Phase 14: Cleanup Execution & Verification (3/3 plans) — completed 2026-03-14
- [x] Phase 15: Cleanup History (3/3 plans) — completed 2026-03-14

</details>

### v1.5 Renovate Rate Limiting & MR Monitoring (In Progress)

**Milestone Goal:** Enable users to monitor merge request status across projects, manage Renovate bot rate-limiting via Dependency Dashboard integration, and provide a unified MR overview with navigation to GitLab and JIRA context.

- [x] **Phase 16: Configuration & Backend Foundation** — Config schema, access control, GitLabClient.put(), MrService, DependencyDashboardService, and /api/mr plugin (completed 2026-03-27)
- [ ] **Phase 17: MR Monitoring View** — Frontend Zustand store, MR Monitoring page, project sections, MR cards with draft/CI status, nav item, Renovate vs standard breakdown
- [ ] **Phase 18: MR Enrichment & Renovate Dashboard** — Approval status, JIRA references, composite merge readiness, Dependency Dashboard panel with force-unlock and trigger action
- [ ] **Phase 19: Ambient Signals** — Nav badge for rate-limited count, action card MR count badge with filtered view navigation

## Phase Details

### Phase 16: Configuration & Backend Foundation
**Goal**: Admins can configure MR monitoring settings and non-admin access, with the full backend API surface in place for MR data fetching, Renovate Dashboard parsing, and force-unlock write operations
**Depends on**: Phase 15
**Requirements**: CONF-01, CONF-02, CONF-03, CONF-04, ACCS-01
**Success Criteria** (what must be TRUE):
  1. Admin can configure Renovate bot username(s), JIRA base URL, monitored project list, and Renovate trigger action via settings UI or config
  2. Non-admin users can access the MR monitoring view when the configurable setting is enabled; admin always has access
  3. Backend responds to GET /api/mr/summary and GET /api/mr/projects/:id/mrs with correct MR data aggregated across configured projects
  4. Backend responds to PUT /api/mr/dependency-dashboard by reading the issue body immediately before writing, enforcing the size limit guard, and writing an audit log entry
**Plans:** 3/3 plans complete
Plans:
- [ ] 16-01-PLAN.md — SQL migration, Drizzle schema, and GitLabClient.put() method
- [ ] 16-02-PLAN.md — requireMrMonitoring middleware and admin MR settings CRUD routes
- [ ] 16-03-PLAN.md — MrService, DependencyDashboardService, and /api/mr plugin

### Phase 17: MR Monitoring View
**Goal**: Users can open the MR Monitoring view from the top navbar and see all open MRs across monitored projects, grouped by project, with Renovate vs standard breakdown, draft status, CI status, and a direct link to each MR in GitLab
**Depends on**: Phase 16
**Requirements**: MRMON-01, MRMON-02, MRMON-03, MRMON-05, MRMON-07
**Success Criteria** (what must be TRUE):
  1. User can navigate to the MR Monitoring view from the top navbar
  2. User sees open MRs grouped by project with separate counts for Renovate/automated and standard developer MRs
  3. Each MR card shows a draft badge when the MR is a draft, and a CI/pipeline status indicator reflecting the current pipeline state
  4. User can click any MR card to open the corresponding MR in GitLab
**Plans**: TBD

### Phase 18: MR Enrichment & Renovate Dashboard
**Goal**: Users can see approval status, JIRA ticket references, and a composite merge readiness indicator on each MR, and can view, interact with, and force-unlock rate-limited Renovate MRs via the Dependency Dashboard panel
**Depends on**: Phase 17
**Requirements**: MRMON-04, MRMON-06, JIRA-01, RENOV-01, RENOV-02, RENOV-03, RENOV-04
**Success Criteria** (what must be TRUE):
  1. Each MR card shows approval status (approved_by list on Premium, or detailed_merge_status fallback on Community Edition) without error on either tier
  2. Non-Renovate MR cards show JIRA ticket references extracted from MR description and branch name, linked to JIRA when a base URL is configured
  3. Each MR card shows a composite merge readiness indicator (ready / blocked / needs attention) computed from draft state, CI status, and approval status
  4. User can see all Renovate Dependency Dashboard section counts (Rate-Limited, Pending Approval, Awaiting Schedule, Errored) in the dashboard panel
  5. User can tick a checkbox to force-unlock a rate-limited Renovate MR and trigger a Renovate cycle via the configured action button
**Plans**: TBD

### Phase 19: Ambient Signals
**Goal**: Users see rate-limited MR count at a glance in the navbar without opening the MR view, and can jump from an action card directly to the filtered MR list for that project
**Depends on**: Phase 18
**Requirements**: MRMON-08, RENOV-05
**Success Criteria** (what must be TRUE):
  1. The top navbar shows a badge with the current count of rate-limited Renovate MRs, updated on the polling interval, without navigating to the MR view
  2. Action cards on the dashboard show an MR count badge and clicking it navigates to the MR Monitoring view pre-filtered to that project's MRs
**Plans**: TBD

## Progress

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Foundation | v1.0 | 3/3 | Complete | 2026-03-01 |
| 2. Auth and User Lifecycle | v1.0 | 5/5 | Complete | 2026-03-01 |
| 3. Pipeline Proxy and Admin | v1.0 | 6/6 | Complete | 2026-03-01 |
| 4. Dashboard and Real-Time | v1.0 | 4/4 | Complete | 2026-03-01 |
| 5. Gap Closure | v1.0 | 3/3 | Complete | 2026-03-02 |
| 6. Admin Permission Bypass | v1.1 | 2/2 | Complete | 2026-03-02 |
| 7. Version Display | v1.1 | 2/2 | Complete | 2026-03-02 |
| 8. Production Deployment ZIP | v1.1 | 1/1 | Complete | 2026-03-02 |
| 9. v1.1 Polish | v1.1 | 1/1 | Complete | 2026-03-02 |
| 10. Backend Proxy & API Foundation | v1.4 | 3/3 | Complete | 2026-03-13 |
| 11. State Stores & Health Bar | v1.4 | 4/4 | Complete | 2026-03-13 |
| 12. Storage Overview Dashboard | v1.4 | 4/4 | Complete | 2026-03-14 |
| 13. Artifact Explorer | v1.4 | 4/4 | Complete | 2026-03-14 |
| 14. Cleanup Execution & Verification | v1.4 | 3/3 | Complete | 2026-03-14 |
| 15. Cleanup History | v1.4 | 3/3 | Complete | 2026-03-14 |
| 16. Configuration & Backend Foundation | 3/3 | Complete    | 2026-03-27 | - |
| 17. MR Monitoring View | v1.5 | 0/? | Not started | - |
| 18. MR Enrichment & Renovate Dashboard | v1.5 | 0/? | Not started | - |
| 19. Ambient Signals | v1.5 | 0/? | Not started | - |
