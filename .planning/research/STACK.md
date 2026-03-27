# Technology Stack

**Project:** GitLab Helper
**Researched:** 2026-03-01 (v1.0) / 2026-03-02 (v1.1 addendum) / 2026-03-13 (v1.4 addendum) / 2026-03-27 (v1.5 addendum)

---

## v1.5 Addendum — Renovate Rate Limiting & MR Monitoring

This addendum covers only **new capabilities** for the v1.5 milestone. The full prior stack (Fastify v5, React 19, SQLite/WAL, Drizzle ORM, Tailwind CSS v4, shadcn/ui, SSE, GraphQL integration, session-based auth, Docker Compose, recharts, @tanstack/react-virtual, zustand, idb, graphql-request) is validated and unchanged.

### New Capabilities and Stack Changes

| Capability | Stack Change | New Dependencies |
|---|---|---|
| GitLab Issues API (read/edit Dependency Dashboard) | Add `put` method to `GitLabClient`; no new package | None |
| MR listing with CI/pipeline status | Extend `GitLabClient.get()` with typed responses; no new package | None |
| MR approval status | Use `detailed_merge_status` from MR list response (free-tier safe); separate approval call for Premium only | None |
| Renovate Dashboard parsing (section detection, checkbox state) | Inline regex + string parsing utility on backend | None |
| JIRA ticket reference extraction | Inline regex utility on frontend and/or backend | None |
| MR monitoring view (new nav section) | New React page + Zustand store + SSE or polling | None |

**Summary: Zero new npm packages required for v1.5.**

All new capabilities are implemented using existing tools: Node.js built-in `fetch` for GitLab REST calls, TypeScript for type-safe response modeling, and inline parsing utilities for both the Renovate dashboard format and JIRA ticket references.

---

## Capability 1: GitLab Issues API — Read and Edit Dependency Dashboard

### What Is Needed

The Renovate Dependency Dashboard lives as a GitLab issue in the project's issue tracker. To:
- **Read** the current rate-limiting state: `GET /projects/:id/issues/:issue_iid`
- **Force-unlock** a rate-limited MR (check the relevant checkbox): `PUT /projects/:id/issues/:issue_iid` with updated `description`

### GitLab REST API Endpoints

**Read issue:**
```
GET /api/v4/projects/:id/issues/:issue_iid
```
Returns `{ description: string, title: string, task_completion_status: { count, completed_count }, ... }`.
The `description` field contains the full Markdown source — checkboxes appear as `- [ ] ...` or `- [x] ...`.

**Edit issue:**
```
PUT /api/v4/projects/:id/issues/:issue_iid
Body: { "description": "<updated markdown string>" }
```
The `description` field accepts up to 1,048,576 characters. At least one parameter must be provided for the call to succeed.

### The Force-Unlock Mechanic

Renovate reads its Dependency Dashboard issue on each cycle. The checkbox format is:

```
- [ ] <!-- unlimit-branch=renovate/react-monorepo -->chore(deps): update react
```

When `[x]` is present (checked), Renovate processes that directive (unlimit the branch, create the MR, etc.). The app's job is:
1. Fetch the issue description
2. Find the relevant checkbox line matching `unlimit-branch=<branch-name>`
3. Toggle `[ ]` to `[x]` in the string
4. PUT the modified description back

This is pure string manipulation — no markdown parser is needed.

### Implementation: Extend GitLabClient

The existing `GitLabClient` has `get`, `post`, `delete`, and `graphql` methods but **no `put` method**. Add:

```typescript
async put<T>(path: string, body?: unknown): Promise<T> {
  const url = `${this.baseUrl}/api/v4${path}`;
  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'PRIVATE-TOKEN': this.token,
      'Content-Type': 'application/json',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new GitLabApiError(response.status, text);
  }
  return response.json() as Promise<T>;
}
```

This is the only code change required in the GitLab client layer. No new package.

### Renovate Dependency Dashboard — Section Structure

The Renovate bot generates issue bodies with consistent section headings (verified from Renovate source code `lib/workers/repository/dependency-dashboard.ts`):

| Section Heading | Meaning | Checkbox Directive |
|---|---|---|
| `## Rate-Limited` | Updates held by `prHourlyLimit`/`prConcurrentLimit` | `unlimit-branch=<name>` |
| `## Awaiting Schedule` | Updates blocked by schedule config | `unschedule-branch=<name>` |
| `## Pending Approval` | Require explicit approval before MR creation | `approve-branch=<name>` |
| `## Errored` | Failed update attempts | `retry-branch=<name>` |
| `## PR Edited (Blocked)` | Manually edited MRs Renovate won't rebase | `rebase-branch=<name>` |
| `## Open` | MRs already created | `rebase-branch=<name>` (optional rebase) |
| `## Open` (rate-limit all) | Creates all rate-limited PRs at once | `create-all-rate-limited-prs` |

The checkbox format is:
```
- [ ] <!-- unlimit-branch=renovate/some-package-1.2.3 -->chore(deps): update package to 1.2.3
```

Parsing approach: scan section lines between `## Rate-Limited` heading and the next `## ` heading. Extract branch names from the HTML comment inside each checkbox line.

### No Markdown Parser Needed

The description is raw Markdown. Parsing is done with string operations:
- Split on `\n`
- Find section boundaries by `line.startsWith('## ')`
- Extract checkbox state: `line.startsWith('- [x]')` vs `- [ ]`
- Extract directive: `line.match(/<!-- (.+?)-->/)`

This is approximately 40 lines of TypeScript. A dedicated Markdown parser (remark, marked) would add a ~50kB dependency for what is a structured format with fixed section patterns.

**Why not a Markdown parser:**

| Option | Why Not |
|---|---|
| `remark` + `remark-gfm` | ~50kB, adds AST traversal complexity; the Renovate format is a fixed template, not arbitrary Markdown |
| `marked` | Converts Markdown to HTML, not the right tool for extracting metadata from the source |
| `@textlint/markdown-to-ast` | AST-based; same over-engineering concern for a fixed-format scrape |

**Confidence: HIGH** — section headings verified from Renovate source code. Checkbox HTML comment format confirmed from community examples and bug reports.

---

## Capability 2: MR Listing with Status, CI, and Draft Info

### What Is Needed

A backend route proxies `GET /projects/:id/merge_requests` for each monitored project, collecting:
- MR title, author, created/updated timestamps, URL
- `draft` (boolean) — whether the MR is a draft
- `detailed_merge_status` — comprehensive merge readiness enum
- `head_pipeline` — CI pipeline status on the source branch
- `description` — raw text for JIRA reference extraction

### GitLab MR List API

```
GET /api/v4/projects/:id/merge_requests
  ?state=opened
  &scope=all
  &per_page=100
  &page=1
```

**Key response fields per MR:**

| Field | Type | Notes |
|---|---|---|
| `id` | integer | Global MR ID |
| `iid` | integer | Project-scoped IID (use for URLs and API calls) |
| `title` | string | MR title |
| `draft` | boolean | True if MR is a draft |
| `author.username` | string | Author's GitLab username |
| `description` | string | Full Markdown description |
| `detailed_merge_status` | string | Comprehensive merge readiness (see enum below) |
| `head_pipeline` | object or null | Latest pipeline on source branch; includes `status`, `id` |
| `web_url` | string | GitLab URL to the MR |
| `created_at` | ISO timestamp | MR creation time |
| `updated_at` | ISO timestamp | Last update time |

**`detailed_merge_status` enum values (verified from GitLab docs):**

| Value | Meaning |
|---|---|
| `mergeable` | Ready to merge |
| `checking` | GitLab is async-computing mergeability |
| `ci_must_pass` | CI pipeline has not passed |
| `ci_still_running` | CI pipeline is in progress |
| `draft_status` | MR is a draft |
| `conflict` | Branch has merge conflicts |
| `discussions_not_resolved` | Unresolved discussion threads |
| `approvals_syncing` | Approval state is being computed (Premium+) |
| `merge_request_blocked` | Blocked by another MR |

**`head_pipeline.status` values:** `created`, `waiting_for_resource`, `preparing`, `pending`, `running`, `success`, `failed`, `canceled`, `skipped`, `manual`, `scheduled`

**Draft filtering:** Pass `wip=yes` to return only draft MRs, or `wip=no` for non-draft. `wip=yes` on the URL filter; the `draft` field on each MR object is the authoritative boolean.

### Pagination

GitLab uses offset-based pagination via `page` and `per_page` (max 100). Response headers include `X-Total-Pages` and `X-Total`. For projects with >100 open MRs, the backend must page through all results.

The existing `GitLabClient.get()` handles individual API calls. A pagination helper (similar to the project-scanner pattern in v1.4) should be added as a utility function.

### No New Package

The existing `GitLabClient.get<T>()` with typed TypeScript interfaces is sufficient. Model the MR response shape with hand-written interfaces:

```typescript
interface GitLabMR {
  id: number;
  iid: number;
  title: string;
  draft: boolean;
  author: { username: string; name: string; avatar_url: string };
  description: string | null;
  detailed_merge_status: string;
  head_pipeline: { id: number; status: string; web_url: string } | null;
  web_url: string;
  created_at: string;
  updated_at: string;
}
```

**Confidence: HIGH** — fields verified from official GitLab API docs.

---

## Capability 3: MR Approval Status

### Free Tier vs. Premium Tier Reality

The GitLab Merge Request Approvals API (`GET /projects/:id/merge_requests/:iid/approvals`) is **Premium/Ultimate only** — it is not available on GitLab Community Edition or the Free self-managed tier.

This means the app **cannot reliably fetch formal approval counts** for all deployments.

### Recommended Approach: Degrade Gracefully

1. **Use `detailed_merge_status`** from the MR list response as the primary merge-readiness signal. The `mergeable` value means all configured requirements are met (including any CE-level optional approvals).

2. **Optionally call the approvals API** and display `approved_by` list if the call succeeds (200), and silently omit it if it fails with 403/404 (non-Premium instance).

```typescript
async function getMRApprovals(projectId: number, mrIid: number): Promise<ApprovalInfo | null> {
  try {
    return await gitlabClient.get<ApprovalInfo>(
      `/projects/${projectId}/merge_requests/${mrIid}/approvals`
    );
  } catch (err) {
    if (err instanceof GitLabApiError && (err.status === 403 || err.status === 404)) {
      return null; // not available on this tier
    }
    throw err;
  }
}
```

This avoids a mandatory N+1 call per MR on every load while still enriching the display when the API is available.

**Do not add `approvals_before_merge` dependency** — this field was deprecated in GitLab 16.0 and is scheduled for removal in API v5.

**Confidence: HIGH** — tier requirements confirmed from GitLab official docs; degradation pattern is standard for multi-tier GitLab deployments.

---

## Capability 4: Identifying Renovate MRs

### The Challenge

There is no explicit "is automated" flag in the GitLab MR API. Renovate MRs are identified by their author username.

### How Renovate Authenticates on GitLab

Renovate on GitLab uses either:
- A personal access token (PAT) for a dedicated account — username is whatever that account is named (common: `renovate-bot`, `renovate.bot`, `renovatebot`, or a company-specific name)
- A Project Access Token or Group Access Token — GitLab auto-generates a bot account name (e.g., `project_12345_bot_abc123`)

**There is no universal default Renovate username.** The Renovate docs explicitly state that with access tokens, the bot identity depends on the token configuration.

### Recommended Approach: Configurable Username Pattern

The admin configures a list of "automated bot usernames" in the app config (`config.yaml`). The MR monitoring feature uses this to classify MRs:

```yaml
mr_monitoring:
  renovate_bot_usernames:
    - "renovate-bot"
    - "renovate.bot"
```

If the list is empty or absent, the feature shows all MRs ungrouped.

This is a config value — no API call, no heuristic, no library.

**Alternative heuristic (not recommended as primary):** Check if the MR title matches `^(chore|fix|build)\(deps\):` (Renovate's default commit message format). Fragile — custom `commitMessagePrefix` breaks it. Use only as a fallback UI hint, not as the classification engine.

**Confidence: HIGH** — Renovate docs confirm no universal default username; configurable list is the correct pattern.

---

## Capability 5: JIRA Ticket Reference Extraction

### Requirement

For non-Renovate MRs, extract JIRA ticket references from the MR description and display them as links.

### JIRA Key Format

JIRA issue keys follow the format `[A-Z]+-[0-9]+`: one or more uppercase letters, a dash, one or more digits. Examples: `PROJ-1234`, `INFRA-56`, `AB-7`.

### Extraction Regex

```typescript
const JIRA_KEY_PATTERN = /\b([A-Z][A-Z0-9]+-[0-9]+)\b/g;

function extractJiraReferences(text: string): string[] {
  return [...text.matchAll(JIRA_KEY_PATTERN)].map(m => m[1]);
}
```

The `\b` word boundaries prevent false-positive matching inside longer strings (e.g., `FOO-BAR-123` only matches if it's a valid key).

**Known false positive:** Project codes like `CI-CD` could match if there happened to be a numeric suffix. Acceptable for this use case — users can see the extracted key and verify.

### Where Extraction Runs

Run on the **backend** in the MR aggregation route, not in the browser. The raw description text from the GitLab API is processed server-side; the frontend receives a pre-computed `jiraKeys: string[]` array. This keeps the frontend simple and avoids sending full MR descriptions to the browser.

### JIRA URL Construction

JIRA ticket URLs follow: `https://<jira-host>/browse/<KEY>`. The JIRA host needs to be configurable:

```yaml
mr_monitoring:
  jira_base_url: "https://jira.company.com"
```

If `jira_base_url` is not configured, display the key as plain text (no link).

### No New Package

The regex is ~3 lines. No dedicated JIRA parsing library exists that would add value at this scale.

**Confidence: HIGH** — JIRA key format is a well-defined standard. Regex pattern is widely used and confirmed by Atlassian's own documentation examples.

---

## Capability 6: MR Monitoring View (Frontend)

### New Frontend Route and State

The MR monitoring view is a new top-level navigation item. It needs:
- A new page component at `frontend/src/pages/MRMonitoring.tsx`
- A new Zustand store `mrMonitoringStore` for MR list state, loading state, and filter state
- A polling mechanism (interval-based, similar to `instanceHealthStore`) — **not SSE** (MR state changes are low-frequency; SSE overhead is not justified)

### Polling vs SSE

| Approach | When Appropriate | For MR Monitoring |
|---|---|---|
| SSE | High-frequency events, server pushes changes proactively | Overkill — MR state changes happen at human timescales (approvals, CI completions) |
| Polling | Periodic checks acceptable, client controls cadence | Correct — 30-60 second poll interval is sufficient |
| WebSocket | Bidirectional, truly real-time | Not needed |

The existing `instanceHealthStore` pattern (polling with start/stop lifecycle) is the reference implementation for the `mrMonitoringStore`.

### Filter and Grouping State

The view needs client-side filtering by:
- Project (all vs. specific project)
- Type (all / Renovate / non-Renovate)
- Draft status (include / exclude drafts)

This is UI state — managed in the Zustand store's slice alongside the MR data. No router query params needed (this is a dashboard view, not a deep-linkable search page).

### No New Frontend Library

The existing shadcn/ui components (Table, Badge, Tooltip, Select), Tailwind CSS, Zustand, and React Router cover the full MR monitoring UI. Specifically:
- MR list: `Table` from shadcn/ui (not virtualized — open MR counts are typically < 200)
- CI status badges: `Badge` component with color mapping from `head_pipeline.status`
- JIRA links: standard `<a>` tags
- Draft indicator: `Badge` variant or icon from lucide-react (already in project)

**Virtual scrolling (@tanstack/react-virtual) is not needed** — the Artifact Explorer needed virtualization for thousands of rows. Open MR counts are bounded at < 200 for the target team size.

**Confidence: HIGH** — all components are present in the existing stack.

---

## What NOT to Add for v1.5

| Do Not Add | Why | Use Instead |
|---|---|---|
| `remark` / `marked` / any Markdown parser | Renovate dashboard is a fixed-format template; string splitting on `## ` headings and `- [ ]` patterns is 40 lines | Inline string parsing utilities |
| `@octokit/rest` or any GitLab SDK | The existing `GitLabClient` with typed `get`/`post`/`put` methods is sufficient; a full SDK adds 500+ kB and opinionated abstractions over what is a simple REST proxy | Extend `GitLabClient.put()` |
| `jira.js` or any JIRA client library | JIRA ticket extraction is a single regex; display is a constructed URL — no JIRA API calls are needed | Inline regex |
| SSE for MR status | MR state changes are low-frequency human-scale events; 30s polling is sufficient and simpler | `setInterval` polling in Zustand store |
| GitLab webhooks | Would require exposing a public endpoint to GitLab; contradicts the single-VM isolated deployment model | Polling |
| TanStack Query for MR data | Already using Zustand stores for all shared async state in this app (instanceHealthStore, cleanupStore pattern) | Zustand store + polling |
| GraphQL for MR listing | GitLab's REST MR API returns all needed fields; GraphQL would require building queries and type-gen for marginal gain | `GitLabClient.get()` REST |
| `axios` or `node-fetch` | Node.js 18+ built-in `fetch` (undici) already used throughout the backend | Existing `fetch` |

---

## Integration Points with Existing Architecture

| New Feature | Integrates With | Integration Pattern |
|---|---|---|
| Dependency Dashboard editing | `GitLabClient` (add `put` method) | New backend route `/api/renovate/projects/:id/dashboard` |
| MR listing | `GitLabClient.get()` with pagination helper | New backend routes under `/api/mr-monitoring/` |
| MR monitoring state | Existing Zustand store pattern | New `mrMonitoringStore` following `instanceHealthStore` shape |
| Bot username identification | `config.yaml` + existing config loader | Add `mr_monitoring` section to config schema |
| JIRA URL construction | `config.yaml` + existing config loader | `jira_base_url` in `mr_monitoring` config section |
| Non-admin access | Existing session auth + access control | Configurable flag `mr_monitoring.allow_non_admin: true` |

---

## Version Compatibility (v1.5 — No New Packages)

No new packages means no new compatibility concerns. Existing package compatibility table from v1.4 is unchanged.

The only code additions are:
1. `GitLabClient.put<T>()` — extends existing class
2. New TypeScript interfaces for GitLab MR and Issue API responses
3. New parsing utilities (inline — no dependencies)
4. New Fastify routes under `/api/mr-monitoring/` and `/api/renovate/`
5. New frontend page and Zustand store

---

## Sources (v1.5)

- GitLab Issues REST API docs (read + edit): https://docs.gitlab.com/api/issues/ (HIGH confidence — official docs)
  - `GET /projects/:id/issues/:issue_iid` returns `description` as raw Markdown
  - `PUT /projects/:id/issues/:issue_iid` accepts `description` string up to 1,048,576 chars
- GitLab Merge Requests REST API: https://docs.gitlab.com/api/merge_requests/ (HIGH confidence — official docs)
  - `draft` field confirmed as boolean
  - `detailed_merge_status` enum values verified
  - `head_pipeline` included conditionally based on project pipeline visibility permissions
  - `wip=yes/no` filter parameter confirmed
  - Pagination via `page` + `per_page` (max 100)
- GitLab MR Approvals API tier: https://docs.gitlab.com/api/merge_request_approvals/ (HIGH confidence — official docs)
  - Confirmed Premium/Ultimate only; CE/Free tier does not have the API
- Renovate Dependency Dashboard source code: https://github.com/renovatebot/renovate/blob/main/lib/workers/repository/dependency-dashboard.ts (HIGH confidence — official source)
  - Section headings verified: `## Rate-Limited`, `## Awaiting Schedule`, `## Pending Approval`, `## Errored`, `## PR Edited (Blocked)`, `## Open`
  - Checkbox directive format: `<!-- unlimit-branch=name -->`, `<!-- unschedule-branch=name -->`, `<!-- retry-branch=name -->`, `<!-- rebase-branch=name -->`, `<!-- approve-branch=name -->`
- Renovate GitLab platform docs: https://docs.renovatebot.com/modules/platform/gitlab/ (HIGH confidence — official docs)
  - No universal default bot username; depends on token type
- JIRA issue key format: https://support.atlassian.com/jira/ regex `[A-Z]+-[0-9]+` (HIGH confidence — Atlassian standard)
- GitLab MR approvals on CE/Free: https://www.w3tutorials.net/blog/merge-request-approvals-in-gitlab-ce/ (MEDIUM confidence — community article, consistent with official docs)

---

*Stack research for: GitLab Helper v1.5 milestone (Renovate rate limiting, MR monitoring, JIRA references)*
*Researched: 2026-03-27*

---

## v1.4 Addendum — GitLab Instance Monitoring & Artifact Cleanup

This addendum covers only **new capabilities** for the v1.4 milestone. The full prior stack (Fastify v5, React 19, SQLite/WAL, Drizzle ORM, Tailwind CSS v4, shadcn/ui, Docker Compose, nginx, SSE, LDAP/AD auth, session-based auth, cursor pagination, Vite, vite-plugin-pwa) is validated and unchanged.

### New Capabilities and Stack Changes

| Capability | Stack Change | New Dependencies |
|---|---|---|
| Storage charts (donut + bar) | Add recharts via shadcn/ui chart component | `recharts` |
| Artifact virtual scrolling | Add headless virtual list | `@tanstack/react-virtual` |
| Client-side state (Zustand stores) | Add Zustand for cross-component cleanup state | `zustand` |
| Cleanup history (local-first) | Add IndexedDB wrapper | `idb` |
| GitLab GraphQL mutations | Add minimal GraphQL HTTP client | `graphql-request` |
| CSV export | No new package — use built-in `Blob` + `URL.createObjectURL` | None |
| Rate limiting / backoff | No new package — implement custom async utility with `p-limit` (already transitive) | None |
| Backend GitLab REST proxy | No new package — use Fastify's built-in `fetch` (undici) | None |

**Summary: 5 new frontend npm packages for v1.4.**

---

## Capability 1: Storage Charts

### Requirement

Two chart types are needed:
- **Donut chart** on the Overview dashboard: storage breakdown by type (job_artifacts, repository, LFS, packages, etc.)
- **Horizontal bar chart** on the Overview dashboard: top 10 projects by artifact size, clickable bars

### Recommended: shadcn/ui Chart component + recharts

shadcn/ui has a first-class `Chart` component set (ChartContainer, ChartTooltip, ChartConfig) that wraps Recharts with Tailwind-aware theming. Since this project already uses shadcn/ui, this is the natural fit — the styling tokens, color palette, and component conventions are already consistent.

Recharts supports both PieChart (donut via `innerRadius` prop) and BarChart with horizontal layout natively.

**Current versions (verified 2026-03-13):**
- `recharts`: 3.8.0 — supports React 19 (confirmed by maintainers; v3 rewrote state management for compatibility)
- shadcn/ui chart PR #8486 updated chart.tsx to recharts v3

**Why not alternatives:**

| Alternative | Why Not |
|---|---|
| visx (Airbnb) | D3 primitives, high implementation effort; better for bespoke interactive charts, not admin dashboards |
| chart.js via react-chartjs-2 | Canvas-based (not SVG), harder to make accessible and Tailwind-themed; not integrated into shadcn/ui |
| nivo | Beautiful but heavy (~100kB); requires separate theming from shadcn/ui tokens |

**Install (frontend):**
```bash
npm install recharts
```

shadcn/ui chart component is copy-pasted via the shadcn CLI (not a package import), so no additional install is needed for the wrapper layer:
```bash
npx shadcn@latest add chart
```

**Confidence: HIGH** — recharts v3 + shadcn/ui chart component is the officially documented integration path.

---

## Capability 2: Artifact Virtual Scrolling

### Requirement

The Artifact Explorer needs a virtual-scrolled table for projects with thousands of jobs. Items have variable row height (some rows show error state or lock indicators). Rows must support checkbox selection.

### Recommended: @tanstack/react-virtual

**Current version: 3.13.22** (published 2026-03-12, very actively maintained)

`@tanstack/react-virtual` is headless — it provides virtualizer logic and exposes `getVirtualItems()` with absolute positioning. The table markup, checkboxes, and styling stay in full control of the component, which integrates cleanly with Tailwind CSS v4 and shadcn/ui Table patterns.

**Why not react-virtuoso:**

| Criterion | @tanstack/react-virtual | react-virtuoso |
|---|---|---|
| Control over markup | Full (headless) | Partial (provides its own DOM structure) |
| Integration with shadcn/ui Table | Clean — slots into existing table | Needs wrapping workarounds |
| React 19 compatibility | Works; note: set `useFlushSync: false` to suppress console warnings | Not verified for React 19 |
| Bundle size | ~5kB | ~25kB |
| Variable row heights | Supported via `measureElement` | Built-in but less controllable |

**React 19 note:** When using `useVirtualizer` in React 19, pass `useFlushSync: false` option to avoid a harmless console warning about `flushSync` being called inside a lifecycle. The virtualizer works correctly either way.

**Install (frontend):**
```bash
npm install @tanstack/react-virtual
```

**Confidence: HIGH** — official TanStack docs confirm React 19 compatibility; version verified via npm.

---

## Capability 3: Zustand for Cross-Component State

### Requirement

Two Zustand stores are needed:
- `instanceHealthStore` — holds storage breakdown, Sidekiq health, scan timestamp, `isScanning` flag. Consumed by the persistent HealthBar strip and the Overview dashboard simultaneously.
- `cleanupStore` — holds the full cleanup lifecycle state machine (`phase`, `selected`, `progress`, `verification`). Must persist active operation across navigation (user leaves Artifact Explorer during cleanup — operation continues, HealthBar shows progress).

### Why Zustand (not React Context)

React Context works for passing data down a tree but is not designed for:
- State that outlives component mount/unmount (navigation away from Artifact Explorer during active cleanup)
- Subscriptions from spatially distant components (HealthBar lives at layout level; CleanupStore updated from a nested admin route)
- Fine-grained re-render control (only components subscribed to specific slices re-render)

The spec explicitly calls out Zustand for both stores. The stores also match the documented Zustand pattern exactly: actions + slices.

**Current version: 5.0.11** — released 2026-02-01. Built on `useSyncExternalStore` (React 18+), compatible with React 19's concurrent rendering.

**Why not alternatives:**

| Alternative | Why Not |
|---|---|
| Jotai | Atom-based, better for unrelated independent pieces of state; less natural for a state machine with many related fields |
| Redux Toolkit | Overkill — too much boilerplate for two stores in a single-admin tool |
| React Context | Re-renders entire tree on any change; cannot survive navigation without hoisting to root, which pollutes layout |
| Valtio | Proxy-based; good alternative, but Zustand has better TypeScript patterns for the state-machine shape needed |

**Persist middleware:** Zustand's built-in `persist` middleware (from `zustand/middleware`) handles `cleanupStore` persistence to `sessionStorage` for tab-survival of active operations. No extra package.

**Install (frontend):**
```bash
npm install zustand
```

**Confidence: HIGH** — version and React 19 compatibility verified via npm and official GitHub releases.

---

## Capability 4: IndexedDB for Cleanup History

### Requirement

Cleanup history is an append-only log of completed operations with structured data (timestamps, project, artifact counts, size before/after, verification status). It must:
- Survive page reloads and browser restarts (localStorage is ~5MB; history could grow large)
- Support retrieval in reverse-chronological order
- Be clearable or exportable

### Recommended: idb

`idb` (by Jake Archibald) is the standard minimal IndexedDB promise wrapper. 1.19kB brotli'd. No React coupling — pure IndexedDB with promises. No opinions on schema or queries. Exactly what's needed for a simple append-only log with one object store.

**Current version: 8.0.3**

**Why not alternatives:**

| Alternative | Why Not |
|---|---|
| Raw IndexedDB API | Verbose callback-based API; error handling is error-prone; `idb` is the standard thin wrapper |
| Dexie.js | Full ORM with reactive queries, migrations, hooks — heavily over-engineered for an append-only history log |
| localForage | Multiple storage backends abstracted (localStorage → IndexedDB); useful for offline-first apps, unnecessary complexity here |
| idb-keyval | Even simpler key-value only; doesn't support indexes or structured queries needed for sorting/filtering history |

**Install (frontend):**
```bash
npm install idb
```

**Confidence: HIGH** — `idb` is the authoritative minimal IndexedDB wrapper, maintained by the original spec contributor.

---

## Capability 5: GitLab GraphQL Client

### Requirement

The backend needs to:
1. Forward GraphQL queries from the frontend to GitLab's `/api/graphql` endpoint (proxying, injecting the admin token server-side)
2. Execute `bulkDestroyJobArtifacts` mutations in batches from the backend

The GraphQL interaction pattern is simple: POST to a fixed URL with a query string, variables, and an auth header. No schema introspection, no normalized caching, no subscriptions.

### Recommended: graphql-request (backend only)

`graphql-request` is the minimal GraphQL HTTP client: sends a POST with `{ query, variables }` and returns parsed JSON. No client-side cache, no reactive state, no React coupling. Perfect for a Fastify service layer making outbound calls to GitLab.

**Current version: 7.4.0** (last published 3 months ago, stable)

**Why not alternatives:**

| Alternative | Why Not |
|---|---|
| Apollo Client | Full client-side cache, reactive queries, subscriptions — massively over-engineered for server-side proxy calls in Fastify |
| urql | Better suited for browser-side reactive queries; React coupling makes it odd in a Fastify service |
| Raw `fetch` | Valid alternative (GitLab GraphQL is just a POST). `graphql-request` adds typed query helpers and error handling. For batched mutations where error handling matters, the typed wrapper reduces boilerplate |
| Mercurius | Server-side GraphQL framework for Fastify — wrong direction; we're a GraphQL consumer, not a server |

**Why graphql-request lives in the backend, not the frontend:**

The GitLab API token must never be exposed to the browser. All GraphQL calls to GitLab are proxied through Fastify routes. The frontend only calls `/api/*` on the local backend. The frontend has no direct dependency on any GraphQL client.

**Install (backend):**
```bash
npm install graphql-request
```

**Confidence: MEDIUM** — version confirmed via npm search results. `graphql-request` is the well-established choice for server-side minimal GraphQL; the alternative of raw `fetch` is viable but adds boilerplate for error handling across 20-artifact batch mutations.

---

## Capability 6: CSV Export

### Requirement

Export the selected artifact list before deletion as a CSV file (job ID, artifact name, size, created date, pipeline ref).

### Recommended: No new package

Browser-native `Blob` API with `URL.createObjectURL()` is sufficient for client-side CSV generation. The dataset is bounded (thousands of rows at most) — no streaming library is needed.

```typescript
function exportCsv(rows: ArtifactRow[], filename: string): void {
  const header = 'job_id,artifact_name,size_bytes,created_at,ref\n';
  const body = rows.map(r =>
    `${r.jobId},${r.name},${r.sizeBytes},${r.createdAt},${r.ref}`
  ).join('\n');
  const blob = new Blob([header + body], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
```

**Confidence: HIGH** — browser built-in, no version concerns.

---

## Capability 7: Rate Limiting and Batch Backoff

### Requirement

The `CleanupExecutor` dispatches `bulkDestroyJobArtifacts` mutations in batches of 20. It needs:
- Inter-batch delay (configurable, default 500ms)
- Exponential backoff on 429 responses (respect `Retry-After` header if present)
- Concurrency limit of 1 (batches are sequential, not parallel)

### Recommended: Implement as a small custom utility — no new package

The cleanup executor is a simple sequential loop with `await sleep(delay)` between iterations. Backoff on 429 is a straightforward conditional that doubles the delay. This is ~30 lines of TypeScript and does not justify adding `p-retry` or `p-ratelimit`.

```typescript
async function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function withBackoff<T>(
  fn: () => Promise<T>,
  options: { maxRetries: number; baseDelayMs: number }
): Promise<T> {
  let delay = options.baseDelayMs;
  for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt === options.maxRetries) throw err;
      if (isRateLimitError(err)) {
        const retryAfter = extractRetryAfter(err) ?? delay;
        await sleep(retryAfter);
        delay = Math.min(delay * 2, 30_000); // cap at 30s
      } else {
        throw err; // non-rate-limit errors propagate immediately
      }
    }
  }
  throw new Error('unreachable');
}
```

**Why not p-retry or p-ratelimit:**
- `p-retry` is general-purpose retry for any error; the cleanup executor only retries on 429, not on other errors (those are logged and skipped)
- `p-ratelimit` is for sustained API rate limiting with tokens-per-interval; the use case here is simpler: sequential batches with delay
- Both packages are 15-30 lines of utility code; adding them as dependencies creates audit surface and version pinning overhead for no net benefit at this scale

**Confidence: HIGH** — standard pattern, no library needed.

---

## Capability 8: Backend GitLab REST Polling

### Requirement

Backend routes for:
- `GET /api/v4/application/statistics` — instance stats
- `GET /api/v4/projects?statistics=true&per_page=100` — paginated project scan
- `GET /api/v4/sidekiq/compound_metrics` — Sidekiq health
- `GET /api/v4/projects/:id/jobs?per_page=100` — artifact job listing

These are outbound HTTP calls from Fastify to the GitLab instance.

### Recommended: Node.js built-in `fetch` (undici)

Fastify v5 runs on Node.js 18+ where `fetch` is built-in (via undici). No new HTTP client package is needed. The existing codebase already makes outbound calls to GitLab's REST API using the same pattern.

For paginated scanning (projects with 1000+ repos), the backend paginates using GitLab's `X-Next-Page` header or keyset pagination, accumulating results and streaming progress to the frontend via SSE.

**Confidence: HIGH** — no new package; existing pattern in codebase.

---

## What NOT to Add for v1.4

| Do Not Add | Why | Use Instead |
|---|---|---|
| Apollo Client | Full reactive cache + React coupling; massively over-engineered for proxied backend calls | `graphql-request` in backend service layer |
| Dexie.js | ORM-level abstraction for IndexedDB; overkill for an append-only audit log | `idb` (1.19kB) |
| react-window or react-virtualized | Older virtual scroll libraries; react-window is unmaintained | `@tanstack/react-virtual` |
| react-virtuoso | More features but heavier and ties to its own DOM structure | `@tanstack/react-virtual` (headless) |
| D3 directly | Low-level primitive; requires wrapping for React compatibility | recharts (D3-backed, React-native API) |
| chart.js / react-chartjs-2 | Canvas-based; not compatible with Tailwind SVG theming; not integrated with shadcn/ui | recharts via shadcn/ui chart |
| nivo | Heavy (~100kB), separate theming system from Tailwind | recharts via shadcn/ui chart |
| p-retry / p-ratelimit | 30 lines of custom utility code covers the use case exactly | Inline `withBackoff` utility |
| TanStack Query (React Query) | Server state management with caching; introduces a new mental model for what are periodic polling calls with Zustand | Zustand stores + `useEffect` polling hooks |
| Any GraphQL code generation (graphql-codegen) | Requires maintaining schema files and CI step; overkill for 3 queries and 1 mutation | Typed interfaces hand-written in TypeScript |

---

## Version Compatibility

| Package | Version | React Peer | Notes |
|---|---|---|---|
| `recharts` | 3.8.0 | 18, 19 | v3 rewrote for React 19 compatibility; match `react-is` version if issues arise |
| `@tanstack/react-virtual` | 3.13.22 | 18, 19 | Pass `useFlushSync: false` to suppress console warning in React 19 |
| `zustand` | 5.0.11 | 18, 19 | Uses `useSyncExternalStore`; compatible with concurrent rendering |
| `idb` | 8.0.3 | N/A (browser API) | No React dependency; pure IndexedDB promises |
| `graphql-request` | 7.4.0 | N/A (backend) | Node.js / browser fetch; TypeScript types included |

---

## Installation Summary

**Frontend (add to `frontend/package.json`):**
```bash
npm install recharts @tanstack/react-virtual zustand idb
```

**shadcn/ui chart component (copy-paste, not a package import):**
```bash
npx shadcn@latest add chart
```

**Backend (add to `backend/package.json`):**
```bash
npm install graphql-request
```

---

## Sources

- recharts npm: https://www.npmjs.com/package/recharts — version 3.8.0, React 19 compatibility (MEDIUM confidence via search; HIGH confidence via GitHub issue #4558 discussion)
- recharts/recharts React 19 support: https://github.com/recharts/recharts/issues/4558 (MEDIUM confidence — community confirmation)
- shadcn/ui chart component docs: https://ui.shadcn.com/docs/components/chart (HIGH confidence — official docs)
- shadcn/ui recharts v3 PR: https://github.com/shadcn-ui/ui/pull/8486 (HIGH confidence — official PR)
- @tanstack/react-virtual npm: https://www.npmjs.com/package/@tanstack/react-virtual — version 3.13.22 (HIGH confidence)
- TanStack Virtual React 19 issue: https://github.com/TanStack/virtual/issues/743 (MEDIUM confidence — community report)
- zustand GitHub releases: https://github.com/pmndrs/zustand/releases — version 5.0.11 (HIGH confidence — official releases)
- idb npm: https://www.npmjs.com/package/idb — version 8.0.3 (HIGH confidence)
- idb GitHub: https://github.com/jakearchibald/idb (HIGH confidence — official repo)
- graphql-request npm: https://www.npmjs.com/package/graphql-request — version 7.4.0 (HIGH confidence)
- GitLab bulkDestroyJobArtifacts mutation: https://docs.gitlab.com/api/graphql/reference/ (MEDIUM confidence — docs; limit of 20 confirmed via community usage)

---

## v1.1 Addendum — What's New and Why

This addendum covers only the **three new capabilities** in the active milestone. The full v1.0 stack (Fastify v5, React 19, SQLite/WAL, Drizzle ORM, Tailwind CSS v4, shadcn/ui, Docker Compose, nginx, SSE, LDAP/AD auth, session-based auth, cursor pagination) is validated and unchanged.

### New Capabilities Required

| Capability | Stack Change | New Dependencies |
|---|---|---|
| Admin permission bypass | Logic change in existing middleware + query | None |
| Distributable deployment ZIP | Bash generator script | None (uses `zip` CLI, standard on macOS/Linux) |
| Build-time version injection | Vite `define` + Node `child_process.execSync` | None (built-in to Node and Vite) |

**Summary: Zero new npm packages required for v1.1.**

---

## Capability 1 (v1.1): Admin Permission Bypass

### What the Code Currently Does

`/api/actions` (GET) queries `user_action_permissions` with an INNER JOIN — it only returns actions the user has an explicit row for. The trigger route (`POST /:id/trigger`) similarly checks `user_action_permissions` for a matching row before proceeding. Admin users have no bypass; they must manually grant themselves every permission.

```typescript
// Current: actions.ts — requires explicit permission row
const permitted = db
  .select(...)
  .from(actions)
  .innerJoin(
    userActionPermissions,
    and(eq(userActionPermissions.action_id, actions.id), eq(userActionPermissions.user_id, userId))
  )
  .where(eq(actions.is_active, 1))
  .all();
```

### Recommended Approach: Conditional Query in Service Layer

Use the session's `is_admin` flag (already stored in `request.session.is_admin`) to branch at the query level. No schema changes, no new middleware, no new tables.

**For GET /api/actions:**

```typescript
const userId = request.session.user_id;
const isAdmin = Boolean(request.session.is_admin);

const permitted = isAdmin
  ? db.select(...).from(actions).where(eq(actions.is_active, 1)).all()
  : db.select(...).from(actions)
      .innerJoin(userActionPermissions, and(...))
      .where(eq(actions.is_active, 1)).all();
```

**For POST /:id/trigger:**

```typescript
const isAdmin = Boolean(request.session.is_admin);

if (!isAdmin) {
  const permission = db.select().from(userActionPermissions)
    .where(and(eq(userActionPermissions.user_id, userId), eq(userActionPermissions.action_id, actionId)))
    .get();
  if (!permission) return reply.status(403).send({ error: 'Forbidden' });
}
```

### Why Not Alternative Approaches

| Alternative | Why Not |
|---|---|
| Add `admin_bypass` column to `user_action_permissions` | Unnecessary complexity — admin bypass is a role property, not a permission row |
| Create a virtual "all-actions" permission on login | Pollutes the permissions table with synthetic data that must be maintained |
| New middleware layer | Overkill — two query branches in the existing handler is sufficient |
| New DB trigger or view | SQLite views don't reduce application logic; triggers can't branch on session state |

### SSE Stream: Admin Already Has Implicit Bypass

The SSE `/api/actions/stream` already has admin bypass logic:

```typescript
// actions.ts line 145-158 — already correct
const isAdmin = Boolean(request.session.is_admin);
if (isAdmin) {
  permittedActionIds = new Set<number>();  // empty set; broadcastStatusUpdate checks isAdmin flag
} else {
  // load from user_action_permissions
}
const client: SseClient = { send: sender, isAdmin, permittedActionIds };
```

This pattern is the reference implementation. The GET and trigger routes need to match this existing pattern.

### Confidence: HIGH

This is a pure logic change using existing session data and existing Drizzle ORM queries. No external dependencies involved.

---

## Capability 2 (v1.1): Distributable Deployment ZIP

### What "Distributable" Means

A ZIP that an operator can download and run on a fresh VM with only Docker Compose installed. The ZIP contains:

- `docker-compose.yml` (production variant — no test LDAP service)
- `config.yaml.example` (rename to `config.yaml` and fill in)
- `secrets/` directory skeleton (`.gitkeep`, README explaining what goes where)
- `.env.example`
- `README.md` or `DEPLOY.md` with minimal setup instructions

The ZIP does **not** contain source code, `node_modules/`, built assets, or the `ldap/` test service.

### Recommended Approach: Bash Generator Script

A shell script at `scripts/build-deployment-zip.sh` that:

1. Accepts arguments: `--port` (default: `80`) and `--image-tag` (default: `latest`) and optionally `--registry` (default: empty, uses Docker Hub)
2. Generates a production `docker-compose.yml` with the provided port and image references using `sed` or heredoc substitution
3. Assembles the ZIP with `zip` or `tar`
4. Outputs to `dist/gitlab-helper-deployment-<version>.zip`

**Why bash and not Node.js:**

- The operator running this script has no Node.js required — bash is available everywhere Docker Compose is used
- The script is a build/release tool, not application code — it belongs to the dev/CI context
- No dependencies to install or version-pin

**Why zip over tar.gz:**

- ZIP is universally extractable on Windows, macOS, Linux without additional tools
- Operators on Windows can use the built-in File Explorer to unzip

### No New npm Dependencies

`zip` is available on macOS (built-in), Ubuntu/Debian (`apt-get install zip`), and Alpine (`apk add zip`). For CI (GitHub Actions, GitLab CI), it is pre-installed on all major runner images.

### Confidence: HIGH

Standard bash + zip pattern. No research uncertainty.

---

## Capability 3 (v1.1): Build-Time Version Injection

### Requirement

Display in the app footer the current version: git tag (e.g. `v1.1.0`) for tagged commits, or tag+short SHA (e.g. `v1.0.0-g3a4b5c1`) for untagged commits. This is a display-only feature — no backend API call, no database involvement.

### Recommended Approach: Vite `define` + `child_process.execSync`

Inject the version string at build time via Vite's `define` config option. This replaces the identifier `__APP_VERSION__` globally in the compiled bundle with the actual string value. No runtime fetch, no environment variable file, no backend route.

**vite.config.ts change:**

```typescript
import { execSync } from 'child_process';

function getAppVersion(): string {
  try {
    return execSync('git describe --tags --always --dirty', { encoding: 'utf-8' }).trim();
  } catch {
    return 'dev';
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(getAppVersion()),
  },
  // ... rest of config unchanged
});
```

### Why Not Alternatives

| Alternative | Why Not |
|---|---|
| `VITE_APP_VERSION` env var in `.env` | Requires someone to manually update `.env` before each build. Error-prone. |
| `vite-plugin-package-version` | Reads from `package.json` version, which is `0.0.0`. Would require syncing package version with git tags — extra maintenance. The plugin is also an unnecessary dependency when `execSync` is two lines. |
| Backend API endpoint (`/api/version`) | Requires a network round-trip on every page load just to show a static string. Adds a route, adds a React query, adds latency. The string is known at build time — inject it there. |
| `vite-plugin-git-revision` | Introduces a dependency for what is a 5-line `execSync` call. Adds a package to maintain and audit. |

### Confidence: HIGH

Vite `define` is a stable, documented feature (not experimental). `execSync` is Node.js built-in. The pattern is widely used and confirmed by Vite official docs and multiple community sources.

---

## What NOT to Add for v1.1

| Do Not Add | Why |
|---|---|
| Any npm package for version injection | `execSync` + `define` is two lines; all proposed packages add dependency overhead with no benefit at this scale |
| Role-based access control library (`casl`, `accesscontrol`) | Admin bypass is a single `is_admin` boolean check — not a policy engine problem |
| Separate `docker-compose.prod.yml` maintained in source | Distributable ZIP generates its production compose from the script, not from a tracked file. A committed `prod` override creates drift and confusion. |
| Email/notification on deployment | Out of scope; adds SMTP config complexity |
| A `/api/version` backend route | Version is a build-time constant, not runtime data |
| `archiver` npm package for ZIP creation | The ZIP is created by the bash generator script outside Node.js; no Node package is involved |

---

## v1.0 Stack (Reference — Unchanged)

The following is unchanged from v1.0 and does not need re-validation:

| Technology | Version | Purpose |
|---|---|---|
| Fastify | 5.7.x | HTTP server |
| React | 19.x | Frontend UI |
| Vite | 7.x | Build tool |
| TypeScript | 5.9.x | Type safety |
| better-sqlite3 | 12.6.x | Database |
| Drizzle ORM | 0.45.x | Query builder |
| Tailwind CSS | 4.x | Styling |
| shadcn/ui | CLI-based | Components |
| vite-plugin-pwa | 1.2.x | PWA |
| @fastify/session | 11.x | Sessions |
| @fastify/cookie | 11.x | Cookie parsing |
| ldapts | 8.1.x | LDAP/AD auth |
| argon2 | 0.44.x | Password hashing |
| zod | 4.x | Validation |
| Docker Compose | v2.x | Deployment |

---

## Sources (v1.1)

- Vite `define` config option: https://vite.dev/guide/env-and-mode (HIGH confidence — official Vite docs)
- `git describe` flag reference: https://git-scm.com/docs/git-describe (HIGH confidence — official git docs)
- Vite `define` + execSync community pattern: https://github.com/vitejs/vite/discussions/3058 (MEDIUM confidence — official Vite discussions)
- vite-plugin-package-version (considered, not recommended): https://github.com/smnhgn/vite-plugin-package-version (MEDIUM confidence — reviewed for comparison)
- ZIP portability: universal standard, no source needed (HIGH confidence)

---

*Stack research for: GitLab Helper v1.5 milestone (Renovate rate limiting, MR monitoring, JIRA references)*
*Researched: 2026-03-27*
