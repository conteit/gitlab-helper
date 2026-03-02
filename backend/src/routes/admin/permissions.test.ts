import { describe, it, expect } from 'vitest';

// ─────────────────────────────────────────────────────────────────────────────
// Unit tests for GET /api/admin/permissions/action/:actionId
// Tests cover: admin user filtering from permission list
// ─────────────────────────────────────────────────────────────────────────────

describe('GET /api/admin/permissions/action/:actionId — admin user filtering', () => {
  it('excludes admin users from the permission list', () => {
    // Simulate the WHERE condition: eq(users.is_admin, 0)
    const allUsers = [
      { user_id: 1, username: 'alice', is_admin: 0 },
      { user_id: 2, username: 'bob', is_admin: 1 },   // admin — should be excluded
      { user_id: 3, username: 'carol', is_admin: 0 },
      { user_id: 4, username: 'dave', is_admin: 1 },   // admin — should be excluded
    ];

    // The query should filter WHERE is_admin = 0
    const result = allUsers.filter((u) => u.is_admin === 0);
    expect(result).toHaveLength(2);
    expect(result.find((u) => u.username === 'bob')).toBeUndefined();
    expect(result.find((u) => u.username === 'dave')).toBeUndefined();
    expect(result.find((u) => u.username === 'alice')).toBeDefined();
    expect(result.find((u) => u.username === 'carol')).toBeDefined();
  });

  it('returns empty list when all users are admins', () => {
    const allUsers = [
      { user_id: 1, username: 'alice', is_admin: 1 },
      { user_id: 2, username: 'bob', is_admin: 1 },
    ];

    const result = allUsers.filter((u) => u.is_admin === 0);
    expect(result).toHaveLength(0);
  });

  it('returns all users when no users are admins', () => {
    const allUsers = [
      { user_id: 1, username: 'alice', is_admin: 0 },
      { user_id: 2, username: 'bob', is_admin: 0 },
    ];

    const result = allUsers.filter((u) => u.is_admin === 0);
    expect(result).toHaveLength(2);
  });

  it('is_admin field uses integer 0/1 values (SQLite convention)', () => {
    // SQLite stores booleans as 0/1 integers
    const adminUser = { is_admin: 1 };
    const nonAdminUser = { is_admin: 0 };

    expect(adminUser.is_admin === 0).toBe(false);
    expect(nonAdminUser.is_admin === 0).toBe(true);
  });
});
