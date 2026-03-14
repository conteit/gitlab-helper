---
phase: 14
slug: cleanup-execution-verification
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-14
---

# Phase 14 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 3.2.x |
| **Config file** | `frontend/vitest.config.ts` (jsdom environment) |
| **Quick run command** | `cd frontend && npx vitest run src/stores/useCleanupStore.test.ts src/components/cleanup/` |
| **Full suite command** | `cd frontend && npx vitest run && cd ../backend && npm test` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd frontend && npx vitest run src/stores/useCleanupStore.test.ts`
- **After every plan wave:** Run `cd frontend && npx vitest run && cd ../backend && npm test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 14-01-01 | 01 | 0 | CLEN-03 | unit | `npx vitest run src/stores/useCleanupStore.test.ts` | ❌ W0 | ⬜ pending |
| 14-01-02 | 01 | 0 | CLEN-04 | unit | `npx vitest run src/stores/useCleanupStore.test.ts` | ❌ W0 | ⬜ pending |
| 14-01-03 | 01 | 0 | CLEN-05 | unit | `npx vitest run src/stores/useCleanupStore.test.ts` | ❌ W0 | ⬜ pending |
| 14-01-04 | 01 | 0 | VRFY-01 | unit | `npx vitest run src/stores/useCleanupStore.test.ts` | ❌ W0 | ⬜ pending |
| 14-01-05 | 01 | 0 | VRFY-02 | unit | `npx vitest run src/stores/useCleanupStore.test.ts` | ❌ W0 | ⬜ pending |
| 14-02-01 | 02 | 1 | CLEN-01 | unit | `npx vitest run src/components/cleanup/` | ❌ W0 | ⬜ pending |
| 14-03-01 | 03 | 1 | CLEN-02 | unit | `cd backend && npm test` | ✅ | ⬜ pending |
| 14-04-01 | 04 | 2 | VRFY-03 | manual | — | — | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `frontend/src/stores/useCleanupStore.test.ts` — stubs for CLEN-03, CLEN-04, CLEN-05, VRFY-01, VRFY-02
- [ ] `frontend/src/components/cleanup/cleanup-helpers.test.ts` — stubs for pure helper functions

*Existing `cleanup-executor.test.ts` covers backend CLEN-02 — no new backend test files needed.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| "GitLab statistics update asynchronously (~90 min)" notice displayed prominently | VRFY-03 | Visual layout/positioning verification | 1. Complete a cleanup run 2. Verify notice text appears in verification view 3. Confirm it's visible from first poll |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
