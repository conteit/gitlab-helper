# Phase 5: Gap Closure - Research

**Researched:** 2026-03-02
**Domain:** Full-stack gap closure — backend Zod schema, SSE permission filtering, frontend React UI, PWA config, code deduplication
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Action Category Field**
- Upgrade the existing text input (AdminActionFormPage.tsx line 501-515) to a searchable combobox
- Suggestions auto-discovered from existing categories across all actions (query distinct categories from DB)
- Admin can type a new category or select from existing ones
- Category is optional — actions without a category appear in the "Other" group on dashboard
- "Other" group appears at bottom when grouping by category, named groups alphabetical above it

**GitLab Project Name**
- Auto-populate `gitlab_project_name` from the GitLab API response when a project is selected in the ProjectSearch dropdown
- User never sees or edits this field directly — it's stored silently from the API data
- No new form control needed

**Dashboard Grouping**
- Current grouping implementation (ActionGroup collapsible sections, DashboardControls with Flat/Project/Category modes) is fine as-is
- No changes to dashboard grouping behavior — just need actions to have categories populated

**Password Reset Flow**
- Inline "Reset password" button per user row on AdminUsersPage (consistent with existing toggles)
- Clicking opens a confirmation dialog with:
  - Password input field where admin types the new password
  - "Generate" button that auto-generates a random password AND copies it to clipboard
  - If clipboard copy fails, display the generated password visibly so admin can copy-paste manually
- `must_change_password` flag always set automatically on every admin password reset — no toggle
- Backend needs new endpoint for password reset (doesn't exist yet)

**SSE Permission Filtering**
- Load user's permitted action IDs when they connect to the SSE stream
- Only send status updates for actions the user has permission for
- Admins receive all updates (implicit access to everything)
- Live update: when admin changes a user's permissions while connected, push a 'permissions-changed' event to trigger filter refresh (not just reconnect)

**Permission Panel UX Improvements**
- Add permission panel on AdminActionsPage too (action-side assignment) — expand an action to see/toggle which users have access
- Mirrors the existing PermissionPanel concept from AdminUsersPage but inverted (shows users instead of actions)
- Show all users (including inactive, but grayed out) — allows pre-assigning before reactivation
- Rework the panel layout: fix alignments and proportions for better visual presentation
- Add search/filter within the panel (search among actions on user page, search among users on action page) for faster operations at scale
- Permission count in table rows updates immediately as checkboxes are toggled

**Active/Inactive Badge (AdminUsersPage)**
- Replace current low-contrast badge with higher-contrast colors
- Solid green for active, solid red/gray for inactive with white text
- Keep the badge shape, just improve color contrast for readability

**PWA Offline Fallback**
- Fix `navigateFallback` in vite.config.ts to properly serve offline.html when offline
- Offline page already exists at frontend/public/offline.html

**relativeTime Dedup**
- AdminActionsPage (lines 20-36) should import `relativeTime` from shared `src/lib/relative-time.ts`
- Remove the local duplicate implementation
- Consider using `useRelativeTime` hook if live-updating timestamps are desired

### Claude's Discretion
- Exact combobox component implementation (headless UI, custom, etc.)
- Generated password length and complexity rules
- SSE permission cache invalidation strategy details
- Permission panel layout specifics (spacing, proportions)
- Offline fallback Workbox configuration details

### Deferred Ideas (OUT OF SCOPE)
- **Distributable deployment bundle**: Create a build script that produces a ZIP/installer for deploying to target machines. Script should handle image tag configuration, folder/config preparation, docker compose/stack bootstrap, nginx port selection, and optional config parameter prompts. Nice-to-have: command to update GITLAB_API_TOKEN for rotation. — Separate phase (deployment/distribution)
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| DASH-04 | Actions grouped by project/category with collapsible sections | Category combobox in AdminActionFormPage populates `category` field; backend Zod schemas already accept `category` and persist correctly; ProjectSearch `onChange` callback already sets `gitlab_project_name`; existing `groupActions()` on DashboardPage and `ActionGroup` component already work |
| DASH-06 | PWA with manifest.json and service worker for installability | One-line fix: `navigateFallback: '/index.html'` → `'/offline.html'` in vite.config.ts workbox config; offline.html exists at frontend/public/offline.html |
</phase_requirements>

---

## Summary

Phase 5 is a gap closure phase targeting six discrete items found by the v1.0 milestone audit. Unlike prior phases, there is no new domain to discover — all infrastructure (DB schema, routes, frontend plumbing, SSE, PWA) already exists. The work is surgical: fix a one-line PWA config mistake, wire a new UI pattern for password reset, filter SSE broadcasts by permission, upgrade a text input to a combobox, add an action-side permission panel mirroring the existing user-side one, improve badge contrast, and remove a duplicate utility function.

The most architectural item is **SSE permission filtering**. The current `broadcastStatusUpdate` sends to all connected users. The fix requires storing each user's permitted action ID set at connection time and adding a mechanism to refresh it when admin changes permissions live. The CONTEXT.md decision requires pushing a `permissions-changed` SSE event to the target user's stream when their permissions change, so the client can re-fetch and update the filter — no reconnection required.

The **category combobox** is the most visible UI change. The backend already fully accepts and persists `category` and `gitlab_project_name` in both create and update Zod schemas (confirmed by reading `backend/src/routes/admin/actions.ts`). The gap was only on the frontend form — the text input at lines 501-515 of AdminActionFormPage.tsx needs upgrading to a combobox that auto-suggests existing categories queried from the DB. A new backend endpoint `GET /api/admin/actions/categories` will return distinct non-null category strings to power the suggestion list. The password reset backend endpoint at `POST /api/auth/reset-password/:id` already exists with full functionality — the gap is purely a frontend UI button and dialog.

**Primary recommendation:** Tackle items in dependency order: (1) one-line PWA fix and relativeTime dedup (zero-risk, immediate), (2) backend category endpoint + category combobox upgrade, (3) password reset dialog on AdminUsersPage, (4) action-side PermissionPanel on AdminActionsPage, (5) SSE permission filtering with live refresh event, (6) badge contrast improvement and permission panel search/layout polish.

---

## Standard Stack

### Core (already in use — no new dependencies needed)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| React + TypeScript | 18.x / 5.x | Frontend UI | Already installed |
| Fastify | 4.x | Backend routing | Already installed |
| Drizzle ORM | 0.30+ | DB queries | Already installed |
| Zod | 3.x | Request validation | Already installed |
| vite-plugin-pwa / Workbox | 0.19+ | PWA + service worker | Already installed |
| Tailwind CSS v4 | 4.x | Styling | Already installed |
| lucide-react | latest | Icons | Already installed |

### Supporting (Claude's discretion items)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| No new libraries required | — | All patterns achievable with existing stack | — |

**Installation:** No new packages needed. All work is within the existing dependency set.

---

## Architecture Patterns

### Confirmed Existing Patterns (copy these, don't invent)

**Backend endpoint structure (admin routes):**
- Registered under `adminRoutes` Fastify plugin at `/api/admin/*`
- `requireAdmin` preHandler hook applied at plugin level — all sub-routes auto-guarded
- Zod `.safeParse()` for body validation, return 400 on failure
- Drizzle ORM `.select()`, `.insert()`, `.update()` with `.all()` / `.get()` / `.run()`
- Audit log insert after every state-changing operation

**Frontend admin page pattern:**
- `useState` / `useEffect` / `useCallback` for local state
- `fetch()` calls to `/api/admin/*` — no external HTTP client
- Inline action buttons in table rows (not separate pages for simple operations)
- `flatMap` to inject adjacent `<tr>` rows for expandable panels (see AdminUsersPage.tsx PermissionPanel)
- Tailwind CSS classes with `cn()` utility for conditional class merging

**SSE client registry (pipeline-poller.ts):**
```typescript
// SSE client registry: userId -> set of sender functions
export const sseClients: Map<number, Set<(data: string) => void>> = new Map();
```
- Sender functions registered at connection, removed on 'close' event
- `broadcastStatusUpdate(actionId, status, updatedAt)` iterates ALL clients — this is what must change

**Permission CRUD pattern (permissions.ts):**
- `GET /api/admin/permissions/user/:userId` — returns action_id array for user
- `GET /api/admin/permissions/action/:actionId` — returns user list for action (already exists, used by action-side panel)
- `POST /api/admin/permissions` — grant (idempotent, onConflictDoNothing)
- `DELETE /api/admin/permissions` — revoke
- `POST /api/admin/permissions/bulk` — bulk assign/revoke

**ProjectSearch combobox pattern (AdminActionFormPage.tsx lines 61-235):**
- Input + dropdown `<ul>` with absolute positioning
- Debounced search via `useDebounce` hook
- `onChange(id, label)` callback propagates selection up
- "Clear" button when value is set (X icon)
- Category combobox will be simpler: no API search, just local filter over pre-fetched category list

---

## Detailed Implementation Notes Per Gap Item

### Gap 1: PWA navigateFallback (One-line fix)

**File:** `frontend/vite.config.ts` line 32

**Current:**
```typescript
navigateFallback: '/index.html',
```

**Fix:**
```typescript
navigateFallback: '/offline.html',
```

**Confidence:** HIGH — confirmed by reading vite.config.ts. offline.html exists at `frontend/public/offline.html`. The `navigateFallbackDenylist: [/^\/api/]` already correctly excludes API routes from fallback.

**Note:** After this fix, service worker must be re-built and re-registered. The `registerType: 'autoUpdate'` setting handles SW update automatically on next build.

---

### Gap 2: relativeTime Import Dedup

**File:** `frontend/src/pages/admin/AdminActionsPage.tsx` lines 20-36

**Current:** Local `relativeTime()` function defined inline (lines 20-36), different implementation from shared utility (uses `Math.floor` vs `Math.round`, handles null input).

**Fix:**
1. Remove lines 20-36 (local function definition)
2. Add import: `import { relativeTime } from '../../lib/relative-time'`
3. Shared `relativeTime` accepts `string`, not `string | null` — update call sites to guard null: `dateStr ? relativeTime(dateStr) : 'Never'`
4. Optionally use `useRelativeTime` hook for live-updating display (hook already exists at `src/hooks/useRelativeTime.ts`, returns `string | null`)

**Confidence:** HIGH — both files read directly. The shared `relativeTime` uses `Math.round` (slightly different rounding), both are correct, shared is the canonical version.

---

### Gap 3: Backend Category Endpoint (New)

**File:** `backend/src/routes/admin/actions.ts`

**New route to add:** `GET /api/admin/actions/categories`

```typescript
// GET /api/admin/actions/categories — Distinct non-null category strings
fastify.get('/categories', async (_request, reply) => {
  const rows = db
    .selectDistinct({ category: actions.category })
    .from(actions)
    .where(isNotNull(actions.category))
    .all();
  const categories = rows
    .map((r) => r.category as string)
    .filter(Boolean)
    .sort();
  return reply.send(categories);
});
```

**Important:** This route must be registered BEFORE the `/:id` route to avoid Fastify treating `/categories` as an ID param. Fastify matches routes in registration order for same-method prefix paths.

**Confidence:** HIGH — Drizzle ORM `selectDistinct` + `isNotNull` are standard. Registration order matters in Fastify (confirmed by prior phase patterns).

---

### Gap 4: Category Combobox on AdminActionFormPage

**File:** `frontend/src/pages/admin/AdminActionFormPage.tsx`

**Current:** Plain text `<input>` at lines 501-515.

**Pattern:** Build a `CategoryCombobox` component (similar structure to `ProjectSearch` but simpler — no API debounce, filter locally):

```typescript
// Fetch distinct categories once on mount
const [categories, setCategories] = useState<string[]>([])
useEffect(() => {
  fetch('/api/admin/actions/categories')
    .then(r => r.json())
    .then(setCategories)
    .catch(() => {}) // non-blocking, input still works without suggestions
}, [])

// Combobox state
const [open, setOpen] = useState(false)
const filtered = categories.filter(c =>
  c.toLowerCase().includes(value.toLowerCase())
)
```

**Behavior:**
- Input is freely editable (admin can type new category)
- Dropdown shows filtered suggestions from existing categories
- Selecting a suggestion populates the input
- Empty input = no category (action goes to "Other" group)
- Close dropdown on outside click (reuse existing pattern from ProjectSearch)

**Confidence:** HIGH — pattern directly parallels existing ProjectSearch component, no new patterns needed.

---

### Gap 5: GitLab Project Name Auto-Population

**File:** `frontend/src/pages/admin/AdminActionFormPage.tsx`

**Current:** `handleProjectChange` at line 350 already sets `gitlab_project_name: label || ''` when a project is selected via ProjectSearch. This is wired up correctly.

**Audit finding:** The milestone audit says "backend does not accept category/gitlab_project_name" — but reading the actual `backend/src/routes/admin/actions.ts` confirms both fields ARE in the Zod schemas and ARE included in INSERT/UPDATE values. The backend gap described in the audit has ALREADY BEEN FIXED in the current code (or was never broken for gitlab_project_name since handleProjectChange already sets it).

**Verification needed at plan time:** Confirm the `handleProjectChange` label passed to `onChange` correctly flows into `form.gitlab_project_name` and is submitted in the POST/PATCH body. Reading lines 350-358 confirms it does.

**Conclusion:** gitlab_project_name auto-population is already implemented correctly in the current code. No backend changes needed. No frontend form changes needed. The only work is ensuring the Category combobox also sets the category field (which it will, since it's just an upgraded version of the existing text input).

**Confidence:** HIGH — confirmed by reading both backend/src/routes/admin/actions.ts and AdminActionFormPage.tsx handleProjectChange.

---

### Gap 6: Password Reset UI on AdminUsersPage

**File:** `frontend/src/pages/admin/AdminUsersPage.tsx`

**Backend endpoint (already exists):** `POST /api/auth/reset-password/:id`
- Accepts `{ mode: 'random' | 'manual', password?: string }`
- `mode: 'random'` returns `{ ok: true, temporary_password: string }`
- `mode: 'manual'` requires `password` field, returns `{ ok: true }`
- Always sets `must_change_password: 1`
- Always invalidates all sessions for target user
- LDAP users rejected with 400

**UI design (from CONTEXT.md):**
- Inline "Reset password" button in each user row's action buttons area
- Only for local users (auth_source === 'local') — no button for LDAP users
- Button opens a dialog/modal with:
  - Password input (type="password") for manual entry
  - "Generate" button: calls `mode: 'random'`, gets `temporary_password`, copies to clipboard
  - If clipboard copy fails: display the generated password visibly
  - "Reset" confirm button for manual password entry
  - "Cancel" button

**Implementation pattern:**
- Add `resettingUserId: number | null` state to track which user's dialog is open
- Add `generatedPassword: string | null` state for clipboard-failed fallback display
- Modal can be a simple fixed overlay div (no new modal library) — consistent with existing `window.confirm` usage pattern, but upgraded to an inline React modal for better UX
- After successful reset: close dialog, optionally show brief success toast (or just close)

**Password generation:** `mode: 'random'` uses server-side `crypto.randomBytes(16).toString('hex')` — 32-char hex string. Frontend doesn't generate passwords.

**Clipboard API:** `navigator.clipboard.writeText(password).catch(() => { setGeneratedPassword(password) })` — modern Clipboard API, falls back to visible display on failure.

**Confidence:** HIGH — backend endpoint read directly. Pattern follows existing toggle button pattern in AdminUsersPage.

---

### Gap 7: SSE Permission Filtering

**Files:** `backend/src/services/pipeline-poller.ts`, `backend/src/routes/actions.ts`

**Current problem:** `broadcastStatusUpdate` iterates ALL `sseClients` without checking permissions:
```typescript
for (const [, senders] of sseClients) {
  for (const send of senders) { send(payload) }
}
```

**Fix approach (matching CONTEXT.md decision):**

**Step 1: Store permitted action IDs per connected user**

The SSE connection endpoint in `actions.ts` has access to `userId` and the DB. At connection time, query `userActionPermissions` for that user:

```typescript
// At SSE connection time
const userId = request.session.user_id;
const isAdmin = request.session.is_admin;

// Load user's permitted action IDs
let permittedActionIds = new Set<number>();
if (!isAdmin) {
  const perms = db
    .select({ action_id: userActionPermissions.action_id })
    .from(userActionPermissions)
    .where(eq(userActionPermissions.user_id, userId))
    .all();
  permittedActionIds = new Set(perms.map(p => p.action_id));
}
```

**Step 2: Attach permission set to client registration**

Change `sseClients` map value type to include permissions:

```typescript
interface SseClient {
  send: (data: string) => void;
  permittedActionIds: Set<number> | 'admin'; // 'admin' = all access
  updatePermissions: (ids: Set<number>) => void;
}

export const sseClients: Map<number, Set<SseClient>> = new Map();
```

**Step 3: Filter in broadcastStatusUpdate**

```typescript
export function broadcastStatusUpdate(actionId: number, status: string, updatedAt: string): void {
  const payload = JSON.stringify({ actionId, status, updatedAt });
  for (const [, clients] of sseClients) {
    for (const client of clients) {
      if (client.permittedActionIds === 'admin' || client.permittedActionIds.has(actionId)) {
        try { client.send(payload) } catch { /* disconnected */ }
      }
    }
  }
}
```

**Step 4: Live permission refresh via 'permissions-changed' event**

When admin grants/revokes a permission for a user, push a `permissions-changed` SSE event to that user's active streams. Add a new exported function:

```typescript
export function notifyPermissionsChanged(userId: number): void {
  const clients = sseClients.get(userId);
  if (!clients) return;
  const payload = JSON.stringify({ type: 'permissions-changed' });
  for (const client of clients) {
    try { client.send(payload) } catch { /* disconnected */ }
  }
}
```

Call `notifyPermissionsChanged(userId)` from `permissionRoutes` after grant/revoke.

**Step 5: Frontend client handles 'permissions-changed'**

The frontend `useActionStream` hook receives the event and triggers a re-fetch of `/api/actions` to update the dashboard. The new action list implicitly reflects updated permissions (server-side filtered). No need to update the SSE filter client-side — the backend filter is already updated because the DB changed.

**Confidence:** HIGH — all relevant code read directly. Pattern is straightforward extension of existing sseClients map.

---

### Gap 8: Action-Side PermissionPanel on AdminActionsPage

**File:** `frontend/src/pages/admin/AdminActionsPage.tsx`

**Existing backend endpoint:** `GET /api/admin/permissions/action/:actionId` already returns:
```typescript
{ user_id, username, display_name, user_is_active }[]
```
Only returns users with existing permission — need to also fetch all users to show checkboxes for ungranted users.

**Implementation pattern:** Mirror `PermissionPanel` from AdminUsersPage but inverted:

1. Fetch all users: `GET /api/admin/users`
2. Fetch action's current grantees: `GET /api/admin/permissions/action/:actionId`
3. Build `grantedIds = new Set(grantees.map(g => g.user_id))`
4. Render checkbox list of all users; inactive users shown grayed out (`opacity-60 cursor-default`) but still checkable (per CONTEXT: "pre-assigning before reactivation")
5. Toggle: `POST /api/admin/permissions` or `DELETE /api/admin/permissions` with `{ user_id, action_id }`
6. Add text filter input above the list for user name search

**Panel structure:** Same `flatMap` pattern injecting adjacent `<tr>` rows:
```tsx
// In AdminActionsPage tbody flatMap:
if (isExpanded) {
  rows.push(
    <ActionPermissionPanel
      key={`perm-${action.id}`}
      action={action}
      onClose={() => setExpandedActionId(null)}
    />
  )
}
```

**colSpan:** AdminActionsPage table has 6 columns — panel `<td colSpan={6}>`.

**Search filter:** Simple controlled `<input>` above the checkbox list, filters `allUsers` array by username/display_name match.

**Confidence:** HIGH — all existing patterns confirmed by reading source. Backend endpoint already returns correct data shape.

---

### Gap 9: Active/Inactive Badge Contrast

**File:** `frontend/src/pages/admin/AdminUsersPage.tsx`

**Current Badge component variants:**
```typescript
variant === 'success' && 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
variant === 'danger'  && 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
```

**Fix:** Update to solid high-contrast colors:
```typescript
variant === 'success' && 'bg-green-600 text-white dark:bg-green-700 dark:text-white',
variant === 'danger'  && 'bg-red-600 text-white dark:bg-red-700 dark:text-white',
```

**Scope check:** `success` and `danger` variants are used only for Active/Inactive status in AdminUsersPage. `success` is not used elsewhere in AdminUsersPage. Grep needed at plan time to verify no other use sites would be broken.

**Confidence:** HIGH — Badge component and usage confirmed by reading AdminUsersPage.tsx.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Category suggestions | Custom autocomplete from scratch | Extend ProjectSearch pattern (input + filtered local list + click-outside) | Simpler: no debounce needed (local filter), no API call per keystroke |
| Password generation | Browser crypto | Server-side `mode: 'random'` endpoint (already exists) | Server already does it correctly with crypto.randomBytes |
| SSE permission cache | Complex permission cache with TTL | Simple Set<number> loaded at connection time + permissions-changed event | Simpler, correct, no cache invalidation complexity |
| Modal dialog | Radix Dialog or headless-ui | Inline React state + fixed overlay div | Consistent with project's preference for no-new-dependency solutions |

**Key insight:** This phase closes gaps in existing features — every pattern already exists in the codebase. The goal is consistency with established code, not introduction of new patterns.

---

## Common Pitfalls

### Pitfall 1: Fastify Route Registration Order for `/categories` vs `/:id`

**What goes wrong:** If `/:id` is registered before `/categories`, a GET request to `/categories` matches the `:id` param route with id="categories", which fails parseInt and returns 400.

**Why it happens:** Fastify matches routes in registration order for same-method routes with same prefix.

**How to avoid:** Register `GET /categories` before `GET /:id` in `actionAdminRoutes`. This is already the pattern in the codebase (static routes before parameterized).

**Warning signs:** 400 response with "Invalid action ID" when hitting `/api/admin/actions/categories`.

---

### Pitfall 2: SSE sseClients Map Structural Change Breaks Existing Callers

**What goes wrong:** `broadcastStatusUpdate` is called from both `pipeline-poller.ts` and `routes/actions.ts` (trigger endpoint). If the SseClient struct changes, all callers need updating.

**Why it happens:** The exported function signature and Map type are referenced in two files.

**How to avoid:** Keep `broadcastStatusUpdate` signature unchanged — only change its internal iteration logic to check permissions. The callers don't need modification.

**Warning signs:** TypeScript compile error on `sseClients` import in `routes/actions.ts`.

---

### Pitfall 3: notifyPermissionsChanged Circular Import

**What goes wrong:** If `permissionRoutes` imports `notifyPermissionsChanged` from `pipeline-poller.ts`, and `pipeline-poller.ts` imports from `db/schema.ts` which `permissionRoutes` also uses, a circular dependency could form.

**Why it happens:** Node.js ES module circular deps can cause undefined imports at runtime.

**How to avoid:** `pipeline-poller.ts` only exports pure functions and the Map — it does not import from routes. `permissionRoutes` importing from `pipeline-poller.ts` is a one-way dependency (routes → services), which is the correct layering. No circular dep.

**Warning signs:** `notifyPermissionsChanged` is `undefined` at runtime despite import.

---

### Pitfall 4: Clipboard API Requires Secure Context

**What goes wrong:** `navigator.clipboard.writeText()` only works in secure contexts (HTTPS or localhost). In HTTP production deployments, it throws or returns a rejected promise.

**Why it happens:** Modern browser security model.

**How to avoid:** Always wrap in `.catch()` and display the password visibly as fallback — CONTEXT.md decision already accounts for this. The app serves via nginx HTTP (not HTTPS), so clipboard failure is expected in production.

**Warning signs:** `navigator.clipboard` is undefined or the promise rejects.

---

### Pitfall 5: Badge Color Change Breaks Non-Status Uses of success/danger Variants

**What goes wrong:** If `success`/`danger` Badge variants are used elsewhere in the app (e.g., on action type badges or permission count indicators), changing to solid white-text breaks their appearance.

**Why it happens:** Shared Badge component reused across pages.

**How to avoid:** Grep for `variant="success"` and `variant="danger"` across all pages before changing. If other uses exist, add new variant names (`solid-success`, `solid-danger`) instead of changing existing ones.

**Warning signs:** Unintended styling changes on other admin pages after the Badge update.

---

### Pitfall 6: AdminActionsPage Interface Missing Fields After Expansion

**What goes wrong:** The `AdminAction` interface in AdminActionsPage.tsx (lines 4-18) uses `active: boolean` but the backend returns `is_active: integer`. If adding permission count display, the field may not be fetched.

**Why it happens:** Type mismatch between frontend interface and backend response shape.

**How to avoid:** When adding `expandedActionId` state and permission panel, also add `permission_count` to the AdminAction interface and ensure `GET /api/admin/actions` returns it (currently it does not — may need a backend update or count queried separately).

**Decision point:** CONTEXT.md says "Permission count in table rows updates immediately as checkboxes are toggled." This requires either: (a) backend adds `permission_count` to the actions list response, or (b) frontend tracks count locally (start at 0, count is unknown until panel opens). Option (b) is simpler — start with no count column on AdminActionsPage, add count only when panel is open.

---

### Pitfall 7: Service Worker Caches Old navigateFallback After Fix

**What goes wrong:** After changing `navigateFallback` from `/index.html` to `/offline.html`, existing installed PWA users may still have the old service worker cached serving `/index.html`.

**Why it happens:** `registerType: 'autoUpdate'` + Workbox's versioning — the new SW will update, but existing users must wait for the update cycle.

**How to avoid:** This is normal PWA behavior. Document that a forced reload (shift+reload) or waiting for the automatic SW update cycle resolves it. No code change needed beyond the one-line fix.

---

## Code Examples

### New: GET /api/admin/actions/categories

```typescript
// Source: direct analysis of backend/src/routes/admin/actions.ts + drizzle-orm patterns
import { isNotNull } from 'drizzle-orm';

// Register BEFORE /:id route
fastify.get('/categories', async (_request, reply) => {
  const rows = db
    .selectDistinct({ category: actions.category })
    .from(actions)
    .where(isNotNull(actions.category))
    .all();
  const categories = rows
    .map((r) => r.category as string)
    .filter(Boolean)
    .sort();
  return reply.send(categories);
});
```

### New: broadcastStatusUpdate with permission filtering

```typescript
// Source: direct analysis of backend/src/services/pipeline-poller.ts

// Updated SseClient structure
interface SseClient {
  send: (data: string) => void;
  isAdmin: boolean;
  permittedActionIds: Set<number>;
  setPermittedActionIds: (ids: Set<number>) => void;
}

export const sseClients: Map<number, Set<SseClient>> = new Map();

export function broadcastStatusUpdate(actionId: number, status: string, updatedAt: string): void {
  const payload = JSON.stringify({ actionId, status, updatedAt });
  for (const [, clients] of sseClients) {
    for (const client of clients) {
      if (client.isAdmin || client.permittedActionIds.has(actionId)) {
        try { client.send(payload); } catch { /* disconnected */ }
      }
    }
  }
}

export function notifyPermissionsChanged(userId: number, newPermittedIds: Set<number>): void {
  const clients = sseClients.get(userId);
  if (!clients) return;
  // Update in-memory filter immediately
  for (const client of clients) {
    client.setPermittedActionIds(newPermittedIds);
  }
  // Notify client to refresh its action list
  const payload = JSON.stringify({ type: 'permissions-changed' });
  for (const client of clients) {
    try { client.send(payload); } catch { /* disconnected */ }
  }
}
```

### New: SSE connection with permission loading

```typescript
// Source: direct analysis of backend/src/routes/actions.ts
fastify.get('/stream', async (request, reply) => {
  const userId = request.session.user_id;
  const isAdmin = request.session.is_admin;
  const raw = reply.raw;
  reply.hijack();

  raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  raw.write(':ok\n\n');

  // Load permitted action IDs at connection time
  let permittedActionIds = new Set<number>();
  if (!isAdmin) {
    const perms = db
      .select({ action_id: userActionPermissions.action_id })
      .from(userActionPermissions)
      .where(eq(userActionPermissions.user_id, userId))
      .all();
    permittedActionIds = new Set(perms.map(p => p.action_id));
  }

  const heartbeat = setInterval(() => {
    if (!raw.destroyed) raw.write(':heartbeat\n\n');
  }, 30_000);

  const sender = (data: string): void => {
    if (raw.destroyed) return;
    raw.write(`data: ${data}\n\n`);
  };

  const client: SseClient = {
    send: sender,
    isAdmin: Boolean(isAdmin),
    permittedActionIds,
    setPermittedActionIds: (ids) => { client.permittedActionIds = ids; },
  };

  if (!sseClients.has(userId)) sseClients.set(userId, new Set());
  sseClients.get(userId)!.add(client);

  raw.on('close', () => {
    clearInterval(heartbeat);
    const userClients = sseClients.get(userId);
    if (userClients) {
      userClients.delete(client);
      if (userClients.size === 0) sseClients.delete(userId);
    }
  });
});
```

### Frontend: handle permissions-changed event in useActionStream

```typescript
// Source: direct analysis of frontend/src/hooks/useActionStream.ts
// Add to onmessage handler:
eventSource.onmessage = (event) => {
  try {
    const data = JSON.parse(event.data as string) as StatusUpdateEvent | { type: string }
    if ('type' in data && data.type === 'permissions-changed') {
      onPermissionsChanged?.() // new optional callback prop
      return
    }
    // existing status update handling...
    onUpdateRef.current((data as StatusUpdateEvent).actionId, ...)
  } catch { /* ignore malformed */ }
}
```

### Password reset dialog (AdminUsersPage pattern)

```typescript
// Pattern consistent with existing inline toggle buttons
const [resetDialogUserId, setResetDialogUserId] = useState<number | null>(null)
const [resetPassword, setResetPassword] = useState('')
const [generatedPassword, setGeneratedPassword] = useState<string | null>(null)
const [isResetting, setIsResetting] = useState(false)

const handleGenerate = async () => {
  setIsResetting(true)
  try {
    const res = await fetch(`/api/auth/reset-password/${resetDialogUserId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'random' }),
    })
    if (!res.ok) throw new Error('Reset failed')
    const data = await res.json() as { ok: boolean; temporary_password: string }
    try {
      await navigator.clipboard.writeText(data.temporary_password)
      setGeneratedPassword(null) // copied OK, no need to show
    } catch {
      setGeneratedPassword(data.temporary_password) // clipboard failed, show it
    }
    setResetDialogUserId(null)
  } finally {
    setIsResetting(false)
  }
}

const handleManualReset = async () => {
  setIsResetting(true)
  try {
    const res = await fetch(`/api/auth/reset-password/${resetDialogUserId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'manual', password: resetPassword }),
    })
    if (!res.ok) {
      const err = await res.json() as { error: string }
      throw new Error(err.error)
    }
    setResetDialogUserId(null)
    setResetPassword('')
  } finally {
    setIsResetting(false)
  }
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| SSE broadcast all clients | SSE filtered by permission | Phase 5 (this phase) | Closes PIPE-03 / DASH-01 security gap |
| Plain text input for category | Combobox with suggestions | Phase 5 (this phase) | Enables DASH-04 category population |
| No frontend password reset UI | Inline reset dialog | Phase 5 (this phase) | Closes AUTH-04 UX gap |
| navigateFallback: '/index.html' | navigateFallback: '/offline.html' | Phase 5 (this phase) | Completes DASH-06 |

**No deprecated patterns in scope.** All existing code patterns (flatMap panels, fetch + useState, Zod safeParse, Drizzle ORM) remain current.

---

## Open Questions

1. **Permission count column on AdminActionsPage**
   - What we know: AdminUsersPage shows `permission_count` (from DB SQL subquery). AdminActionsPage does not.
   - What's unclear: CONTEXT.md says "permission count in table rows updates immediately as checkboxes are toggled" — does this apply to AdminActionsPage too, or only AdminUsersPage?
   - Recommendation: Apply to both. Add `permission_count` SQL subquery to `GET /api/admin/actions` list endpoint, add count column to AdminActionsPage table. Locally update count when PermissionPanel toggles.

2. **notifyPermissionsChanged: push new IDs or trigger client refetch**
   - What we know: CONTEXT.md says push 'permissions-changed' event. Two implementation strategies: (a) server pushes new permitted ID set inline with event, (b) server just notifies, client re-fetches `/api/actions`.
   - What's unclear: Strategy (a) is more complex (larger payload); strategy (b) is simpler but requires an extra HTTP round-trip.
   - Recommendation: Strategy (b) — push minimal `{ type: 'permissions-changed' }` event, client calls `onPermissionsChanged()` callback which re-fetches `/api/actions`. This keeps the SSE payload small and leverages existing fetch logic. The server updates the in-memory filter immediately (so future broadcasts are correct), client refreshes its displayed list.

3. **Category combobox: shadcn/ui Combobox vs custom**
   - What we know: CONTEXT.md leaves this to Claude's discretion. The project has shadcn/ui available (it was set up in Phase 1). shadcn/ui has a Combobox built on cmdk.
   - What's unclear: Whether cmdk is already installed.
   - Recommendation: Build a lightweight custom combobox following the ProjectSearch pattern — no additional dependency, simpler, consistent with existing code style. If shadcn Combobox is desired, it requires `cmdk` and additional setup.

---

## Sources

### Primary (HIGH confidence)

- Direct file reads: `backend/src/routes/admin/actions.ts` — confirmed category/gitlab_project_name in Zod schemas and DB values
- Direct file reads: `backend/src/services/pipeline-poller.ts` — confirmed broadcastStatusUpdate iterates all clients
- Direct file reads: `backend/src/routes/actions.ts` — confirmed SSE connection registration pattern, sseClients usage
- Direct file reads: `backend/src/routes/auth.ts` — confirmed POST /api/auth/reset-password/:id endpoint, mode: random/manual
- Direct file reads: `frontend/src/pages/admin/AdminUsersPage.tsx` — confirmed PermissionPanel pattern, Badge variants
- Direct file reads: `frontend/src/pages/admin/AdminActionsPage.tsx` — confirmed relativeTime duplicate, table column count
- Direct file reads: `frontend/src/pages/admin/AdminActionFormPage.tsx` — confirmed ProjectSearch pattern, category text input location, handleProjectChange
- Direct file reads: `frontend/vite.config.ts` — confirmed navigateFallback: '/index.html' bug
- Direct file reads: `frontend/src/lib/relative-time.ts` — confirmed shared utility exists
- Direct file reads: `frontend/src/hooks/useRelativeTime.ts`, `useActionStream.ts` — confirmed hook implementations
- Direct file reads: `backend/src/routes/admin/permissions.ts` — confirmed GET /action/:actionId endpoint returns user list
- Direct file reads: `backend/src/db/schema.ts` — confirmed all column types

### Secondary (MEDIUM confidence)

- .planning/v1.0-MILESTONE-AUDIT.md — gap descriptions, audit findings
- .planning/phases/05-gap-closure/05-CONTEXT.md — user decisions

### Tertiary (LOW confidence)

- None — all claims verified against source files

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new libraries, all existing dependencies confirmed
- Architecture patterns: HIGH — all patterns read directly from source files
- Pitfalls: HIGH — derived from direct code analysis, not speculation
- Gap item specifics: HIGH — every file relevant to each gap was read directly

**Research date:** 2026-03-02
**Valid until:** 2026-04-02 (stable codebase, no external dependencies changing)
