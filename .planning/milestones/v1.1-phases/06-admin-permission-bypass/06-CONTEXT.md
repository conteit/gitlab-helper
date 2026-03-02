# Phase 6: Admin Permission Bypass - Context

**Gathered:** 2026-03-02
**Status:** Ready for planning

<domain>
## Phase Boundary

Admin users can see all active actions and trigger any of them without explicit permission grants in the database. Demoting an admin invalidates their session immediately so elevated access cannot persist. Frontend admin UIs reflect admin status clearly (no permission panel, "All (admin)" label, disabled group entry in action permission lists).

</domain>

<decisions>
## Implementation Decisions

### Admin Dashboard Behavior
- No visual indicator that admin is seeing all actions — this is the standard admin experience
- Admins see ALL actions, including inactive ones (inactive shown visually muted, trigger button disabled)
- Admins never see the empty state ("Ask your admin to grant you access")
- Active actions are triggerable without any permission row in `user_action_permissions`

### "All admin users" Entry in Action Permission List
- Disabled, always-checked row at the TOP of the action permission list
- Label: "All admin users" with an Admin badge
- Individual admin users are NOT listed separately — only the group entry
- Regular (non-admin) users listed below as normal toggleable rows

### Users Page Admin Display
- Permissions column shows "All (admin)" text instead of numeric count for admin users
- Permissions expand button is completely hidden for admin users (not disabled — hidden)
- No tooltip or explanation needed; "All (admin)" is self-explanatory

### Audit Trail
- No distinction for admin bypass triggers — triggers log identically to regular user triggers
- Admin bypass is default behavior, not a special case worth flagging
- AUDIT-01 (marking with `via: admin_bypass`) remains deferred to future release

### Demotion Flow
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

</decisions>

<specifics>
## Specific Ideas

- Admin seeing inactive actions is about giving a complete overview — they manage these via Admin > Actions, so seeing them on dashboard (muted, non-triggerable) provides context
- The "All admin users" disabled row should feel like a natural part of the permission list, not a special banner — it's a row like any other, just locked

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `sessionStore.destroyByUserId(userId)`: Already used for deactivation — reuse for demotion session invalidation
- `SseClient.isAdmin` flag: SSE stream already tracks admin status for broadcast filtering
- `Badge` component in `AdminUsersPage.tsx`: Has `admin` variant — can be reused for "All admin users" row
- `PermissionPanel` component: Contains the action permission list — will need conditional rendering for admins

### Established Patterns
- Permission checks via `userActionPermissions` inner join: Both `/api/actions` GET and `/api/actions/:id/trigger` POST use this — both need admin bypass
- `is_protected` guard: Config-protected admin cannot be demoted/deactivated — extend pattern for self-demotion guard
- Confirmation dialogs: `window.confirm()` used for admin toggle and deactivation

### Integration Points
- `backend/src/routes/actions.ts:74-110`: GET `/api/actions` — needs admin bypass to return all actions (including inactive, muted)
- `backend/src/routes/actions.ts:181-295`: POST `/api/actions/:id/trigger` — needs admin bypass for permission check
- `backend/src/routes/admin/users.ts:93-179`: PATCH `/api/admin/users/:id` — add self-demotion guard + session invalidation on demotion
- `backend/src/routes/admin/users.ts:23-48`: GET `/api/admin/users` — permission_count should return "admin" indicator for admin users
- `backend/src/routes/admin/permissions.ts:62-83`: GET `/api/admin/permissions/action/:actionId` — exclude admin users from individual list
- `frontend/src/pages/admin/AdminUsersPage.tsx:421-667`: Users page — hide permission panel for admins, show "All (admin)"
- `frontend/src/pages/DashboardPage.tsx:93-294`: Dashboard — fetch all actions for admins, show inactive muted

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 06-admin-permission-bypass*
*Context gathered: 2026-03-02*
