# Phase 6: Admin Permission Bypass - Research

**Researched:** 2026-03-02
**Domain:** Authorization bypass pattern, session invalidation on role change, frontend conditional UI
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Admin Dashboard Behavior**
- No visual indicator that admin is seeing all actions — this is the standard admin experience
- Admins see ALL actions, including inactive ones (inactive shown visually muted, trigger button disabled)
- Admins never see the empty state ("Ask your admin to grant you access")
- Active actions are triggerable without any permission row in `user_action_permissions`

**"All admin users" Entry in Action Permission List**
- Disabled, always-checked row at the TOP of the action permission list
- Label: "All admin users" with an Admin badge
- Individual admin users are NOT listed separately — only the group entry
- Regular (non-admin) users listed below as normal toggleable rows

**Users Page Admin Display**
- Permissions column shows "All (admin)" text instead of numeric count for admin users
- Permissions expand button is completely hidden for admin users (not disabled — hidden)
- No tooltip or explanation needed; "All (admin)" is self-explanatory

**Audit Trail**
- No distinction for admin bypass triggers — triggers log identically to regular user triggers
- Admin bypass is default behavior, not a special case worth flagging
- AUDIT-01 (marking with `via: admin_bypass`) remains deferred to future release

**Demotion Flow**
- Current confirmation message ("Remove admin role from this user?") is sufficient
- Session invalidation happens server-side via existing `sessionStore.destroyByUserId()`
- Demoted user's next request redirects to login with a flash message: "Your session has expired. Please log in again."
- Badge change from Admin to User is sufficient feedback for the performing admin — no toast
- Self-demotion is prevented: "Cannot remove your own admin role." (consistent with existing self-deactivation guard)

### Claude's Discretion

- Backend implementation approach for the admin bypass in `/api/actions` and `/api/actions/:id/trigger`
- SSE stream permission handling for admin users (existing `isAdmin` check may need adjustment)
- Flash message implementation on login page (new pattern — no existing flash system)
- Exact styling of muted inactive action cards for admin dashboard view

### Deferred Ideas (OUT OF SCOPE)

None — discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| ADMIN-01 | Admin users can trigger any action without explicit permission grants | Backend bypass: check `request.session.is_admin` before the `userActionPermissions` lookup in `POST /api/actions/:id/trigger` |
| ADMIN-02 | Admin users see all actions on the dashboard regardless of permission table | Backend: branch GET `/api/actions` on `is_admin` — query all actions (including inactive) without inner join; frontend: render inactive cards muted with disabled trigger |
| ADMIN-03 | Demoting an admin invalidates their active session immediately | Reuse `sessionStore.destroyByUserId(userId)` in PATCH `/api/admin/users/:id` when `is_admin` transitions to `false` |
| ADMIN-04 | Users admin table shows "All (admin)" instead of permission count for admin users | Backend: add `is_admin` indicator to GET `/api/admin/users` response; frontend: render "All (admin)" text instead of numeric count |
| ADMIN-05 | Permission expand panel is hidden for admin users on the users page | Frontend: conditionally omit the Permissions button render for admin rows in `AdminUsersPage.tsx` |
| ADMIN-06 | Action permission list shows a disabled, always-selected "All admin users" entry instead of listing admin users individually | Backend: filter admin users from GET `/api/admin/permissions/action/:actionId`; frontend: prepend a disabled, always-checked "All admin users" row in `ActionPermissionPanel` |
</phase_requirements>

## Summary

Phase 6 is a pure authorization hardening phase — no new data model, no new dependencies, no new routes. Every requirement maps to a targeted conditional in existing code. The codebase is already well-structured for this: `request.session.is_admin` is available on every authenticated request, `sessionStore.destroyByUserId()` already exists for session invalidation, and `SseClient.isAdmin` already skips permission filtering in the broadcast path.

The two riskiest implementation points are (1) the admin bypass in `POST /api/actions/:id/trigger` — it must check `is_admin` before the permission DB lookup, not after, and also allow triggering inactive actions is explicitly out of scope for trigger (admin can only trigger active actions — they just see inactive ones on the dashboard for situational awareness) — and (2) the flash message on the login page, which is a new UI pattern with no existing infrastructure. The flash message is the only genuinely new pattern; all other changes are conditional branches in existing code.

**Primary recommendation:** Implement backend changes first (actions GET/POST, users PATCH, permissions GET), then frontend changes (dashboard, users page, action permission panel, login flash), treating the flash message as a self-contained URL-params approach to avoid adding a new store.

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| better-sqlite3 (via Drizzle) | existing | DB queries with admin bypass conditions | Already in use; synchronous query pattern established |
| @fastify/session | existing | Session storage and `is_admin` flag access | `request.session.is_admin` already used throughout |
| React (frontend) | existing | Conditional UI rendering | Already in use; `useAuth()` exposes `user.is_admin` |
| react-router | existing | Navigation on session expiry | `useNavigate` + `useLocation` pattern already established |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| URL search params | browser native | Flash message transport from redirect to login page | New pattern needed for session-expiry message — no flash store exists |
| Drizzle ORM `sql` | existing | Raw SQL for `is_admin` conditional in `permission_count` | Already used for the `trigger_count` SQL expression pattern |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| URL search params for flash | sessionStorage | URL params survives hard navigation; sessionStorage is simpler but fragile across auth redirect flows |
| URL search params for flash | Backend flash session key | Server-side flash is cleaner but adds backend complexity for a one-time message |

## Architecture Patterns

### Recommended Project Structure

No new files needed. All changes are edits to existing files:

```
backend/src/routes/
├── actions.ts                    # GET bypass + POST bypass (ADMIN-01, ADMIN-02)
└── admin/
    ├── users.ts                  # PATCH demotion guard + session destroy (ADMIN-03, ADMIN-04)
    └── permissions.ts            # GET action/:actionId excludes admins (ADMIN-06)

frontend/src/pages/
├── LoginPage.tsx                 # Read ?flash= param, render message (ADMIN-03 UX)
├── DashboardPage.tsx             # Pass is_admin to fetch; render inactive muted (ADMIN-02)
└── admin/
    ├── AdminUsersPage.tsx        # "All (admin)" cell, hide expand button (ADMIN-04, ADMIN-05)
    └── AdminActionsPage.tsx      # Prepend "All admin users" disabled row (ADMIN-06)
```

### Pattern 1: Backend Admin Bypass via Session Flag

**What:** Check `request.session.is_admin` before the permission table lookup. Admin users bypass the inner join entirely.
**When to use:** Any route that currently gates access via `userActionPermissions` inner join.

**GET /api/actions — current (lines 78-109):**
```typescript
// Currently always inner-joins user_action_permissions and filters is_active = 1
const permitted = db.select({...}).from(actions)
  .innerJoin(userActionPermissions, and(
    eq(userActionPermissions.action_id, actions.id),
    eq(userActionPermissions.user_id, userId)
  ))
  .where(eq(actions.is_active, 1))
  .all();
```

**GET /api/actions — after bypass (ADMIN-02):**
```typescript
const isAdmin = Boolean(request.session.is_admin);

if (isAdmin) {
  // Return ALL actions (active and inactive) — no permission join
  const allActions = db.select({...}).from(actions).all();
  return reply.send(allActions);
}

// Non-admin: existing permission-filtered query unchanged
const permitted = db.select({...}).from(actions)
  .innerJoin(userActionPermissions, and(
    eq(userActionPermissions.action_id, actions.id),
    eq(userActionPermissions.user_id, userId)
  ))
  .where(eq(actions.is_active, 1))
  .all();
return reply.send(permitted);
```

**POST /api/actions/:id/trigger — current (lines 194-207):**
```typescript
// Currently: permission check → 403 if no row
const permission = db.select().from(userActionPermissions)
  .where(and(
    eq(userActionPermissions.user_id, userId),
    eq(userActionPermissions.action_id, actionId)
  ))
  .get();

if (!permission) {
  return reply.status(403).send({ error: 'Forbidden' });
}

// Then: action existence + is_active check
const action = db.select().from(actions).where(eq(actions.id, actionId)).get();
if (!action || action.is_active !== 1) {
  return reply.status(404).send({ error: 'Action not found or inactive' });
}
```

**POST /api/actions/:id/trigger — after bypass (ADMIN-01):**
```typescript
const isAdmin = Boolean(request.session.is_admin);

// Load action first (needed for both admin and non-admin paths)
const action = db.select().from(actions).where(eq(actions.id, actionId)).get();
if (!action || action.is_active !== 1) {
  return reply.status(404).send({ error: 'Action not found or inactive' });
}

if (!isAdmin) {
  // Non-admin: require permission row
  const permission = db.select().from(userActionPermissions)
    .where(and(
      eq(userActionPermissions.user_id, userId),
      eq(userActionPermissions.action_id, actionId)
    ))
    .get();
  if (!permission) {
    return reply.status(403).send({ error: 'Forbidden' });
  }
}
// Admin falls through — no permission row required
```

Note: Admin trigger still 404s for inactive actions — the dashboard shows them muted but does not enable the trigger button. This matches the decision that admin sees inactive for context, not to trigger them.

### Pattern 2: Session Invalidation on Demotion

**What:** Call `sessionStore.destroyByUserId(userId)` when `is_admin` transitions from `true` to `false`.
**When to use:** Only when the PATCH explicitly sets `is_admin: false`.
**Existing art:** Line 167-169 in `admin/users.ts` — identical pattern for `is_active: false`.

```typescript
// After db.update(...).returning() resolves:
if (is_admin === false) {
  sessionStore.destroyByUserId(userId);
}
// (existing)
if (is_active === false) {
  sessionStore.destroyByUserId(userId);
}
```

Self-demotion guard to add before the DB update:
```typescript
if (is_admin === false && userId === request.session.user_id) {
  return reply.status(400).send({ error: 'Cannot remove your own admin role' });
}
```

This mirrors the existing self-deactivation guard at line 107.

### Pattern 3: Flash Message via URL Search Params

**What:** When session is destroyed by demotion, the demoted user's next API call returns 401. The frontend's `PrivateRoute` redirects to `/login`. The flash message "Your session has expired. Please log in again." is passed as a URL search param.

**Challenge:** The 401 response from any API call (e.g., `/api/actions`) is currently silently ignored or causes an empty state. The `AuthContext` polls `/api/auth/me` on mount to determine auth state. When the demoted user's session is gone, `/api/auth/me` returns 401, `AuthContext` sets `user = null`, and `PrivateRoute` fires `<Navigate to="/login" replace state={{ from: location }} />`.

**Current PrivateRoute (no flash support):**
```typescript
if (!user) {
  return <Navigate to="/login" replace state={{ from: location }} />
}
```

**No existing flash system.** The cleanest approach for a single message: pass it via location state, which `PrivateRoute` already uses for the `from` path.

**Option A — location.state flash (recommended):**
```typescript
// In PrivateRoute — after session expiry, pass flash via state
if (!user) {
  return <Navigate to="/login" replace state={{ from: location, flash: 'Your session has expired. Please log in again.' }} />
}
```

```typescript
// In LoginPage — read flash from location.state
const location = useLocation()
const flash = (location.state as { flash?: string } | null)?.flash ?? null
// Render flash above the form if present
```

**Option B — URL search param (`?flash=session_expired`):**
Slightly more visible in the URL, but avoids any state management concern across page renders.

Recommendation: **Option A** (location state) — it already uses state for `from`, is invisible in the URL bar, and clears automatically on navigate. No new infrastructure needed.

### Pattern 4: Frontend Admin UI Conditional Rendering

**AdminUsersPage — "All (admin)" display (ADMIN-04, ADMIN-05):**

The `AdminUser` interface has `is_admin: boolean`. Two changes to the user row render:

1. Permissions cell (line 573): render "All (admin)" text instead of `permission_count` when `user.is_admin` is true.
2. Permissions expand button (lines 578-590): conditionally omit the entire button block when `user.is_admin` is true.

```tsx
{/* Permissions column */}
<td className="px-4 py-3 tabular-nums text-muted-foreground">
  {user.is_admin
    ? <span className="text-xs font-medium text-primary/80">All (admin)</span>
    : user.permission_count}
</td>

{/* Actions column — Permissions button: hidden for admins */}
{!user.is_admin && (
  <button
    onClick={() => setExpandedUserId(isExpanded ? null : user.id)}
    ...
  >
    ...Permissions button...
  </button>
)}
```

**AdminActionsPage — "All admin users" row (ADMIN-06):**

The `ActionPermissionPanel` fetches `/api/admin/permissions/action/:actionId` which currently returns ALL users who have the permission, including admins. After the backend change, admins are excluded from this list. The frontend adds a pinned disabled row at the top:

```tsx
{/* Always-present disabled top row for admin group */}
<div className="flex items-center gap-3 rounded-md px-3 py-2 text-sm opacity-75 cursor-not-allowed">
  <input
    type="checkbox"
    checked={true}
    disabled={true}
    className="h-4 w-4 rounded border-border accent-primary"
  />
  <span className="flex-1 text-foreground">All admin users</span>
  <Badge variant="admin">Admin</Badge>
</div>
{/* Then regular user rows below */}
```

Note: The search filter must NOT apply to this pinned row — it is always visible regardless of userSearch value.

**DashboardPage — Muted inactive action cards (ADMIN-02):**

The DashboardPage does not know the current user's `is_admin` status from its own state, but `useAuth()` exposes it via `user.is_admin`. Two changes needed:

1. Import `useAuth` and read `user.is_admin`.
2. When admin: the `/api/actions` response already includes inactive actions from the backend — the frontend does not need to fetch differently. But it must:
   - Never show the empty state ("Ask your admin to grant you access") for admins
   - Render inactive cards with visual muting and disabled trigger button

The `ActionCard` component needs an `isInactive` prop (or derives it from `action.is_active === 0`). Currently `ActionCard` does not handle the inactive state — this needs to be added.

```tsx
// In ActionCard — add inactive visual muting
const isInactive = action.is_active === 0

// Apply opacity muting to card container when inactive
<div className={`rounded-lg border bg-card overflow-hidden flex flex-col ${animationClass} ${isInactive ? 'opacity-60' : ''}`}>
  ...
  <button
    ...
    disabled={isTriggering || isInactive}
    title={isInactive ? 'This action is inactive' : undefined}
    ...
  >
```

The `DashboardAction` interface already has `is_active: number` — no type changes needed.

For the empty state: add an `is_admin` check before rendering the empty state to ensure admins never see it.

```tsx
// In DashboardPage empty state
if (actions.length === 0 && !user?.is_admin) {
  return (
    <div ...>
      <p>Ask your admin to grant you access.</p>
    </div>
  )
}
// Admin with no actions: render normal (empty grid) or a different message
```

### Pattern 5: Backend permission_count Admin Indicator (ADMIN-04)

The `GET /api/admin/users` response includes a `permission_count` SQL subquery. For admin users, this count is meaningless but still returns a number. Two approaches:

**Option A — Return a sentinel string:** Change `permission_count` to return `null` for admins and let the frontend decide the display. The existing `permission_count: sql<number>` type would need to become `sql<number | null>`. The frontend already branches on `is_admin` for display, so `permission_count` value is ignored for admins regardless.

**Option B — Return the count as-is, only change display in frontend:** Since the frontend now renders "All (admin)" when `is_admin` is true, the actual `permission_count` value for admin users is never displayed. No backend change to `permission_count` is needed at all.

**Recommendation: Option B** — simpler, no type change, no API change. The frontend already conditions on `user.is_admin` to determine what to display. The numeric count is fetched but never shown.

### Anti-Patterns to Avoid

- **Checking `is_admin` from the DB on every trigger request:** The session already has `is_admin` cached. Re-querying the DB for admin status on every trigger adds latency with no benefit. Trust the session.
- **Blocking SSE admin broadcasts for inactive actions:** The pipeline poller only polls active actions (line 92 in `pipeline-poller.ts`: `.where(eq(actions.is_active, 1))`). Inactive actions never get status updates, so no SSE filtering change is needed.
- **Applying the userSearch filter to the pinned "All admin users" row:** The pinned row must always show regardless of search text. Apply filtering only to the `filteredUsers` array for regular users.
- **Destroying the performing admin's session during demotion:** The self-demotion guard at the PATCH layer prevents this. The `sessionStore.destroyByUserId(userId)` call targets the demoted user's ID, not the request's `user_id`.
- **Passing flash message through sessionStorage:** Session storage is per-tab and can be lost in redirect flows. Location state is scoped to the navigation event and is the established pattern in this codebase (already used for `from` in `PrivateRoute`).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Session invalidation | Custom session cleanup logic | `sessionStore.destroyByUserId()` (line 75 in session-store.ts) | Already implemented, synchronous, tested in deactivation flow |
| Admin status check | Re-query users table | `request.session.is_admin` | Session already has the flag; DB round-trip is unnecessary |
| Flash message store | Redux/Zustand flash state | Location state (react-router) | Established pattern; no new dependencies; clears on navigate |
| Permission filtering for SSE | Custom admin SSE logic | Existing `SseClient.isAdmin` flag | Already handles admin broadcast in `broadcastStatusUpdate` |

**Key insight:** This phase has zero new infrastructure. Every capability needed is already present in the codebase; the work is wiring conditionals to existing mechanisms.

## Common Pitfalls

### Pitfall 1: Trigger Allows Inactive Action for Admins
**What goes wrong:** The admin bypass in POST trigger removes the permission check but the action existence check (`action.is_active !== 1`) is also removed or reordered.
**Why it happens:** Developer moves the action load after the bypass and accidentally lets admin trigger inactive actions.
**How to avoid:** Load the action and check `is_active` before the bypass branch. The bypass only skips the permission row check, not the action state check. The decision doc confirms: trigger button is disabled for inactive cards on the frontend, and the backend should consistently reject trigger for inactive even for admins.
**Warning signs:** If an admin can trigger an inactive action via direct API call, the backend bypass is too broad.

### Pitfall 2: Session Destroyed Before Response Returns
**What goes wrong:** `sessionStore.destroyByUserId(userId)` is called before the PATCH response is sent. The performing admin's session (different user) is safe, but the implementation uses the wrong userId.
**Why it happens:** Copy-paste from deactivation code uses `userId` (the target) but mistakenly uses `request.session.user_id` (the actor).
**How to avoid:** `destroyByUserId` takes the TARGET user's ID. The actor's session is untouched. The self-demotion guard is the only protection against destroying the actor's own session.
**Warning signs:** Admin loses their session immediately after demoting another user.

### Pitfall 3: Demoted User's Flash Message Not Displayed
**What goes wrong:** The demoted user's session is destroyed. They make a request. `AuthContext.fetchMe()` returns 401. `user` becomes null. `PrivateRoute` redirects to `/login`. But the flash state is not passed in the navigate call.
**Why it happens:** The 401 handling in `AuthContext.fetchMe()` just sets `user = null` — it does not carry flash info. The redirect in `PrivateRoute` does not know WHY the user is null (was just logged in vs session expired).
**How to avoid:** Distinguish "session expired while active" from "not logged in" by checking if user WAS previously set. If `user` transitions from non-null to null without an explicit logout action, add a flash message to the redirect state.

Implementation approach:
```tsx
// In PrivateRoute — detect unexpected session loss
const { user, isLoading } = useAuth()
const prevUserRef = useRef(user)
useEffect(() => { prevUserRef.current = user }, [user])

if (!user) {
  const wasLoggedIn = prevUserRef.current !== null
  const flash = wasLoggedIn ? 'Your session has expired. Please log in again.' : undefined
  return <Navigate to="/login" replace state={{ from: location, flash }} />
}
```

Alternatively, the simplest approach: always show the flash message on login page when `state.flash` is present — it only gets set by PrivateRoute redirect, which only fires after auth check.

**Warning signs:** User is demoted, navigates to another page, gets redirected to login with no explanation.

### Pitfall 4: "All admin users" Row Included in Select All / Deselect All
**What goes wrong:** The "Select All" / "Deselect All" bulk operations in `ActionPermissionPanel` attempt to grant/revoke permissions for the pinned "All admin users" entry.
**Why it happens:** Bulk ops iterate over `allUsers` — if the pinned row data leaks into the users list (or if a virtual entry is added), it gets included.
**How to avoid:** The backend now returns only non-admin users from `GET /api/admin/permissions/action/:actionId`. The "All admin users" row is purely a frontend UI element — no user ID, no backend call. The bulk op iterates `allUsers` (real users from the backend response), which never includes admins.
**Warning signs:** `POST /api/admin/permissions` is called with a non-numeric or undefined `user_id`.

### Pitfall 5: Permissions Panel Opens for Admin Rows After Hiding Button
**What goes wrong:** The `expandedUserId` state can hold an admin user's ID if set before the admin status was known. After the button is hidden, clicking elsewhere doesn't collapse the panel.
**Why it happens:** If the `is_admin` field on a user changes (promotion or demotion while the page is open), the UI state and the data fall out of sync.
**How to avoid:** When the PATCH response comes back with `updated.is_admin === true`, also close the panel for that user: `setExpandedUserId((prev) => prev === userId ? null : prev)`. This is already handled by the `setUsers((prev) => prev.map(...))` pattern when the updated user is no longer expandable.
**Warning signs:** Permission panel visible under an admin user row after promotion.

## Code Examples

Verified patterns from existing codebase:

### Session is_admin Flag Access (actions.ts SSE, lines 145-157)
```typescript
// Source: backend/src/routes/actions.ts:145
const isAdmin = Boolean(request.session.is_admin);
let permittedActionIds: Set<number>;
if (isAdmin) {
  permittedActionIds = new Set<number>(); // unused for admins
} else {
  const perms = db.select({ action_id: userActionPermissions.action_id })
    .from(userActionPermissions)
    .where(eq(userActionPermissions.user_id, userId))
    .all();
  permittedActionIds = new Set(perms.map((p) => p.action_id));
}
```

### Destroy Sessions on Status Change (admin/users.ts, lines 167-169)
```typescript
// Source: backend/src/routes/admin/users.ts:167
if (is_active === false) {
  sessionStore.destroyByUserId(userId);
}
```

### Self-Deactivation Guard Pattern (admin/users.ts, lines 107-109)
```typescript
// Source: backend/src/routes/admin/users.ts:107
if (is_active === false && userId === request.session.user_id) {
  return reply.status(400).send({ error: 'Cannot deactivate your own account' });
}
```

### Config-Protected Admin Guard (admin/users.ts, lines 112-126)
```typescript
// Source: backend/src/routes/admin/users.ts:112
if (protectedUsername) {
  const [targetUser] = await db.select({ username: users.username })
    .from(users).where(eq(users.id, userId));
  if (targetUser?.username === protectedUsername) {
    if (is_admin === false) {
      return reply.status(403).send({ error: 'Cannot remove admin role from the config-protected admin account' });
    }
  }
}
```
The self-demotion guard follows this same early-return pattern and should be placed before this block.

### Badge Component with admin Variant (AdminUsersPage.tsx, lines 36-52)
```tsx
// Source: frontend/src/pages/admin/AdminUsersPage.tsx:36
function Badge({ children, variant = 'default' }: {
  children: React.ReactNode
  variant?: 'default' | 'success' | 'danger' | 'muted' | 'admin'
}) {
  return (
    <span className={cn(
      'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
      variant === 'admin' && 'bg-primary/10 text-primary',
      // ...
    )}>
      {children}
    </span>
  )
}
```

### useAuth Hook for is_admin (AuthContext.tsx)
```tsx
// Source: frontend/src/context/AuthContext.tsx
const { user } = useAuth()
const isAdmin = user?.is_admin ?? false
```

## State of the Art

| Old Approach | Current Approach | Impact |
|--------------|------------------|--------|
| Per-action permission check on every trigger | Admin bypass via session flag, then single action load | Fewer DB round-trips for admin triggers |
| No self-demotion guard | Explicit guard before DB write returns 400 | Prevents admin lockout |
| No session invalidation on demotion | `destroyByUserId` on `is_admin → false` | Demoted user access terminates immediately, not on session expiry |

## Open Questions

1. **How does the demoted user's SSE connection behave after session destruction?**
   - What we know: The SSE connection is long-lived and does not re-authenticate mid-stream. The session is checked at connection open time (`request.session.is_admin`). After demotion, the DB session row is deleted, but the SSE `EventSource` stays open at the browser until the next request fails or the connection closes.
   - What's unclear: If the demoted user has an open SSE connection, they still receive admin-targeted broadcasts (all actions) until they navigate or reload. The SSE stream does not re-validate session on each heartbeat.
   - Recommendation: Accept this as a minor gap. The dashboard re-fetches `/api/actions` on `permissions-changed` SSE events, but that event is only sent when individual permissions change, not when `is_admin` changes. A full reload or navigation will immediately kick the user to login (session gone). For a 15-50 user internal tool this is acceptable — add a note in comments but do not add SSE session re-validation (out of scope complexity).

2. **Does the `is_admin` field on the `AdminUser` frontend interface need updating?**
   - What we know: `AdminUser.is_admin` is typed as `boolean` in the frontend. The backend returns `is_admin: 0 | 1` (SQLite integer). The existing `users.flatMap` render code uses `user.is_admin` as a truthy check which works for `1` and `0`.
   - What's unclear: Whether the backend PATCH response coerces `is_admin` to boolean before returning. Looking at the `returning()` shape — it returns the raw SQLite column which is `0 | 1`, not a JS boolean. The frontend types it as `boolean` but receives an integer.
   - Recommendation: Keep the existing behavior (it works due to JS truthiness). No type refactoring needed for this phase.

3. **Empty state for admin with zero active actions?**
   - What we know: The decision says "Admins never see the empty state." But admins DO see inactive actions. What if there are literally no actions at all (new install)?
   - What's unclear: Should admin see a different empty message like "No actions configured — create one in Admin > Actions"?
   - Recommendation: Keep it simple. If `actions.length === 0` for admin, render the DashboardControls header with an empty grid. The `AdminActionsPage` already links to `/admin/actions/new`. No special admin empty state message is needed.

## Sources

### Primary (HIGH confidence)
- Direct codebase reading — all patterns verified in source files:
  - `backend/src/routes/actions.ts` — current permission query structure (lines 78-110, 194-207)
  - `backend/src/routes/admin/users.ts` — self-deactivation guard pattern (lines 107-109), session destroy on status change (lines 167-169), protected admin guard (lines 112-126)
  - `backend/src/routes/admin/permissions.ts` — `GET /action/:actionId` user list (lines 62-83)
  - `backend/src/auth/session-store.ts` — `destroyByUserId` implementation (lines 75-77)
  - `backend/src/services/pipeline-poller.ts` — `SseClient.isAdmin` flag in broadcast (lines 42-43)
  - `frontend/src/pages/admin/AdminUsersPage.tsx` — `Badge` component with `admin` variant, user row rendering
  - `frontend/src/pages/admin/AdminActionsPage.tsx` — `ActionPermissionPanel` structure, user list rendering
  - `frontend/src/pages/DashboardPage.tsx` — empty state, action fetch, SSE handler
  - `frontend/src/components/dashboard/ActionCard.tsx` — card rendering, `DashboardAction` interface
  - `frontend/src/context/AuthContext.tsx` — `AuthUser.is_admin` availability, `useAuth` pattern
  - `frontend/src/components/PrivateRoute.tsx` — redirect with location state pattern
  - `frontend/src/pages/LoginPage.tsx` — current error rendering, `useLocation` usage

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new dependencies; all verified in existing code
- Architecture: HIGH — patterns directly read from codebase, not inferred
- Pitfalls: HIGH — derived from concrete code analysis of the existing implementation

**Research date:** 2026-03-02
**Valid until:** 2026-04-02 (stable internal project, no external dependencies changing)
