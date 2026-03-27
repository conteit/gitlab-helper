# Pitfalls Research

**Domain:** API proxy dashboard with elevated credentials / CI/CD control plane
**Researched:** 2026-03-02 (v1.1 milestone); 2026-03-13 (v1.4 milestone extension); 2026-03-27 (v1.5 milestone extension)
**Confidence:** HIGH (code-verified against existing implementation, security pitfalls cross-referenced with OWASP)

---

## Scope of This Update (v1.5)

This section extends the v1.4 pitfalls research with pitfalls specific to the v1.5 features being added to the existing Fastify+React+SQLite app:

1. **Renovate Dependency Dashboard integration** — reading and editing GitLab issue descriptions to monitor rate-limiting status and force-unlock blocked MRs via checkbox manipulation
2. **MR Monitoring view** — aggregating open MRs with approvals and CI status across multiple GitLab projects
3. **JIRA reference parsing** — extracting ticket keys from MR descriptions
4. **Non-admin MR access** — configurable access tier below admin for the MR view

**Compounding context:** The existing system already has a token-budget problem: the single super-user token is shared across pipeline polling, storage scanning (suspended during cleanup), and Sidekiq monitoring. v1.5 adds two more consumers: MR list polling across N projects, and occasional issue description reads and writes. The token budget must be explicitly modelled before any of these features are implemented.

**Precedents from prior incidents that directly apply:**
- v1.2.1: SSE zombie connections — any new polling must follow the `startPipelinePoller` start/stop contract
- v1.3.1: Docker log disk exhaustion — new routes must log at debug level, not info, for recurring poll paths
- v1.4 Pitfall F5: Storage scan rate-limit starvation — the same cross-feature starvation risk applies to MR polling

The v1.4 pitfalls (F1–F9) remain fully applicable. The v1.5 pitfalls below are labeled G1–G9.

---

## Scope of the v1.4 Update (preserved)

This document extends the v1.1 pitfalls research with pitfalls specific to the v1.4 features being added to the existing Fastify+React+Docker app:

1. **Instance Health Bar** — persistent polling strip with Sidekiq and storage metrics
2. **Storage & Cleanup Admin Section** — paginated project scan, artifact explorer, cleanup execution
3. **GraphQL bulkDestroyJobArtifacts** — batched deletion with locked-artifact detection
4. **IndexedDB cleanup history** — local-first audit log with quota constraints
5. **Virtual scrolling** — large artifact lists with dynamic filtering

The original v1.0/v1.1 pitfalls (token leakage, LDAP injection, SSE zombie connections, SQLite locking, Docker log exhaustion, session table growth) remain fully applicable and are summarised in the phase mapping table at the end of this document.

**CPU exhaustion precedent:** The existing system hit two distinct resource exhaustion incidents:
- **v1.2.1:** SSE zombie connections accumulated because `proxy_read_timeout 86400s` prevented the `close` event from firing. Fixed with heartbeat eviction, sweep timer, per-user connection cap (MAX=5), and `proxy_read_timeout 3600s`.
- **v1.3.1 recurrence:** Three independent causes — unbounded Docker json-file logs (disk exhaustion in ~24h), session table growing without periodic pruning (startup-only cleanup never ran due to datetime comparison bug), and no Docker resource limits (no circuit breaker). Fixed in v1.3.2.

Every new polling or connection-holding component added in v1.4 is a candidate for repeating these patterns.

---

## Critical Pitfalls (v1.5)

### Pitfall G1: MR Approvals and Pipeline Status Require Per-MR Requests — Classic N+1 Problem

**What goes wrong:**
The GitLab REST MR list endpoint (`GET /projects/:id/merge_requests`) returns MR metadata but does **not** include approval state or head pipeline status in the list response. To get approvals you need `GET /projects/:id/merge_requests/:iid/approvals`. To get CI status you need the `head_pipeline` field, which is available on the individual MR endpoint (`GET /projects/:id/merge_requests/:iid`) but is absent from list responses on many GitLab versions. Across N monitored projects with an average of M open MRs each, a naive implementation fires `1 (list) + M (approvals) + M (pipeline)` requests per project — that is `1 + 2M` requests per project per poll cycle.

For 5 projects with 10 open MRs each, one poll cycle costs 105 requests. At a 2-minute polling interval, this is 52 cycles/hour = 5,460 requests/hour against a token shared with pipeline polling, storage scans, and Sidekiq health checks.

**Why it happens:**
The list endpoint appears to have all the data needed at first glance — `merge_status`, `draft`, `assignees` are all present. The absence of `head_pipeline` and approval state from list responses is only discovered when rendering the UI and finding those fields are `null` or missing. Developers then add per-MR fetches incrementally without accounting for the aggregate request cost.

**How to avoid:**
- Use `GET /projects/:id/merge_requests?with_labels_details=true&include_rebase_in_progress=false` and check whether the `head_pipeline` field is populated in the list response on the target GitLab version. On GitLab 15.x+ it is often present. Verify against the actual instance, not documentation.
- Request `detailed_merge_status` via query param (`?with_merge_status_recheck=false`) — this field encodes whether approvals are blocking merge (`not_approved`) without a separate approvals request.
- Cache approval state aggressively: approvals change rarely. A 5-minute TTL for approval counts is acceptable; only refresh on manual trigger or if `detailed_merge_status` changes to `not_approved`.
- Limit MR monitoring to a maximum of N projects (configurable, defaulting to the set of projects already configured for actions). Do not scan all projects on the instance.
- Treat the per-MR approvals request as optional enrichment on click/expand, not loaded eagerly for every row.
- Write the request budget calculation into a planning comment in the store file before any implementation: `// Budget: N_projects * per_page_mrs + approval_enrichment_on_demand`

**Warning signs:**
- Network tab shows a burst of `/merge_requests/:iid/approvals` requests on each MR view refresh.
- Pipeline poller status updates lag during MR view refresh (rate-limit starvation symptom).
- Request count per poll cycle > 50 total across all features.

**Phase to address:**
MR monitoring backend phase. The request budget must be fixed in the design before the backend route is written. Approval enrichment must be on-demand only from the start — retrofitting is expensive because the frontend store shape changes.

---

### Pitfall G2: Checkbox Edit Race Condition — The Tool Overwrites Renovate's Concurrent Dashboard Rewrite

**What goes wrong:**
The Renovate Dependency Dashboard is a GitLab issue whose description Renovate rewrites on every run. The complete description is replaced (not patched) via `PUT /projects/:id/issues/:iid` with the full new body. GitLab's Issues API has no optimistic locking mechanism — there is no `If-Match` ETag or `updated_at` conditional header that would cause a conflict if two writes occur simultaneously. The last write wins.

The race condition has two forms:

**Form 1 — Tool edit during Renovate run:** The tool reads the current issue body, checks a checkbox (marking it `[x]`), and writes the modified body back. If Renovate is simultaneously running and writes its own version of the body (with the checkbox unchecked, since it reconstructs the body from internal state), Renovate's write overwrites the tool's write. The checkbox check is silently lost. This is the exact race condition documented in Renovate issue #7071 — "Bot marks checkbox as incomplete when ticked during run."

**Form 2 — Tool read-modify-write while another user edits:** Two users of the tool simultaneously view and interact with the dashboard. Both read the issue body, one checks a checkbox and writes, the other checks a different checkbox and writes immediately after, overwriting the first user's change.

**Why it happens:**
The naive implementation is: `GET /projects/:id/issues/:iid` → parse body → modify checkbox → `PUT /projects/:id/issues/:iid` with modified body. This is a read-modify-write without any concurrency guard. Since Renovate does the same thing independently, two processes are competing to be the last writer.

**How to avoid:**
- The tool should treat checkbox edits as surgical: read the current body immediately before the write (not from a cached view), apply the minimal change (flip exactly one `[ ]` to `[x]`), and write back. Minimize the window between read and write by doing both in a single backend request handler with no async gaps except the two GitLab API calls.
- Implement a lightweight per-issue write lock in the backend (an in-memory `Set<issueId>` or SQLite row with a `locked_at` timestamp). While the tool has a lock on an issue, reject concurrent edit requests for the same issue from other sessions.
- Show users a warning: "Editing the dashboard during an active Renovate run may not take effect until the next Renovate cycle." This sets correct expectations without needing a full distributed lock.
- Never cache the issue body in the frontend store for more than 30 seconds. Always re-fetch before presenting the checkbox state to avoid showing a stale view that the user then edits against.
- The backend endpoint that writes the checkbox must re-read the issue, apply the change, and write — all in one atomic-as-possible sequence. Do not use the body the frontend sent as the base for the PUT; always read the latest body from GitLab immediately before writing.

**Warning signs:**
- User reports: "I clicked the checkbox and Renovate still hasn't created the MR after two runs."
- Frontend sends issue body as part of the checkbox edit request body (instead of the backend re-reading from GitLab).
- Issue body is cached in a Zustand store without a short TTL.

**Phase to address:**
Renovate Dashboard integration phase. The read-before-write pattern must be the only implementation permitted — any shortcut that passes the frontend body to the backend must be rejected at code review.

---

### Pitfall G3: MR Polling Adds a Third Independent Timer Without a Unified Token Budget

**What goes wrong:**
The existing system already has two active polling loops: `pipelinePoller` (30s, backend timer) and `InstanceHealthStore` (30s Sidekiq / 5min storage, frontend timers). The MR monitoring view is a third polling consumer. If implemented as a standalone Zustand store with its own `setInterval`, the system now has three independent pollers with no coordination, no shared budget awareness, and no suspension protocol between them.

The compounding problem: when MR monitoring polls across 5 projects every 2 minutes, it fires 5 requests every 2 minutes = 150 requests/hour for the list alone, before any enrichment. The existing pipeline poller fires up to 50 actions × 30s = 100 requests/cycle. The Sidekiq poller fires 2 requests/30s = 240 requests/hour. The storage scan fires up to 10 pages × once/5min = 120 requests/hour. Total: ~610 requests/hour from polling alone, against GitLab's general authenticated rate limit of 7,200 requests/hour — well within budget on paper, but GitLab also applies per-endpoint limits (e.g., the Projects API has a separate 2,000 req/10min per-endpoint limit that can be hit independently).

The real danger is **burst collision**: when all three pollers fire simultaneously (every LCM(30s, 120s, 300s) = 600s = 10 minutes), the combined burst could trigger per-endpoint rate limits on the MR endpoint or the storage endpoint while the pipeline poller is also mid-cycle.

**Why it happens:**
Each feature is developed in isolation. The MR monitoring store developer looks at `InstanceHealthStore` as a template, copies the start/stop pattern, and creates a new independent store with its own timer. The interaction between timers is only visible when all three run simultaneously in production.

**How to avoid:**
- Before writing a line of MR polling code, enumerate the total request budget: document all active polling loops and their request rates in a single table in the store's file header comment. This forces awareness.
- Offset MR polling from pipeline polling by half the pipeline poll interval. If pipeline polls at T, T+30s, T+60s, schedule MR polls at T+15s, T+75s, T+135s. This spreads the burst.
- Reuse the suspension protocol from v1.4 (Pitfall F8): MR polling should suspend when the cleanup executor is active, and the storage scan should suspend when MR polling is in a burst catch-up scenario.
- The `MRMonitorStore` must follow the same start/stop contract as `InstanceHealthStore` — timers outside reactive state, explicit `start()` and `stop()` methods, idempotent start, overlap guard.

**Warning signs:**
- Two `setInterval` calls in the MR monitoring store — one for the list, one for enrichment.
- No overlap guard: the previous poll cycle has not finished when the next fires.
- No offset between the MR poll timer creation time and the pipeline poller timer creation time.

**Phase to address:**
MR monitoring backend + store phase (Phase 1 of MR monitoring). The store architecture must be locked before any poll interval is set.

---

### Pitfall G4: Renovate Dashboard Description May Exceed GitLab's Issue Description Length Limit

**What goes wrong:**
GitLab imposes a 1 MB (1,048,576 character) limit on issue descriptions. For large monorepos with hundreds of dependencies, the Renovate Dependency Dashboard description can grow very large. It contains: section headers, one checkbox per dependency update per section, HTML comment identifiers on each checkbox, and a `<details>` block per dependency file listing all detected dependencies with their current versions. Renovate issue #11792 documents a case where the description exceeded GitLab's limit and caused the `PUT /projects/:id/issues/:iid` call to return HTTP 400.

When the tool reads this issue, parses the markdown, and writes back a modified version, it may unintentionally inflate the description further (e.g., by normalizing line endings, adding trailing newlines, or re-encoding characters), pushing an already-large description past the limit.

**Why it happens:**
The tool assumes the description it reads is safely below the limit. There is no size check before the write. On a healthy small repo this is never a problem, so it is never tested. On a large monorepo or a repo that has been running Renovate for years with many ignored/blocked entries, the description can be hundreds of KB.

**How to avoid:**
- Before any write to the issue description, check `description.length` against a safe ceiling (e.g., 900,000 characters — 86% of the 1 MB limit). If above the ceiling, refuse the edit and surface an error: "Dashboard description is too large to safely edit. Check the Renovate dashboard directly."
- Never expand the description when writing. If modifying checkbox state, the written body must be ≤ the read body's length (checkbox state change from `[ ]` to `[x]` adds 1 character — acceptable; never regenerate or reformat the markdown).
- Log the description size (in bytes) on every read in the backend — this creates a baseline for detecting growth over time.

**Warning signs:**
- The backend returns 400 from GitLab after a checkbox edit attempt.
- `description.length > 500_000` on any dashboard read.
- The tool reformats or re-encodes the markdown body before writing.

**Phase to address:**
Renovate Dashboard integration phase. The size check must be in the backend write handler from day one.

---

### Pitfall G5: JIRA Key Regex Is Under-Constrained and Produces False Positives

**What goes wrong:**
JIRA issue keys follow the format `[A-Z]{2,10}-[0-9]+` — a capital-letter project key (2–10 chars) followed by a hyphen and one or more digits. MR descriptions contain many strings that match this pattern accidentally: version strings like `NODE-18`, branch names like `FEAT-123` embedded in commit hashes, changelog entries like `v2.0.0-SNAPSHOT-42`, Docker image tags, and Semver pre-release identifiers like `1.0.0-RC-1`.

A naive regex `[A-Z]+-\d+` applied to an MR description extracts these false positives and presents them as JIRA links. The links are broken (no such issue in JIRA), or they link to the wrong JIRA project entirely.

The inverse problem also exists: JIRA keys in lowercase (`feat-123`), keys preceded by `#` (`#PROJ-123`), or keys in URL form (`https://jira.company.com/browse/PROJ-123`) are missed.

**Why it happens:**
The regex is written against clean, ideal MR descriptions from internal convention docs. Real MR descriptions contain version strings, merge commits from automated tools, squashed commit lists, and CI log excerpts — all of which contain false-positive-prone uppercase-hyphen-number patterns.

**How to avoid:**
- Use a word-boundary-anchored regex: `\b([A-Z][A-Z0-9]{1,9}-[1-9][0-9]*)\b` — requires the key to start at a word boundary, begin with a letter, and have no leading zero on the number.
- Additionally filter by known JIRA project key prefixes (configurable in the app's admin config, e.g., `["PROJ", "INFRA", "OPS"]`). If the prefix is not in the known list, do not present it as a JIRA link — instead show it as a plain text reference.
- Extract JIRA keys from the MR **title** first (highest signal), then from the first paragraph of the description only (not the full description body). Avoid scanning git commit hashes, Renovate-generated dependency tables, and `<details>` blocks.
- Test the regex against at least five real MR descriptions from the target projects before shipping. Include a Renovate MR description (which contains Semver strings, package names, and changelogs) as a known-false-positive test case.

**Warning signs:**
- JIRA links shown for version strings like `NODE-18` or `RC-1`.
- Every Renovate MR shows multiple JIRA references.
- JIRA project key filter is not configurable — all uppercase-hyphen-number matches are treated as JIRA keys.

**Phase to address:**
JIRA reference parsing phase (can be its own small phase or part of MR monitoring frontend). The regex must be tested with real MR descriptions before the feature is considered complete.

---

### Pitfall G6: Non-Admin MR Access Requires a New Auth Tier — Bolting It On After Auth Architecture Is Set Is a Rewrite

**What goes wrong:**
The current auth architecture has two tiers: admin (session flag `is_admin = true`) and authenticated user (any valid session). Access control is enforced by `requireAdmin` and `requireAuth` middleware. The v1.5 requirement adds a third tier: "configurable MR monitoring access" — some non-admin users can see the MR view, others cannot.

If this is implemented by adding an `mr_monitoring_enabled` boolean column to the users table and checking it in `requireAuth`, the pattern diverges from the existing per-action permission model. If it is implemented as a new "role", it adds RBAC complexity that was explicitly excluded in the v1.0 decisions ("role-based permissions — per-action granularity sufficient"). If it is not thought through upfront, it gets bolted on as a one-off `if (session.mrMonitoringEnabled)` check in the route, which is untestable and undocumented.

**Why it happens:**
The feature is described as "non-admin access (configurable)" without specifying the mechanism. The developer picks the quickest path — a column on the users table or a global config flag — without ensuring it fits the existing auth model or is covered by a test.

**How to avoid:**
- Decide before implementation: is MR monitoring access per-user or global? If per-user, use the existing per-action permission model: add an "MR Monitoring" pseudo-action that admins grant to users, exactly like granting access to a pipeline action. No new DB columns needed — the existing `user_permissions` table handles it.
- If global (all authenticated users can access MR monitoring, configurable by admin flag), use a config value in the app settings table, checked in a `requireMrMonitoringEnabled` middleware that gates the MR routes.
- Whichever model is chosen, add a test: non-privileged user hits MR routes → 403. Admin enables access → same user can access MR routes → 200.
- Document the decision in PROJECT.md Key Decisions table before writing any code.

**Warning signs:**
- Inline `if (session.isAdmin || session.mrAccess)` in route handlers instead of middleware.
- New DB column added to users table without a migration test.
- No test covering the non-admin user accessing MR routes before and after privilege grant.

**Phase to address:**
MR monitoring backend phase (before the route is written). The auth model decision must be in the phase plan, not left to implementation.

---

### Pitfall G7: Renovate Dashboard Parsing Is Fragile Against Version Upgrades

**What goes wrong:**
The Renovate Dependency Dashboard issue body format is generated by Renovate's internal `dependency-dashboard.ts` worker. The format uses HTML comments embedded in markdown checkboxes (`- [ ] <!-- unlimit-branch=renovate/foo -->`). This format is Renovate's internal implementation detail, not a public API contract. Renovate has changed section names, checkbox comment formats, and structure between major versions (e.g., old versions used `## Rate-Limited`, new versions use the same header but the checkbox comment key has changed from `unlimit` to other identifiers in some forks).

If the tool parses the dashboard by matching exact header strings or exact comment formats, a Renovate upgrade on the GitLab instance silently breaks the parsing — section counts show zero, all MRs appear un-rate-limited, or checkbox writes target the wrong line.

**Why it happens:**
The format looks stable — it has used the same section headers for years. Developers treat it as a stable spec. There are no semantic version guarantees, so nothing signals when the format changes.

**How to avoid:**
- Parse the issue body defensively. For section detection: match headers case-insensitively (`/^##\s+rate.?limited/i`) rather than exact string match. For checkbox comment format: match the comment pattern broadly (`<!-- \w+-branch=([^-]+) -->`) and log unrecognised comment types rather than silently ignoring them.
- Treat every parsing step as best-effort: if a section is not found, show "section not found" in the UI rather than showing zero items. The distinction matters — the user needs to know whether there are genuinely zero rate-limited items or whether the format changed.
- Log the Renovate version from the dashboard body if it is present (some versions embed it in the header). Show it in the admin view so operators can diagnose format-change breakage.
- Write a separate unit test for the parser with a snapshot of the actual dashboard body from the target instance. Update the snapshot when the instance is upgraded. This creates an explicit break at upgrade time rather than silent wrong data.

**Warning signs:**
- Section item counts always show zero after the target instance upgrades Renovate.
- The parser crashes on malformed HTML comments without a fallback.
- No unit test for the dashboard parser.

**Phase to address:**
Renovate Dashboard integration phase. The parser must be a tested, isolated module before it is called from any route. Format change must produce a visible error, not silently wrong data.

---

### Pitfall G8: MR Monitoring Displays Cross-Project Data But Access Control Is Per-Project in GitLab

**What goes wrong:**
The tool uses a single super-user token that has access to all configured projects. The MR monitoring view aggregates MRs from all projects and displays them to users who have been granted "MR monitoring access." However, in the underlying GitLab instance, some users may not have access to specific projects (they are not project members). The tool, by displaying those MRs, leaks the existence and content of MRs from projects the user has no GitLab-level access to.

This is a privilege escalation via aggregation: the user cannot see the MR in GitLab directly but can see its title, description (containing potential sensitive change details), JIRA references, approval state, and CI status in the tool.

**Why it happens:**
The tool's existing model explicitly uses a single super-user token to proxy all actions — this is a documented design choice. The existing pipeline action model sidesteps this by only exposing the ability to trigger actions (not to view content). The MR view is the first feature that exposes GitLab *content* (MR titles, descriptions) to non-admin users via the aggregated view.

**How to avoid:**
- Document this risk explicitly before building the feature. It is an accepted trade-off for an internal tool, but it must be a documented acceptance, not an oversight.
- In the admin config for MR monitoring, add a per-project visibility setting: "only expose MRs from projects the user already has GitLab-level access to" vs. "expose all monitored projects to all MR monitoring users." Default to the first (conservative) option.
- If the conservative option is impractical (requires per-user GitLab membership checks, which adds N API calls), then the feature must be documented as admin-only by default, with explicit admin acknowledgement required to enable it for non-admin users.
- JIRA reference parsing deserves special attention: JIRA keys extracted from MR descriptions and displayed in the UI reveal project management details to users who cannot see the full description in GitLab. Do not display full JIRA issue summaries — display only the key as a link.

**Warning signs:**
- Non-admin users can see MR titles from projects they are not members of in GitLab.
- No documentation of the cross-project visibility trade-off in the admin settings UI.
- JIRA API calls made client-side using user-accessible credentials to resolve ticket summaries.

**Phase to address:**
MR monitoring access control design phase (before any backend implementation). The visibility model must be decided and documented, not deferred to a "polish" sprint.

---

### Pitfall G9: Checkbox Write Audit Trail Is Missing — Irreversible Renovate State Changes Are Unlogged

**What goes wrong:**
Checking a checkbox in the Renovate Dependency Dashboard triggers Renovate to create or rebase MRs — actions that affect the repository's branch state, PR count, and review queue. These are significant side-effect writes. The existing tool correctly logs all user actions to the SQLite audit log (pipeline triggers, cleanup operations). If the checkbox edit route is added without an audit log entry, there is no record of who forced an unlock, when, or which branch was targeted.

This matters operationally: if a user accidentally checks "Create all rate-limited MRs at once" and 40 Renovate MRs are created, the admin has no audit trail showing who triggered it and cannot quickly correlate the MR creation burst with the dashboard interaction.

**Why it happens:**
The developer correctly adds `requireAuth` to the checkbox route but treats it as a lightweight "settings" operation rather than a "trigger action" operation, and skips the audit log. The existing audit log pattern (`auditLog.insert(...)`) is applied to pipeline triggers and cleanup — checkbox edits are not obviously in the same category until you consider the downstream effect.

**How to avoid:**
- Every write to the Renovate Dependency Dashboard issue description must create an audit log entry. The entry should record: user ID, issue project ID, issue IID, the specific action performed (e.g., "unlimit-branch: renovate/foo", "create-all-rate-limited-prs"), and timestamp.
- Implement audit logging for the checkbox route in the same PR that adds the route — not as a follow-up.
- Write a test: POST to the checkbox route → verify SQLite `audit_log` table has a new row with the correct user and action.

**Warning signs:**
- Checkbox route uses `requireAuth` but has no call to `auditLog.insert()`.
- Checkbox action is described as a "read" operation in the route's comment.
- No test verifying audit log creation for the checkbox endpoint.

**Phase to address:**
Renovate Dashboard integration phase. Audit log entry must be included in the acceptance criteria for the route, not added later.

---

## Critical Pitfalls (v1.4)

### Pitfall F1: Multiple Independent Polling Timers Without Centralised Lifecycle Management

**What goes wrong:**
The spec calls for three independent polling loops: storage scan (every 5 min), Sidekiq health (every 30 sec), and post-cleanup verification (every 60 sec). If each is implemented as a `setInterval` inside a React component or Zustand store action, the intervals may not be cleared on component unmount, navigation away, or when the feature becomes irrelevant (e.g., verification poller runs forever because the cleanup completes but nobody calls `stop()`). On the backend side, new Fastify routes that proxy these poll calls add per-request work that compounds with the existing pipeline poller.

**Why it happens:**
The existing `startPipelinePoller` pattern (single timer, explicit stop function, overlap guard) is correct and battle-tested. Developers new to the codebase copy the pattern partially — they add the interval but forget the stop function, the overlap guard, or the Fastify shutdown hook registration.

**Consequences:**
- Frontend: multiple dangling intervals survive component unmounts, creating a ghost-polling scenario identical in structure to the v1.2.1 SSE zombie problem. Zustand stores with active intervals are not garbage-collected.
- Backend: each proxy call generates Fastify request logs. With three polling loops active and Sidekiq polling at 30s intervals, the logging volume multiplies. Combined with the existing pipeline poller logs, the Docker json-file driver can fill disk faster than the existing `max-size=10m` limit handles, especially during active verification polling.

**How to avoid:**
- Centralise all client-side polling in a single `InstanceHealthStore` with a start/stop interface that follows the same pattern as `startPipelinePoller`. One master timer coordinates sub-interval logic via counters (`tickCount % 10` for 5-min storage, `tickCount % 1` for 30s Sidekiq).
- All Zustand stores that hold timers must expose a `destroy()` method and register it in a top-level `useEffect` cleanup in the Health Bar component.
- Implement an overlap guard for every polling cycle that may take longer than its interval (storage scan over 1000 projects can take > 5 min at 100 projects/page with pagination delays).
- Backend polling proxy routes must NOT do any interval/timer work server-side — they are stateless pass-through routes. All scheduling lives in the frontend store.
- The verification poller must have an explicit `maxDuration` ceiling (spec says 15 min) and must auto-stop, with the stop logic unit-tested.

**Warning signs:**
- `GET /api/health/detailed` shows `sseClients` growing while `heapUsed` climbs steadily — ghost timers are keeping closures alive.
- Browser DevTools > Performance tab shows `setInterval` callbacks firing after navigating away from the Health Bar component.
- Docker json-file logs growing faster than the existing baseline (check with `docker system df`).

**Phase to address:**
Instance Health Bar phase. The polling architecture must be locked before any component uses `setInterval` or `setTimeout`. Write the `InstanceHealthStore` start/stop contract and test it in isolation first.

---

### Pitfall F2: Storage Statistics Staleness Misrepresented as Real-Time Data

**What goes wrong:**
GitLab updates `job_artifacts_size` and `storage_size` asynchronously every ~90 minutes via a background Sidekiq worker. After a bulk artifact deletion, the verification poller polls `GET /api/v4/projects/:id?statistics=true` every 60 seconds and shows the `job_artifacts_size` value in the UI as "current actual size." If the 90-minute refresh cycle has not yet run, the value remains unchanged — the UI displays the pre-deletion size and the admin believes the deletion failed or is stuck.

This is a known GitLab issue documented in multiple GitLab community posts (#17464, #49368). There is no public API endpoint to trigger an on-demand statistics recalculation (the Rails console method `UpdateProjectStatisticsWorker.perform_async` is not exposed via the REST or GraphQL API). The Sidekiq UI Cron tab can be used by a GitLab administrator to force-enqueue `projects_schedule_refresh_build_artifacts_size_statistics_worker`, but this is not scriptable from the PWA.

**Why it happens:**
The spec correctly documents the staleness in section 5.2 and the verification UI ("~90 minutes" notice). The pitfall is in **under-representing** this limitation: developers write the verification poller to animate "size converging" and use the progress bar to imply progress is happening. When the stat doesn't change for 90 minutes, users interpret this as a bug.

**Consequences:**
Admin opens a support ticket or re-runs the cleanup (deleting artifacts a second time, or trying to delete already-deleted IDs — which will return errors). Trust in the tool erodes.

**How to avoid:**
- The verification UI must prominently distinguish between "deletion confirmed" (GraphQL `destroyedCount` / `destroyedIds`) and "storage statistics updated" (the 90-minute polled metric). These are two separate facts.
- Show the deletion result (e.g., "888 artifacts confirmed deleted by GitLab") in a stable green state immediately after cleanup completes. The storage reclamation display is explicitly secondary.
- Set the verification poller expectation: "Storage statistics refresh every ~90 minutes. This counter may not change until the next scheduled refresh." This text must be visible from the first poll, not only shown after a timeout.
- Auto-stop the verification poller after two consecutive identical readings OR after 15 minutes (spec says this), and display a clear terminal state: "Verification complete — storage statistics will update within the next GitLab refresh cycle."
- Do not animate a "convergence progress bar" based on the statistics value — it will mislead when the stat is flat.

**Warning signs:**
- QA tests the cleanup and immediately checks the verification screen and reports "it's not working — size hasn't changed."
- Verification poller continues running 30+ minutes after cleanup completion.

**Phase to address:**
Cleanup Execution & Verification phase. The UI wording and poller stop logic must be designed with this constraint explicitly in mind. Do not defer the UX wording to polish.

---

### Pitfall F3: GraphQL bulkDestroyJobArtifacts Returns Partial Success Without Error Surfacing

**What goes wrong:**
The `bulkDestroyJobArtifacts` mutation returns `{ destroyedCount, destroyedIds, errors }`. The `errors` field is an array of strings. When some artifacts in a batch cannot be deleted (locked, already deleted, insufficient permissions on a specific artifact), the mutation returns a 200 OK with `destroyedCount < ids.length` and errors in the `errors` array. If the backend proxy route only checks the HTTP status code, all partially-successful batches appear fully successful.

Additionally, artifact IDs must be passed as GitLab Global IDs in the format `gid://gitlab/Ci::JobArtifact/12345`. The REST Jobs API returns integer IDs. A developer who forgets to convert integer IDs to the Global ID format receives `errors: ["invalid gid format"]` for every artifact in the batch — the batch returns 200 with `destroyedCount: 0` and zero error handling.

**Why it happens:**
The existing `GitLabClient` class only handles REST responses and throws on non-2xx HTTP status. GraphQL always returns 200. The error model is fundamentally different: GraphQL errors live inside the response body, not the HTTP status.

**Consequences:**
- Silent zero-deletion: the batch loop reports "batch 26: 20/20 deleted" when actually 0 were deleted (Global ID format wrong).
- Locked artifacts counted as errors instead of expected skips, inflating the error counter and alarming the admin.
- `destroyedCount` total is understated, making the cleanup history entry inaccurate.

**How to avoid:**
- Write a dedicated `GitLabGraphQLClient` class (separate from the existing REST `GitLabClient`) that always checks `response.errors` (top-level GraphQL errors) AND mutation-level `errors` fields. Never reuse the REST client for GraphQL.
- Test the Global ID format conversion function (`intToGid(id: number): string => gid://gitlab/Ci::JobArtifact/${id}`) as a pure unit test before any integration work.
- Distinguish between `errors` that indicate locked artifacts (expected, count as "skipped") vs. unexpected errors (real failures). GitLab returns the string `"You don't have permission"` or artifact-level lock messages — inspect and classify them.
- The batch executor must track: `requested`, `confirmed` (from `destroyedIds.length`), `skipped` (locked, explicitly classified), `errored` (unexpected).

**Warning signs:**
- Batch reports `destroyedCount: 0` consistently — Global ID format is wrong.
- `errors` array contains strings about permissions when the token is a super-user — the artifact is locked, not a permissions problem.

**Phase to address:**
GraphQL Integration phase (should be its own phase before Cleanup Execution). The GraphQL client and Global ID utilities must be built and tested before the batch executor uses them.

---

### Pitfall F4: Locked Artifact Detection Is a Heuristic — GraphQL Errors Are the Ground Truth

**What goes wrong:**
The spec's strategy for locked artifacts is: "pre-filter by excluding the most recent successful job per (ref, job-name) combination — this is a heuristic, not perfect." This is the correct approach but developers may over-engineer the pre-filter to the point of believing it is definitive, then not handling `bulkDestroyJobArtifacts` errors for locked artifacts at runtime.

GitLab protects artifacts from the most recent successful pipeline of each ref by default (the "Keep artifacts from most recent successful jobs" instance/project setting). This protection applies at the artifact row level via a `locked` column on `ci_job_artifacts` (introduced in MR !72406). The Jobs API does not return this column directly — you cannot pre-filter with certainty from the API. Edge cases where the heuristic fails:

- A job re-runs on the same ref → the previous "most recent" becomes deletable mid-scan
- A pipeline is marked successful retroactively (rare, but happens with manual approvals)
- The `keep_n` and `expire_in` rules interact in non-obvious ways with the locked column

**Why it happens:**
The heuristic is "good enough" for 95% of artifacts, and GitLab's documentation does not expose the `locked` column via the public API. Developers trust the pre-filter and treat subsequent GraphQL errors as unexpected failures rather than expected operational signals.

**Consequences:**
Locked artifacts appear as "errors" in the cleanup UI, inflating the error count and suggesting the cleanup partially failed when it actually succeeded for all deletable artifacts.

**How to avoid:**
- The heuristic pre-filter is correct and should remain: exclude the most recent successful job per (ref, job-name). Mark these as "locked (pre-filter)" in the selection UI.
- At runtime, treat `bulkDestroyJobArtifacts` errors that match lock-related error strings as "skipped (locked)" not "error". GitLab returns errors like `"You don't have permission to delete this artifact"` for locked artifacts.
- Test with a real project that has locked artifacts to verify the error string classification.
- The cleanup history record should have four counters: `requested`, `confirmed`, `skipped_locked`, `errored_unexpected`. Never conflate locked skips with errors.

**Warning signs:**
- Error count grows proportionally with the number of refs in a project — locked artifacts are proportional to ref count, errors should not be.

**Phase to address:**
GraphQL Integration phase and Artifact Explorer phase. The locked detection heuristic should be implemented in the Explorer (to grey out items in the table) and the error classifier should be implemented in the GraphQL client layer.

---

### Pitfall F5: Large Instance Storage Scan Triggers Projects API Rate Limits

**What goes wrong:**
`GET /api/v4/projects?statistics=true&per_page=100` returns 100 projects per page. For 1000 projects, that is 10 sequential requests. The authenticated rate limit for `GET /api/v4/projects` is 2000 requests per 10 minutes (default on self-managed). Normally this is fine.

However: the rate limit applies to the authenticated token, which is the **same super-user token used by the entire PWA**. The pipeline poller, any concurrent admin user actions, and the storage scan all share the same token. If the storage scan fires at the same time as a burst of pipeline trigger events, the combined request count can approach the 2000/10-min limit. On stricter instances, rate limits may be lowered by the GitLab admin.

A separate concern: the spec uses offset-based pagination for projects (page=1, page=2, etc.). GitLab enforces an offset pagination limit of 50,000 by default, but more importantly, offset pagination is unstable under concurrent inserts — if new projects are added during the scan, pages shift and projects can be double-counted or missed. For >500 projects this is a non-trivial risk.

**Why it happens:**
The existing `GitLabClient` only handles 429 for pipeline polling (one break per cycle). Storage scan adds parallel HTTP calls from the same token. Developers add the scan without rate-limit awareness because it "works in testing" (small instance, no concurrent load).

**Consequences:**
- 429 responses from the Projects API during a storage scan break the scan mid-way, leaving the UI showing partial data with no indication of incompleteness.
- The pipeline poller's existing 429 handler breaks out of the polling cycle — if the storage scan exhausts the rate limit, pipeline status updates stop for the remainder of that rate window.

**How to avoid:**
- Storage scan must use a request queue with a configurable delay between pages (minimum 200ms between requests). Do not fire all pages concurrently.
- Implement a shared rate-limit budget tracker across all uses of the GitLab token. A simple token-bucket limiter (e.g., max N requests per second) prevents any single feature from exhausting the shared budget.
- Use keyset pagination (`?pagination=keyset&order_by=id&sort=asc`) for the project scan — it is stable under concurrent inserts and is required for instances with >50,000 projects. The `X-NEXT-CURSOR` header provides the cursor for the next page.
- Respect `Retry-After` headers on 429 responses. The existing GitLabApiError carries the status code — extend it to carry the `Retry-After` value.
- On scan interruption due to 429, show partial results as "scan incomplete" with a timestamp and the number of projects loaded, not silently as if complete.

**Warning signs:**
- Pipeline status updates stop updating during a storage scan.
- Storage scan always shows the same top-10 projects despite new cleanup operations (scan is returning a cached/truncated list silently).

**Phase to address:**
Storage Scanner phase (early). The shared rate limiter must be built before any feature uses the GitLab token beyond the existing pipeline poller.

---

### Pitfall F6: IndexedDB Is Not Available in Safari Private Mode and May Be Evicted After 7 Days

**What goes wrong:**
IndexedDB is the spec's chosen storage for cleanup history. Two Safari-specific limitations apply:

1. **Private/Incognito mode:** Safari disables IndexedDB entirely in private browsing mode. `indexedDB.open()` throws a `SecurityError`. If the app does not handle this, the Cleanup History section crashes.
2. **7-day eviction (iOS/macOS Safari 13.4+):** Safari evicts all script-writable storage (IndexedDB, service worker registrations, Cache API) after 7 days of no Safari use, even if the app was used on day 1 and day 6. Only PWAs saved to the Home Screen or Dock get more storage and avoid this eviction.

Additionally, Chrome/Chromium limits an origin to 60% of available disk space; Firefox to 10% of disk size or 10 GiB. For a cleanup history log containing large CSV references and artifact lists, unbounded growth is a concern over time.

**Why it happens:**
IndexedDB is the correct choice over localStorage for structured data. Developers choose it correctly, but forget to handle `QuotaExceededError` on write and `SecurityError` on open. Safari's 7-day eviction is non-obvious and not widely documented outside of MDN.

**Consequences:**
- App crashes on cleanup history access in Safari private mode.
- Admin discovers 3 months of cleanup history disappeared after a week's holiday — trust in the audit trail is destroyed.
- On instances with many large cleanups, IndexedDB may exhaust its quota over months of use.

**How to avoid:**
- Wrap all IndexedDB operations in try/catch. If `SecurityError` on open → show a notice: "Cleanup history is not available in private browsing mode."
- On `QuotaExceededError` on write → evict the oldest entries (implement an `evictOldest(n)` function that runs when the write fails).
- Set a maximum history entry count (e.g., 500 records) enforced on every write. At 500 records, delete the oldest before inserting the new one.
- Display a visible notice for Safari users: "Note: Safari may clear this history if the browser has not been used for 7+ days. Export critical records."
- Implement the CSV export function early — it gives admins a manual backup path that does not depend on IndexedDB persistence.
- Do not store large artifact selection lists in IndexedDB history entries. Store only the summary (counts, sizes, timestamps). The CSV export covers the full list.

**Warning signs:**
- `cleanupHistoryDb.ts`'s `put()` call is not wrapped in try/catch.
- No maximum record count enforcement in the `addRecord()` function.
- App shows a blank Cleanup History section in Safari without any explanation.

**Phase to address:**
Cleanup History phase. The IndexedDB wrapper must be written defensively from the start — retrofitting error handling is easy to forget and tests rarely cover storage errors.

---

### Pitfall F7: Virtual Scrolling with Dynamic Filtering Causes Scroll Jump and Stale Virtualizer State

**What goes wrong:**
TanStack Virtual / react-virtuoso virtualizes the artifact list by maintaining a fixed-height container and rendering only visible items. When filters are applied (e.g., "age > 30 days"), the underlying data array changes length. If the virtualizer is not reset to scroll position 0 when filters change, it attempts to render items at an index that no longer exists, causing:
- Blank rows at the top or bottom of the list
- Scroll position jumping to an incorrect position
- React key conflicts if item indices (not stable IDs) are used as React keys

The spec anticipates thousands of artifacts. TanStack Virtual's dynamic height measurement (`measureElement`) works well when scrolling downward but produces stutter and layout shift when scrolling upward with variable-height rows, as documented in multiple open issues (TanStack/virtual#659, #832).

**Why it happens:**
Virtual list libraries assume that the data array is stable between renders. Filtering changes the array length and item identities simultaneously. Without explicit reset logic (`scrollToIndex(0)` or `virtualizer.measure()` after filter change), the virtualizer's internal state is stale.

**Consequences:**
- User applies a filter and sees an artifact from before the filter at the top of the list (old scroll position).
- User selects "Select all matching" — the count is correct but the visual selection state in the table is inconsistent with what's displayed.

**How to avoid:**
- Use stable artifact IDs (not array indices) as React keys in the virtualizer.
- On every filter state change, scroll to index 0 and reset the virtualizer: `virtualizer.scrollToIndex(0)`.
- Use uniform estimated item heights (artifact rows are predictably sized, not dynamic prose) to avoid the dynamic-height stutter issues. The spec's artifact table rows are fixed-height table rows — commit to a fixed `estimateSize` and avoid `measureElement` for this use case.
- Keep filtered results as a derived array (useMemo) from the full cached dataset, not a separate state variable. This avoids double state updates that cause two render cycles.
- Write a test for the selection count: apply a filter, assert `selectedCount` equals the number of visible items matching the filter (no ghost selections from pre-filter items).

**Warning signs:**
- Artifact table shows rows of incorrect data after filter change without scroll reset.
- "Selected: N artifacts" count does not match the visible checkboxes.
- Array index used as React key in virtualizer render function.

**Phase to address:**
Artifact Explorer phase. The virtualizer reset-on-filter pattern must be built into the initial implementation — retrofitting it after the feature ships causes regressions in selection state.

---

### Pitfall F8: Health Bar Polling Continues During Cleanup Execution, Compounding API Load

**What goes wrong:**
The Health Bar polls storage statistics every 5 minutes and Sidekiq every 30 seconds. During cleanup execution, the CleanupExecutor fires batched GraphQL mutations (one every 500ms = 120 requests/minute for a large cleanup). If the Health Bar's storage scan also fires during this window, the combined API load is: 120 GraphQL mutations/min + 1 storage-stats REST page/6s = significantly elevated.

The spec correctly says the Health Bar should reflect cleanup progress during execution (EXECUTING phase → mini progress ring). However, it does not specify whether the background storage scan should pause during execution.

**Why it happens:**
Two independently running systems (InstanceHealthStore polling, CleanupExecutor batch loop) are not aware of each other's load. The polling intervals run on their own timers regardless of what other API calls are in flight.

**Consequences:**
- The shared GitLab token approaches the Projects API rate limit (2000 req/10 min) when a large cleanup (800+ artifacts = 40+ batches) runs concurrently with storage polling.
- A rate-limit response (429) hits the storage scan mid-scan, producing stale or incomplete data in the Health Bar while the cleanup is being tracked.

**How to avoid:**
- The `InstanceHealthStore` must have a concept of "suspended" state that the `CleanupStore` can trigger. When cleanup phase is `executing` or `verifying`, suspend the storage scan (not the Sidekiq poll — Sidekiq is lightweight and useful to monitor during cleanup).
- Alternatively: have the CleanupExecutor acquire a "token budget" before each batch and release it after, with the storage scan respecting the same budget. A simple `requestAnimationFrame`-style queue achieves this.
- Simpler: just pause the storage scan during execution. Storage stats are stale by 90 minutes anyway — pausing the scan for the duration of a cleanup (typically < 5 min) is imperceptible.

**Warning signs:**
- During a cleanup test on a large project, the Health Bar's storage gauge shows a scanning animation simultaneously with the batch progress.

**Phase to address:**
Cleanup Execution phase. The suspension protocol should be designed when the CleanupStore is built, not after.

---

### Pitfall F9: Backend Proxy for GraphQL Mutations Bypasses the Existing Auth and Audit Log

**What goes wrong:**
The existing architecture correctly proxies all GitLab API calls server-side (the token is never exposed to the client). New GraphQL endpoints for artifact deletion must follow the same server-side proxy model. A developer under time pressure might implement the GraphQL mutation call directly from the frontend (the token is already known to the frontend from... wait, it isn't — the token is server-side only). However, the pitfall is subtler: the backend proxy route may be added to a non-admin route prefix or without the `requireAdmin` middleware, allowing any authenticated user (not just admins) to delete artifacts.

**Why it happens:**
The existing admin routes are grouped under `/api/admin/` with `requireAdmin` middleware. New monitoring routes might be added under a new `/api/monitoring/` or `/api/cleanup/` prefix that lacks the admin check, especially if the developer is focused on functionality over access control.

**Consequences:**
Any authenticated user (not just admins) can trigger bulk artifact deletions. This is a significant privilege escalation — artifact deletion is an irreversible admin-level operation.

**How to avoid:**
- All storage scan, Sidekiq monitoring, and cleanup mutation routes must be registered under the existing `/api/admin/` prefix with the `requireAdmin` middleware already wired. Do not create a new route prefix.
- The audit log must record every cleanup operation: timestamp, user, project, artifact counts requested/confirmed. This follows the existing `auditLog` pattern — do not skip it for cleanup.
- Write a test: authenticated non-admin user POSTs to the cleanup endpoint → expect 403.

**Warning signs:**
- New routes added to `server.ts` without `requireAdmin` in the fastify plugin options.
- No audit log entry created when a cleanup is initiated.

**Phase to address:**
Backend API proxy phase (early). Access control must be in place before the cleanup endpoint is tested with real credentials.

---

## Technical Debt Patterns (v1.5)

Shortcuts that seem reasonable but create long-term problems.

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Fetch approvals eagerly for every MR in the list | Richer display with zero UX interaction | N+1 requests; rate-limit starvation; approval data stalens in seconds anyway | Never — approvals must be on-demand enrichment |
| Pass frontend issue body to the backend checkbox-write endpoint | Simpler API contract | Race condition: frontend body is stale by the time it reaches the backend; Renovate or another user may have updated the issue | Never — backend must re-read before write |
| Use the same `setInterval` structure for MR polling as cleanup store | Quick copy-paste implementation | Three independent pollers with no budget coordination | Never — MR polling must be integrated into the token budget model |
| No size check before writing issue description | One fewer API call | 400 error on large repos; user sees a cryptic failure | Never — check against 900K char ceiling before every write |
| JIRA regex matches all `[A-Z]+-\d+` patterns | Simple implementation, catches everything | False positives on Semver strings, Docker tags, and Renovate MRs confuse users | Never — anchor with word boundaries and known project prefixes |
| MR view shows data from all projects regardless of user's GitLab access | Simpler access model | Leaks MR titles and descriptions to users without project-level GitLab access | Only if admin explicitly acknowledges and enables the open-access mode |
| Skip audit log for checkbox edits | Simpler route handler | No record of who triggered Renovate runs; impossible to correlate dashboard actions with MR creation bursts | Never — checkbox edits trigger Renovate side effects |

## Technical Debt Patterns (v1.4, preserved)

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Store artifact list in memory only (no IndexedDB) | Simpler code, no DB schema | Refreshing or navigating away loses the scan (1000-project scan takes minutes) | Never — cache in sessionStorage at minimum with TTL |
| Polling from multiple React components (not centralised store) | Quick to implement | Multiple intervals, no coordination, zombie leak risk | Never — violates the lesson from v1.2.1 |
| Using integer IDs for GraphQL mutation | Works for most calls | Breaks silently when Global ID format is required | Never for bulkDestroyJobArtifacts |
| Single error bucket ("errors: N") for cleanup results | Simple UI | Conflates locked-artifact skips with real errors; misleads admin | Never — always track skipped_locked separately |
| Skipping verification poller timeout | Simpler code | Poller runs forever on instances where stats never converge | Never — hard ceiling of 15 min required |
| No request delay between storage scan pages | Faster scan | Risks 429, starves the pipeline poller of API budget | Never — minimum 200ms between pages |
| Implement IndexedDB without quota/eviction handling | Saves a few lines | Crashes on QuotaExceededError; silently loses data in Safari | Never — wrap all IDB writes in try/catch from day one |

---

## Integration Gotchas (v1.5)

Common mistakes when connecting to external services or the existing system.

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| GitLab Issues API (checkbox edit) | Using frontend-supplied body as base for PUT | Re-read issue body from GitLab immediately before every write in the backend handler |
| GitLab Issues API (checkbox edit) | No concurrency guard on concurrent edits to the same issue | Per-issue write lock (in-memory Set) in backend; reject concurrent requests for the same issue IID |
| GitLab MR list API | Expecting approvals and pipeline status in the list response | Both fields absent from list on many GitLab versions; use `detailed_merge_status` for approval blocking signal; fetch head pipeline only on demand |
| GitLab MR list API | Per-MR approvals fetch for every displayed MR | Approval enrichment must be on-demand only (expand/click); never eagerly fetched for all rows |
| Renovate dashboard format | Matching section headers and checkbox comment types exactly | Match defensively (`/^##\s+rate.?limited/i`); log unrecognised comment types; treat parse failures as "unknown" not "empty" |
| Renovate dashboard format | Assuming the format is a stable API contract | It is an internal implementation detail; write a snapshot test against the actual instance's dashboard body |
| Existing token budget | Adding MR polling without accounting for existing poller load | Document total request budget (all pollers combined) before writing any new polling code |
| JIRA key regex | Pattern `[A-Z]+-\d+` on full MR description body | Anchor with `\b`, restrict to known project key prefixes, scan title and first paragraph only |

## Integration Gotchas (v1.4, preserved)

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| GitLab GraphQL API | Reusing the existing REST `GitLabClient` for GraphQL calls | Write a separate `GitLabGraphQLClient` — GraphQL always returns 200; errors are in the body |
| GitLab GraphQL API | Passing integer job artifact IDs in the mutation | Convert to Global ID format: `gid://gitlab/Ci::JobArtifact/${id}` |
| GitLab Projects API (storage scan) | Firing all pagination requests concurrently | Use a request queue with 200ms minimum inter-request delay |
| GitLab statistics endpoint | Treating `job_artifacts_size` as real-time after deletion | It is a cached value; refresh cycle is ~90 min. Confirm deletion via `destroyedIds`, not statistics |
| Existing pipeline poller | Adding new polling timers that share the 30s interval logic | Centralise in `InstanceHealthStore`; never create standalone `setInterval` outside the poller module |
| Existing SSE sweep timer | Storage scan or cleanup loops running while SSE sweep is also active | These are independent but all share the same Docker log budget; log verbosity of new features must be limited |
| Fastify admin routes | Adding new routes outside `/api/admin/` prefix | All monitoring and cleanup routes must use `requireAdmin` middleware — use the existing prefix |
| IndexedDB (idb library) | Not handling `SecurityError` from `indexedDB.open()` | Wrap in try/catch; show a graceful notice for private browsing mode |
| TanStack Virtual | Using array index as React key | Use stable artifact IDs; reset virtualizer scroll position on filter change |
| Existing GitLabClient | Not carrying `Retry-After` header value on 429 | Extend `GitLabApiError` to capture `Retry-After`; implement exponential backoff in the rate limiter |

---

## Performance Traps (v1.5)

Patterns that work at small scale but fail as usage grows.

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Eager approval fetch for N MRs across M projects | Request burst every poll cycle; 429 on MR endpoint; pipeline poller stalls | Approval enrichment on demand; `detailed_merge_status` covers the blocking signal in the list | At 5 projects × 10 MRs = 50 approval requests/cycle |
| Polling MR list every 30s (same interval as pipeline poller) | Two pollers bursting simultaneously every 30s | Offset MR poll by half the pipeline interval; use 2-minute interval for MR list | At any interval shorter than 60s with concurrent pipeline polling |
| Regex applied to full MR description body including Renovate changelog | Parser takes 20-50ms per MR on large changelogs; UI freezes on large MR lists | Restrict regex scope to title + first 500 chars of description | At 20+ MRs with large Renovate changelogs |
| Issue body read cached in frontend for > 30s before checkbox edit | User edits against stale body; race condition window grows | TTL of 30s maximum on cached issue body; always re-read in backend before write | On any instance where Renovate runs more frequently than the cache TTL |

## Performance Traps (v1.4, preserved)

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Full project scan with statistics on every Health Bar refresh | Scan takes > 5 min, UI never shows fresh data, API hammered | Scan is on-demand only; Health Bar uses cached data with staleness timestamp | At 200+ projects |
| Loading all artifacts into memory for virtual scroll | Memory usage spikes > 500 MB for projects with 10K jobs | Paginate the artifact list with a visible "loading more..." indicator; never load all 10K at once | At 1,000+ artifacts |
| Sidekiq polling at 30s with full queue listing | Response size grows with number of queues; parse overhead accumulates | Use `compound_metrics` endpoint (single request, pre-aggregated); only fetch queue details when drill-down is requested | At 100+ Sidekiq queues |
| Cleanup batch size exceeds 20 | GraphQL mutation returns `errors: ["ids must have at most 20 items"]` | Enforce 20-item max in the batch builder; add unit test that rejects batches of 21 | Always — hard limit |
| Verification poller fires at 60s while Health Bar also polls at 5 min | Two concurrent statistics requests for the same project | Share the statistics cache between verification poller and Health Bar — one request updates both | During every verification |

---

## Security Mistakes (v1.5)

Domain-specific security issues beyond general web security.

| Mistake | Risk | Prevention |
|---------|------|------------|
| MR content (titles, descriptions) visible to users without project-level GitLab access | Information disclosure: confidential MR details exposed via aggregated view | Default to admin-only for MR view; require explicit admin acknowledgement before enabling non-admin access; document the cross-project visibility model in settings UI |
| No audit log for dashboard checkbox edits | No record of who triggered Renovate MR creation; impossible to audit Renovate activity | Every checkbox write must create an `audit_log` row with user, project, issue IID, and action type |
| MR monitoring routes using `requireAuth` instead of `requireAdmin` or equivalent | Non-admin users access MR data from projects they have no GitLab-level access to | Gate all MR routes with the chosen auth tier middleware from day one; test with non-privileged session |
| Issue description write passes user-supplied body directly to GitLab | User can inject arbitrary content into the GitLab issue via the tool | Backend always constructs the write body by reading the current GitLab body and flipping only the targeted checkbox; reject requests that supply a body |

## Security Mistakes (v1.4, preserved)

| Mistake | Risk | Prevention |
|---------|------|------------|
| Cleanup routes accessible to non-admin users | Any authenticated user can bulk-delete irreversible artifacts | `requireAdmin` middleware on all cleanup routes; test with non-admin session |
| Audit log skipped for cleanup operations | No record of who deleted what, when | Use existing `auditLog` table; record project, artifact count, user, timestamp on initiation |
| Project ID in cleanup request not validated against token scope | Token may not have Maintainer+ on the target project | Backend proxy must handle 403 from GitLab and surface it clearly; do not silently succeed |
| CSV export created client-side containing artifact IDs | IDs alone are not sensitive; full artifact paths may reveal project structure | Accept this risk for an internal tool; do not include the GitLab token in any client-side export |
| IndexedDB cleanup history readable by all same-origin scripts | Browser storage is not encrypted | Accept for internal admin tool; note in security model that IndexedDB is not a secrets store |

---

## UX Pitfalls (v1.5)

Common user experience mistakes specific to this feature domain.

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Checkbox checked, no confirmation that Renovate will act on it | User clicks checkbox, nothing visible happens; they click again and create a duplicate signal | Show a transient confirmation: "Checkbox saved — Renovate will process this on its next run." Never show "MR created" — Renovate creates the MR, not the tool |
| Renovate run still in progress when user checks checkbox — checkbox silently reverted | User checks box, Renovate overwrites it, user thinks the tool is broken | Show warning banner: "A Renovate run may be active. Changes may not take effect until the next run." |
| MR list shows "0 open MRs" when monitoring routes return an error | User concludes there are no open MRs; actually the fetch failed | Always distinguish between "0 MRs (confirmed)" and "data unavailable (error)" with a visible error indicator |
| JIRA links open to internal JIRA from a network that cannot reach JIRA | User clicks link, gets a timeout; link appears broken | Open JIRA links in a new tab with `target="_blank"`; note in admin config that JIRA URL must be reachable from user's browser |
| Dashboard section counts show zero after Renovate format change | Admin thinks all rate-limiting is cleared; actually the parser is broken | Show "Parser warning: N unrecognised sections" alongside section counts; make it visible, not silent |

## UX Pitfalls (v1.4, preserved)

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Verification screen shows storage stat as "not updated" with no explanation | Admin thinks cleanup failed and re-runs it | Prominently show: "Deletion confirmed: 888 artifacts" as a stable success state; verification is a secondary indicator |
| "Select all matching" re-selects locked artifacts on filter change | Admin gets confused when Start Cleanup is enabled but locked items are in the list | Locked artifacts must NEVER be selectable; "Select all matching" only selects unlocked items |
| Cleanup progress bar disappears on navigation away from the Cleanup section | Admin navigates to Overview, loses visibility of running cleanup | Health Bar must show mini progress during EXECUTING phase; state lives in Zustand (not component state) |
| Stacked storage bar in Health Bar includes container registry | Container registry is managed separately and may be very large, making artifact segment appear small | Show container registry segment distinctly with a tooltip note: "Container registry is managed separately" |
| Cleanup history shows "partial verification" status with no guidance | Admin sees a red/amber badge and doesn't know what to do | "Partial" means deletion confirmed but stats stale — badge tooltip should say "Artifacts deleted successfully; storage statistics pending the next GitLab refresh" |

---

## "Looks Done But Isn't" Checklist (v1.5)

- [ ] **Renovate dashboard read:** Dashboard body displayed — verify the backend re-reads the body immediately before any checkbox write (not using a cached or frontend-supplied body)
- [ ] **Renovate dashboard write:** Checkbox checked in UI — verify backend acquires a per-issue write lock and rejects concurrent edit requests for the same issue IID
- [ ] **Renovate dashboard write:** Checkbox saved — verify `audit_log` row created with user, project, issue IID, and checkbox action type
- [ ] **Renovate dashboard size guard:** Large repo dashboard — verify the write is rejected if description exceeds 900,000 characters, with a user-visible error message
- [ ] **Renovate dashboard parser:** Renovate upgraded — verify section counts show "unrecognised" rather than "0" when parser encounters unknown HTML comment format
- [ ] **MR list:** 5 projects displayed — verify only one list request per project per poll cycle; no per-row approval fetches visible in network tab
- [ ] **MR list approval enrichment:** MR expanded — verify approval details are fetched only on user interaction (expand/click), not for all rows
- [ ] **MR polling timer:** MR view mounted — verify `MRMonitorStore.start()` is idempotent (calling twice creates one timer, not two)
- [ ] **MR polling timer:** MR view unmounted — verify timer is stopped; no network requests to MR endpoints visible in DevTools after navigation away
- [ ] **MR polling offset:** Both pipeline poller and MR poller active — verify they do not burst simultaneously (check network tab timing)
- [ ] **JIRA key regex:** Renovate MR description scanned — verify no false positives from Semver strings, package names, or Docker tags
- [ ] **JIRA key regex:** JIRA project key filter applied — verify only known project prefixes produce JIRA links
- [ ] **Non-admin MR access:** Non-admin user hits MR routes before access granted — verify 403; after access granted — verify 200
- [ ] **MR cross-project visibility:** Non-admin user with MR access — confirm admin has been required to acknowledge the cross-project visibility model before enabling non-admin access
- [ ] **Docker logging:** MR poll routes active for 1 hour — verify `docker system df` log growth rate is within baseline (MR list routes must not log at INFO level on every poll cycle)

## "Looks Done But Isn't" Checklist (v1.4, preserved)

- [ ] **Health Bar polling:** Bar shows metrics — verify intervals are cleared when the bar component is unmounted (navigate to a non-admin page, check DevTools for active intervals)
- [ ] **Health Bar polling:** Sidekiq shows green — verify the overlap guard fires when a storage scan takes longer than the poll interval (mock a slow scan)
- [ ] **Storage scan:** 10 projects shown — verify scan works on an instance with 300+ projects (pagination loop runs to completion with inter-request delay)
- [ ] **Artifact Explorer:** Artifacts listed — verify locked artifacts are greyed out and cannot be selected (test with a project that has a successful pipeline)
- [ ] **Artifact Explorer:** Filter applied — verify scroll position resets to top and selection state clears after filter change
- [ ] **GraphQL client:** Batch mutation fires — verify Global ID format is correct (`gid://gitlab/Ci::JobArtifact/123`) before calling the real mutation
- [ ] **Cleanup execution:** 892 artifacts "deleted" — verify `destroyedIds.length` is checked, not just HTTP 200
- [ ] **Cleanup execution:** Lock errors handled — verify `errors` from mutation are classified as "skipped (locked)" not "error (unexpected)"
- [ ] **Verification poller:** Poller starts — verify it auto-stops after 15 minutes AND after two consecutive identical readings
- [ ] **Verification poller:** Statistics polling — verify the storage statistics notice ("~90 min refresh") is visible immediately, not only shown after timeout
- [ ] **Cleanup history:** Record written — verify `put()` is wrapped in try/catch and handles `QuotaExceededError`
- [ ] **Cleanup history:** Safari private mode — verify the section shows a graceful notice, not a crash
- [ ] **Cleanup routes (backend):** Non-admin user POSTs to cleanup endpoint — verify 403 is returned
- [ ] **Cleanup routes (backend):** Cleanup initiation — verify an `auditLog` row is created in SQLite
- [ ] **Docker logging:** New routes added — verify `docker system df` log growth rate is not significantly higher than baseline after 1 hour of Health Bar polling active

---

## Recovery Strategies

When pitfalls occur despite prevention, how to recover.

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Checkbox write overwrites Renovate's concurrent body rewrite | LOW | User re-opens dashboard, rechecks the checkbox on next Renovate idle period; no data corruption — only a missed trigger. Increase TTL awareness messaging. |
| Checkbox write fails with 400 (description too large) | LOW | Surface error to user; direct them to GitLab dashboard directly. No automated recovery — the tool cannot truncate Renovate's managed content. |
| MR polling starves pipeline poller (429) | MEDIUM | Reduce MR poll interval; move approval enrichment fully to on-demand; add token budget guard. Pipeline poller already handles 429 by skipping cycle — no data corruption but status stalens. |
| JIRA false positives shown as broken links | LOW | Tighten regex + project key filter; deploy patch; no persistent state to clean up. |
| MR view exposes cross-project content to non-admin users | HIGH | Immediately disable non-admin MR access in admin settings; audit who had access and for how long; review which projects were visible; add per-project visibility control in next sprint. |
| Ghost polling timers accumulate (F1 repeat of v1.2.1) | MEDIUM | Deploy fix with explicit timer cleanup; existing `sweepDeadSseClients` pattern is the template; check `GET /api/health/detailed` for `heapUsed` growth |
| Cleanup history lost (IndexedDB evicted in Safari) | LOW | Export was the stated recovery path; add user-visible guidance to export after each cleanup; consider adding a "re-export all" function to the history view |
| Storage scan hits 429, partial data shown as complete | LOW | Show "scan incomplete" indicator; user can trigger re-scan; no data corruption risk |
| Cleanup aborted mid-batch — partial deletion | LOW | `destroyedIds` provides the exact list of what was deleted; user can export partial report and re-run; idempotent — re-submitting already-deleted IDs returns skip errors |
| Verification poller runs indefinitely | MEDIUM | Hard ceiling in code (15 min); if not present, deploy fix; poller is read-only, no data corruption |
| Admin token used for cleanup hits permission error on specific project | LOW | GitLab returns 403 from the mutation; backend surfaces error; admin checks token has Maintainer+ on that project |

---

## Pitfall-to-Phase Mapping

How roadmap phases should address these pitfalls.

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| G1: MR list N+1 approvals/pipeline fetch | Phase: MR monitoring backend (design) | Network tab: confirm one list request per project per cycle; no per-row approval requests in list view |
| G2: Checkbox race condition (read-modify-write) | Phase: Renovate Dashboard integration | Integration test: simulate concurrent Renovate write; verify tool re-reads before write; per-issue lock test |
| G3: MR polling as a third independent timer | Phase: MR monitoring store | Unit test: start() twice → one timer; stop() → no active intervals; offset from pipeline poller verified in integration |
| G4: Dashboard description length guard | Phase: Renovate Dashboard integration | Unit test: 901K char body → write rejected with user-visible error |
| G5: JIRA regex false positives | Phase: JIRA reference parsing | Test matrix: Renovate MR description, Semver strings, Docker tags → verify zero false positives |
| G6: Non-admin auth tier undefined | Phase: MR monitoring backend (before any route written) | Non-admin pre-grant → 403; post-grant → 200; admin acknowledgement required for cross-project access |
| G7: Renovate format change breaks parser | Phase: Renovate Dashboard integration | Snapshot test against actual instance dashboard body; "unrecognised section" warning path tested |
| G8: Cross-project MR visibility | Phase: MR monitoring access control design | Security review: document accepted risk; admin confirmation gate in settings; test non-admin cannot see ungranted projects |
| G9: Checkbox write missing audit log | Phase: Renovate Dashboard integration | Test: POST to checkbox route → `audit_log` row verified in SQLite |
| F1: Multiple polling timers without lifecycle management | Phase: Instance Health Bar | Unmount the Health Bar component; verify no active intervals remain in DevTools |
| F2: Statistics staleness misrepresented as real-time | Phase: Cleanup Execution & Verification | UI shows "deletion confirmed" as stable state; verification notice visible from first poll |
| F3: GraphQL partial success not surfaced | Phase: GraphQL Integration | Unit test: mock response with `destroyedCount: 5, errors: ["locked"]` → verify UI shows 5 confirmed, 1 skipped |
| F4: Locked artifacts conflated with errors | Phase: GraphQL Integration + Artifact Explorer | Error classification test; locked items greyed in Explorer |
| F5: Storage scan triggers rate limits | Phase: Storage Scanner | Test: scan on an instance with 300+ projects with a 200ms delay; verify pipeline poller continues updating status |
| F6: IndexedDB unavailable in Safari private mode | Phase: Cleanup History | Test in Safari private browsing; verify graceful notice, not crash |
| F7: Virtual scroll stale state after filter | Phase: Artifact Explorer | Apply filter with 500+ items; verify scroll resets, selection clears |
| F8: Health Bar polling during execution | Phase: Cleanup Execution | Verify storage scan suspends during EXECUTING phase |
| F9: Cleanup routes without admin auth | Phase: Backend API Proxy | Non-admin session → 403 on all cleanup endpoints; audit log row created on initiation |
| v1.0/v1.1 pitfalls (SSE zombie, Docker logs, session growth) | Already fixed in v1.2.1/v1.3.2 | Monitor via `GET /api/health/detailed`; any new polling must follow existing `startPipelinePoller` pattern |

---

## Sources

**v1.5 additions (HIGH confidence — code-verified or official docs):**
- [GitLab Merge Requests API](https://docs.gitlab.com/api/merge_requests/) — `head_pipeline` absent from list responses; `detailed_merge_status` encodes approval blocking signal
- [GitLab Merge Request Approvals API](https://docs.gitlab.com/api/merge_request_approvals/) — separate per-MR endpoint required for approval details
- [Renovate dependency-dashboard.ts source](https://github.com/renovatebot/renovate/blob/main/lib/workers/repository/dependency-dashboard.ts) — exact section headers, HTML comment checkbox format (`<!-- unlimit-branch= -->`, `<!-- rebase-branch= -->`), `parseDashboardIssue()` parsing logic
- [GitLab Rate Limits](https://docs.gitlab.com/security/rate_limits/) — Rack::Attack authenticated rate limit; per-endpoint overrides apply independently
- [GitLab Application Limits](https://docs.gitlab.com/administration/instance_limits/) — Issue description 1 MB limit

**v1.5 additions (MEDIUM confidence — verified across multiple community sources):**
- [Renovate issue #7071: Bot marks checkbox as incomplete when ticked during run](https://github.com/renovatebot/renovate/issues/7071) — race condition confirmed; PR #10457 adds re-read-at-end mitigation but window still exists
- [Renovate issue #4355: Handle dependency dashboard race condition](https://github.com/renovatebot/renovate/issues/4355) — original race condition report; resolution approach documented
- [Renovate issue #11792: Description is too long on GitLab](https://github.com/renovatebot/renovate/issues/11792) — 400 error from GitLab on large dashboard bodies confirmed
- [Renovate discussion #29508: Dependency dashboard checkboxes not working in GitLab](https://github.com/renovatebot/renovate/discussions/29508) — self-hosted GitLab OSS polling-only (no webhook); checkbox changes only picked up on next Renovate cycle
- [GitLab forum: ETag / If-Match honoured in REST API?](https://forum.gitlab.com/t/api-is-etag-if-match-honoured-concurrency-cas/51677) — no optimistic locking on Issues API description updates; last write wins
- [iHateRegex: JIRA ticket regex](https://ihateregex.io/expr/jira-ticket/) — `\b([A-Z][A-Z0-9]{1,9}-[1-9][0-9]*)\b` reference pattern
- [Renovate discussion #18235: Tips on clearing Rate-Limited sections](https://github.com/renovatebot/renovate/discussions/18235) — rate-limiting root causes and clearing strategies

**v1.4 additions (HIGH confidence — code-verified or official docs):**
- [GitLab Projects API — Rate limits](https://docs.gitlab.com/administration/settings/rate_limit_on_projects_api/) — 2000 authenticated req/10min default for `GET /projects`
- [GitLab Job Artifacts — Keep latest artifacts](https://docs.gitlab.com/ci/jobs/job_artifacts/) — artifacts from most recent successful pipeline per ref are protected by default
- [GitLab GraphQL API — Limits and complexity](https://docs.gitlab.com/api/graphql/) — 250 authenticated complexity limit; 10,000 char query limit; always returns HTTP 200
- [MDN — Storage quotas and eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) — Safari 7-day eviction, Chrome 60% origin limit, private mode restrictions
- [TanStack Virtual — Dynamic height issues](https://github.com/TanStack/virtual/issues/659) — confirmed scroll jump and stutter with variable heights when scrolling up

**v1.4 additions (MEDIUM confidence — verified across multiple community sources):**
- [GitLab issue #17464: Statistics not updated after artifact deletion](https://gitlab.com/gitlab-org/gitlab/-/issues/17464) — known long-standing issue; no public API to force recalculate
- [GitLab issue #386478: How to recalculate project statistics build artifacts size](https://gitlab.com/gitlab-org/gitlab/-/issues/386478) — Rails console workaround exists; no REST/GraphQL API trigger
- [GitLab MR !72406: locked column on ci_job_artifacts](https://gitlab.com/gitlab-org/gitlab/-/merge_requests/72406) — internal `locked` column drives artifact protection; not exposed via public API
- [GitLab forum: Cannot delete artifacts (CE)](https://forum.gitlab.com/t/cannot-delete-artifacts-gitlab-self-hosted-ce/92919) — community reports of locked artifacts returning errors from delete operations
- [blog issue #1005: Bulk delete GitLab artifacts using GraphQL](https://github.com/onmyway133/blog/issues/1005) — 20-item batch limit confirmed; Global ID format required

**Carried from v1.0/v1.1 (HIGH confidence — code-verified):**
- [OWASP API Security Top 10 2023 — A05: Broken Function Level Authorization](https://owasp.org/API-Security/editions/2023/en/0xa5-broken-function-level-authorization/)
- [Docker Compose Secrets — Official Docs](https://docs.docker.com/compose/how-tos/use-secrets/)
- [SQLite WAL Mode — Official Docs](https://sqlite.org/wal.html)
- `.planning/debug/docker-cpu-exhaustion.md` — internal post-mortem; primary reference for resource exhaustion patterns in this codebase

---

## v1.1 Pitfalls (Preserved)

The following pitfalls from the v1.1 milestone remain applicable. They are summarised here for completeness; the full descriptions are in the git history.

| ID | Name | Phase |
|----|------|-------|
| A1 | Admin bypass stale session race on demotion | Admin bypass |
| A2 | permission_count misleading for admin users in UI | Admin bypass |
| A3 | GET /api/actions returns inactive actions if is_active filter omitted in admin branch | Admin bypass |
| A4 | Audit log does not distinguish admin bypass vs. permission grant | Admin bypass |
| B1 | Hardcoded image names in production compose break versioned deployments | Deployment ZIP |
| B2 | Generator script bundles secrets/gitlab_token into ZIP | Deployment ZIP |
| B3 | Port variable not substituted in all compose stanzas | Deployment ZIP |
| B4 | backend.depends_on: ldap in prod compose causes failure without LDAP service | Deployment ZIP |
| C1 | import.meta.env.VITE_APP_VERSION is undefined in offline.html | Version injection |
| C2 | git describe fails in Docker build context (no .git directory) | Version injection |
| C3 | PWA service worker caches stale index.html after version upgrade | Version injection |
| C4 | Version string visible to unauthenticated users via offline.html | Version injection |

---

*Pitfalls research for: GitLab Helper — v1.5 milestone (Renovate dependency dashboard, MR monitoring, JIRA reference parsing)*
*Researched: 2026-03-27 (extends v1.4 research from 2026-03-13)*
