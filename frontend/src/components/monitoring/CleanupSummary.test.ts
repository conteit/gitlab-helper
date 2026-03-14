import { describe, it, expect } from 'vitest';
import { formatElapsedSeconds, getCleanupMessage } from './CleanupSummary';
import type { ActiveCleanup } from '../../stores/useInstanceHealthStore';

describe('CleanupSummary helpers', () => {
  it('getCleanupMessage returns null message when activeCleanup is null', () => {
    expect(getCleanupMessage(null)).toBe(null);
  });

  it('getCleanupMessage returns project name when cleanup is active', () => {
    const cleanup: ActiveCleanup = {
      projectId: 42,
      projectName: 'my-project',
      startedBy: 7,
      startedAt: new Date(),
    };
    expect(getCleanupMessage(cleanup)).toBe('my-project');
  });

  it('formatElapsedSeconds formats under 60s as "0m Xs"', () => {
    expect(formatElapsedSeconds(45)).toBe('0m 45s');
  });

  it('formatElapsedSeconds formats exactly 60s as "1m 0s"', () => {
    expect(formatElapsedSeconds(60)).toBe('1m 0s');
  });

  it('formatElapsedSeconds formats 90s as "1m 30s"', () => {
    expect(formatElapsedSeconds(90)).toBe('1m 30s');
  });

  it('formatElapsedSeconds formats 3661s as "61m 1s"', () => {
    expect(formatElapsedSeconds(3661)).toBe('61m 1s');
  });

  it('formatElapsedSeconds formats 0 as "0m 0s"', () => {
    expect(formatElapsedSeconds(0)).toBe('0m 0s');
  });
});
