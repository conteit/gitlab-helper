import { describe, it, expect, vi, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// Mock the idb module so tests never touch real IndexedDB (jsdom lacks it)
// ---------------------------------------------------------------------------

interface MockRecord {
  id: string
  status: string
  errors: string[]
  startedAt: number
  projectId: number
  projectName: string
  artifactCount: number
  totalBytes: number
  summary: null
  verification: null
}

let mockStore: Map<string, MockRecord>

// Build a mock IDBDatabase-like object whose getAll/put methods operate on
// the in-memory Map above.
function makeMockDb() {
  return {
    getAll: vi.fn((_storeName: string) => Promise.resolve([...mockStore.values()])),
    put: vi.fn((_storeName: string, record: MockRecord) => {
      mockStore.set(record.id, record)
      return Promise.resolve(record.id)
    }),
    close: vi.fn(),
  }
}

let mockDb = makeMockDb()

vi.mock('idb', () => ({
  openDB: vi.fn((_name: string, _version: number, _options?: unknown) => {
    return Promise.resolve(mockDb)
  }),
}))

// Import after mocking so the module picks up the mocked idb
import {
  recoverStaleRecords,
  detectIndexedDbAvailable,
} from './cleanupHistoryDb'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeRecord(overrides: Partial<MockRecord> & { id: string }): MockRecord {
  return {
    status: 'complete',
    errors: [],
    startedAt: Date.now(),
    projectId: 1,
    projectName: 'my-project',
    artifactCount: 10,
    totalBytes: 1024,
    summary: null,
    verification: null,
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// recoverStaleRecords
// ---------------------------------------------------------------------------

describe('recoverStaleRecords', () => {
  beforeEach(() => {
    mockStore = new Map()
    mockDb = makeMockDb()
    // Reset the module singleton so getDb() returns fresh mock on each test.
    vi.resetModules()
  })

  it('patches running records to aborted with an error message', async () => {
    const running1 = makeRecord({ id: 'r1', status: 'running' })
    const running2 = makeRecord({ id: 'r2', status: 'running', errors: ['prior error'] })
    mockStore.set('r1', running1)
    mockStore.set('r2', running2)

    await recoverStaleRecords()

    const calls = mockDb.put.mock.calls
    // Both running records should be patched
    expect(calls.length).toBeGreaterThanOrEqual(2)

    const patched = calls.map((c) => c[1] as MockRecord)
    for (const rec of patched) {
      expect(rec.status).toBe('aborted')
      expect(rec.errors).toContain('Cleanup interrupted -- browser was closed during execution')
    }
  })

  it('does not touch complete or aborted records', async () => {
    const complete = makeRecord({ id: 'c1', status: 'complete' })
    const aborted = makeRecord({ id: 'a1', status: 'aborted', errors: ['already aborted'] })
    mockStore.set('c1', complete)
    mockStore.set('a1', aborted)

    await recoverStaleRecords()

    // put should not be called for complete or aborted
    expect(mockDb.put.mock.calls.length).toBe(0)
  })

  it('handles an empty store without errors', async () => {
    await expect(recoverStaleRecords()).resolves.not.toThrow()
    expect(mockDb.put.mock.calls.length).toBe(0)
  })
})

// ---------------------------------------------------------------------------
// detectIndexedDbAvailable
// ---------------------------------------------------------------------------

describe('detectIndexedDbAvailable', () => {
  beforeEach(() => {
    mockStore = new Map()
    mockDb = makeMockDb()
    vi.resetModules()
  })

  it('returns true when openDB resolves', async () => {
    const { openDB } = await import('idb')
    vi.mocked(openDB).mockResolvedValueOnce(mockDb as never)

    const result = await detectIndexedDbAvailable()
    expect(result).toBe(true)
  })

  it('returns false when openDB rejects', async () => {
    const { openDB } = await import('idb')
    vi.mocked(openDB).mockRejectedValueOnce(new Error('IndexedDB not available'))

    const result = await detectIndexedDbAvailable()
    expect(result).toBe(false)
  })
})
