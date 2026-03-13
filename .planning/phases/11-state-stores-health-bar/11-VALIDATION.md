---
phase: 11
slug: state-stores-health-bar
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-13
---

# Phase 11 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 3.x (backend); frontend Vitest TBD (Wave 0) |
| **Config file** | backend: `backend/vitest.config.ts`; frontend: none — Wave 0 installs |
| **Quick run command** | `cd backend && npx vitest run --reporter=verbose 2>&1 \| tail -20` |
| **Full suite command** | `cd backend && npx vitest run 2>&1 \| tail -20` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd backend && npx vitest run --reporter=verbose 2>&1 | tail -20`
- **After every plan wave:** Run full backend suite + manual browser verification of Health Bar visibility
- **Before `/gsd:verify-work`:** Full suite must be green + manual walkthrough of all 5 success criteria
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 11-01-01 | 01 | 1 | HBAR-01 | unit | `npx vitest run useInstanceHealthStore.test.ts` | ❌ W0 | ⬜ pending |
| 11-01-02 | 01 | 1 | HBAR-02 | unit | `npx vitest run useInstanceHealthStore.test.ts` | ❌ W0 | ⬜ pending |
| 11-01-03 | 01 | 1 | HBAR-05 | unit | `npx vitest run useInstanceHealthStore.test.ts` | ❌ W0 | ⬜ pending |
| 11-02-01 | 02 | 1 | HBAR-01 | manual | Browser: Health Bar visible on all pages | N/A | ⬜ pending |
| 11-02-02 | 02 | 1 | HBAR-03 | manual | Browser: cleanup progress ring visible | N/A | ⬜ pending |
| 11-02-03 | 02 | 1 | HBAR-04 | manual | Browser: expanded panel shows breakdown | N/A | ⬜ pending |
| 11-03-01 | 03 | 2 | HBAR-05 | unit | `npx vitest run useInstanceHealthStore.test.ts` | ❌ W0 | ⬜ pending |
| 11-03-02 | 03 | 2 | HBAR-06 | manual | DevTools: single interval per poll type | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `frontend/vitest.config.ts` — Vitest config for frontend tests
- [ ] `frontend/src/stores/useInstanceHealthStore.test.ts` — stubs for HBAR-01, HBAR-02, HBAR-05
- [ ] Framework install: `npm install -D vitest @vitest/ui jsdom @testing-library/react @testing-library/user-event`

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Health Bar visible on all pages | HBAR-01 | Visual layout verification | Navigate dashboard, admin, monitoring routes; confirm bar above footer |
| Cleanup progress ring | HBAR-03 | Requires active cleanup operation | Trigger cleanup, verify ring animation in expanded panel |
| Expanded panel breakdown | HBAR-04 | Complex visual layout | Click expand, verify storage breakdown, top 3 projects, Sidekiq queue detail |
| Single interval guarantee | HBAR-06 | DevTools inspection | Navigate between pages, check `setInterval` count in DevTools |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
