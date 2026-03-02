---
status: complete
phase: 09-v1.1-polish
source: 09-01-SUMMARY.md
started: 2026-03-02T16:30:00Z
updated: 2026-03-02T16:35:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Admin users excluded from permission panel
expected: Open the permission panel for any action. Admin users should NOT appear as individually-toggleable checkbox rows. Only the pinned "All admin users" disabled row should represent admins.
result: pass

### 2. Reset password hidden for logged-in admin
expected: On the Admin Users page, your own row (marked with "(You)") should NOT show the Reset password (key) icon. Other local-auth users should still show it.
result: pass

### 3. Actions column right-aligned in Users table
expected: The Actions column header and action buttons in the Admin Users table are right-aligned, matching the Actions table style.
result: pass

### 4. Display Name field on registration
expected: The registration form shows a "Display Name (optional)" field between Username and Password. Registering with a display name saves it; leaving it blank still works.
result: pass

### 5. Profile page for display name editing
expected: Click your name in the header dropdown → "Profile" link appears. The profile page shows read-only username and an editable Display Name field. Changing it and clicking Save updates the header immediately.
result: pass

## Summary

total: 5
passed: 5
issues: 0
pending: 0
skipped: 0

## Gaps

[none]
