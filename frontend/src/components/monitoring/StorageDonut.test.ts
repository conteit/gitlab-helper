import { describe, it, expect } from 'vitest';
import { computeDonutSegments } from './StorageDonut';

const CIRCUMFERENCE = 2 * Math.PI * 70;

describe('computeDonutSegments', () => {
  it('filters out types with 0 bytes', () => {
    const byType = { artifacts: 1000, repositories: 0, lfs: 0 };
    const segments = computeDonutSegments(byType, 1000, null);
    expect(segments.every((s) => s.bytes > 0)).toBe(true);
    expect(segments.some((s) => s.key === 'repositories')).toBe(false);
    expect(segments.some((s) => s.key === 'lfs')).toBe(false);
  });

  it('merges entries below 2% of total into a single "other" segment', () => {
    const byType = {
      artifacts: 9500,   // 95%
      repositories: 100, // 1% — below 2%
      lfs: 100,          // 1% — below 2%
      packages: 300,     // 3% — above 2%
    };
    const segments = computeDonutSegments(byType, 10000, null);
    const other = segments.find((s) => s.key === 'other');
    expect(other).toBeDefined();
    expect(other!.bytes).toBe(200);
    expect(segments.some((s) => s.key === 'repositories')).toBe(false);
    expect(segments.some((s) => s.key === 'lfs')).toBe(false);
    expect(segments.some((s) => s.key === 'packages')).toBe(true);
  });

  it('adds a "free" segment when limitBytes > totalBytes', () => {
    const byType = { artifacts: 5000 };
    const segments = computeDonutSegments(byType, 5000, 10000);
    const free = segments.find((s) => s.key === 'free');
    expect(free).toBeDefined();
    expect(free!.bytes).toBe(5000); // 10000 - 5000
  });

  it('does NOT add "free" when limitBytes is null', () => {
    const byType = { artifacts: 5000 };
    const segments = computeDonutSegments(byType, 5000, null);
    expect(segments.some((s) => s.key === 'free')).toBe(false);
  });

  it('does NOT add "free" when limitBytes <= totalBytes', () => {
    const byType = { artifacts: 10000 };
    const segments = computeDonutSegments(byType, 10000, 8000);
    expect(segments.some((s) => s.key === 'free')).toBe(false);
  });

  it('segment dashArray values sum to approximately CIRCUMFERENCE', () => {
    const byType = { artifacts: 6000, repositories: 4000 };
    const segments = computeDonutSegments(byType, 10000, null);
    const totalDash = segments.reduce((sum, s) => {
      const [dashLen] = s.dashArray.split(' ').map(Number);
      return sum + dashLen;
    }, 0);
    expect(Math.abs(totalDash - CIRCUMFERENCE)).toBeLessThan(0.01);
  });

  it('with all zero bytes, returns empty segments array', () => {
    const byType = { artifacts: 0, repositories: 0 };
    const segments = computeDonutSegments(byType, 0, null);
    expect(segments).toHaveLength(0);
  });
});
