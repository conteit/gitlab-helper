# Feature Research — v1.5 Milestone

**Domain:** Renovate Rate Limiting & MR Monitoring — GitLab Helper Extension
**Researched:** 2026-03-27
**Confidence:** HIGH — GitLab MR API and approvals API are well-documented and stable. Renovate Dependency Dashboard mechanics verified against source code (`dependency-dashboard.ts`) and official docs. JIRA regex patterns are industry-standard.

---

## Scope

This document covers only the **new** features for v1.5. Existing features (pipeline triggering, SSE status, admin UI, user management, audit logging, storage monitoring, artifact cleanup, health bar) are unchanged. These features are additive — a new MR Monitoring view and Renovate dashboard integration — with no changes to the existing pipeline or storage systems.

---

## Feature Landscape

### Table Stakes (Users Expect These)

Features the target users will expect in any MR monitoring tool embedded in a developer-facing dashboard. Missing these = the feature feels incomplete or requires users to stay in GitLab anyway.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Open MR list across monitored projects** | Any MR monitoring view must show all open MRs. Without cross-project aggregation, users must tab-hop between GitLab projects — the primary pain point being solved | MEDIUM | `GET /api/v4/projects/:id/merge_requests?state=opened` per configured project. The app already has a project list in SQLite — iterate those projects. No group-level MR API needed if projects are individually configured. Response includes `draft`, `head_pipeline`, `detailed_merge_status`, `approvals_before_merge` |
| **Draft / WIP status indicator** | Developers expect to immediately see whether an MR is ready for review. Draft = "not ready" is the most fundamental merge readiness signal | LOW | GitLab REST API returns `draft: boolean` directly on the MR object. Display as a badge/label on each MR card. No additional API call needed |
| **Pipeline / CI status per MR** | CI status (passing, failing, running, blocked) is the second most fundamental readiness signal. Users won't trust a monitoring view that omits it | LOW | `head_pipeline.status` on the MR API response: `created`, `pending`, `running`, `success`, `failed`, `canceled`, `skipped`, `manual`. `detailed_merge_status` enriches this: `ci_must_pass`, `ci_still_running`. No extra API call — embedded in MR response |
| **Approval status indicator** | Merge readiness depends on approvals. Users expect to see "N of M approvals" or "approved / needs approval" without opening each MR | MEDIUM | Requires a separate `GET /projects/:id/merge_requests/:iid/approvals` call per MR — not embedded in the MR list response. Returns `approved`, `approvals_required`, `approvals_left`, `approved_by[]`. This adds N API calls (one per MR) — must batch with care given the 2000 req/10 min rate limit budget |
| **Link to MR in GitLab** | Users must be able to act on MRs (review, approve, merge). The monitoring view is read-only — a direct link to the GitLab MR is required for every entry | LOW | `web_url` is returned directly on the MR API response. Render as clickable MR title |
| **Renovate vs non-Renovate MR breakdown** | The core v1.5 requirement is distinguishing automated (Renovate) MRs from manual developer MRs. Users expect separate counts and ideally separate list sections | MEDIUM | Identify Renovate MRs by `author.username` matching a configured Renovate bot account, or by detecting the `renovate/` branch prefix (configurable). Both signals should be used together. Count badges for each category in the view header |
| **Renovate Dependency Dashboard rate-limit status** | If Renovate is rate-limited, the team needs to know. Visibility into which dependency updates are blocked (and why) is the primary pain point the milestone addresses | HIGH | Must fetch the Renovate Dependency Dashboard issue from the configured project. Parse the issue body for the `## Rate-Limited` section. Each rate-limited entry has the format `- [ ] <!-- unlimit-branch=renovate/[branch] -->Package update description`. Count of blocked MRs is a critical ambient signal |
| **Force-unlock rate-limited MRs via checkbox** | The "force-unlock" action — checking a Rate-Limited checkbox on the Dependency Dashboard issue — is the primary action users need. Without this, they must navigate to the raw GitLab issue | HIGH | Mechanism: read current issue body from GitLab API, replace `- [ ] <!-- unlimit-branch=renovate/[branch]` with `- [x] <!-- unlimit-branch=renovate/[branch]`, PUT the updated body back via `PUT /projects/:id/issues/:iid` with `description` field. Renovate picks up the checked state on its next scheduled run. Important caveat: detection is not instant — Renovate must poll the issue. In OSS Renovate (not Mend commercial), there is no webhook — must wait for next scheduled run |
| **Non-admin access to MR monitoring** | Unlike the v1.4 storage admin section, MR monitoring is useful to all developers on the team. Access must be configurable (all users vs. admin-only) | LOW | Follow existing permission model: a configurable flag (`mrMonitoringAllUsers: boolean`) in the app's project/global settings. If false (default), same admin-only access as storage section. If true, all authenticated users see the MR view. No per-user grants needed — this is view-only data |

### Differentiators (Competitive Advantage)

Features that set this tool above simply bookmarking each project's MR list in GitLab.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **JIRA ticket references parsed from MR descriptions** | Non-Renovate MRs often reference a JIRA ticket in the description or branch name. Surfacing the JIRA key (e.g., `PROJ-123`) with a link directly in the MR monitoring view saves a tab-switch to JIRA to understand what a pending MR is for | LOW | Parse with regex `[A-Z][A-Z0-9_]{1,9}-\d+` applied to `description` and `source_branch`. First match wins. Construct JIRA URL using a configured base URL (`jiraBaseUrl` in app settings). Display as a small badge alongside the MR title for non-Renovate MRs only |
| **Renovate Dependency Dashboard section summary** | Surface all Dependency Dashboard sections (Pending Approval, Awaiting Schedule, Rate-Limited, Errored) as counts with at-a-glance color coding. This gives a complete picture of Renovate's state beyond just rate-limiting | MEDIUM | Parse the full dashboard issue body. Each section header is a known string (e.g., `## Rate-Limited`, `## Pending Approval`, `## Awaiting Schedule`, `## Errored`). Count checkboxes per section. Render as a status grid on the Renovate sub-panel |
| **Trigger Renovate cycle via configured action** | Allow users to trigger a Renovate run directly from the MR view by pressing an existing pipeline action button (the Renovate trigger action, already configured in the app). No context switch — "I see rate-limited MRs, unlock them, then trigger Renovate here" | LOW | Reuse the existing pipeline action trigger system. The Renovate trigger action must already be configured as a pipeline action in the app. The MR view shows a "Run Renovate" button that dispatches that configured action. This is purely UI wiring — no new backend logic |
| **Merge readiness at a glance (composite indicator)** | Combine draft, CI, and approval signals into a single "ready / blocked / needs attention" status per MR. Users scan a list quickly — a composite traffic-light indicator is faster than reading three separate badges | LOW | Client-side computation from already-fetched data: ready = not draft AND CI success AND approvals satisfied; blocked = draft OR CI failed; needs attention = CI pending OR approvals missing. Render as a colored dot or badge. No extra API calls |
| **Navigation: action card → project MR list** | Allow users to navigate from an existing pipeline action card (on the main dashboard) directly to that project's filtered MR list in the MR monitoring view. Context: "I triggered the deploy action for Project X — now show me its open MRs" | LOW | Add a small MR count badge on the action card if the project has open MRs. Clicking it navigates to the MR view pre-filtered to that project. Requires the MR data to already be fetched (which the MR view will maintain in a Zustand store with TTL) |
| **Renovate rate-limit count in the nav badge** | Show a badge count on the MR monitoring nav item indicating how many Renovate MRs are rate-limited. This is the ambient signal that pulls users into the view without them having to navigate there first | LOW | Derive from the Dependency Dashboard parsing result. Store in a Zustand store that survives navigation. The nav badge reads from this store. Parallels the existing health bar approach for storage pressure awareness |

### Anti-Features (Commonly Requested, Often Problematic)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| **Merge or approve MRs from within this tool** | "While I'm here, let me approve and merge without going to GitLab" | Approval requires user-level GitLab tokens, but this app's architecture uses a single super-user token. Approving as the super-user account is wrong — it removes the individual audit trail. Merging via super-user bypasses per-user GitLab permissions | The MR monitoring view is read-only. Link directly to the MR in GitLab for approval and merge actions |
| **Real-time MR updates via SSE** | "Push new MRs to me as they're opened" | GitLab webhooks would be needed for real-time push. The app has no webhook receiver, and adding one requires a public endpoint and per-project webhook configuration — significant operational complexity. SSE polling of the MR API on a timer is not efficient at scale | Polled refresh on a configurable interval (e.g., 60s) with a manual refresh button. Most users check the view intentionally rather than expecting live updates |
| **Writing comments or notes to MRs** | "Let me leave a review comment from this dashboard" | Requires user-identifying context that the single super-user token model cannot provide correctly. Comments would appear as the service account, not the actual user | Link to the MR in GitLab for all interaction beyond read-only monitoring |
| **Full MR diff view** | "Show me the code changes inline" | Streaming large diffs through the proxy, rendering diff syntax highlighting, handling binary files — this is a substantial sub-product. GitLab's diff view is already excellent | Link to the GitLab MR diff view directly |
| **Force-merge blocked MRs** | "Merge it even if CI is failing" | Force-merging via the super-user token bypasses pipeline protection rules and approvals. This is a dangerous action that the app's security model explicitly avoids | Not supported. Users who need to force-merge must do so in GitLab with appropriate permissions |
| **Renovate auto-configuration or onboarding** | "Help me set up Renovate for a new project" | Renovate configuration is complex, YAML-based, and project-specific. This is out of scope for a monitoring/action dashboard | Link to Renovate's official onboarding documentation |
| **Dependency update details (changelog, diff)** | "Show me what changed in this package update" | Fetching and rendering changelogs requires external registry API calls (npm, PyPI, etc.) or parsing Renovate's PR description HTML — significant complexity for marginal value in this tool | Link to the Renovate MR in GitLab where the description already contains changelog content |

---

## Feature Dependencies

```
[MR Monitoring View]
    └──depends on──> [GitLab MR List API] (per configured project)
    └──depends on──> [GitLab MR Approvals API] (per-MR, batched)
    └──depends on──> [MRStore (Zustand)] (TTL cache, polling interval)
    └──reads from──> [Project config in SQLite] (which projects to monitor)
    └──reads from──> [App settings] (mrMonitoringAllUsers flag, jiraBaseUrl)
    └──enables──> [Nav badge: rate-limited count]
    └──enables──> [Action card MR count badges]

[Renovate Dashboard Integration]
    └──depends on──> [MR Monitoring View] (displayed as sub-panel)
    └──depends on──> [GitLab Issues API: GET issue by title "Dependency Dashboard"]
    └──depends on──> [Renovate Dashboard Parser] (regex parsing of issue body sections)
    └──enables──> [Force-unlock rate-limited MRs]
    └──enables──> [Rate-limited count in nav badge]

[Force-Unlock Rate-Limited MRs]
    └──depends on──> [Renovate Dashboard Integration] (must have parsed issue body + issue IID)
    └──depends on──> [GitLab Issues API: PUT /projects/:id/issues/:iid] (update description)
    └──NOTE: effect is not immediate — Renovate detects on next scheduled run (OSS Renovate)

[JIRA Reference Parsing]
    └──depends on──> [MR Monitoring View] (MR description + source_branch already fetched)
    └──depends on──> [App settings: jiraBaseUrl]
    └──NO extra API calls — pure client-side regex on already-fetched data

[Trigger Renovate Action Button]
    └──depends on──> [MR Monitoring View] (rendered in Renovate sub-panel)
    └──depends on──> [Existing pipeline action system] (action must be pre-configured)
    └──reuses──> [Existing trigger API: POST /api/actions/:id/trigger]
    └──NO new backend logic — pure UI wiring to existing action

[Action Card MR Count Badge]
    └──depends on──> [MRStore] (TTL-cached MR data)
    └──depends on──> [Existing action card components]
    └──reads from──> [MRStore] (project-scoped MR counts)
    └──navigates to──> [MR Monitoring View] (filtered to project)

[Non-Admin Access]
    └──depends on──> [App settings: mrMonitoringAllUsers flag]
    └──depends on──> [Existing session-based auth middleware]
    └──reuses──> [Existing per-route permission check pattern]
```

### Dependency Notes

- **MR Approvals API is a separate call.** `GET /projects/:id/merge_requests` does not include approval state. A second call to `/merge_requests/:iid/approvals` is needed per MR. With 20-50 open MRs across projects, this is 20-50 extra requests per refresh cycle — must be aware of the 2000 req/10 min rate limit already shared with storage scanning (v1.4 decision).
- **Renovate Dashboard issue must be discoverable.** The app needs either a configured "Renovate project + issue IID" or a search: `GET /projects/:id/issues?search=Dependency+Dashboard`. The latter adds latency but avoids manual configuration. Recommend: configurable issue IID per project with a "discover" button that searches automatically.
- **Force-unlock is not instant.** OSS Renovate polls the issue on a schedule (typically every few hours unless triggered manually or via CI). The Mend Renovate commercial product has webhook support for instant detection. The UI must communicate this delay clearly — "Checkbox set. Renovate will process on its next scheduled run."
- **JIRA parsing requires configured base URL.** Without `jiraBaseUrl`, the JIRA key can be displayed but cannot be linked. The feature degrades gracefully (show key as text if no URL configured).
- **Renovate bot username must be configured.** To distinguish Renovate MRs from developer MRs, the app needs the Renovate bot's GitLab username (e.g., `renovate-bot`, `dependency-update-bot`). This is instance-specific. Fall back to branch prefix detection (`renovate/`) if username not configured.
- **MRStore polling must suspend during active cleanup.** v1.4 established the pattern of suspending storage scanning during artifact cleanup (shared token rate-limit budget). MR polling should follow the same pattern — suspend during active cleanup execution.

---

## MVP Definition for This Milestone

### Launch With (v1.5.0)

Minimum set to deliver the core "monitor MRs + manage Renovate rate-limiting" value.

- [ ] **MR Monitoring view (top-nav)** — Open MRs per configured project, Renovate vs non-Renovate breakdown with counts, draft/CI/approval indicators, links to GitLab MRs — because this is the foundational view all other features depend on
- [ ] **Renovate Dependency Dashboard parsing** — Find and parse the Dependency Dashboard issue, display section counts (Rate-Limited, Pending Approval, Awaiting Schedule, Errored) — because rate-limit visibility is the primary user pain point
- [ ] **Force-unlock rate-limited MRs** — Check the unlimit-branch checkbox via GitLab Issues API, with clear UI communication of the deferred-effect caveat — because this is the primary action the milestone exists to enable
- [ ] **JIRA reference extraction for non-Renovate MRs** — Regex parse description and branch name, display linked JIRA key badge if `jiraBaseUrl` is configured — because this is low complexity and high value for non-Renovate MR triage
- [ ] **Non-admin access (configurable)** — `mrMonitoringAllUsers` setting, enforced in middleware — because developer-team access is explicitly required in the milestone requirements
- [ ] **Trigger Renovate action button** — UI button in Renovate sub-panel that dispatches the configured Renovate trigger action — because completing the loop (force-unlock → trigger run) is required by the milestone spec

### Add After Validation (v1.5.x)

- [ ] **Nav badge: rate-limited count** — Ambient signal that pulls users into the view. Lower priority than the view itself being functional.
- [ ] **Action card MR count badge + navigation** — Contextual navigation from pipeline cards to the filtered MR view. Nice UX addition once core view is stable.
- [ ] **Merge readiness composite indicator** — Traffic-light combining draft + CI + approvals. Easy to add once all three data points are reliably fetched.
- [ ] **Renovate sub-panel: all section counts** — Expand beyond rate-limited to show Awaiting Schedule, Pending Approval, Errored as a summary grid.

### Future Consideration (v2+)

- [ ] **Auto-discover Renovate Dashboard issue** — Search by title instead of configured IID. Useful for teams with many repos but adds API call complexity.
- [ ] **MR aging / staleness indicators** — "Open for X days" per MR. Requires no extra API calls but adds visual complexity to the list.
- [ ] **Renovate run history** — Show recent Renovate pipeline runs and their outcomes. Would require cross-referencing pipeline data with MR data.

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| MR Monitoring view (list + breakdown) | HIGH | MEDIUM | P1 |
| Renovate Dashboard parsing | HIGH | MEDIUM | P1 |
| Force-unlock rate-limited MRs | HIGH | MEDIUM | P1 |
| Non-admin access (configurable) | HIGH | LOW | P1 |
| JIRA reference extraction | MEDIUM | LOW | P1 |
| Trigger Renovate action button | MEDIUM | LOW | P1 |
| Draft / CI / approval indicators | HIGH | LOW | P1 |
| Nav badge: rate-limited count | MEDIUM | LOW | P2 |
| Merge readiness composite indicator | MEDIUM | LOW | P2 |
| Action card MR count badge | LOW | LOW | P2 |
| Renovate Dashboard section summary grid | LOW | LOW | P2 |
| Auto-discover Renovate Dashboard issue | LOW | MEDIUM | P3 |
| MR aging / staleness display | LOW | LOW | P3 |

**Priority key:**
- P1: Must have for v1.5.0 — delivers the core "monitor + act on Renovate + JIRA context" value loop
- P2: Add in v1.5.x once core loop is validated
- P3: Future consideration, not planned for v1.5

---

## Domain-Specific Complexity Notes

### Renovate Dashboard Checkbox Mechanism (HIGH complexity, HIGH importance)

The Dependency Dashboard issue body uses HTML comments as machine-readable metadata embedded in Markdown checkboxes. The format is:

```
- [ ] <!-- unlimit-branch=renovate/some-package-1.x -->Package upgrade description
- [x] <!-- unlimit-branch=renovate/other-package-2.x -->Another package (already unlocked)
```

Renovate's `parseDashboardIssue()` function reads the issue body and looks for `[x]` items via regex. To force-unlock a rate-limited MR, the app must:

1. `GET /projects/:id/issues?search=Dependency+Dashboard&author_username=<renovate-bot>` — find the issue IID
2. Read the current issue `description` field (the full markdown body)
3. Replace `- [ ] <!-- unlimit-branch=<target-branch>` with `- [x] <!-- unlimit-branch=<target-branch>`
4. `PUT /projects/:id/issues/:iid` with the updated `description`

**Critical caveat (confirmed by Renovate maintainers):** OSS Renovate only detects checkbox changes on its next scheduled run. There is no immediate feedback. The commercial Mend Renovate product supports webhooks for instant detection, but this app targets OSS Renovate. The UI must display: "Unlock queued. Renovate will process this on its next scheduled run."

**GitLab-specific issue:** There have been reports of Renovate resetting checked checkboxes back to unchecked if it happens to be running at the same moment the user checks a box (race condition during the same run). This is a known Renovate issue (#7071). Mitigation: inform users to check the box between runs, not while a run is in progress.

### GitLab MR Approval API — Extra Calls Required (MEDIUM complexity)

The `GET /projects/:id/merge_requests` list endpoint does NOT include approval state. A separate `GET /projects/:id/merge_requests/:iid/approvals` call is required per MR. With a typical load of 20-50 open MRs:

- 20-50 additional API calls per refresh cycle
- These share the same rate-limit budget as storage scanning (v1.4: 2000 req/10 min)
- Recommendation: fetch approval state lazily (on-demand per visible MR or via batched background refresh with backoff), not eagerly for all MRs on initial load

### JIRA Regex — Standard Pattern (LOW complexity)

JIRA issue key format is `[A-Z][A-Z0-9_]{1,9}-\d+` (e.g., `PROJ-123`, `MYAPP-4567`). Apply to:
- `source_branch` (e.g., `feature/PROJ-123-add-login`)
- `description` first 500 characters (avoid scanning huge descriptions)

The regex is case-sensitive (JIRA keys are uppercase by convention). Extract the first match. If `jiraBaseUrl` is configured, construct `${jiraBaseUrl}/browse/${key}` as the link URL.

---

## Integration with Existing Features

- **Backend proxy pattern** — All new GitLab API calls (MR list, MR approvals, issues API) follow the same server-side proxy pattern. The super-user token never reaches the client. New Fastify route handlers needed: `GET /api/mrs`, `GET /api/mrs/:projectId/:mrIid/approvals`, `GET /api/renovate/dashboard/:projectId`, `PUT /api/renovate/dashboard/:projectId/unlock`.
- **No changes to pipeline triggering** — Renovate trigger action reuses the existing `POST /api/actions/:id/trigger` endpoint. No new backend logic.
- **Rate-limit budget** — MR polling + approvals calls share the 2000 req/10 min GitLab token budget with v1.4 storage scanning. The polling interval for MRs should be configurable (default 60s) and should suspend during active artifact cleanup execution (same pattern as v1.4 storage scanner suspension).
- **Project configuration** — The existing project config in SQLite (project ID, GitLab URL) provides the project list for MR monitoring. New fields needed: `renovateBotUsername` (optional), `renovateDashboardIssueIid` (optional, discoverable), `jiraBaseUrl` (optional global setting).
- **Auth and permissions** — MR monitoring access follows the `mrMonitoringAllUsers` flag. The existing session-based auth middleware handles this. Admin users always have access (existing bypass model).
- **Navigation** — MR monitoring is a new top-nav item alongside the existing action dashboard. Does not replace or modify existing nav.

---

## Sources

- Renovate Dependency Dashboard docs: [Key Concepts — Dashboard](https://docs.renovatebot.com/key-concepts/dashboard/) — dashboard overview and approval workflow description
- Renovate source code: [dependency-dashboard.ts](https://github.com/renovatebot/renovate/blob/main/lib/workers/repository/dependency-dashboard.ts) — authoritative source for section headers, checkbox format (`<!-- unlimit-branch=... -->`), and `parseDashboardIssue()` regex patterns (HIGH confidence — direct source code inspection)
- Renovate GitHub discussion: [Dependency dashboard checkboxes not working on GitLab #29508](https://github.com/renovatebot/renovate/discussions/29508) — confirms OSS Renovate requires scheduled run to detect changes; commercial product has webhook support (HIGH confidence — maintainer-confirmed)
- Renovate GitHub issue: [Bot marks checkbox as incomplete when ticked during run #7071](https://github.com/renovatebot/renovate/issues/7071) — race condition when checking box during an active run (MEDIUM confidence — issue tracker)
- GitLab documentation: [Merge Requests API](https://docs.gitlab.com/api/merge_requests/) — `draft`, `head_pipeline`, `detailed_merge_status`, `web_url` fields; project and group MR list endpoints (HIGH confidence — official docs)
- GitLab documentation: [Merge Request Approvals API](https://docs.gitlab.com/api/merge_request_approvals/) — separate `/approvals` endpoint requirement, `approved`, `approvals_required`, `approved_by` fields (HIGH confidence — official docs)
- GitLab documentation: [Issues API](https://docs.gitlab.com/api/issues/) — `PUT /projects/:id/issues/:iid` with `description` field for checkbox editing (HIGH confidence — official docs)
- JIRA regex reference: [iHateRegex — Jira Ticket](https://ihateregex.io/expr/jira-ticket/) — standard `[A-Z][A-Z0-9_]*-\d+` pattern (HIGH confidence — widely-used standard)
- Project context: `.planning/PROJECT.md` — existing feature inventory, constraints, tech stack (HIGH confidence — project-authored)

---

*Feature research for: GitLab Helper v1.5 — Renovate Rate Limiting & MR Monitoring*
*Researched: 2026-03-27*
