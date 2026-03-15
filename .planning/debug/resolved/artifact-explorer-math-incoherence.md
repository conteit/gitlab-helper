---
slug: artifact-explorer-math-incoherence
status: resolved
created: 2026-03-15
symptoms: Numbers don't add up in Artifact Explorer — protected counts mismatch, Current/After shows no delta, confusion between project vs instance scope
---

# Debug: Artifact Explorer Math Incoherence

## Root Cause Analysis

### Issue 1: "Current: 82.1 GB → After: 82.1 GB" shows NO change with selection

**Root cause:** `formatBytes` rounding. 82.1 GB - 34.8 MB = ~82.065 GB → still displays as "82.1 GB".

**Fix:** Show explicit delta instead of relying on the user to spot a difference. Add "(-34.8 MB)" delta. When values format identically, use higher precision or always show the delta.

### Issue 2: "Current: 82.1 GB" in preview bar is confusing scope

**Root cause:** `computePreviewStats.currentTotalBytes` = client-side sum of `getJobTotalSize()` across all project jobs. This is the sum of artifact sizes PER JOB (using `Math.max(artifacts_file.size, sum(artifacts[].size))`). But:
- This is NOT the same as GitLab's `job_artifacts_size` from project statistics
- The storage bar shows 157.9 GB = instance-wide `storage_size` sum from `/projects?statistics=true`
- These are completely different metrics with no label to distinguish them

**Fix:** Label the preview bar scope explicitly: "Project artifacts: 82.1 GB → After cleanup: 82.1 GB (-34.8 MB)". Drop "Current/After" which is ambiguous.

### Issue 3: Protected count discrepancy (4876 summary vs 46 table)

**Root cause:** The screenshot is from before the v1.4.1 fix. But even AFTER v1.4.1, when no filters are active, filtered count = total count, so they should match. If they don't match in production, it suggests `lockedJobIds` contains IDs not present in `activeJobs` — possible during streaming (incremental recomputation) or if `lockedJobIds` leaked from a previous project.

Wait — looking deeper: `lockedJobIds` groups by `ref::name`. With 10600 jobs, having 4876 unique successful ref::name combos is plausible. The table showing only 46 locked BEFORE our fix makes no sense if `jobs === filteredJobs === allJobs` (no filters active).

Hypothesis: the data was still streaming (Stop button visible). During streaming, batches may compute `lockedJobIds` incrementally — earlier batches may have identified 4876 locked IDs, but by the time 10600 jobs are rendered, only 46 of those IDs remain as "most recent successful" because later batches superseded them. BUT `lockedJobIds.size` in state might be stale if React rendering lags behind Zustand updates.

Actually no — each batch does `set({ activeJobs: currentJobs, lockedJobIds: computeLockedJobIds(currentJobs) })` atomically. The lockedJobIds should always be derived from the same activeJobs.

Most likely: the screenshot captured an intermediate render. Not a persistent bug.

### Issue 4: Storage bar (157.9 GB) vs project total (82.1 GB)

**Not a bug** — different scopes. But needs clarification:
- 157.9 GB = instance-wide total from `storage_size` (all projects, all storage types: repos, LFS, artifacts, etc.)
- 82.1 GB = artifact bytes for ONE project (client-computed from jobs API)
- These shouldn't be compared; the bar should label its scope

### Summary of fixes needed

1. Preview bar: show explicit delta ("−34.8 MB") instead of relying on Current/After comparison
2. Preview bar: label as "Project artifacts" not just "Current"
3. Remove the "After" prediction or make it useful (e.g., only show it when the delta is significant enough to display)
4. Consider adding "selected % of deletable" metric instead of absolute After
