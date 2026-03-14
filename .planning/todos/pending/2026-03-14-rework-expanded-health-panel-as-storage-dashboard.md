---
created: 2026-03-14T03:14:48.006Z
title: Rework expanded health panel as storage dashboard
area: ui
files:
  - frontend/src/components/health-bar/HealthBarExpanded.tsx
---

## Problem

The HealthBarExpanded panel currently displays storage breakdown by type and top-3 projects as plain text/numbers. It doesn't visually communicate that it's a storage breakdown dashboard. The raw number format makes it hard to quickly understand relative sizes and distribution.

## Solution

Redesign the expanded panel as a visual storage dashboard:
- Use stacked pie chart or horizontal bar charts for storage by type breakdown (artifacts, repositories, LFS, packages, etc.)
- Use bar charts for top-3 projects by artifact size
- Make the visual hierarchy clear: this is a storage breakdown view
- Consider also adding the "used" label improvement (e.g. "164.1 GB used") and total storage context from the gauge UX feedback
