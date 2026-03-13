# Feature Research — v1.4 Milestone

**Domain:** GitLab Instance Monitoring & Artifact Cleanup — Admin PWA Extension
**Researched:** 2026-03-13
**Confidence:** HIGH — Feature set is fully specified in `gitlab-monitoring-spec.md`. GitLab APIs are well-documented and stable. Complexity assessments are grounded in the existing codebase patterns and known GitLab API constraints.

---

## Scope

This document covers only the **new** features for v1.4. The v1.0/v1.1 feature landscape is in prior research files. These features are additive — a new admin section, a persistent ambient bar, and supporting GraphQL/REST integrations — with no changes to the existing pipeline triggering system.

---

## Feature Landscape

### Table Stakes (Users Expect These)

Features the admin will expect in any storage monitoring and cleanup tool. Missing these = the tool feels unfinished or creates operational risk.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Instance-wide storage breakdown** | Any monitoring tool must show where disk is going. Aggregate view by storage type (artifacts, repos, LFS, packages) is the minimum viable orientation | MEDIUM | REST: `GET /api/v4/projects?statistics=true` paginated. For large instances (500+ projects), this is expensive — scan must be on-demand with caching and a staleness indicator. The `application/statistics` endpoint does NOT return storage totals (only user/project counts) — all storage data must come from project-level API pagination |
| **Top projects by artifact size** | The admin needs to know which projects are biggest consumers to decide where to act. A ranked list is table stakes for triage | LOW | Derived from project statistics scan. Sort by `job_artifacts_size`. Show top 10-20 with absolute sizes. Already specified in the spec — horizontal bar chart, clickable to drill into Artifact Explorer |
| **Sidekiq health status** | Sidekiq health is fundamental operational awareness for any self-managed GitLab instance. High backlog = pipelines stalling. This is ambient infrastructure hygiene | LOW | REST: `GET /api/v4/sidekiq/compound_metrics` — returns queue backlog, latency per queue, worker busy/concurrency, processed/failed stats. Lightweight enough to poll every 30s. Requires admin token (already present) |
| **Per-project artifact list with filtering** | Before deleting anything, the admin must be able to see what exists. Filtering by age and size is minimum — this is what GitLab's own UI provides but with a 100-item UI cap | HIGH | GraphQL paginated: `project.jobs` with cursor pagination. Each job includes artifacts with size and expiry. Must stream incrementally because large projects have thousands of jobs. Client-side filtering after full load is the correct pattern |
| **Selection and cleanup preview (size before/after)** | Any destructive action requires showing the user what will change. Displaying projected size after deletion is a non-negotiable safety gate | MEDIUM | Pure client-side calculation: sum of selected artifact sizes subtracted from current total. "Select all matching" must respect filter state and locked-artifact exclusions |
| **Bulk deletion with progress tracking** | Single-item deletion is not viable for artifact cleanup — hundreds to thousands of artifacts need to go at once. Progress visibility is required for operations that take minutes | HIGH | GraphQL `bulkDestroyJobArtifacts` mutation. Batch size of 20 is a GitLab hard limit per mutation call. Must track confirmed deletes vs requested deletes (mutation returns `destroyedCount` and `destroyedIds`). Live log per batch is expected |
| **Abort capability for running cleanup** | Long operations must be stoppable. Admin may have selected wrong project or triggered cleanup before reviewing the list | LOW | Stop dispatching new batches. Already-processed batches cannot be rolled back — this is expected and must be communicated clearly in the UI. Implemented as a boolean flag in Zustand store |
| **Pre-deletion confirmation modal** | Artifact deletion is irreversible. A confirmation gate with summary statistics (count + size) is the minimum safety check | LOW | Standard modal pattern. The spec adds a checkbox nudging export-before-delete — advisory, not blocking. Consistent with the existing pattern in this app (audit-first philosophy) |
| **Locked artifact indicator** | GitLab protects artifacts from the most recent successful pipeline per ref. Attempting to delete these fails silently (mutation returns errors). The admin must understand why certain artifacts can't be selected | MEDIUM | No GitLab API field explicitly flags "locked" — must be heuristically determined: exclude most recent successful job per (ref, job-name) tuple. Mutation errors on locked artifacts are reported as "skipped (locked)" not "error" |
| **Post-deletion verification** | GitLab processes artifact deletion asynchronously — statistics take ~90 minutes to fully converge. The admin needs to see the actual size decreasing and understand why it may lag behind the expected value | MEDIUM | Poll `GET /api/v4/projects/:id?statistics=true` at 60s intervals. Auto-stop when actual ≈ expected (within 5%), two consecutive polls show no change, or 15-minute timeout. Clearly communicate the async nature in the UI |
| **Cleanup history / audit log** | Any destructive bulk operation in an admin tool must have an audit trail. Admins in regulated environments need to answer "what did you delete, when, and how much did you reclaim?" | MEDIUM | IndexedDB for local-first persistence (consistent with PWA approach). Each record: timestamps, project, counts (requested/confirmed/skipped/failed), sizes (before/expected/actual), verification status. Reverse-chronological list view |

### Differentiators (Competitive Advantage)

Features that set this tool above GitLab's native admin UI and community CLI scripts.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **Persistent ambient health bar** | GitLab's native admin area requires navigation to a monitoring section. A persistent strip visible across all views gives ambient awareness of storage pressure without interrupting workflow — the admin sees storage at 72% while triggering a pipeline and can decide to act | HIGH | Must live outside the router tree — portal or layout-level component. Fixed positioning, 48-56px height. Three information zones: storage gauge (stacked bar), Sidekiq summary (text + status dot), cleanup quick-action (button or active progress ring). Expand toggle to see breakdown overlay |
| **Stacked storage gauge by type** | A single percentage is less useful than knowing "72% = 8 GB artifacts, 3 GB repos, 3 GB LFS." The breakdown guides where to act | MEDIUM | Render the gauge fill as colored segments proportional to each storage type. Color coding: green/amber/red overall threshold. Segment colors from a consistent palette matching the admin dashboard donut chart |
| **Cross-project ranking in the health bar (expanded)** | Top 3 projects by artifact size visible directly from the expanded health bar — no navigation needed | LOW | Read from the same cached storage scan. Tap a project row → navigate to that project's Artifact Explorer with the project pre-selected |
| **CSV export before deletion** | Before a destructive action, export the full selection list (job ID, artifact name, size, created date, pipeline ref). This is the single most useful feature for regulated environments and post-incident review | LOW | Client-side CSV generation from selected artifact objects. No server round-trip needed. The download is triggered in the browser. Critical for audit-in-regulated-environments use case |
| **Virtual scrolling for large artifact lists** | GitLab's artifact page caps selection at 100 items. Projects with 2000+ jobs require virtual scrolling to remain usable | MEDIUM | `@tanstack/react-virtual` or `react-virtuoso`. The list data is held in memory after the full GraphQL scan. Filter state drives the visible subset. Virtual scrolling renders only the DOM nodes in view |
| **"Select all matching filter" with size counter** | GitLab's native UI: select visible items only (max 100). This tool: "select all 892 artifacts older than 30 days" as a single action, with live size counter | LOW | Filter + select all is a client-side operation on in-memory data. The size sum updates instantly. This is the core UX advantage over GitLab's native batch delete |
| **Real-time cleanup phase mirrored in health bar** | During an active cleanup, the health bar's quick-action button transforms into a mini progress ring showing "Cleaning… 47/320." No need to navigate to the cleanup view to check status | MEDIUM | Shared Zustand store between HealthBar component and CleanupExecution component. The health bar reads `cleanupStore.currentOperation.progress` and renders the progress ring conditionally |
| **Verification convergence display** | Show the actual post-deletion storage value as it converges toward the expected value over time, with explicit communication that GitLab statistics are async. This is more honest and useful than "done" with a stale number | MEDIUM | Poll loop with explicit "last checked X seconds ago" timestamp. Display actual vs expected with a converging progress bar. Auto-stop conditions clearly explained in the UI. A significant improvement over GitLab's fire-and-forget 202 response |
| **Configurable batch delay and verification timeout** | Self-managed instances vary widely in size and load. Admins managing a 500-project instance during business hours need different throttling than someone running cleanup on a small dev instance at midnight | LOW | Zustand-persisted settings: `batchDelay` (default 500ms), `verificationTimeout` (default 15 min), `verificationInterval` (default 60s). Exposed in admin settings panel |

### Anti-Features (Commonly Requested, Often Problematic)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| **Auto-expiry policy management (set `artifacts:expire_in` globally)** | "While I'm here managing artifacts, let me set retention policies too" | Policy management touches CI configuration and pipeline behavior — a separate concern from cleanup execution. Mixing it in creates scope and testing complexity. GitLab already has CI/CD settings for global artifact expiry | Link to GitLab's native Admin > Settings > CI/CD artifact expiry settings from the overview dashboard |
| **Scheduled automatic cleanup (cron-style)** | "Run cleanup every night for projects > X GB" | Unattended destructive operations on a PWA that may be closed, on a machine that may sleep, without proper locking for concurrent sessions. Race conditions with GitLab's own housekeeping jobs. High liability for accidental mass deletion | The tool models cleanup as a deliberate, attended operation. Automate with GitLab's built-in artifact expiry policies instead |
| **Container registry cleanup** | "While we're cleaning up, also clean the registry" | Registry uses a different deletion API (tag-by-tag with separate garbage collection pass required). Mixing it in increases complexity significantly. Registry cleanup has additional risks around image mutability expectations | Separate feature if ever needed. Explicitly out of scope for this milestone |
| **Cross-project batch cleanup (select artifacts from multiple projects at once)** | "Delete all artifacts older than 90 days across ALL projects" | `bulkDestroyJobArtifacts` is scoped to a single `projectId` per mutation. Cross-project cleanup requires iterating projects serially — much harder to show progress, much harder to abort cleanly, much higher blast radius | Per-project cleanup with the Top 10 ranking as the navigation entry point. Admins can run cleanup on project-by-project basis starting from the biggest offenders |
| **Cleanup operation rollback** | "Undo the last cleanup" | Artifact deletion in GitLab is permanent and irreversible. A "rollback" button would create false safety expectations. GitLab explicitly states artifacts cannot be recovered after deletion | Pre-deletion CSV export is the correct mitigation. Make this highly visible in the confirmation modal |
| **Real-time storage statistics (force recalculation)** | "Add a button to force GitLab to update statistics now" | There is no public API endpoint to trigger `UpdateProjectStatisticsWorker` externally. This is a Rails console-only operation. Promising this in the UI would require undocumented internal API calls | Clearly communicate the ~90-minute staleness in the UI. Show "Last updated: X ago" with a refresh button that re-fetches the cached value from GitLab's API (which returns whatever GitLab last calculated) |
| **Pipeline artifact download via this tool** | "Show artifact files and let me download them" | This tool's security model keeps the GitLab token server-side. Streaming artifact downloads through the proxy would require large memory buffers and turn this into a bandwidth proxy. The token is admin-scoped — allowing downloads via this proxy would bypass GitLab's project-level download permissions | Link to the artifact directly in GitLab UI (the project-level jobs page) rather than proxying downloads |

---

## Feature Dependencies

```
[Instance Health Bar]
    └──depends on──> [StorageScanner service] (project stats pagination + caching)
    └──depends on──> [SidekiqMonitor service] (compound_metrics polling)
    └──reads from──> [CleanupStore] (for active operation progress display)
    └──depends on──> [Layout-level portal] (must live outside router tree)

[Storage Overview Dashboard]
    └──depends on──> [StorageScanner service] (same data as health bar, shared cache)
    └──reads from──> [CleanupStore.history] (recent cleanup summary)
    └──navigates to──> [Artifact Explorer] (clickable project bars)

[Artifact Explorer]
    └──depends on──> [ArtifactExplorer service] (GraphQL paginated job listing)
    └──depends on──> [Virtual scrolling library] (@tanstack/react-virtual or react-virtuoso)
    └──depends on──> [GitLab GraphQL client] (new — not present in v1.0/v1.1)
    └──depends on──> [Locked artifact heuristic] (most recent successful job per ref)
    └──enables──> [Cleanup Execution] (selection flows into CleanupExecutor)
    └──enables──> [CSV Export] (pure client-side, no additional dep)

[Cleanup Execution]
    └──depends on──> [Artifact Explorer selection] (selected artifact IDs)
    └──depends on──> [CleanupExecutor service] (GraphQL bulkDestroyJobArtifacts batching)
    └──depends on──> [CleanupStore] (Zustand — phase state machine, progress)
    └──writes to──> [CleanupStore.history] → [IndexedDB]
    └──triggers──> [Cleanup Verification] (auto-starts on batch completion)

[Cleanup Verification]
    └──depends on──> [VerificationPoller service] (REST polling)
    └──depends on──> [CleanupStore.currentOperation.verification]
    └──writes final result to──> [CleanupStore.history] → [IndexedDB]

[Cleanup History]
    └──depends on──> [IndexedDB via idb library] (new dep — not in v1.0/v1.1)
    └──reads from──> [CleanupStore.history]
    └──enables──> [Export Report] (client-side CSV, same pattern as artifact export)

[GitLab GraphQL Client]
    └──new shared utility (gitlabGraphql.ts)
    └──used by──> [ArtifactExplorer service]
    └──used by──> [CleanupExecutor service]
    └──all calls proxied through backend] (token never exposed to client)

[Zustand State Management]
    └──new dependency (if not already in v1.0/v1.1 — needs verification)
    └──InstanceHealthStore + CleanupStore
    └──shared between HealthBar and all cleanup views
```

### Dependency Notes

- **GraphQL client is new.** v1.0/v1.1 uses REST-only. The GraphQL client (proxied through the Fastify backend) is a new service layer. This is a genuine new dependency — needs careful design to ensure the token stays server-side.
- **Zustand may be new.** The existing codebase uses React Context for auth state. A Zustand store is specified in the spec for the cleanup state machine. Needs a dependency decision: adopt Zustand, or extend existing Context patterns. Given the complexity of the cleanup phase state machine (7 phases, cross-component sharing), Zustand is the right call.
- **IndexedDB is new.** The existing app stores all state in SQLite on the server or browser session/localStorage. IndexedDB for cleanup history is local-first (appropriate for audit log of client-initiated actions). `idb` is the correct thin wrapper.
- **Virtual scrolling library is new.** Artifact lists for large projects can reach 2,000+ jobs. This is the one place where DOM node count without virtualization causes measurable perf degradation.
- **Health bar requires layout-level placement.** The current `AppLayout.tsx` has `<header>` + `<main>`. The health bar must be added as a third top-level element, rendered unconditionally regardless of route. This is a structural change to the layout shell.
- **StorageScanner results are shared** between the Health Bar and the Overview Dashboard. A single Zustand store with TTL-cached scan results prevents double-fetching and ensures both views show consistent data.

---

## MVP Definition for This Milestone

### Launch With (v1.4.0)

All items below are required to deliver the "ambient monitoring → informed action → verified outcome" philosophy from the spec.

- [ ] **Instance Health Bar (collapsed state)** — Storage gauge + Sidekiq status + cleanup button. The persistent ambient signal. Without this, the whole monitoring premise falls flat.
- [ ] **Storage Overview Dashboard** — Donut chart, top 10 projects, Sidekiq panel, recent cleanups. This is the "informed action" entry point.
- [ ] **Artifact Explorer** — Project selection, job/artifact listing with GraphQL pagination, filtering (age/size/type), "select all matching," locked artifact indicators, cleanup preview panel.
- [ ] **Cleanup Execution** — Batched `bulkDestroyJobArtifacts`, progress tracking, live log, abort capability, pre-flight confirmation modal.
- [ ] **CSV Export (pre-deletion)** — Export selection before cleanup. Low complexity, high value for audit-conscious admins.
- [ ] **Cleanup Verification** — Post-deletion polling with convergence display and async-delay communication.
- [ ] **Cleanup History (IndexedDB)** — Reverse-chronological audit log with status badges and expandable detail.
- [ ] **Health Bar: active cleanup phase display** — Progress ring in the health bar during active cleanup. Completes the "ambient awareness during action" experience.

### Add After Validation (v1.4.x)

- [ ] **Health Bar expanded state** — Storage breakdown + top 3 projects + active operation detail. The collapsed state delivers most of the value. The expanded view is a quality-of-life addition.
- [ ] **Sidekiq queue sparkline** — Historical backlog over last hour. Requires storing Sidekiq poll results locally (IndexedDB or in-memory ring buffer). Adds observability but not actionability.
- [ ] **Configurable cleanup settings panel** — Batch delay, verification timeout, verification interval. Defaults are reasonable for most self-managed instances. Only needed if admins hit rate-limit issues.
- [ ] **Export Cleanup Report (post-verification)** — Full report CSV including actual storage reclaimed. The pre-deletion CSV export covers most audit needs; this is a completeness addition.

### Future Consideration (v2+)

- [ ] **Group-level storage scoping** — Filter storage scan to a specific namespace/group before scanning. Only needed for very large instances (1000+ projects) where a full scan is cost-prohibitive.
- [ ] **Container registry cleanup** — Separate feature scope, different API model, significantly more complexity. Defer indefinitely unless explicit demand.
- [ ] **LFS object cleanup** — LFS has its own cleanup semantics (orphaned objects, repository-scoped). Separate concern from job artifacts.

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Artifact Explorer with filtering | HIGH | HIGH | P1 |
| Cleanup Execution (batched GraphQL) | HIGH | HIGH | P1 |
| Cleanup Verification with polling | HIGH | MEDIUM | P1 |
| Instance Health Bar (collapsed) | HIGH | HIGH | P1 |
| Storage Overview Dashboard | HIGH | MEDIUM | P1 |
| Cleanup History (IndexedDB) | HIGH | MEDIUM | P1 |
| CSV Export (pre-deletion) | HIGH | LOW | P1 |
| Locked artifact indicators | MEDIUM | MEDIUM | P1 |
| Health Bar expanded state | MEDIUM | MEDIUM | P2 |
| Health Bar: active cleanup display | MEDIUM | MEDIUM | P2 |
| Configurable batch/verification settings | LOW | LOW | P2 |
| Export Cleanup Report (post-verification) | LOW | LOW | P2 |
| Sidekiq sparkline (historical) | LOW | MEDIUM | P3 |
| Group-level scan scoping | LOW | HIGH | P3 |

**Priority key:**
- P1: Required for v1.4.0 — delivers the core "ambient monitoring → informed action → verified outcome" loop
- P2: Add in v1.4.x point releases once the core loop is validated
- P3: Future consideration, not planned

---

## Competitor / Native GitLab Feature Comparison

| Capability | GitLab Native Admin UI | Community CLI Scripts | This Tool (v1.4) |
|------------|----------------------|----------------------|------------------|
| Instance-wide artifact ranking | No cross-project view | Yes (API scripts) | Yes — ranked dashboard |
| Artifact filtering (age/size/type) | Basic, 100-item page limit | Yes (scriptable) | Yes — full filter + virtual scroll |
| "Select all matching" | No — visible page only | Yes (select by filter) | Yes — all matching in-memory |
| Size preview (before/after) | No | No | Yes — real-time calculated |
| Pre-deletion CSV export | No | Not standard | Yes |
| Batch deletion progress | Fire-and-forget 202 | Silent unless scripted | Yes — live log per batch |
| Post-deletion verification | No | No | Yes — polling with convergence display |
| Audit history | No | No | Yes — IndexedDB with export |
| Ambient monitoring | Requires navigation | N/A | Yes — persistent health bar |
| Sidekiq monitoring | Admin > Monitoring section | Via API scripts | Yes — embedded in health bar |
| Abort in-progress cleanup | N/A | Ctrl-C | Yes — graceful batch stop |
| Locked artifact awareness | No visual indicator | Handled by API errors | Yes — heuristic pre-filter + error reporting |

---

## Integration with Existing Features

This milestone integrates with the existing PWA in the following ways:

- **Admin navigation** — A new "Storage & Cleanup" section is added to the admin nav alongside existing Audit Log, Users, Projects, and Actions sections. No change to existing nav items.
- **Auth model** — The existing super-user GitLab token (already used for pipeline triggering) doubles as the artifact management token. It must have `api` scope and admin access. No new token, no new auth mechanism.
- **Backend proxy pattern** — All new GitLab API calls (REST and GraphQL) follow the same server-side proxy pattern as pipeline triggering. The token never reaches the client. New Fastify route handlers are needed for the storage scan, Sidekiq poll, and GraphQL proxy.
- **No changes to pipeline triggering** — The existing pipeline action system, SSE connections, audit log, and user/permission management are untouched by this milestone.
- **PWA / service worker** — The service worker caches static assets only. No change needed. History data in IndexedDB persists across service worker updates automatically.

---

## Sources

- GitLab documentation: [Jobs artifacts administration](https://docs.gitlab.com/administration/cicd/job_artifacts/) — artifact deletion behavior, expiry worker
- GitLab documentation: [Automate storage management](https://docs.gitlab.com/user/storage_management_automation/) — API patterns, staleness warning ("Artifact deletion can take several minutes or hours")
- GitLab documentation: [Sidekiq Metrics API](https://docs.gitlab.com/api/sidekiq_metrics/) — `compound_metrics` endpoint fields
- GitLab documentation: [Application statistics API](https://docs.gitlab.com/api/statistics/) — MEDIUM confidence; confirmed the endpoint returns user/project counts only, NOT storage totals
- GitLab documentation: [Projects API](https://docs.gitlab.com/api/projects/) — `statistics=true` parameter, `job_artifacts_size` and related fields
- GitLab issue tracker: [API to bulk delete artifacts #223793](https://gitlab.com/gitlab-org/gitlab/-/issues/223793) — `bulkDestroyJobArtifacts` confirmation and 20-ID batch limit
- GitLab MR: [Add artifacts bulk delete !121900](https://gitlab.com/gitlab-org/gitlab/-/merge_requests/121900) — feature flag removal confirming GA status
- Community tools analyzed for gap analysis: [gitlab-artifact-cleanup (Python)](https://github.com/sciapp/gitlab-artifact-cleanup), [gitlab-artifacts-cleaner (Go)](https://github.com/ankitcharolia/gitlab-artifacts-cleaner)
- Specification: `gitlab-monitoring-spec.md` — primary requirements source (HIGH confidence — project-authored)
- Project context: `.planning/PROJECT.md` — existing feature inventory and constraints (HIGH confidence — project-authored)

---

*Feature research for: GitLab Helper v1.4 — Instance Monitoring & Artifact Cleanup*
*Researched: 2026-03-13*
