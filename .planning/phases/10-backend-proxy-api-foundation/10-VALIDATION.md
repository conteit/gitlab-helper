---
phase: 10
slug: backend-proxy-api-foundation
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-13
---

# Phase 10 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest ^3.2.4 |
| **Config file** | `backend/vitest.config.ts` |
| **Quick run command** | `cd backend && npm test 2>&1 \| tail -20` |
| **Full suite command** | `cd backend && npm test 2>&1 \| tail -30` |
| **Estimated runtime** | ~5 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd backend && npm test 2>&1 | tail -20`
- **After every plan wave:** Run `cd backend && npm test 2>&1 | tail -30`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 10-01-01 | 01 | 1 | API-02 | unit | `npm test -- --reporter=verbose 2>&1 \| grep intToGid` | ❌ W0 | ⬜ pending |
| 10-01-02 | 01 | 1 | API-02 | unit | `npm test -- --reporter=verbose 2>&1 \| grep graphql` | ❌ W0 | ⬜ pending |
| 10-02-01 | 02 | 1 | API-03 | unit | `npm test -- --reporter=verbose 2>&1 \| grep CleanupExecutor` | ❌ W0 | ⬜ pending |
| 10-03-01 | 03 | 1 | API-01, API-04 | integration | Manual: test with non-admin session cookie | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `backend/src/gitlab/gid.test.ts` — stubs for `intToGid()` and `projectIntToGid()` (API-02)
- [ ] `backend/src/gitlab/client.test.ts` — stubs for `graphql<T>()` 200-OK error detection (API-02)
- [ ] `backend/src/services/cleanup-executor.test.ts` — stubs for 409 concurrency guard (API-03)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Non-admin session receives 403 on `/api/admin/monitoring/*` | API-01 | Requires real session context | 1. Log in as non-admin 2. Hit any monitoring endpoint 3. Verify 403 response |
| No GitLab credentials leak in responses | API-01 | Requires inspection of response bodies | Review all endpoint responses for credential leakage |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 5s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
