---
slug: gitlab-link-wrong-url
status: resolved
created: 2026-03-02
updated: 2026-03-02
---

## Issue
GitLab link button on action cards had two bugs:
1. Base URL was the app URL instead of GitLab instance URL
2. Linked to project home page instead of pipelines/scheduled pipelines view

## Root Cause
- `gitlabProjectUrl` was a relative path `/projects/:id`, resolved against app origin
- GitLab redirects `/projects/:id` and drops path suffixes like `/-/pipelines`
- `path_with_namespace` was never exposed to the frontend

## Fix
- Added `GET /api/app-config` endpoint exposing `gitlab.base_url`
- Added `useAppConfig` hook to fetch/cache config
- Backend resolves `path_with_namespace` from GitLab API, caches in memory, enriches GET /api/actions response
- Frontend builds URLs as `${gitlabBaseUrl}/${path_with_namespace}/-/pipeline_schedules` or `/-/pipelines` based on action type

## Commits
- Initial fix: app-config endpoint, useAppConfig hook, ActionCard URL construction
- c523c0e: pass gitlabBaseUrl to ActionCard in grouped view (missing prop)
- 2011ebc: use path_with_namespace instead of project ID for correct deep links
