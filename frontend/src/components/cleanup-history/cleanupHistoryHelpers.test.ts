import { describe, it, expect } from 'vitest'
import {
  deriveVerificationStatus,
  sortRecordsDesc,
  buildHistoryJsonString,
} from './cleanupHistoryHelpers'
import type { CleanupHistoryRecord } from '../../db/cleanupHistoryDb'

// ---------------------------------------------------------------------------
// Factory helper
// ---------------------------------------------------------------------------

function makeRecord(overrides: Partial<CleanupHistoryRecord> & { id: string }): CleanupHistoryRecord {
  return {
    startedAt: Date.now(),
    projectId: 1,
    projectName: 'my-project',
    artifactCount: 10,
    totalBytes: 1024 * 1024,
    status: 'complete',
    summary: null,
    verification: null,
    errors: [],
    ...overrides,
  }
}

function makeVerification(overrides?: Partial<CleanupHistoryRecord['verification']>): NonNullable<CleanupHistoryRecord['verification']> {
  return {
    beforeBytes: 1_000_000,
    expectedBytes: 900_000,
    actualBytes: null,
    pollCount: 3,
    isVerified: false,
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// deriveVerificationStatus
// ---------------------------------------------------------------------------

describe('deriveVerificationStatus', () => {
  it('returns "verified" when verification.isVerified is true', () => {
    const record = makeRecord({
      id: 'v1',
      verification: makeVerification({ isVerified: true, actualBytes: 900_000 }),
    })
    expect(deriveVerificationStatus(record)).toBe('verified')
  })

  it('returns "unverified" when verification is null', () => {
    const record = makeRecord({ id: 'u1', verification: null })
    expect(deriveVerificationStatus(record)).toBe('unverified')
  })

  it('returns "partial" when status is not running, verification exists, actualBytes is not null, but isVerified is false', () => {
    const record = makeRecord({
      id: 'p1',
      status: 'complete',
      verification: makeVerification({ isVerified: false, actualBytes: 950_000 }),
    })
    expect(deriveVerificationStatus(record)).toBe('partial')
  })

  it('returns "unverified" when verification exists but actualBytes is null', () => {
    const record = makeRecord({
      id: 'u2',
      status: 'complete',
      verification: makeVerification({ isVerified: false, actualBytes: null }),
    })
    expect(deriveVerificationStatus(record)).toBe('unverified')
  })

  it('returns "unverified" when status is running even if actualBytes is set', () => {
    const record = makeRecord({
      id: 'u3',
      status: 'running',
      verification: makeVerification({ isVerified: false, actualBytes: 950_000 }),
    })
    expect(deriveVerificationStatus(record)).toBe('unverified')
  })
})

// ---------------------------------------------------------------------------
// sortRecordsDesc
// ---------------------------------------------------------------------------

describe('sortRecordsDesc', () => {
  it('returns records sorted newest-first by startedAt', () => {
    const now = Date.now()
    const r1 = makeRecord({ id: 'a', startedAt: now - 3000 })
    const r2 = makeRecord({ id: 'b', startedAt: now - 1000 })
    const r3 = makeRecord({ id: 'c', startedAt: now - 2000 })
    const sorted = sortRecordsDesc([r1, r2, r3])
    expect(sorted.map((r) => r.id)).toEqual(['b', 'c', 'a'])
  })

  it('returns empty array for empty input', () => {
    expect(sortRecordsDesc([])).toEqual([])
  })

  it('does not mutate the original array', () => {
    const now = Date.now()
    const input = [makeRecord({ id: 'x', startedAt: now - 2000 }), makeRecord({ id: 'y', startedAt: now })]
    const original = [...input]
    sortRecordsDesc(input)
    expect(input.map((r) => r.id)).toEqual(original.map((r) => r.id))
  })
})

// ---------------------------------------------------------------------------
// buildHistoryJsonString
// ---------------------------------------------------------------------------

describe('buildHistoryJsonString', () => {
  it('produces valid JSON parseable back to the same data', () => {
    const record = makeRecord({
      id: 'json1',
      projectName: 'test-project',
      startedAt: 1700000000000,
      summary: {
        totalProcessed: 5,
        totalConfirmed: 4,
        totalSkipped: 1,
        totalErrored: 0,
        elapsedMs: 3000,
      },
      verification: makeVerification({ isVerified: true, actualBytes: 500_000 }),
      errors: [],
    })
    const json = buildHistoryJsonString([record])
    const parsed = JSON.parse(json)
    expect(parsed).toHaveLength(1)
    expect(parsed[0]).toMatchObject({
      id: 'json1',
      projectName: 'test-project',
      startedAt: 1700000000000,
    })
  })

  it('includes all required fields in each entry', () => {
    const record = makeRecord({
      id: 'json2',
      projectName: 'another-project',
      errors: ['some error'],
    })
    const json = buildHistoryJsonString([record])
    const parsed = JSON.parse(json)
    const entry = parsed[0]
    expect(entry).toHaveProperty('id')
    expect(entry).toHaveProperty('startedAt')
    expect(entry).toHaveProperty('projectName')
    expect(entry).toHaveProperty('summary')
    expect(entry).toHaveProperty('verification')
    expect(entry).toHaveProperty('errors')
  })

  it('returns a JSON array for empty input', () => {
    const json = buildHistoryJsonString([])
    const parsed = JSON.parse(json)
    expect(Array.isArray(parsed)).toBe(true)
    expect(parsed).toHaveLength(0)
  })
})
