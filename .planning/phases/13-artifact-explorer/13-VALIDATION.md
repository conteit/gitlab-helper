---
phase: 13
slug: artifact-explorer
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-14
---

# Phase 13 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest ^3.2.4 |
| **Config file** | `frontend/vitest.config.ts` (jsdom), `backend/vitest.config.ts` (node) |
| **Quick run command** | `cd frontend && npx vitest run src/components/artifact-explorer/ src/stores/useArtifactStore` |
| **Full suite command** | `cd frontend && npx vitest run && cd ../backend && npm run test` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd frontend && npx vitest run src/components/artifact-explorer/`
- **After every plan wave:** Run `cd frontend && npx vitest run && cd ../backend && npm run test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 13-01-01 | 01 | 0 | ARTF-01 | unit | `cd frontend && npx vitest run src/components/artifact-explorer/artifact-helpers.test.ts` | ❌ W0 | ⬜ pending |
| 13-01-02 | 01 | 0 | ARTF-02 | unit | `cd frontend && npx vitest run src/components/artifact-explorer/artifact-helpers.test.ts` | ❌ W0 | ⬜ pending |
| 13-01-03 | 01 | 0 | ARTF-03 | unit | `cd frontend && npx vitest run src/components/artifact-explorer/artifact-helpers.test.ts` | ❌ W0 | ⬜ pending |
| 13-01-04 | 01 | 0 | ARTF-04 | unit | `cd frontend && npx vitest run src/components/artifact-explorer/artifact-helpers.test.ts` | ❌ W0 | ⬜ pending |
| 13-01-05 | 01 | 0 | ARTF-05 | unit | `cd frontend && npx vitest run src/components/artifact-explorer/artifact-helpers.test.ts` | ❌ W0 | ⬜ pending |
| 13-01-06 | 01 | 0 | ARTF-06 | manual | n/a | n/a | ⬜ pending |
| 13-BE-01 | 01 | 0 | Backend | unit | `cd backend && npm run test -- --reporter=verbose 2>&1 \| tail -20` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `frontend/src/components/artifact-explorer/artifact-helpers.test.ts` — stubs for ARTF-01 through ARTF-05
- [ ] `frontend/src/components/artifact-explorer/artifact-helpers.ts` — pure helper functions (lock detection, filter, CSV export)
- [ ] `backend/src/services/artifact-loader.test.ts` — covers backend keyset pagination and NDJSON streaming logic
- [ ] `npm install @tanstack/react-virtual` — virtual scrolling dependency

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Virtual scrolling renders only visible rows; smooth scrolling with thousands of jobs | ARTF-06 | Visual/performance verification requires browser rendering | 1. Load a project with 1000+ jobs. 2. Scroll through the list. 3. Verify no frame drops. 4. Inspect DOM — only ~20 rows should be rendered at any time. |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
