# Project Research Summary

**Project:** GitLab Helper v1.5 — Renovate Rate Limiting & MR Monitoring
**Domain:** Internal developer dashboard — GitLab API proxy with CI/CD control plane and MR visibility
**Researched:** 2026-03-27
**Confidence:** HIGH

## Executive Summary

GitLab Helper v1.5 adds two tightly coupled features to an established Fastify v5 + React 19 + SQLite application: a cross-project MR monitoring view and Renovate Dependency Dashboard integration with force-unlock capability. The milestone exists to solve a real operational pain point — developers cannot easily see which Renovate MRs are rate-limited, nor act on them without navigating directly to a GitLab issue. The research is unusually high-confidence because the codebase already exists, the GitLab APIs are well-documented, and the Renovate Dependency Dashboard format was verified against Renovate source code, not just documentation.

The recommended implementation approach is purely additive: zero new npm packages, one new `put()` method on the existing `GitLabClient`, two new service classes (`MrService`, `DependencyDashboardService`), one new Fastify plugin (`/api/mr`), one new Zustand store (`useMrMonitoringStore`), and a feature component folder (`mr-monitoring/`). The architecture mirrors established patterns already present in the codebase — the `monitoringSummaryRoutes` plugin for non-admin auth, the `useInstanceHealthStore` module-level timer guard for polling, and the `artifact-explorer/` component folder structure. No design exploration is needed; the implementation path is clear.

The primary risks are operational, not architectural. The system already has a shared GitLab API token budget with three existing polling consumers; adding MR polling without a documented budget model risks rate-limit starvation of the pipeline poller. The Renovate checkbox edit mechanism has a documented race condition when Renovate runs concurrently. The approval state API is Premium-tier only and must degrade gracefully on Community Edition. All three risks have well-defined mitigations established in the research.

---

## Key Findings

### Recommended Stack

The v1.5 stack is the existing stack — no additions. Fastify v5, React 19, TypeScript, Zustand, SQLite (Drizzle ORM), Tailwind CSS v4, shadcn/ui, and Node.js built-in `fetch` handle all new requirements. The only code change at the infrastructure layer is adding a `put<T>()` method to `GitLabClient` (~20 lines, identical shape to the existing `post<T>()` method). All Renovate dashboard parsing and JIRA key extraction are implemented as inline TypeScript utilities — no markdown parser, no JIRA client library.

**Core technologies for v1.5 work:**
- `GitLabClient.put()`: PUT method for issue description edits — extends existing class, no new dependency
- `MrService`: aggregates MR list + lazy approval enrichment — new service class, follows existing `StorageScanner` placement pattern
- `DependencyDashboardService`: finds Renovate issue, parses checkbox markdown, applies patch via read-modify-write — new service class
- `useMrMonitoringStore`: Zustand store with module-level timer guard at 2-minute poll interval — mirrors `useInstanceHealthStore` pattern exactly
- Inline regex utilities: JIRA key extraction (`\b([A-Z][A-Z0-9]+-[0-9]+)\b`) on backend; Renovate section parsing via string split/startsWith on backend

**Critical version note:** `approvals_before_merge` was deprecated in GitLab 16.0 and is scheduled for removal in API v5. Do not use it. Use `detailed_merge_status` (free tier) and the `/approvals` endpoint (Premium only, graceful 403/404 degradation).

### Expected Features

See `.planning/research/FEATURES.md` for the full feature table and dependency graph.

**Must have for v1.5.0 (P1):**
- Open MR list across monitored projects, Renovate vs non-Renovate breakdown with counts — foundational view all other features depend on
- Draft / CI / approval status indicators per MR (`draft`, `head_pipeline.status`, `detailed_merge_status`) — core readiness signals; draft and CI status require no extra API calls
- Renovate Dependency Dashboard parsing — rate-limited section count is the primary ambient signal the milestone delivers
- Force-unlock rate-limited MRs via checkbox — primary user action; read-modify-write via `PUT /projects/:id/issues/:iid`
- JIRA reference extraction for non-Renovate MRs — low complexity, high value, pure backend regex on already-fetched data
- Trigger Renovate action button — UI wiring to existing `POST /api/actions/:id/trigger`, zero new backend logic
- Non-admin access (configurable via `mr_monitoring.enabled` flag) — required by milestone spec

**Should have for v1.5.x (P2):**
- Nav badge showing rate-limited MR count — ambient signal that pulls users into the view
- Merge readiness composite indicator (traffic-light: ready / blocked / needs attention) — client-side computation from already-fetched data
- Action card MR count badge with navigation to filtered MR view
- Renovate sub-panel: all section counts (Awaiting Schedule, Pending Approval, Errored)

**Defer to v2+ (P3):**
- Auto-discover Renovate Dashboard issue by title search (vs. configured IID)
- MR aging / staleness indicators ("open for X days")
- Renovate run history cross-referencing pipeline data

**Anti-features (do not build):**
- Merge or approve MRs from within the tool — single super-user token model makes per-user audit trail impossible
- Real-time MR updates via SSE — MR state changes on minutes-to-hours timescales; 2-minute polled interval is indistinguishable from real-time
- Full MR diff view — GitLab's native diff view is sufficient; streaming diffs through the proxy is disproportionate complexity

### Architecture Approach

The new `/api/mr` Fastify plugin is registered conditionally (when `mr_monitoring.enabled: true`) using the same pattern as `monitoringSummaryRoutes`. It uses `requireAuth` (non-admin) at the plugin boundary. `MrService` and `DependencyDashboardService` own multi-step GitLab interaction logic; route handlers do only request validation, error mapping, and response shaping. The frontend `useMrMonitoringStore` uses a module-level timer guard to prevent re-renders on start/stop — identical pattern to `useInstanceHealthStore`. Approval state is fetched lazily on user drill-down (capped at 5 concurrent requests, cached 5 minutes), never polled eagerly. JIRA refs are parsed on the backend; the frontend receives only a `jira_refs: string[]` array — never the raw MR description. The Dependency Dashboard issue is looked up by title on each write (not cached in SQLite) because the issue IID changes if Renovate recreates it.

**Major components:**

1. `GitLabClient.put()` — minimal extension, ~20 lines, no architectural change
2. `MrService` — MR list aggregation across configured project IDs; Renovate classification by configured bot username(s); lazy approval enrichment with concurrency cap
3. `DependencyDashboardService` — issue discovery by title, section parsing (string split, not markdown parser), checkbox patch (read-immediately-before-write, never use frontend-supplied body as base for PUT)
4. `/api/mr` Fastify plugin — `GET /summary`, `GET /projects/:id/mrs`, `PUT /dependency-dashboard`; `requireAuth` hook at plugin boundary
5. `useMrMonitoringStore` — module-level `_pollTimer`, 2-minute interval offset from pipeline poller, `startPolling`/`stopPolling` lifecycle called from `MrMonitoringPage` `useEffect`
6. `MrMonitoringPage` + `MrSummaryBar` + `MrProjectSection` + `MrCard` + `DependencyDashboardPanel` — feature component folder at `frontend/src/components/mr-monitoring/`

**Build order (derived from dependency chain):**
1. `config/schema.ts` + `/api/app-config` extension (no dependencies — enables all conditional logic downstream)
2. `GitLabClient.put()` + `MrService` + `DependencyDashboardService` + `/api/mr` plugin (backend foundation)
3. `useMrMonitoringStore` + `MrMonitoringPage` + `MrSummaryBar` + basic `MrCard` (unblocks visual work; surfaces layout feedback early)
4. Approval state in `MrService` + `MrCard` approval badges (can run parallel with step 5)
5. JIRA ref extraction in `MrService` + JIRA chips in `MrCard` (can run parallel with step 4)
6. `DependencyDashboardService` backend + `DependencyDashboardPanel` component (independent of MR list after step 2)
7. Nav link in `AppLayout` + `/mr-status` route in `App.tsx` (trivial wiring, last)

### Critical Pitfalls

See `.planning/research/PITFALLS.md` for the full set (G1–G9 for v1.5, F1–F9 for v1.4).

1. **MR Approvals N+1 problem (G1)** — Use `detailed_merge_status` from the MR list response as the primary readiness signal (no extra calls per MR). Fetch the `/approvals` endpoint only on user drill-down, capped at 5 concurrent requests, cached 5 minutes. Never poll approval state in background cycles. Write the request budget calculation as a comment in the store file before any implementation.

2. **Checkbox edit race condition (G2)** — The backend `DependencyDashboardService` must always re-read the issue body immediately before writing — never use the body sent by the frontend as the base for the PUT. Implement a lightweight per-issue in-memory write lock to block concurrent edits. Surface clear UI copy: "Unlock queued. Renovate will process on its next scheduled run." This is Renovate's documented known issue (#7071).

3. **Third independent polling timer without budget coordination (G3)** — Document all active polling loops and their request rates in a table in the store file header before writing any poll code. Offset the MR poll timer from the pipeline poll timer by half the pipeline interval. Follow the same start/stop contract as `useInstanceHealthStore`. MR polling must suspend during active artifact cleanup (mirrors v1.4 storage scanner suspension pattern).

4. **Dashboard description size limit (G4)** — The GitLab issue description limit is 1 MB (1,048,576 chars). Check `description.length` against a 900,000-char ceiling before any write. If exceeded, refuse the edit with a clear error message. Log description size on every read. Never reformat the markdown body — the checkbox toggle adds exactly 1 character.

5. **JIRA regex false positives (G5)** — Use word-boundary-anchored regex: `\b([A-Z][A-Z0-9]{1,9}-[1-9][0-9]*)\b`. Add a configurable list of known JIRA project key prefixes — only render as links if the prefix matches. Extract from MR title first, then first paragraph of description only. Test against real Renovate MR descriptions before shipping.

---

## Implications for Roadmap

Based on the architecture's explicit build-order dependency chain and the pitfall phase assignments, the recommended phase structure follows the backend-first, then-frontend pattern already established in this codebase.

### Phase 1: Configuration and Backend Foundation

**Rationale:** The `config/schema.ts` changes and `/api/app-config` extension have no dependencies and unlock all conditional logic downstream. The auth model decision (G6) must be made and documented before any route is written — retrofitting auth is a rewrite. All backend service classes must exist before frontend components can be built against real APIs.

**Delivers:** `config/schema.ts` with `mr_monitoring` and `jira_base_url` fields; `/api/app-config` extended with `mr_monitoring_enabled` and `jira_base_url`; auth model decision documented in PROJECT.md Key Decisions; `GitLabClient.put()`; `MrService` (MR list fetch, Renovate classification, JIRA extraction, lazy approval enrichment); `DependencyDashboardService` (issue discovery, section parsing, checkbox patch with read-before-write and per-issue lock, size limit guard, audit log write); `/api/mr` Fastify plugin with `requireAuth`.

**Addresses features:** Non-admin access (configurable); MR list foundation; Renovate Dashboard parsing; Force-unlock mechanism backend; JIRA reference extraction (backend)

**Avoids pitfalls:** G1 (approval endpoint is lazy from day one — not bolt-on), G2 (read-before-write enforced in service layer), G3 (budget documented before implementation), G4 (description size check in write handler from day one), G6 (auth model decided before route written), G8 (cross-project visibility trade-off documented), G9 (audit log in same PR as route)

**Research flag:** Standard patterns — skip `research-phase`. All patterns directly mirror existing codebase patterns verified by code inspection.

---

### Phase 2: MR Monitoring View (Frontend Core)

**Rationale:** With the backend in place, the frontend store and page can be built against real API responses. The summary bar and basic `MrCard` (without approvals or JIRA chips) can be validated with real data before enrichment features are added. This surfaces layout and UX feedback early.

**Delivers:** `useMrMonitoringStore` with module-level timer guard, 2-minute poll interval with timer offset from pipeline poller, start/stop lifecycle, request budget comment in file header; `MrMonitoringPage`; `MrSummaryBar` (count chips: total, Renovate, standard, rate-limited); `MrProjectSection` (expandable per-project list); `MrCard` (title, author, draft badge, CI status from `head_pipeline.status`, `detailed_merge_status` badge, GitLab link).

**Addresses features:** Open MR list across monitored projects; Renovate vs non-Renovate breakdown with counts; Draft / CI indicators; Link to MR in GitLab; Nav item registration

**Avoids pitfalls:** G1 (approval state not fetched yet — on-demand in Phase 3), G3 (single timer with budget coordination baked in), F1 (start/stop contract matches `useInstanceHealthStore`)

**Research flag:** Standard patterns — skip `research-phase`.

---

### Phase 3: MR Enrichment (Approvals, JIRA, Composite Status)

**Rationale:** Approval state and JIRA chips are independent enrichments on top of the Phase 2 base and can be developed in parallel. The composite merge readiness indicator is the natural capstone once all three signals (draft, CI, approvals) are reliably present.

**Delivers:** Approval state fetched lazily on project section expand (max 5 concurrent, 5-minute cache, graceful 403/404 degradation for CE instances); `MrCard` approval badge showing `approved_by` list or `detailed_merge_status` fallback; JIRA key chips in `MrCard` rendered from `jira_refs[]` returned by backend; Merge readiness composite indicator (traffic-light: ready / blocked / needs attention, client-side computation).

**Addresses features:** Approval status indicator; JIRA ticket references (UI); Merge readiness at a glance (composite)

**Avoids pitfalls:** G1 (approvals fetched on-demand only, never on background poll), G5 (JIRA regex tested with real Renovate MR descriptions, configurable prefix list)

**Research flag:** Approval tier detection requires validation on the target GitLab instance before Phase 3 work is called complete. Confirm CE vs. Premium — the graceful 403 degradation path must be tested against the actual instance.

---

### Phase 4: Renovate Dashboard Panel

**Rationale:** The `DependencyDashboardPanel` frontend component is independent of the MR list view after the backend services (Phase 1) are in place. Sequenced after Phase 2 so the MR monitoring view is validated and stable before the Dependency Dashboard panel is embedded within it. Completes the primary user action loop: see rate-limited MRs → force-unlock → trigger Renovate run.

**Delivers:** `DependencyDashboardPanel` component; rate-limited and awaiting-schedule checkbox lists rendered from parsed dashboard state; checkbox submit via `PUT /api/mr/dependency-dashboard` with optimistic UI update and "next Renovate run" tooltip; "Run Renovate" button wired to existing `POST /api/actions/:id/trigger`; full dashboard section summary (Rate-Limited, Pending Approval, Awaiting Schedule, Errored counts).

**Addresses features:** Renovate Dependency Dashboard section summary; Force-unlock rate-limited MRs (UI side); Trigger Renovate action button

**Avoids pitfalls:** G2 (frontend sends only the target line text, never the full body — backend always re-reads before write), G4 (size limit error surfaced clearly to user), G7 (parser unit tested against real dashboard snapshot, "section not found" vs "zero items" distinction explicit), G9 (audit log verified via test in Phase 1)

**Research flag:** Dashboard format validation required on the target instance before Phase 4 begins. Capture a real Renovate Dependency Dashboard body snapshot during Phase 1 or 2 and write the parser unit test against it. The format is Renovate's internal implementation detail, not a public API contract.

---

### Phase 5: Polish and Ambient Signals

**Rationale:** After the core loop (monitor → act → trigger) is validated in Phases 1–4, ambient signal features can be added. They read from the already-populated `useMrMonitoringStore` and add no new API surface.

**Delivers:** Nav badge showing rate-limited count (reads from `useMrMonitoringStore`); MR count badge on action cards (reads from `useMrMonitoringStore` project-scoped counts, navigates to MR view pre-filtered to that project).

**Addresses features:** Renovate rate-limit count in nav badge (P2); Navigation: action card → project MR list (P2)

**Research flag:** Standard patterns — skip `research-phase`. Pure UI additions reading from existing store state.

---

### Phase Ordering Rationale

- **Config first:** The `mr_monitoring.enabled` flag gates all downstream conditional logic. Resolving it first means the rest of the implementation is never fighting partial enablement.
- **Auth model in Phase 1:** Pitfall G6 explicitly warns that adding an auth tier after routes are written requires a rewrite. The decision (global config flag vs. per-user permission grant) must be in PROJECT.md Key Decisions before Phase 1 completes.
- **Backend before frontend:** Established codebase pattern. All API routes must exist before frontend components are built against them.
- **Approval enrichment in Phase 3, not Phase 2:** The N+1 risk (G1) is significant enough that approval fetching must be a deliberate, tested decision from the start — not added as an afterthought during MrCard development.
- **Dashboard panel in Phase 4:** Functionally independent from the MR list after the backend exists, but sequenced after Phase 2 validation so the container view is stable before the panel is embedded.
- **Ambient signals last (Phase 5):** No new API surface. Correct to defer until the core loop is validated.

### Research Flags

Phases needing deeper research or validation during planning:
- **Phase 3 (Approvals):** Validate whether the target GitLab instance is CE or Premium. The graceful 403 degradation path must be confirmed against the actual deployment before the approval feature is considered complete.
- **Phase 4 (Dashboard Panel):** Capture a real Renovate Dependency Dashboard body from the target instance during Phase 1 or 2. The parser unit test must be written against this snapshot before `DependencyDashboardPanel` implementation begins.

Phases with standard patterns (skip `research-phase`):
- **Phase 1:** All patterns mirror existing codebase — Fastify plugin registration, `requireAuth` hook, service class placement, `GitLabClient` method shape.
- **Phase 2:** Zustand timer guard pattern is directly replicable from `useInstanceHealthStore`. Component folder structure mirrors `artifact-explorer/`.
- **Phase 5:** Pure UI additions reading from existing store state. No new API calls.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Zero new packages. All capabilities implemented with existing tools. GitLab API fields verified against official docs. `put()` method shape proven by existing `post()`. |
| Features | HIGH | GitLab MR and Approvals APIs are stable and well-documented. Renovate dashboard format verified against source code (`dependency-dashboard.ts`). JIRA regex is an industry standard. OSS Renovate deferred-effect behavior confirmed by maintainers (GitHub discussion #29508). |
| Architecture | HIGH | Codebase directly inspected. All patterns are additive mirrors of existing patterns. No experimental approaches. Build order derived from explicit dependency chain. |
| Pitfalls | HIGH | Code-verified against existing implementation. Security pitfalls cross-referenced with OWASP. G1 and G3 are rate-limit risks quantified with real numbers. G2 race condition is a documented Renovate issue (#7071). |

**Overall confidence:** HIGH

### Gaps to Address

- **GitLab tier (CE vs. Premium):** The approval API is Premium-only. Graceful 403 degradation is the correct pattern but must be confirmed against the actual instance. If CE, the `MrCard` approval badge will always fall back to `detailed_merge_status`. Validate in Phase 3.

- **Renovate version on target instance:** The Dependency Dashboard body format is Renovate's internal implementation detail and has changed between major versions. A real dashboard body snapshot from the target instance is required before Phase 4. Write the parser unit test against this snapshot.

- **Renovate bot username configuration:** There is no universal default Renovate username on GitLab. The admin must configure `renovate_bot_usernames` in `config.yaml` for Renovate MR classification to function. If not configured, all MRs appear ungrouped. Surface this in the admin settings UI with a clear configuration prompt.

- **Empty `project_ids` UX:** If `mr_monitoring.project_ids` is empty or not configured, the MR view shows nothing. This must be a clear configuration prompt, not a blank screen or error state.

---

## Sources

### Primary (HIGH confidence)
- Renovate source code: `lib/workers/repository/dependency-dashboard.ts` — section headers, checkbox format (`<!-- unlimit-branch=... -->`), `parseDashboardIssue()` regex patterns
- GitLab API docs: [Merge Requests API](https://docs.gitlab.com/api/merge_requests/) — `draft`, `head_pipeline`, `detailed_merge_status`, `web_url`, pagination headers
- GitLab API docs: [Merge Request Approvals API](https://docs.gitlab.com/api/merge_request_approvals/) — tier requirements, `approvals_required`, `approved_by`; `approvals_before_merge` deprecated in GitLab 16.0
- GitLab API docs: [Issues API](https://docs.gitlab.com/api/issues/) — `GET /projects/:id/issues`, `PUT /projects/:id/issues/:iid`, 1 MB description limit
- Codebase (direct inspection): `backend/src/server.ts`, `backend/src/gitlab/client.ts`, `backend/src/routes/monitoring-summary.ts`, `frontend/src/stores/useInstanceHealthStore.ts`, `frontend/src/App.tsx`, `frontend/src/components/layout/AppLayout.tsx`
- Atlassian documentation: JIRA issue key format standard

### Secondary (MEDIUM confidence)
- Renovate GitHub discussion #29508 — OSS Renovate requires scheduled run to detect checkbox changes; Mend commercial product has webhook support (maintainer-confirmed)
- Renovate GitHub issue #7071 — race condition when checking dashboard box during active Renovate run; "Bot marks checkbox as incomplete when ticked during run"
- Renovate Dependency Dashboard real-world format: gitlab.com/renovate-bot/renovate-runner/-/issues/2 — production instance confirming checkbox format and section headings
- Renovate GitHub issue #11792 — large monorepo dashboard description exceeding GitLab's 1 MB issue description limit

### Tertiary (needs validation on target instance)
- GitLab CE vs. Premium approval API behavior — correct degradation pattern established, but must be confirmed against actual deployment
- Renovate Dependency Dashboard body format on target instance — format variation between Renovate versions requires a live snapshot before Phase 4 parser work

---
*Research completed: 2026-03-27*
*Ready for roadmap: yes*
