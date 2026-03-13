import { describe, expect, test } from 'vitest';
import { intToGid, projectIntToGid } from './gid.js';

describe('intToGid', () => {
  test('returns gid://gitlab/Ci::JobArtifact/N for valid integer', () => {
    expect(intToGid(123)).toBe('gid://gitlab/Ci::JobArtifact/123');
  });

  test('returns correct GID for boundary value 1', () => {
    expect(intToGid(1)).toBe('gid://gitlab/Ci::JobArtifact/1');
  });

  test('throws RangeError for zero', () => {
    expect(() => intToGid(0)).toThrow(RangeError);
  });

  test('throws RangeError for negative integer', () => {
    expect(() => intToGid(-1)).toThrow(RangeError);
  });

  test('throws RangeError for non-integer (float)', () => {
    expect(() => intToGid(1.5)).toThrow(RangeError);
  });

  test('throws RangeError for NaN', () => {
    expect(() => intToGid(NaN)).toThrow(RangeError);
  });
});

describe('projectIntToGid', () => {
  test('returns gid://gitlab/Project/N for valid integer', () => {
    expect(projectIntToGid(42)).toBe('gid://gitlab/Project/42');
  });

  test('throws RangeError for zero', () => {
    expect(() => projectIntToGid(0)).toThrow(RangeError);
  });

  test('throws RangeError for negative integer', () => {
    expect(() => projectIntToGid(-5)).toThrow(RangeError);
  });
});
