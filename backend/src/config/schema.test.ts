import { describe, it, expect } from 'vitest';
import { appConfigSchema } from './schema.js';

const minimalConfig = {
  app: { base_url: 'http://localhost' },
  admin: { username: 'admin' },
};

describe('appConfigSchema — session field', () => {
  it('applies default session.duration_minutes of 120', () => {
    const result = appConfigSchema.parse(minimalConfig);
    expect(result.session.duration_minutes).toBe(120);
  });

  it('accepts custom session.duration_minutes', () => {
    const result = appConfigSchema.parse({ ...minimalConfig, session: { duration_minutes: 60 } });
    expect(result.session.duration_minutes).toBe(60);
  });

  it('rejects session.duration_minutes below 5', () => {
    expect(() =>
      appConfigSchema.parse({ ...minimalConfig, session: { duration_minutes: 4 } })
    ).toThrow();
  });
});

describe('appConfigSchema — password_policy field', () => {
  it('applies default password_policy with min_length 12', () => {
    const result = appConfigSchema.parse(minimalConfig);
    expect(result.password_policy.min_length).toBe(12);
    expect(result.password_policy.require_uppercase).toBe(false);
    expect(result.password_policy.require_digit).toBe(false);
    expect(result.password_policy.require_special).toBe(false);
  });

  it('accepts custom password_policy values', () => {
    const result = appConfigSchema.parse({
      ...minimalConfig,
      password_policy: { min_length: 16, require_uppercase: true, require_digit: true, require_special: false },
    });
    expect(result.password_policy.min_length).toBe(16);
    expect(result.password_policy.require_uppercase).toBe(true);
    expect(result.password_policy.require_digit).toBe(true);
  });

  it('rejects password_policy.min_length below 8', () => {
    expect(() =>
      appConfigSchema.parse({ ...minimalConfig, password_policy: { min_length: 7 } })
    ).toThrow();
  });
});

describe('appConfigSchema — ldap.username_attribute field', () => {
  it('applies default ldap.username_attribute of sAMAccountName', () => {
    const result = appConfigSchema.parse(minimalConfig);
    expect(result.ldap.username_attribute).toBe('sAMAccountName');
  });

  it('accepts custom ldap.username_attribute', () => {
    const result = appConfigSchema.parse({
      ...minimalConfig,
      ldap: { enabled: false, username_attribute: 'uid' },
    });
    expect(result.ldap.username_attribute).toBe('uid');
  });
});

describe('appConfigSchema — backward compatibility', () => {
  it('parses config without new fields using all defaults', () => {
    const result = appConfigSchema.parse(minimalConfig);
    expect(result.session).toBeDefined();
    expect(result.password_policy).toBeDefined();
    expect(result.ldap).toBeDefined();
    expect(result.self_registration).toBeDefined();
  });
});
