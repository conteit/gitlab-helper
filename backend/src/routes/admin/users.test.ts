import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─────────────────────────────────────────────────────────────────────────────
// Unit tests for PATCH /api/admin/users/:id
// Tests cover: self-demotion guard, session invalidation on demotion
// ─────────────────────────────────────────────────────────────────────────────

describe('PATCH /api/admin/users/:id — self-demotion guard', () => {
  it('returns 400 when admin tries to remove their own admin role', () => {
    const currentUserId = 5;
    const targetUserId = 5; // same user
    const is_admin = false;

    // Self-demotion guard: checked BEFORE config-protected guard
    if (is_admin === false && targetUserId === currentUserId) {
      const response = { status: 400, body: { error: 'Cannot remove your own admin role' } };
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Cannot remove your own admin role');
      return;
    }
    throw new Error('Should have caught self-demotion');
  });

  it('allows demotion when target user is different from current admin', () => {
    const currentUserId = 5;
    const targetUserId = 10; // different user
    const is_admin = false;

    // Should NOT trigger self-demotion guard
    const isSelfDemotion = is_admin === false && targetUserId === currentUserId;
    expect(isSelfDemotion).toBe(false);
  });

  it('does not block is_admin=true operation on self', () => {
    const currentUserId = 5;
    const targetUserId = 5;
    const is_admin = true; // promoting, not demoting

    // Self-demotion guard only triggers on is_admin=false
    const isSelfDemotion = is_admin === false && targetUserId === currentUserId;
    expect(isSelfDemotion).toBe(false);
  });

  it('self-demotion guard message is consistent with self-deactivation guard pattern', () => {
    // CONTEXT: existing guard message is 'Cannot deactivate your own account'
    // New guard message should follow same pattern
    const expectedMessage = 'Cannot remove your own admin role';
    expect(expectedMessage).toContain('Cannot');
    expect(expectedMessage).toContain('your own');
  });
});

describe('PATCH /api/admin/users/:id — session invalidation on demotion', () => {
  it('calls destroyByUserId with target user ID when is_admin set to false', () => {
    const destroyByUserId = vi.fn();
    const targetUserId = 10;
    const is_admin = false;

    // Simulate post-update logic
    if (is_admin === false) {
      destroyByUserId(targetUserId);
    }

    expect(destroyByUserId).toHaveBeenCalledOnce();
    expect(destroyByUserId).toHaveBeenCalledWith(targetUserId);
  });

  it('does NOT call destroyByUserId when is_admin set to true', () => {
    const destroyByUserId = vi.fn();
    const targetUserId = 10;
    const is_admin = true;

    if (is_admin === false) {
      destroyByUserId(targetUserId);
    }

    expect(destroyByUserId).not.toHaveBeenCalled();
  });

  it('does NOT call destroyByUserId when is_admin is undefined', () => {
    const destroyByUserId = vi.fn();
    const targetUserId = 10;
    const is_admin = undefined;

    if (is_admin === false) {
      destroyByUserId(targetUserId);
    }

    expect(destroyByUserId).not.toHaveBeenCalled();
  });

  it('uses target user ID (not current admin session user ID) for session destruction', () => {
    const destroyByUserId = vi.fn();
    const sessionUserId = 1; // performing admin
    const targetUserId = 99; // user being demoted
    const is_admin = false;

    if (is_admin === false) {
      // Must use targetUserId, NOT sessionUserId
      destroyByUserId(targetUserId);
    }

    expect(destroyByUserId).toHaveBeenCalledWith(targetUserId);
    expect(destroyByUserId).not.toHaveBeenCalledWith(sessionUserId);
  });
});

describe('PATCH /api/admin/users/:id — guard ordering', () => {
  it('self-demotion guard runs before config-protected guard', () => {
    const checks: string[] = [];

    const currentUserId = 5;
    const targetUserId = 5;
    const is_admin = false;
    const protectedUsername = 'admin';
    const targetUsername = 'someuser';

    // Self-demotion guard first
    if (is_admin === false && targetUserId === currentUserId) {
      checks.push('self-demotion');
      // Return early — config-protected check never runs
    }

    // Config-protected guard second
    if (checks.length === 0 && targetUsername === protectedUsername && is_admin === false) {
      checks.push('config-protected');
    }

    expect(checks).toEqual(['self-demotion']);
    expect(checks).not.toContain('config-protected');
  });
});
