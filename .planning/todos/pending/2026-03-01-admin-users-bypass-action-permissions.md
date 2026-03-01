---
created: 2026-03-01T17:16:28.421Z
title: Admin users bypass action permissions
area: api
files:
  - backend/src/routes/actions.ts:80-93
  - backend/src/routes/admin/actions.ts
  - frontend/src/pages/admin/AdminUsersPage.tsx
---

## Problem

Currently, admin users must be explicitly granted permission to each action via the permission management UI before they can trigger it. This is cumbersome — admins should have implicit access to all actions without manual authorization. The permission check at `backend/src/routes/actions.ts:80-93` enforces a strict `userActionPermissions` lookup even for admins.

## Solution

Modify the user-facing trigger endpoint (`POST /api/actions/:id/trigger`) to skip the permission check when `request.session.is_admin` is true. Similarly, update `GET /api/actions` to return all active actions for admins instead of only permission-joined ones. This keeps the permission system intact for regular users while giving admins full access.
