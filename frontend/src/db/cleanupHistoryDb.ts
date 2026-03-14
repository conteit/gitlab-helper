import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CleanupHistoryRecord {
  id: string
  startedAt: number
  projectId: number
  projectName: string
  artifactCount: number
  totalBytes: number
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

// ---------------------------------------------------------------------------
// IndexedDB schema
// ---------------------------------------------------------------------------

export interface CleanupHistoryDB extends DBSchema {
  'cleanup-records': {
    key: string
    value: CleanupHistoryRecord
    indexes: {
      'by-startedAt': number
    }
  }
}

// ---------------------------------------------------------------------------
// Singleton DB connection
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// CRUD helpers
// ---------------------------------------------------------------------------

export async function getAllRecords(): Promise<CleanupHistoryRecord[]> {
  const db = await getDb()
  const all = await db.getAll('cleanup-records')
  return all.sort((a, b) => b.startedAt - a.startedAt)
}

export async function putRecord(record: CleanupHistoryRecord): Promise<void> {
  const db = await getDb()
  await db.put('cleanup-records', record)
}

export async function clearAllRecords(): Promise<void> {
  const db = await getDb()
  await db.clear('cleanup-records')
}

// ---------------------------------------------------------------------------
// Stale-record recovery
// ---------------------------------------------------------------------------

/**
 * Patches any records with status 'running' to 'aborted' and appends an error
 * message. Call on app startup to handle cleanups interrupted by a browser
 * close or hard reload.
 */
export async function recoverStaleRecords(): Promise<void> {
  const db = await getDb()
  const all = await db.getAll('cleanup-records')
  const stale = all.filter((r) => r.status === 'running')
  for (const record of stale) {
    await db.put('cleanup-records', {
      ...record,
      status: 'aborted',
      errors: [...record.errors, 'Cleanup interrupted -- browser was closed during execution'],
    })
  }
}

// ---------------------------------------------------------------------------
// IndexedDB availability detection (Safari private mode)
// ---------------------------------------------------------------------------

let _idbAvailable: boolean | null = null

/**
 * Probes whether IndexedDB is usable by attempting to open a throwaway database.
 * Stores the result in module state for subsequent synchronous checks.
 */
export async function detectIndexedDbAvailable(): Promise<boolean> {
  try {
    const probe = await openDB('__idb-probe__', 1)
    probe.close()
    _idbAvailable = true
    return true
  } catch {
    _idbAvailable = false
    return false
  }
}

/**
 * Returns the cached result of detectIndexedDbAvailable().
 * Returns true optimistically before the probe has run.
 */
export function isIndexedDbAvailable(): boolean {
  return _idbAvailable ?? true
}
