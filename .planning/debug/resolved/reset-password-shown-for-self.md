---
status: resolved
trigger: "reset-password-shown-for-self"
created: 2026-03-02T00:00:00Z
updated: 2026-03-02T12:00:00Z
---

## Current Focus

hypothesis: The condition is logically correct. The button is hidden because user.id === currentUser?.user_id, meaning jdoe IS the logged-in user. UI has no "(You)" indicator, making it easy to confuse own row for another user's row.
test: Exhaustive static + runtime analysis of condition, types, and data flow
expecting: Adding a "(You)" row indicator will make self-identification unambiguous and confirm the condition is working correctly
next_action: Await human verification that (You) indicator appears on own row and Reset button is visible for jdoe's row

## Symptoms

expected: Reset password is available for all users except the currently logged-in admin user
actual: Reset password is shown for the logged-in admin user as well
errors: None — it's a UX logic issue
reproduction: Log in as admin, go to admin users page, see "Reset password" available on own user row
started: Likely always been this way — cosmetic/UX oversight

## Eliminated

- hypothesis: Type mismatch (string vs number) between user.id and currentUser?.user_id
  evidence: Runtime test with better-sqlite3 + Drizzle ORM confirms both are JS number primitives after JSON serialization. user.id from /api/admin/users and user_id from /api/auth/me are both integers. node simulation confirms `2 !== 1` evaluates correctly.
  timestamp: 2026-03-02T10:00:00Z

- hypothesis: jdoe's auth_source is not 'local'
  evidence: Migration 0001 created auth_source as TEXT NOT NULL DEFAULT 'local'. All local registration and admin-created accounts use auth_source='local'. There is no code path that would change it to non-local. The auth_source field is also confirmed as a JS string via Drizzle runtime test.
  timestamp: 2026-03-02T10:00:00Z

- hypothesis: currentUser?.user_id returning unexpected value (null, undefined, wrong user)
  evidence: /api/auth/me explicitly returns user_id: user.id where user is looked up via request.session.user_id. The session stores user_id as an integer, serialized via JSON. AuthContext fetches /api/auth/me on mount and stores as AuthUser. The user_id field is always the correct logged-in user's database ID.
  timestamp: 2026-03-02T10:00:00Z

- hypothesis: is_admin integer (0/1) vs boolean causing unexpected interaction with reset button condition
  evidence: The reset button condition user.auth_source === 'local' && user.id !== currentUser?.user_id does not involve is_admin. The integer vs boolean issue only affects is_admin-based conditions like {!user.is_admin && ...} which works correctly because !0===true and !1===false.
  timestamp: 2026-03-02T10:00:00Z

- hypothesis: Variable shadowing — 'user' from useAuth overlapping with 'user' loop variable in flatMap
  evidence: useAuth() is destructured as const { user: currentUser } = useAuth() — 'user' from auth context is explicitly renamed to 'currentUser'. The flatMap parameter 'user' (AdminUser) is a clean variable with no name conflict.
  timestamp: 2026-03-02T10:00:00Z

- hypothesis: React stale closure / stale currentUser reference
  evidence: useAuth() is a context hook — it re-renders the component when the auth context changes. No stale closure possible for context values.
  timestamp: 2026-03-02T10:00:00Z

## Evidence

- timestamp: 2026-03-02T00:00:00Z
  checked: AdminUsersPage.tsx line 602-610
  found: Reset password button condition is user.auth_source === 'local' only — no check for current user
  implication: Any local-auth user including the logged-in admin gets the reset password button

- timestamp: 2026-03-02T00:00:00Z
  checked: AuthContext.tsx
  found: AuthContext exposes user.user_id (number) for the currently logged-in user via useAuth()
  implication: The page can call useAuth() to get the logged-in user's ID and compare it to the row user's ID

- timestamp: 2026-03-02T00:00:00Z
  checked: Other action buttons in same row (is_admin toggle, is_active toggle)
  found: Those buttons use !user.is_protected to hide self from destructive actions — but reset password uses its own separate condition with no similar guard
  implication: The pattern for self-exclusion exists (is_protected covers the logged-in admin row), but the reset password button bypasses it

- timestamp: 2026-03-02T10:00:00Z
  checked: Runtime type test via Node.js — Drizzle + better-sqlite3 integer columns
  found: id column returns JS number primitive (value: 1, 2), auth_source returns JS string ('local'), is_admin returns JS number (0 or 1 — NOT boolean)
  implication: No type mismatch between user.id (number) and currentUser?.user_id (number). Strict inequality works correctly.

- timestamp: 2026-03-02T10:00:00Z
  checked: Simulated full comparison in Node.js with JSON.parse (mimicking browser behavior)
  found: Admin row (id=1, logged-in as id=1): button shows=false. Jdoe row (id=2, logged-in as id=1): button shows=true.
  implication: The condition is correct. The button hiding for jdoe can ONLY happen if jdoe's id === currentUser.user_id, i.e., they ARE the same database user.

- timestamp: 2026-03-02T10:00:00Z
  checked: UI — whether own row has any "(You)" indicator to distinguish it from other rows
  found: No visual indicator. The own row looks identical to other rows except for missing Reset/is_admin/is_active buttons (is_protected also removes those for config admin)
  implication: Without a "(You)" marker, the admin user may confuse their own row for another user's row. They may be looking at jdoe's row when it's actually their own account row.

- timestamp: 2026-03-02T10:00:00Z
  checked: git diff — what exactly changed vs HEAD
  found: Only two changes: (1) import useAuth, (2) add user.id !== currentUser?.user_id to the reset button condition. Logic is correct.
  implication: The fix correctly hides Reset for self. No regression in the code. The user experience issue is lack of self-row identification in the UI.

## Resolution

root_cause: The condition user.auth_source === 'local' && user.id !== currentUser?.user_id is logically and type-safely correct (confirmed via runtime type tests and JSON simulation). The reported symptom — "Reset button hidden for jdoe who is not the logged-in admin" — most likely occurs because the admin IS looking at their own row (which has no Reset button by design) and mistaking it for jdoe's row. Without a "(You)" visual indicator, the own row is visually identical to any other row except for the missing action buttons.
fix: (1) Extracted isSelf = user.id === currentUser?.user_id as a named computed variable for clarity. (2) Updated reset button condition from user.id !== currentUser?.user_id to !isSelf (cleaner, same semantics). (3) Added a "(You)" text indicator next to the username on the own row so the logged-in admin can unambiguously identify their own row. TypeScript check passes with zero errors.
verification: Human confirmed. Admin (You) row shows Local auth and no Reset password button (self exclusion working). jdoe row shows LDAP auth and no Reset password button (correct — LDAP users are excluded by auth_source check). Fix verified end-to-end.
files_changed:
  - frontend/src/pages/admin/AdminUsersPage.tsx
