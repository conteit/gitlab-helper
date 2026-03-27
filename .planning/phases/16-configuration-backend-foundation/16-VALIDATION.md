---
phase: 16
slug: configuration-backend-foundation
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-27
---

# Phase 16 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 3.x |
| **Config file** | None detected — uses default Vitest config via `package.json` scripts |
| **Quick run command** | `cd backend && npm test` |
| **Full suite command** | `cd backend && npm test` |
| **Estimated runtime** | ~5 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd backend && npm test`
- **After every plan wave:** Run `cd backend && npm test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 16-01-01 | 01 | 1 | CONF-01 | unit | `cd backend && npx vitest run src/services/mr-service.test.ts` | ❌ W0 | ⬜ pending |
| 16-01-02 | 01 | 1 | CONF-02 | unit | `cd backend && npx vitest run src/routes/admin/mr-settings.test.ts` | ❌ W0 | ⬜ pending |
| 16-01-03 | 01 | 1 | CONF-03 | unit | `cd backend && npx vitest run src/services/mr-service.test.ts` | ❌ W0 | ⬜ pending |
| 16-01-04 | 01 | 1 | CONF-04 | unit | `cd backend && npx vitest run src/services/mr-service.test.ts` | ❌ W0 | ⬜ pending |
| 16-02-01 | 02 | 1 | ACCS-01 | unit | `cd backend && npx vitest run src/middleware/require-mr-monitoring.test.ts` | ❌ W0 | ⬜ pending |
| 16-03-01 | 03 | 2 | (write safety) | unit | `cd backend && npx vitest run src/services/dependency-dashboard-service.test.ts` | ❌ W0 | ⬜ pending |
| 16-03-02 | 03 | 2 | (write safety) | unit | `cd backend && npx vitest run src/gitlab/client.test.ts` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `backend/src/services/mr-service.test.ts` — stubs for CONF-01, CONF-03, CONF-04
- [ ] `backend/src/services/dependency-dashboard-service.test.ts` — stubs for write safety, 900K ceiling, lock behavior
- [ ] `backend/src/routes/admin/mr-settings.test.ts` — stubs for CONF-02 and settings CRUD
- [ ] `backend/src/middleware/require-mr-monitoring.test.ts` — stubs for ACCS-01
- [ ] `backend/src/gitlab/client.test.ts` — add put() test (GET/POST/DELETE already tested)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Admin UI form renders and saves settings | CONF-01..04 | Frontend rendering requires browser | Navigate to admin MR Monitoring page, fill form, verify save |
| GitLab project search/picker works | CONF-03 | Requires live GitLab API | Add a project via picker, verify it appears in monitored list |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 5s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
