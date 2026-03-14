---
phase: 12
slug: storage-overview-dashboard
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-14
---

# Phase 12 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest ^3.2.4 (jsdom environment) |
| **Config file** | `frontend/vitest.config.ts` |
| **Quick run command** | `cd frontend && npx vitest run src/stores/health-helpers.test.ts` |
| **Full suite command** | `cd frontend && npx vitest run` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd frontend && npx vitest run src/stores/health-helpers.test.ts`
- **After every plan wave:** Run `cd frontend && npx vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 12-01-01 | 01 | 0 | STOR-02 | unit | `npx vitest run src/stores/health-helpers.test.ts` | ⚠️ needs update | ⬜ pending |
| 12-01-02 | 01 | 0 | STOR-01 | unit | `npx vitest run src/components/monitoring/StorageDonut.test.ts` | ❌ W0 | ⬜ pending |
| 12-01-03 | 01 | 0 | STOR-04 | unit | `npx vitest run src/components/monitoring/SidekiqPanel.test.ts` | ❌ W0 | ⬜ pending |
| 12-01-04 | 01 | 0 | STOR-05 | unit | `npx vitest run src/components/monitoring/CleanupSummary.test.ts` | ❌ W0 | ⬜ pending |
| 12-02-01 | 02 | 1 | STOR-01 | unit | `npx vitest run src/components/monitoring/StorageDonut.test.ts` | ❌ W0 | ⬜ pending |
| 12-02-02 | 02 | 1 | STOR-01, STOR-03 | unit | `npx vitest run src/components/monitoring/StorageDonut.test.ts` | ❌ W0 | ⬜ pending |
| 12-03-01 | 03 | 1 | STOR-02 | unit | `npx vitest run src/stores/health-helpers.test.ts` | ⚠️ needs update | ⬜ pending |
| 12-04-01 | 04 | 1 | STOR-04 | unit | `npx vitest run src/components/monitoring/SidekiqPanel.test.ts` | ❌ W0 | ⬜ pending |
| 12-05-01 | 05 | 1 | STOR-05 | unit | `npx vitest run src/components/monitoring/CleanupSummary.test.ts` | ❌ W0 | ⬜ pending |
| 12-06-01 | 06 | 2 | STOR-03 | unit | `npx vitest run src/stores/health-helpers.test.ts` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `frontend/src/components/monitoring/StorageDonut.test.ts` — stubs for STOR-01, STOR-03 donut segment logic
- [ ] `frontend/src/components/monitoring/SidekiqPanel.test.ts` — stubs for STOR-04 panel rendering
- [ ] `frontend/src/components/monitoring/CleanupSummary.test.ts` — stubs for STOR-05 active/idle states
- [ ] Update `frontend/src/stores/health-helpers.test.ts` line 132 — top-3 assertion → top-10 for STOR-02

*No new framework installation needed — Vitest and jsdom are already configured.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Donut chart visual rendering at 12 o'clock start | STOR-01 | SVG visual alignment | Inspect donut in browser; first segment should start at top |
| Bar click navigates to Artifact Explorer | STOR-02 | Route navigation + pre-filter | Click a bar, verify URL contains `?projectId={id}` |
| Responsive bar orientation flip | STOR-02 | CSS media query behavior | Resize viewport below/above 1:1 aspect ratio |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
