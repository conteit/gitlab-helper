---
created: 2026-03-01T18:06:42.103Z
title: Improve action permissions expand UX on users page
area: ui
files:
  - frontend/src/pages/admin/AdminUsersPage.tsx
---

## Problem

The actions permissions section on users expands in a visually poor way — the expand/collapse UX for viewing and managing per-user action permissions is clunky and doesn't present the information cleanly. This makes it harder for admins to quickly review and manage which actions each user has access to.

## Solution

Redesign the action permissions expand section on the admin users page for better readability and usability. Consider a cleaner layout (e.g., compact chips/badges, better spacing, collapsible sections with smooth transitions) that makes permission state immediately scannable.
