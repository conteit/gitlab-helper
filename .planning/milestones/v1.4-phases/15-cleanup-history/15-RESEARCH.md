# Phase 15: Cleanup History - Research

**Researched:** 2026-03-14
**Domain:** IndexedDB persistence (idb library), tab navigation, expand/collapse UI, JSON export, Safari private-mode detection
**Confidence:** HIGH

## Summary

Phase 15 introduces an IndexedDB-backed audit log of all cleanup operations. The codebase has no prior IndexedDB usage — `idb` (v8) is the locked library choice from CONTEXT.md, providing a tiny promise-based wrapper around the raw IDB API with TypeScript DBSchema typing. The main technical surface areas are: schema design, write-through integration into `useCleanupStore`, a tab-based Admin Monitoring page restructure, collapsible card UI, and a Safari private-mode graceful fallback.

The existing project has strong, tested patterns to follow: pure-function exports for Vitest unit testing (no DOM), module-level refs for timers, individual Zustand selectors to avoid re-render churn, and a CSV export pattern (pure-string-builder + DOM side-effect) directly applicable to JSON export. None of these patterns require deviation for this phase.

Safari private-mode detection is the only subtle area: Safari throws a `SecurityError` (DOMException) asynchronously when `indexedDB.open()` is called in private mode — the safest detection strategy is a `try/catch` around the `openDB` probe call at module initialisation time. No synchronous `window.indexedDB` check is reliable across all browser/mode combinations.

**Primary recommendation:** Implement `frontend/src/db/cleanupHistoryDb.ts` as a single module exposing typed async operations over an `idb`-managed store, with an exported `detectIndexedDbAvailable()` probe used at app startup to set a React context flag consumed by the History tab.

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Card list layout — each cleanup is a card with key stats visible at a glance
- Collapsed card shows: project name, timestamp, status badge (verified/partial/unverified), space reclaimed
- Tap/click expands card inline to reveal full detail
- Color-coded pill badges: green "Verified", amber "Partial", gray "Unverified"
- Empty state: centered message "No cleanup operations yet" with subtle icon, pointing toward Artifact Explorer
- No count badge on the History tab
- Write record to IndexedDB on cleanup start (with 'running' status), update throughout execution
- No retention limit
- Clear All button with confirmation dialog — audit-log the clear-history action itself
- Use `idb` library as lightweight IndexedDB wrapper (first IndexedDB usage in codebase)
- Safari private-mode: persistent but dismissible banner, no in-memory fallback
- History lives as a tab on Admin Monitoring page: "Overview" tab and "History" tab
- Remove existing CleanupSummary section from Overview tab
- Entry points: CleanupResultView "View in History" link; HealthBar expanded "History" link
- Collapsed card: project name, timestamp, status badge, space reclaimed
- Expanded card adds: artifact counts 2x2 grid, storage before/expected/actual, duration + verification detail, error messages, aborted "Remaining: N"
- "Export History" button downloads all entries as JSON — follows Phase 13 pure-function + DOM side-effect pattern
- JSON export file naming: Claude's discretion

### Claude's Discretion
- IndexedDB schema design and migration strategy
- Exact card expand/collapse animation
- Tab component implementation (existing shadcn Tabs or custom)
- Error message display formatting in expanded cards
- JSON export file naming convention

### Deferred Ideas (OUT OF SCOPE)
- Scheduled automatic cleanup rules (CLN-01)
- Cross-project cleanup queue (CLN-03)
- Server-side cleanup history storage
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| HIST-01 | Admin can view reverse-chronological list of all cleanup operations with status badges (verified, partial, unverified) | IndexedDB `getAll()` with in-memory reverse sort; badge logic derived from verification state; card-list UI with expand/collapse |
| HIST-02 | Each history entry shows timestamp, project, artifact count (requested/confirmed/skipped/failed), size (before/expected/actual), duration, verification status | CleanupHistoryRecord schema captures all fields from existing `CleanupSummaryEvent` and `VerificationState`; `formatBytes` and `formatElapsedSeconds` already available |
| HIST-03 | Cleanup history persists in IndexedDB across sessions with graceful fallback for Safari private mode | `idb` openDB pattern for persistence; async `try/catch` probe for Safari detection; dismissible banner component |
</phase_requirements>

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `idb` | ^8.0.3 | Promise-based IndexedDB wrapper with TypeScript DBSchema typing | Locked per CONTEXT.md; authored by Jake Archibald (Google Chrome team); ~1.19kB brotli; used across major PWA codebases |
| Vitest | ^3.2.4 (already installed) | Unit testing of pure helper functions | Already in use; no new test framework needed |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Tailwind CSS (already installed) | ^4.2.1 | Card layout, badge pills, tab styling | All UI in this project uses Tailwind — no exception |
| Lucide React (already installed) | ^0.575.0 | Icons for empty state, badges | Already used throughout; `History`, `Trash2`, `CheckCircle2` are available |
| React Router (already installed) | ^7.13.1 | Navigation from CleanupResultView and HealthBarExpanded to History tab | `useNavigate` pattern already established |

### No New Dependencies Needed (discretion area)
Radix UI / shadcn Tabs are NOT installed (no `@radix-ui/*` in package.json, no `src/components/ui/` directory). A lightweight custom tab implementation using Tailwind is the correct approach — avoids introducing Radix UI just for one tab set and matches the project's hand-rolled component style (no shadcn usage exists anywhere).

**Installation (only new dependency):**
```bash
cd frontend && npm install idb
```

---

## Architecture Patterns

### Recommended Project Structure
```
frontend/src/
├── db/
│   └── cleanupHistoryDb.ts       # IndexedDB module: openDB, CRUD, export, detection
├── stores/
│   └── useCleanupStore.ts        # Hook into lifecycle to write/update IndexedDB records
├── pages/admin/
│   └── AdminMonitoringPage.tsx   # Refactor to two-tab layout (Overview / History)
└── components/
    ├── monitoring/
    │   └── CleanupSummary.tsx    # REMOVE (replaced by History tab)
    └── cleanup-history/
        ├── CleanupHistoryTab.tsx      # History tab root: list or private-mode notice
        ├── CleanupHistoryCard.tsx     # Individual collapsible card
        ├── CleanupHistoryBadge.tsx    # Status pill (Verified/Partial/Unverified)
        └── cleanupHistoryHelpers.ts   # Pure functions: status derivation, export — TESTED
```

### Pattern 1: IndexedDB Schema with idb DBSchema
**What:** Define a typed DBSchema interface, open the DB at module init, export async operations.
**When to use:** Single module owns the DB connection — no per-component openDB calls.

```typescript
// Source: https://github.com/jakearchibald/idb (DBSchema typing section)
import { openDB, DBSchema, IDBPDatabase } from 'idb'

interface CleanupHistoryDB extends DBSchema {
  'cleanup-records': {
    value: CleanupHistoryRecord
    key: string            // UUID: record.id
    indexes: { 'by-startedAt': number }
  }
}

let _db: IDBPDatabase<CleanupHistoryDB> | null = null

export async function getDb(): Promise<IDBPDatabase<CleanupHistoryDB>> {
  if (_db) return _db
  _db = await openDB<CleanupHistoryDB>('gitlab-helper-cleanup-history', 1, {
    upgrade(db) {
      const store = db.createObjectStore('cleanup-records', { keyPath: 'id' })
      store.createIndex('by-startedAt', 'startedAt')
    },
  })
  return _db
}
```

### Pattern 2: Safari Private-Mode Detection via Async Probe
**What:** Attempt to open a throwaway DB in a `try/catch`. Safari private mode throws `SecurityError` (DOMException) from `indexedDB.open()` — this propagates as a rejection through idb's `openDB`.
**When to use:** Called once at app startup; result stored in module-level variable or React context.

```typescript
// Source: verified across MDN, localForage, Dexie.js issue trackers
export async function detectIndexedDbAvailable(): Promise<boolean> {
  try {
    const probe = await openDB('__idb-probe__', 1)
    probe.close()
    return true
  } catch {
    return false
  }
}
```

**Important:** `window.indexedDB` may exist even in private mode (browser exposes the API object), so a synchronous null-check is unreliable. Always use the async probe approach. The Dexie.js and localForage projects both document this pattern.

### Pattern 3: Write-Through Integration into useCleanupStore
**What:** Hook into cleanup lifecycle events inside `useCleanupStore` SSE handlers to write/update records.
**When to use:** Keeps IndexedDB writes co-located with state transitions — no new Zustand store needed.

Key lifecycle hooks:
- `confirmCleanup()` — write record with `status: 'running'`, `startedAt`, `projectId`, `projectName`, `artifactCount`, `totalBytes`
- `cleanup:complete` SSE event — patch record with `summary`, `status: 'complete'`
- `cleanup:aborted` SSE event — patch record with `summary`, `status: 'aborted'`
- Verification `pollVerification()` — patch record with final `verification` state and derived `verificationStatus`

```typescript
// Pattern: fire-and-forget DB write (non-blocking, non-critical)
void getDb().then(db => db.put('cleanup-records', record)).catch(() => {/* non-fatal */})
```

### Pattern 4: Pure-Function Export for Testability
**What:** All non-DOM logic in `cleanupHistoryHelpers.ts` exported as pure functions, tested in Vitest without DOM.
**When to use:** Consistent with Phase 12-13 established pattern (computeDonutSegments, buildArtifactsCsvString).

Functions to export as pure:
- `deriveVerificationStatus(record: CleanupHistoryRecord): 'verified' | 'partial' | 'unverified'`
- `buildHistoryJsonString(records: CleanupHistoryRecord[]): string`
- `sortRecordsDesc(records: CleanupHistoryRecord[]): CleanupHistoryRecord[]`

### Pattern 5: Tab Navigation (Custom, Tailwind-only)
**What:** No Radix UI installed — implement a lightweight tab switcher with `useState` and aria attributes.
**When to use:** This is the only tab set in the app; introducing Radix just for this is excessive.

```tsx
// Minimal accessible tab set — no external dependencies
const [activeTab, setActiveTab] = useState<'overview' | 'history'>('overview')

<div role="tablist" className="flex border-b border-border mb-6">
  <button
    role="tab"
    aria-selected={activeTab === 'overview'}
    onClick={() => setActiveTab('overview')}
    className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
      activeTab === 'overview'
        ? 'border-primary text-foreground'
        : 'border-transparent text-muted-foreground hover:text-foreground'
    }`}
  >
    Overview
  </button>
  {/* ... History tab button */}
</div>
```

### CleanupHistoryRecord Schema (Claude's Discretion — Recommendation)

```typescript
export interface CleanupHistoryRecord {
  id: string                    // crypto.randomUUID() — generated on write
  startedAt: number             // Date.now() epoch ms — used as index key
  projectId: number
  projectName: string
  artifactCount: number         // requested count
  totalBytes: number            // bytes selected for deletion
  status: 'running' | 'complete' | 'aborted'
  summary: {
    totalProcessed: number
    totalConfirmed: number
    totalSkipped: number
    totalErrored: number
    elapsedMs: number
  } | null
  verification: {
    beforeBytes: number
    expectedBytes: number
    actualBytes: number | null
    pollCount: number
    isVerified: boolean
  } | null
  errors: string[]
}
```

**Derived at render time (not stored):**
- `verificationStatus: 'verified' | 'partial' | 'unverified'` — derived from `verification.isVerified` and `summary.totalConfirmed` vs `artifactCount`
- `spaceReclaimed: number` — `verification.beforeBytes - (verification.actualBytes ?? verification.expectedBytes)`

**Migration strategy:** Schema is version 1. If future schema changes are needed, bump the `version` parameter in `openDB` and add a case in the `upgrade` callback per idb's versioning pattern. For v1, no migration is needed — fresh store creation only.

### Anti-Patterns to Avoid
- **Do not call `openDB` in component render or in every store action.** Module-level singleton via `getDb()` is the correct pattern — avoids multiple DB connections.
- **Do not check `window.indexedDB !== undefined` to detect private mode.** Safari exposes the object even when non-functional. Only the async probe is reliable.
- **Do not block cleanup start on IndexedDB write.** Writes are fire-and-forget; a failed write must not prevent cleanup from proceeding.
- **Do not store derived values (`verificationStatus`, `spaceReclaimed`) in IndexedDB.** Compute at render time from stored raw data — keeps schema stable.
- **Do not use object selectors from Zustand for history list.** Use individual selectors per Phase 11 decision to avoid spurious re-renders.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| IndexedDB promise wrapper | Custom promisify layer | `idb` library | `idb` handles transaction auto-commit, cursor async iteration, TypeScript typing, and browser edge cases |
| DB version migrations | Ad-hoc migration scripts | `idb` `upgrade` callback with `oldVersion` switch | Built-in versioning handles parallel tab upgrades via `blocked`/`blocking` callbacks |
| UUID generation | Custom ID generator | `crypto.randomUUID()` | Browser-native, cryptographically random, no dependency needed |

**Key insight:** IndexedDB's async transaction model has many gotchas (transaction auto-commit on microtask boundaries, cursor iteration patterns, upgrade version contention). `idb` resolves these correctly — the raw IDB API should not be touched directly.

---

## Common Pitfalls

### Pitfall 1: Transaction Auto-Commit on Await
**What goes wrong:** Awaiting a non-IDB promise inside an `idb` transaction closes the transaction before the write completes, throwing `TransactionInactiveError`.
**Why it happens:** IndexedDB auto-commits a transaction when the JS event loop is idle and no pending requests exist. Awaiting a `fetch()` or `setTimeout` hands control back to the event loop.
**How to avoid:** Never await non-IDB operations inside a transaction. Use `db.put(storeName, value)` shorthand which creates an implicit auto-committed transaction per operation.
**Warning signs:** `TransactionInactiveError` in console logs.

### Pitfall 2: Multiple openDB Calls Creating Multiple Connections
**What goes wrong:** Each component or store action calling `openDB(...)` independently creates multiple database connections, which can block version upgrades and cause `blocked` events.
**How to avoid:** Singleton `getDb()` function with a module-level cached promise. Return cached instance if already open.

### Pitfall 3: Safari Private Mode — Late Error
**What goes wrong:** `window.indexedDB` exists in Safari private mode, so a sync check passes. The error only surfaces when `indexedDB.open()` is called, as a `SecurityError` DOMException in the request's error handler (not a thrown exception from the call itself, but `idb` surfaces it as a rejected promise).
**How to avoid:** Use the async probe in `detectIndexedDbAvailable()` at app startup, before any cleanup history reads/writes. Store the result in a module-level variable (`let _idbAvailable: boolean | null = null`) set after the probe resolves.
**Warning signs:** App crash or silent failure when Safari users try to view History tab.

### Pitfall 4: ITP Storage Eviction (Safari, Non-Private)
**What goes wrong:** Safari's Intelligent Tracking Prevention (ITP) evicts all browser storage (including IndexedDB) after 7 days of inactivity for a site. History records disappear silently.
**Why it happens:** ITP is applied to all sites unless they are bookmarked or used regularly.
**How to avoid:** This is a known Safari limitation, not a bug. Document in UI: consider adding a tooltip on the export button noting that exported JSON is the durable backup. Out of scope to "fix" per CONTEXT.md decisions.

### Pitfall 5: Record Written But Never Updated (Browser Crash)
**What goes wrong:** If the browser crashes mid-cleanup, the record stays in `status: 'running'` forever.
**How to avoid:** On app load, query for any records with `status: 'running'` and mark them `status: 'aborted'` with a note (e.g., `errors: ['Cleanup interrupted — browser closed during execution']`). Do this in `cleanupHistoryDb.ts` startup logic.

---

## Code Examples

Verified patterns from official sources:

### Open DB and Typed Operations
```typescript
// Source: https://github.com/jakearchibald/idb (README)
import { openDB, DBSchema } from 'idb'

interface CleanupHistoryDB extends DBSchema {
  'cleanup-records': {
    value: CleanupHistoryRecord
    key: string
    indexes: { 'by-startedAt': number }
  }
}

const dbPromise = openDB<CleanupHistoryDB>('gitlab-helper-cleanup-history', 1, {
  upgrade(db) {
    const store = db.createObjectStore('cleanup-records', { keyPath: 'id' })
    store.createIndex('by-startedAt', 'startedAt')
  },
})

// Get all records (sort descending in-memory — IDB ascending only)
export async function getAllRecords(): Promise<CleanupHistoryRecord[]> {
  const db = await dbPromise
  const all = await db.getAll('cleanup-records')
  return all.sort((a, b) => b.startedAt - a.startedAt)
}

// Put (insert or update) a record
export async function putRecord(record: CleanupHistoryRecord): Promise<void> {
  const db = await dbPromise
  await db.put('cleanup-records', record)
}

// Clear all records
export async function clearAllRecords(): Promise<void> {
  const db = await dbPromise
  await db.clear('cleanup-records')
}
```

### JSON Export (following Phase 13 Pattern)
```typescript
// Pure function — testable without DOM (mirrors buildArtifactsCsvString pattern)
export function buildHistoryJsonString(records: CleanupHistoryRecord[]): string {
  return JSON.stringify(records, null, 2)
}

// DOM side-effect — not tested directly
export function exportHistoryJson(records: CleanupHistoryRecord[]): void {
  const content = buildHistoryJsonString(records)
  const blob = new Blob([content], { type: 'application/json;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const today = new Date().toISOString().slice(0, 10)
  const filename = `gitlab-helper-cleanup-history-${today}.json`
  const link = document.createElement('a')
  link.setAttribute('href', url)
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
```

### Verification Status Derivation
```typescript
// Pure function — determines badge color for a history card
export function deriveVerificationStatus(
  record: CleanupHistoryRecord
): 'verified' | 'partial' | 'unverified' {
  if (!record.verification) return 'unverified'
  if (record.verification.isVerified) return 'verified'
  // Partial: cleanup completed (not running) but verification not yet confirmed
  if (record.status !== 'running' && record.verification.actualBytes !== null) return 'partial'
  return 'unverified'
}
```

### Stale 'running' Record Cleanup on Startup
```typescript
// Called once at module init — marks interrupted cleanups as aborted
export async function recoverStaleRecords(): Promise<void> {
  const db = await dbPromise
  const all = await db.getAll('cleanup-records')
  for (const record of all) {
    if (record.status === 'running') {
      await db.put('cleanup-records', {
        ...record,
        status: 'aborted',
        errors: [...record.errors, 'Cleanup interrupted — browser was closed during execution'],
      })
    }
  }
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Raw IndexedDB API (callbacks, onsuccess/onerror) | `idb` promise wrapper with TypeScript DBSchema | idb v4+ (stable since 2019) | Dramatically simpler; transaction handling, cursor iteration, and typing are handled |
| localStorage for persistence | IndexedDB for structured data | Web standard evolution | localStorage is synchronous and string-only; IndexedDB handles structured objects and is async |
| Radix UI Tabs | Custom Tailwind tab bar | N/A for this project | Project has no Radix UI installed; custom tabs avoid a new dependency for a single component |

**Deprecated/outdated:**
- Raw IDB `IDBOpenDBRequest` / `onsuccess` callbacks: Replaced by `idb` throughout modern PWA codebases — do not use raw API.
- `localForage`: Heavier alternative that includes multiple driver fallbacks; overkill when the project targets modern browsers only.

---

## Open Questions

1. **Tab deep-linking / URL-based active tab**
   - What we know: React Router v7 is installed; current Admin Monitoring page has no sub-navigation.
   - What's unclear: Should "View in History" navigate to `/admin/monitoring?tab=history` with URL param, or just programmatically set tab state?
   - Recommendation: Use a URL search param (`?tab=history`) so the link from CleanupResultView is shareable/bookmarkable. Read on mount with `useSearchParams` from react-router. This is standard React Router pattern. Planner should make this a discrete task.

2. **IndexedDB availability context propagation**
   - What we know: The probe must run async before first render of History tab.
   - What's unclear: Best mechanism — React context, Zustand slice, or module-level variable?
   - Recommendation: Module-level variable in `cleanupHistoryDb.ts` (`let _available: boolean | null = null`). Initialize in `AppLayout` useEffect alongside polling start. Expose via a `isIndexedDbAvailable()` synchronous getter that returns the cached value (or `true` as optimistic default before probe completes).

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest ^3.2.4 |
| Config file | `frontend/vitest.config.ts` |
| Quick run command | `cd frontend && npx vitest run src/components/cleanup-history/cleanupHistoryHelpers.test.ts src/db/cleanupHistoryDb.test.ts` |
| Full suite command | `cd frontend && npx vitest run` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| HIST-01 | `deriveVerificationStatus()` returns correct badge for each state | unit | `npx vitest run src/components/cleanup-history/cleanupHistoryHelpers.test.ts -t "deriveVerificationStatus"` | Wave 0 |
| HIST-01 | `sortRecordsDesc()` returns newest first | unit | `npx vitest run src/components/cleanup-history/cleanupHistoryHelpers.test.ts -t "sortRecordsDesc"` | Wave 0 |
| HIST-02 | `buildHistoryJsonString()` serializes all required fields | unit | `npx vitest run src/components/cleanup-history/cleanupHistoryHelpers.test.ts -t "buildHistoryJsonString"` | Wave 0 |
| HIST-03 | `recoverStaleRecords()` patches running records to aborted | unit | `npx vitest run src/db/cleanupHistoryDb.test.ts -t "recoverStaleRecords"` | Wave 0 |

**Note on IndexedDB in jsdom:** jsdom (^27.0.1 installed) does not implement IndexedDB. DB operation tests (`putRecord`, `getAllRecords`, `clearAllRecords`) require either `fake-indexeddb` or manual mocking. Since all DB logic is abstracted behind the `cleanupHistoryDb.ts` module, the recommended approach is to mock the module in `useCleanupStore` integration tests rather than testing raw IndexedDB operations. The pure helper functions (status derivation, export string building) do not touch IndexedDB and test cleanly.

### Sampling Rate
- **Per task commit:** `cd frontend && npx vitest run src/components/cleanup-history/ src/db/`
- **Per wave merge:** `cd frontend && npx vitest run`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `frontend/src/components/cleanup-history/cleanupHistoryHelpers.test.ts` — covers HIST-01, HIST-02
- [ ] `frontend/src/db/cleanupHistoryDb.test.ts` — covers HIST-03 (stale-record recovery, mocked IDB)

*(No framework install needed — Vitest already configured)*

---

## Sources

### Primary (HIGH confidence)
- [jakearchibald/idb GitHub README](https://github.com/jakearchibald/idb) — openDB signature, DBSchema typing, store operations, transaction patterns, TypeScript version migration examples
- [MDN IndexedDB API](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API) — browser behaviour, SecurityError documentation
- Project codebase: `useCleanupStore.ts`, `artifact-helpers.ts`, `AdminMonitoringPage.tsx`, `HealthBarExpanded.tsx`, `CleanupResultView.tsx`, `CleanupSummary.tsx` — existing patterns

### Secondary (MEDIUM confidence)
- [Dexie.js IndexedDB on Safari](https://dexie.org/docs/IndexedDB-on-Safari) — Safari private mode behaviour documentation (page partially loaded but cross-verified with multiple bug reports)
- [localForage SecurityError issue #78](https://github.com/localForage/localForage/issues/78) — async try-catch detection pattern for Safari SecurityError
- [idb v8 on libraries.io](https://libraries.io/npm/idb) — version confirmation (8.0.3 current)

### Tertiary (LOW confidence)
- WebSearch results on Safari ITP 7-day eviction — consistent across multiple developer forums but not verified against current Safari release notes

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — `idb` is locked per CONTEXT.md; version 8 current; Vitest already installed
- Architecture: HIGH — patterns directly derived from existing project codebase (Phase 12/13/14 established conventions)
- Safari private-mode detection: MEDIUM — behavior consistent across multiple sources (Dexie, localForage, MDN, bug trackers); exact error type (SecurityError DOMException) well-documented but not verified against latest Safari 18
- Pitfalls: MEDIUM — IDB transaction auto-commit and stale-record recovery are well-known patterns; Safari ITP eviction is LOW (forum-sourced)

**Research date:** 2026-03-14
**Valid until:** 2026-04-14 (stable libraries; Safari ITP behaviour should be re-verified if implementation delays beyond 30 days)
