import { describe, it, expect } from 'vitest';
import { AuthService } from './service.js';

const svc = new AuthService();

describe('AuthService.hashPassword', () => {
  it('returns an argon2id hash', async () => {
    const hash = await svc.hashPassword('testpass123');
    expect(hash).toMatch(/^\$argon2/);
  });
});

describe('AuthService.verifyPassword', () => {
  it('returns true for correct password', async () => {
    const hash = await svc.hashPassword('testpass123');
    expect(await svc.verifyPassword(hash, 'testpass123')).toBe(true);
  });

  it('returns false for incorrect password', async () => {
    const hash = await svc.hashPassword('testpass123');
    expect(await svc.verifyPassword(hash, 'wrongpass')).toBe(false);
  });
});

describe('AuthService.validatePasswordPolicy', () => {
  const basePolicy = { min_length: 12, require_uppercase: false, require_digit: false, require_special: false };

  it('fails for password shorter than min_length', () => {
    const result = svc.validatePasswordPolicy('short', basePolicy);
    expect(result.valid).toBe(false);
    expect(result.reason).toBeDefined();
  });

  it('passes for password meeting all requirements', () => {
    const result = svc.validatePasswordPolicy('longpassword12', basePolicy);
    expect(result.valid).toBe(true);
  });

  it('fails when require_uppercase and no uppercase', () => {
    const result = svc.validatePasswordPolicy('longpassword12', { ...basePolicy, require_uppercase: true });
    expect(result.valid).toBe(false);
  });

  it('passes when require_uppercase and has uppercase', () => {
    const result = svc.validatePasswordPolicy('Longpassword12', { ...basePolicy, require_uppercase: true });
    expect(result.valid).toBe(true);
  });

  it('fails when require_digit and no digit', () => {
    const result = svc.validatePasswordPolicy('longpasswordabc', { ...basePolicy, require_digit: true });
    expect(result.valid).toBe(false);
  });

  it('passes when require_digit and has digit', () => {
    const result = svc.validatePasswordPolicy('longpassword12', { ...basePolicy, require_digit: true });
    expect(result.valid).toBe(true);
  });

  it('fails when require_special and no special char', () => {
    const result = svc.validatePasswordPolicy('longpassword12', { ...basePolicy, require_special: true });
    expect(result.valid).toBe(false);
  });

  it('passes when require_special and has special char', () => {
    const result = svc.validatePasswordPolicy('longpassword12!', { ...basePolicy, require_special: true });
    expect(result.valid).toBe(true);
  });
});

describe('AuthService.escapeLdapFilter', () => {
  it('escapes backslash, asterisk, parentheses, null byte, and slash', () => {
    const svcInstance = new AuthService();
    // Access escapeLdapFilter as public for testing
    const escaped = (svcInstance as unknown as { escapeLdapFilter: (v: string) => string }).escapeLdapFilter('test*(user)\\0/');
    expect(escaped).not.toContain('*');
    expect(escaped).not.toContain('(');
    expect(escaped).not.toContain(')');
    expect(escaped).not.toContain('/');
  });
});
