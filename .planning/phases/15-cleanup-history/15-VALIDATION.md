---
phase: 15
slug: cleanup-history
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-14
---

# Phase 15 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest ^3.2.4 |
| **Config file** | `frontend/vitest.config.ts` |
| **Quick run command** | `cd frontend && npx vitest run src/components/cleanup-history/ src/db/` |
| **Full suite command** | `cd frontend && npx vitest run` |
| **Estimated runtime** | ~5 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd frontend && npx vitest run src/components/cleanup-history/ src/db/`
- **After every plan wave:** Run `cd frontend && npx vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 10 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 15-01-01 | 01 | 0 | HIST-01 | unit | `cd frontend && npx vitest run src/components/cleanup-history/cleanupHistoryHelpers.test.ts -t "deriveVerificationStatus"` | ❌ W0 | ⬜ pending |
| 15-01-02 | 01 | 0 | HIST-01 | unit | `cd frontend && npx vitest run src/components/cleanup-history/cleanupHistoryHelpers.test.ts -t "sortRecordsDesc"` | ❌ W0 | ⬜ pending |
| 15-01-03 | 01 | 0 | HIST-02 | unit | `cd frontend && npx vitest run src/components/cleanup-history/cleanupHistoryHelpers.test.ts -t "buildHistoryJsonString"` | ❌ W0 | ⬜ pending |
| 15-01-04 | 01 | 0 | HIST-03 | unit | `cd frontend && npx vitest run src/db/cleanupHistoryDb.test.ts -t "recoverStaleRecords"` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `frontend/src/components/cleanup-history/cleanupHistoryHelpers.test.ts` — stubs for HIST-01 (deriveVerificationStatus, sortRecordsDesc), HIST-02 (buildHistoryJsonString)
- [ ] `frontend/src/db/cleanupHistoryDb.test.ts` — stubs for HIST-03 (recoverStaleRecords with mocked IDB)

*Existing infrastructure covers framework install — Vitest already configured.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Safari private-mode banner displays and is dismissible | HIST-03 | Requires real Safari in private browsing mode | Open Safari → Private Window → navigate to /admin/monitoring?tab=history → verify banner appears → click dismiss → verify banner disappears |
| History tab renders cleanup cards with correct expand/collapse | HIST-01, HIST-02 | Visual/interactive UI behavior | Run cleanup → navigate to History tab → verify card shows collapsed info → click to expand → verify all detail fields present |
| IndexedDB persistence across page reloads | HIST-03 | Requires real browser storage | Run cleanup → close tab → reopen → verify history entry persists |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 10s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
