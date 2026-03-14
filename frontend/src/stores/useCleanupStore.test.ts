import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { shouldStopVerification, getNextPollIntervalMs } from './useCleanupStore'

// ─── shouldStopVerification ───────────────────────────────────────────────────

describe('shouldStopVerification', () => {
  const nowEpoch = 1_000_000_000

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(nowEpoch)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns true when actual is within 5% of expected (exact match)', () => {
    expect(shouldStopVerification(1000, 1000, null, 0, nowEpoch)).toBe(true)
  })

  it('returns true when actual is exactly 5% below expected', () => {
    // 950 vs 1000: diff = 50 / 1000 = 5% — should stop
    expect(shouldStopVerification(950, 1000, null, 0, nowEpoch)).toBe(true)
  })

  it('returns true when actual is exactly 5% above expected', () => {
    // 1050 vs 1000: diff = 50 / 1000 = 5% — should stop
    expect(shouldStopVerification(1050, 1000, null, 0, nowEpoch)).toBe(true)
  })

  it('returns false when actual is more than 5% from expected', () => {
    // 900 vs 1000: diff = 100 / 1000 = 10% — should NOT stop
    expect(shouldStopVerification(900, 1000, null, 0, nowEpoch)).toBe(false)
  })

  it('returns true when two consecutive polls have same value (prevActual === actual, pollCount >= 2)', () => {
    expect(shouldStopVerification(500, 1000, 500, 2, nowEpoch)).toBe(true)
  })

  it('returns false when prevActual matches but pollCount < 2', () => {
    expect(shouldStopVerification(500, 1000, 500, 1, nowEpoch)).toBe(false)
  })

  it('returns false when pollCount >= 2 but prevActual does not match', () => {
    expect(shouldStopVerification(500, 1000, 400, 2, nowEpoch)).toBe(false)
  })

  it('returns false when prevActual is null (no previous poll)', () => {
    expect(shouldStopVerification(500, 1000, null, 2, nowEpoch)).toBe(false)
  })

  it('returns true when 15 minutes have elapsed', () => {
    const fifteenMinutesMs = 15 * 60_000
    vi.setSystemTime(nowEpoch + fifteenMinutesMs)
    expect(shouldStopVerification(500, 1000, null, 0, nowEpoch)).toBe(true)
  })

  it('returns false when slightly less than 15 minutes have elapsed', () => {
    const almostFifteenMinutes = 15 * 60_000 - 1
    vi.setSystemTime(nowEpoch + almostFifteenMinutes)
    expect(shouldStopVerification(500, 1000, null, 0, nowEpoch)).toBe(false)
  })

  it('returns false when none of the stop conditions are met', () => {
    expect(shouldStopVerification(200, 1000, 300, 1, nowEpoch)).toBe(false)
  })

  it('handles edge case: expected = 0 (avoids division by zero)', () => {
    // When expected is 0, the percentage check is skipped — should NOT return true from that branch
    // Returns false if no other condition met; returns true if time/stability condition met
    expect(shouldStopVerification(100, 0, null, 0, nowEpoch)).toBe(false)
  })

  it('handles edge case: expected = 0 with stable consecutive polls', () => {
    expect(shouldStopVerification(0, 0, 0, 2, nowEpoch)).toBe(true)
  })
})

// ─── getNextPollIntervalMs ────────────────────────────────────────────────────

describe('getNextPollIntervalMs', () => {
  const nowEpoch = 2_000_000_000

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(nowEpoch)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns 30000 for pollCount 0 (first phase)', () => {
    expect(getNextPollIntervalMs(0, nowEpoch)).toBe(30_000)
  })

  it('returns 30000 for pollCount 9 (still first phase)', () => {
    expect(getNextPollIntervalMs(9, nowEpoch)).toBe(30_000)
  })

  it('returns 60000 for pollCount 10 (second phase)', () => {
    expect(getNextPollIntervalMs(10, nowEpoch)).toBe(60_000)
  })

  it('returns 60000 for pollCount 19 (still second phase)', () => {
    expect(getNextPollIntervalMs(19, nowEpoch)).toBe(60_000)
  })

  it('returns 300000 for pollCount 20 (third phase)', () => {
    expect(getNextPollIntervalMs(20, nowEpoch)).toBe(300_000)
  })

  it('returns 300000 for pollCount 50 (third phase)', () => {
    expect(getNextPollIntervalMs(50, nowEpoch)).toBe(300_000)
  })

  it('returns null when 15 minutes have elapsed', () => {
    const fifteenMinutesMs = 15 * 60_000
    vi.setSystemTime(nowEpoch + fifteenMinutesMs)
    expect(getNextPollIntervalMs(0, nowEpoch)).toBeNull()
  })

  it('returns an interval when slightly less than 15 minutes have elapsed', () => {
    const almostFifteenMinutes = 15 * 60_000 - 1
    vi.setSystemTime(nowEpoch + almostFifteenMinutes)
    expect(getNextPollIntervalMs(0, nowEpoch)).toBe(30_000)
  })
})
