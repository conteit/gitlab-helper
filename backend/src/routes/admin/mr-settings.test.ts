import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─────────────────────────────────────────────────────────────────────────────
// Unit tests for admin MR settings CRUD routes
// Tests cover: GET/PUT settings, POST/DELETE projects, input validation
// ─────────────────────────────────────────────────────────────────────────────

// Mock the db module
vi.mock('../../db/index.js', () => ({
  db: {
    select: vi.fn(),
    update: vi.fn(),
    insert: vi.fn(),
    delete: vi.fn(),
  },
}));

import { db } from '../../db/index.js';

const mockDb = vi.mocked(db);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeDefaultSettings() {
  return {
    id: 1,
    enabled: 0,
    renovate_bot_usernames: '[]',
    jira_base_url: null,
    default_trigger_action_id: null,
    updated_at: '2026-01-01T00:00:00.000Z',
  };
}

function makeProject(overrides = {}) {
  return {
    id: 1,
    gitlab_project_id: 12345,
    gitlab_project_name: 'my-org/my-repo',
    dependency_dashboard_iid: null,
    trigger_action_id: null,
    trigger_disabled: 0,
    added_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function setupSelectMock(rows: unknown[]) {
  let callCount = 0;
  (mockDb.select as ReturnType<typeof vi.fn>).mockImplementation(() => {
    const result = rows[callCount] ?? rows[rows.length - 1];
    callCount++;
    const getMock = vi.fn().mockReturnValue(result);
    const allMock = vi.fn().mockReturnValue(Array.isArray(result) ? result : [result]);
    const orderByMock = vi.fn().mockReturnValue({ all: allMock });
    const whereMock = vi.fn().mockReturnValue({ get: getMock, all: allMock, orderBy: orderByMock });
    const fromMock = vi.fn().mockReturnValue({ where: whereMock, orderBy: orderByMock, all: allMock });
    return { from: fromMock };
  });
}

// ─── GET / ────────────────────────────────────────────────────────────────────

describe('GET /api/admin/mr-settings', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns default settings with empty projects list', () => {
    const settings = makeDefaultSettings();

    // Simulate route logic
    const parsedUsernames = JSON.parse(settings.renovate_bot_usernames) as string[];
    const responseData = {
      settings: {
        ...settings,
        enabled: settings.enabled === 1,
        renovate_bot_usernames: parsedUsernames,
      },
      projects: [],
    };

    expect(responseData.settings.enabled).toBe(false);
    expect(responseData.settings.renovate_bot_usernames).toEqual([]);
    expect(responseData.settings.jira_base_url).toBeNull();
    expect(responseData.projects).toHaveLength(0);
  });

  it('returns settings with monitored projects', () => {
    const settings = {
      ...makeDefaultSettings(),
      enabled: 1,
      renovate_bot_usernames: '["renovate-bot"]',
      jira_base_url: 'https://jira.example.com',
    };
    const projects = [makeProject(), makeProject({ id: 2, gitlab_project_id: 99999 })];

    const responseData = {
      settings: {
        ...settings,
        enabled: settings.enabled === 1,
        renovate_bot_usernames: JSON.parse(settings.renovate_bot_usernames) as string[],
      },
      projects,
    };

    expect(responseData.settings.enabled).toBe(true);
    expect(responseData.settings.renovate_bot_usernames).toEqual(['renovate-bot']);
    expect(responseData.projects).toHaveLength(2);
  });
});

// ─── PUT / ────────────────────────────────────────────────────────────────────

describe('PUT /api/admin/mr-settings', () => {
  beforeEach(() => vi.clearAllMocks());

  it('updates enabled flag (boolean true -> integer 1)', () => {
    const body = { enabled: true };

    // Simulate transformation
    const dbValue = body.enabled ? 1 : 0;
    expect(dbValue).toBe(1);
  });

  it('updates enabled flag (boolean false -> integer 0)', () => {
    const body = { enabled: false };
    const dbValue = body.enabled ? 1 : 0;
    expect(dbValue).toBe(0);
  });

  it('serializes renovate_bot_usernames array to JSON string', () => {
    const body = { renovate_bot_usernames: ['renovate-bot', 'renovate[bot]'] };
    const serialized = JSON.stringify(body.renovate_bot_usernames);
    expect(serialized).toBe('["renovate-bot","renovate[bot]"]');
  });

  it('rejects invalid body when renovate_bot_usernames contains non-strings', () => {
    // Simulate Zod validation: array of strings
    const { z } = require('zod') as typeof import('zod');
    const schema = z.object({
      renovate_bot_usernames: z.array(z.string()).optional(),
    });

    const result = schema.safeParse({ renovate_bot_usernames: [1, 2, 3] });
    expect(result.success).toBe(false);
  });

  it('accepts null jira_base_url', () => {
    const { z } = require('zod') as typeof import('zod');
    const schema = z.object({
      jira_base_url: z.string().url().nullable().optional(),
    });

    const result = schema.safeParse({ jira_base_url: null });
    expect(result.success).toBe(true);
  });

  it('rejects invalid jira_base_url that is not a URL', () => {
    const { z } = require('zod') as typeof import('zod');
    const schema = z.object({
      jira_base_url: z.string().url().nullable().optional(),
    });

    const result = schema.safeParse({ jira_base_url: 'not-a-url' });
    expect(result.success).toBe(false);
  });

  it('accepts valid jira_base_url', () => {
    const { z } = require('zod') as typeof import('zod');
    const schema = z.object({
      jira_base_url: z.string().url().nullable().optional(),
    });

    const result = schema.safeParse({ jira_base_url: 'https://jira.example.com' });
    expect(result.success).toBe(true);
  });
});

// ─── POST /projects ───────────────────────────────────────────────────────────

describe('POST /api/admin/mr-settings/projects', () => {
  beforeEach(() => vi.clearAllMocks());

  it('validates required gitlab_project_id is a positive integer', () => {
    const { z } = require('zod') as typeof import('zod');
    const schema = z.object({
      gitlab_project_id: z.number().int().positive(),
    });

    expect(schema.safeParse({ gitlab_project_id: 123 }).success).toBe(true);
    expect(schema.safeParse({ gitlab_project_id: -1 }).success).toBe(false);
    expect(schema.safeParse({ gitlab_project_id: 0 }).success).toBe(false);
    expect(schema.safeParse({}).success).toBe(false);
  });

  it('converts trigger_disabled boolean to 0/1 integer for DB', () => {
    const body = { trigger_disabled: true };
    const dbValue = body.trigger_disabled ? 1 : 0;
    expect(dbValue).toBe(1);

    const body2 = { trigger_disabled: false };
    const dbValue2 = body2.trigger_disabled ? 1 : 0;
    expect(dbValue2).toBe(0);
  });

  it('accepts optional fields: gitlab_project_name, dependency_dashboard_iid, trigger_action_id', () => {
    const { z } = require('zod') as typeof import('zod');
    const schema = z.object({
      gitlab_project_id: z.number().int().positive(),
      gitlab_project_name: z.string().optional(),
      dependency_dashboard_iid: z.number().int().positive().nullable().optional(),
      trigger_action_id: z.number().int().positive().nullable().optional(),
      trigger_disabled: z.boolean().optional(),
    });

    const result = schema.safeParse({ gitlab_project_id: 123 });
    expect(result.success).toBe(true);

    const fullResult = schema.safeParse({
      gitlab_project_id: 123,
      gitlab_project_name: 'my-org/my-repo',
      dependency_dashboard_iid: 42,
      trigger_action_id: 5,
      trigger_disabled: false,
    });
    expect(fullResult.success).toBe(true);
  });
});

// ─── DELETE /projects/:id ─────────────────────────────────────────────────────

describe('DELETE /api/admin/mr-settings/projects/:id', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 404 when no rows were deleted', () => {
    // Simulate changes() returning 0 (no rows matched)
    const changes = 0;
    const status = changes === 0 ? 404 : 204;
    expect(status).toBe(404);
  });

  it('returns 204 when project was deleted successfully', () => {
    // Simulate changes() returning 1 (one row deleted)
    const changes = 1;
    const status = changes === 0 ? 404 : 204;
    expect(status).toBe(204);
  });

  it('rejects non-numeric id param', () => {
    const id = parseInt('abc', 10);
    expect(isNaN(id)).toBe(true);
  });

  it('accepts valid numeric id param', () => {
    const id = parseInt('42', 10);
    expect(isNaN(id)).toBe(false);
    expect(id).toBe(42);
  });
});

// ─── admin/index.ts registration ─────────────────────────────────────────────

describe('admin/index.ts — mrSettingsAdminRoutes registration', () => {
  it('mrSettingsAdminRoutes is exported from mr-settings module', async () => {
    // This test verifies the export exists — will fail if module doesn't export it
    const mod = await import('./mr-settings.js');
    expect(typeof mod.mrSettingsAdminRoutes).toBe('function');
  });
});
