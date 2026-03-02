---
created: 2026-03-02T07:00:20.183Z
title: Display app version in page footer and offline page
area: ui
files:
  - frontend/src/components/
  - frontend/public/offline.html
  - package.json
---

## Problem

There is currently no visible indicator of which version of the webapp is running. When troubleshooting or verifying deployments, users and admins need to quickly identify the running version without digging into build artifacts or server logs.

## Solution

Add a subtle version display in the page footer — should be visible but not prominent (e.g., small muted text). Source the version from `package.json` or a build-time injected variable. Include the same version info on the offline/fallback page so it's available even when the app is unreachable.
