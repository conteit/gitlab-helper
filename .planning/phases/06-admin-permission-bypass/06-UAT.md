---
status: complete
phase: 06-admin-permission-bypass
source: [06-01-SUMMARY.md, 06-02-SUMMARY.md]
started: 2026-03-02T00:00:00Z
updated: 2026-03-02T00:02:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Admin dashboard shows all actions including inactive
expected: Log in as admin. Dashboard shows all actions (active + inactive). Inactive actions appear muted (reduced opacity) with disabled trigger buttons. No "Ask your admin" empty state.
result: pass

### 2. Admin can trigger an active action without explicit permission
expected: As admin, click trigger on an active action that the admin user has NO explicit permission row for. The action should trigger successfully (GitLab pipeline fires).
result: pass

### 3. Admin cannot trigger an inactive action
expected: As admin, try to trigger an inactive action. The trigger button should be disabled. If you somehow send the request directly, the backend returns 404.
result: pass

### 4. Non-admin dashboard unchanged
expected: Log in as a non-admin user. Dashboard shows only actions the user has explicit permission for, all active. Empty state ("Ask your admin") shows if no permissions granted.
result: pass

### 5. Users page shows "All (admin)" for admin rows
expected: Go to Admin > Users page. Admin users should show "All (admin)" in the Permissions column instead of a numeric count.
result: pass

### 6. Permissions expand button hidden for admin rows
expected: On Admin > Users page, admin user rows should NOT have a Permissions expand button in the Actions column. Non-admin rows still show the button.
result: pass

### 7. Action permission panel has "All admin users" pinned row
expected: Go to Admin > Actions, expand an action's permission panel. At the top of the user list, a disabled always-checked "All admin users" row with an Admin badge should appear. It should not disappear when searching/filtering users.
result: pass

### 8. Self-demotion blocked
expected: As admin, try to remove your own admin role (PATCH is_admin=false on yourself). Should return a 400 error "Cannot remove your own admin role".
result: pass

### 9. Demoting another admin destroys their session
expected: As admin, demote another admin user (set is_admin=false). The demoted user's session should be invalidated — if they were logged in, they get redirected to login with a flash message "Your session has expired. Please log in again." displayed as a blue info banner above the login form.
result: pass

## Summary

total: 9
passed: 9
issues: 0
pending: 0
skipped: 0

## Gaps

[none]
