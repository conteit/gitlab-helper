# Roadmap: GitLab Helper

## Milestones

- ✅ **v1.0 MVP** — Phases 1-5 (shipped 2026-03-02)
- ✅ **v1.1 Hardening** — Phases 6-9 (shipped 2026-03-02)

## Phases

<details>
<summary>✅ v1.0 MVP (Phases 1-5) — SHIPPED 2026-03-02</summary>

- [x] Phase 1: Foundation (3/3 plans) — completed 2026-03-01
- [x] Phase 2: Auth and User Lifecycle (5/5 plans) — completed 2026-03-01
- [x] Phase 3: Pipeline Proxy and Admin (6/6 plans) — completed 2026-03-01
- [x] Phase 4: Dashboard and Real-Time (4/4 plans) — completed 2026-03-01
- [x] Phase 5: Gap Closure (3/3 plans) — completed 2026-03-02

</details>

### ✅ v1.1 Hardening (Shipped 2026-03-02)

**Milestone Goal:** Admins bypass permission checks implicitly, version is visible in the footer, and operators can generate a clean production deployment ZIP.

- [x] **Phase 6: Admin Permission Bypass** - Admins can trigger any action and see all actions without manual permission grants; demotion invalidates sessions immediately
- [x] **Phase 7: Version Display** - App version is injected at build time and shown in the footer, with correct format for tagged and non-tagged commits
- [x] **Phase 8: Production Deployment ZIP** - Bash generator produces a clean, secret-free deployment archive with configurable port and image references
- [x] **Phase 9: v1.1 Polish** - Fix ADMIN-06 UX cosmetic gap, sync ROADMAP state tracking, backfill SUMMARY frontmatter

## Phase Details

### Phase 6: Admin Permission Bypass
**Goal**: Admin users can see all active actions and trigger any of them without explicit permission grants; demoting an admin invalidates their session immediately so elevated access cannot persist
**Depends on**: Phase 5 (v1.0 complete)
**Requirements**: ADMIN-01, ADMIN-02, ADMIN-03, ADMIN-04, ADMIN-05, ADMIN-06
**Success Criteria** (what must be TRUE):
  1. An admin user sees all active actions on the dashboard without any permission grants in the database
  2. An admin user can trigger any action; the trigger succeeds without a permission row existing
  3. Demoting a user from admin logs them out immediately — their next request is redirected to login
  4. The Users table shows "All (admin)" in the Permissions column for admin users, not a numeric count
  5. The permission expand panel is hidden for admin users on the Users page; the action permission list shows a disabled "All admin users" entry instead of listing admins individually
**Plans:** 2 plans

Plans:
- [x] 06-01-PLAN.md — Backend admin bypass (actions GET/POST, demotion guard, session invalidation, permission filtering)
- [x] 06-02-PLAN.md — Frontend admin UI (dashboard muting, users page display, permission panel group entry, flash message)

### Phase 7: Version Display
**Goal**: The app footer displays the running version — exact git tag on tagged commits and tag+short-SHA on untagged commits — injected at build time with no runtime API call required
**Depends on**: Phase 6
**Requirements**: VER-01, VER-02, VER-03, VER-04
**Success Criteria** (what must be TRUE):
  1. The main app footer displays a version string on every page after login
  2. A Docker image built from a tagged commit (e.g., `v1.1.0`) shows `v1.1.0` in the footer
  3. A Docker image built from an untagged commit shows `v1.1.0-abc1234` (tag+SHA) in the footer
  4. Building the Docker image without passing `APP_VERSION` build-arg defaults to `dev`, not a build error
**Plans:** 2/2 plans complete

Plans:
- [x] 07-01-PLAN.md — Build infrastructure + backend version (build script, Dockerfiles, docker-compose args, health endpoint, startup log)
- [x] 07-02-PLAN.md — Frontend footer (AppFooter component, AppLayout, LoginPage, RegisterPage integration)

### Phase 8: Production Deployment ZIP
**Goal**: A bash generator script produces a distributable deployment archive containing a clean production docker-compose.yml (no test LDAP, image references, configurable port), example config, and secrets skeleton — with a guard that prevents secrets from being bundled
**Depends on**: Phase 7
**Requirements**: DEPLOY-01, DEPLOY-02, DEPLOY-03, DEPLOY-04, DEPLOY-05
**Success Criteria** (what must be TRUE):
  1. Running `scripts/build-release.sh` produces a ZIP in `dist/` containing a working production docker-compose.yml
  2. The production compose has no `ldap` service and uses `image:` references, not `build:` directives
  3. The script accepts port and image tag/registry parameters and reflects them in the generated compose
  4. The ZIP contains an example `config.yml` and a secrets skeleton with no real credentials
  5. The script fails with a non-zero exit code if the zipinfo check detects any secrets-like paths in the archive
**Plans:** 1/1 plans complete

Plans:
- [x] 08-01-PLAN.md — Release pipeline script (build-release.sh) with Docker build/tag/push, deployment ZIP generation, and safety guardrails

### Phase 9: v1.1 Polish
**Goal**: Close cosmetic and documentation gaps from milestone audit — filter admin users from action permission panel, fix ROADMAP state tracking, backfill SUMMARY frontmatter
**Depends on**: Phase 8
**Requirements**: ADMIN-06 (cosmetic fix)
**Gap Closure**: Closes gaps from v1.1 milestone audit
**Success Criteria** (what must be TRUE):
  1. Admin users do not appear as individually-toggleable rows in the action permission panel on AdminActionsPage
  2. Phase 6 SUMMARY frontmatter contains correct `requirements_completed` entries
**Plans:** 1 plan

Plans:
- [x] 09-01-PLAN.md — Filter admin users from permission panel, backfill Phase 6 SUMMARY frontmatter

## Progress

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Foundation | v1.0 | 3/3 | Complete | 2026-03-01 |
| 2. Auth and User Lifecycle | v1.0 | 5/5 | Complete | 2026-03-01 |
| 3. Pipeline Proxy and Admin | v1.0 | 6/6 | Complete | 2026-03-01 |
| 4. Dashboard and Real-Time | v1.0 | 4/4 | Complete | 2026-03-01 |
| 5. Gap Closure | v1.0 | 3/3 | Complete | 2026-03-02 |
| 6. Admin Permission Bypass | v1.1 | 2/2 | Complete | 2026-03-02 |
| 7. Version Display | v1.1 | 2/2 | Complete | 2026-03-02 |
| 8. Production Deployment ZIP | v1.1 | 1/1 | Complete | 2026-03-02 |
| 9. v1.1 Polish | v1.1 | 1/1 | Complete | 2026-03-02 |
