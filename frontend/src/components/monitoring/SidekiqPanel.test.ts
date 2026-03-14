import { describe, it, expect } from 'vitest';
import { getSidekiqStatusColor, formatWorkers } from './SidekiqPanel';
import type { SidekiqSnapshot } from '../../stores/useInstanceHealthStore';

describe('SidekiqPanel helpers', () => {
  it('returns muted class when snapshot is null', () => {
    expect(getSidekiqStatusColor(null)).toBe('text-muted-foreground');
  });

  it('returns emerald class for green status', () => {
    const snap: SidekiqSnapshot = {
      busyWorkers: 2,
      totalConcurrency: 10,
      totalBacklog: 5,
      maxLatency: 0.5,
      status: 'green',
    };
    expect(getSidekiqStatusColor(snap)).toBe('text-emerald-500');
  });

  it('returns amber class for amber status', () => {
    const snap: SidekiqSnapshot = {
      busyWorkers: 9,
      totalConcurrency: 10,
      totalBacklog: 200,
      maxLatency: 5,
      status: 'amber',
    };
    expect(getSidekiqStatusColor(snap)).toBe('text-amber-500');
  });

  it('returns red class for red status', () => {
    const snap: SidekiqSnapshot = {
      busyWorkers: 10,
      totalConcurrency: 10,
      totalBacklog: 2000,
      maxLatency: 90,
      status: 'red',
    };
    expect(getSidekiqStatusColor(snap)).toBe('text-red-500');
  });

  it('returns muted class for unavailable status', () => {
    const snap: SidekiqSnapshot = {
      busyWorkers: 0,
      totalConcurrency: 0,
      totalBacklog: 0,
      maxLatency: 0,
      status: 'unavailable',
    };
    expect(getSidekiqStatusColor(snap)).toBe('text-muted-foreground');
  });

  it('returns muted class for loading status', () => {
    const snap: SidekiqSnapshot = {
      busyWorkers: 0,
      totalConcurrency: 0,
      totalBacklog: 0,
      maxLatency: 0,
      status: 'loading',
    };
    expect(getSidekiqStatusColor(snap)).toBe('text-muted-foreground');
  });

  it('formatWorkers returns "{busy}/{concurrency}" string', () => {
    const snap: SidekiqSnapshot = {
      busyWorkers: 3,
      totalConcurrency: 25,
      totalBacklog: 0,
      maxLatency: 0,
      status: 'green',
    };
    expect(formatWorkers(snap)).toBe('3/25');
  });
});
