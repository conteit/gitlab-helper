import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─────────────────────────────────────────────────────────────────────────────
// Unit tests for MrService
// Tests cover: getMonitoredProjectIds (union dedup), getSummary (Renovate
// classification), getProjectMrs, resolveEffectiveTriggerAction
// ─────────────────────────────────────────────────────────────────────────────

// Mock the db module
vi.mock('../db/index.js', () => ({
  db: {
    select: vi.fn(),
  },
}));

// Mock GitLabClient
vi.mock('../gitlab/client.js', () => ({
  GitLabClient: vi.fn(),
}));

import { db } from '../db/index.js';
import { MrService } from './mr-service.js';
import type { GitLabClient } from '../gitlab/client.js';

const mockDb = vi.mocked(db);

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeGitLabClient(): GitLabClient {
  return {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    graphql: vi.fn(),
  } as unknown as GitLabClient;
}

interface DbSelectChain {
  from: ReturnType<typeof vi.fn>;
}

/** Build a fluent select mock chain that returns `rows` from `.all()` and first row from `.get()` */
function setupSelectSequence(rowSets: unknown[][]): void {
  let call = 0;
  (mockDb.select as ReturnType<typeof vi.fn>).mockImplementation((): DbSelectChain => {
    const rows = rowSets[call] ?? rowSets[rowSets.length - 1];
    call++;
    const allMock = vi.fn().mockReturnValue(rows);
    const getMock = vi.fn().mockReturnValue(rows[0] ?? undefined);
    const whereMock = vi.fn().mockReturnValue({ all: allMock, get: getMock });
    const fromMock = vi.fn().mockReturnValue({ all: allMock, where: whereMock });
    return { from: fromMock };
  });
}

// ─── MrService tests ─────────────────────────────────────────────────────────

describe('MrService', () => {
  let client: GitLabClient;
  let service: MrService;

  beforeEach(() => {
    vi.clearAllMocks();
    client = makeGitLabClient();
    service = new MrService(client);
  });

  // ── getMonitoredProjectIds ─────────────────────────────────────────────────

  describe('getMonitoredProjectIds', () => {
    it('returns union of action-derived and explicit projects, deduplicated', async () => {
      // action-derived projects (from actions table)
      const actionRows = [
        { gitlab_project_id: 10, gitlab_project_name: 'org/repo-a' },
        { gitlab_project_id: 20, gitlab_project_name: 'org/repo-b' },
        { gitlab_project_id: 30, gitlab_project_name: 'org/repo-c' },
      ];
      // explicitly monitored projects
      const monitoredRows = [
        {
          gitlab_project_id: 20,
          gitlab_project_name: 'org/repo-b',
          dependency_dashboard_iid: 42,
          trigger_action_id: 5,
          trigger_disabled: 0,
        },
        {
          gitlab_project_id: 40,
          gitlab_project_name: 'org/repo-d',
          dependency_dashboard_iid: null,
          trigger_action_id: null,
          trigger_disabled: 0,
        },
      ];

      setupSelectSequence([actionRows, monitoredRows]);

      const result = await service.getMonitoredProjectIds();

      // Should contain projects 10, 20, 30, 40 (no duplicates)
      expect(result).toHaveLength(4);
      const ids = result.map((p) => p.projectId).sort((a, b) => a - b);
      expect(ids).toEqual([10, 20, 30, 40]);
    });

    it('uses mr_monitored_projects data for projects that exist in both tables', async () => {
      const actionRows = [{ gitlab_project_id: 20, gitlab_project_name: 'org/repo-b' }];
      const monitoredRows = [
        {
          gitlab_project_id: 20,
          gitlab_project_name: 'org/repo-b',
          dependency_dashboard_iid: 99,
          trigger_action_id: 7,
          trigger_disabled: 1,
        },
      ];

      setupSelectSequence([actionRows, monitoredRows]);

      const result = await service.getMonitoredProjectIds();

      expect(result).toHaveLength(1);
      const project = result[0];
      expect(project.projectId).toBe(20);
      expect(project.dependencyDashboardIid).toBe(99);
      expect(project.triggerActionId).toBe(7);
      expect(project.triggerDisabled).toBe(true);
    });

    it('returns empty array when no projects configured', async () => {
      setupSelectSequence([[], []]);

      const result = await service.getMonitoredProjectIds();

      expect(result).toEqual([]);
    });
  });

  // ── getSummary ─────────────────────────────────────────────────────────────

  describe('getSummary', () => {
    it('classifies MRs by renovate_bot_usernames correctly', async () => {
      const actionRows = [{ gitlab_project_id: 10, gitlab_project_name: 'org/repo-a' }];
      const monitoredRows = [
        {
          gitlab_project_id: 10,
          gitlab_project_name: 'org/repo-a',
          dependency_dashboard_iid: 1,
          trigger_action_id: null,
          trigger_disabled: 0,
        },
      ];
      const settingsRow = {
        id: 1,
        enabled: 1,
        renovate_bot_usernames: '["renovate-bot","renovate[bot]"]',
        jira_base_url: null,
        default_trigger_action_id: null,
        trigger_disabled: 0,
        updated_at: '2026-01-01T00:00:00.000Z',
      };

      // First two calls for getMonitoredProjectIds, third for settings
      setupSelectSequence([actionRows, monitoredRows, [settingsRow]]);

      const mrs = [
        { iid: 1, title: 'Update deps', web_url: 'http://gitlab/mr/1', state: 'opened', draft: false, author: { username: 'renovate-bot' }, detailed_merge_status: 'mergeable', head_pipeline: null, created_at: '2026-01-01', updated_at: '2026-01-01' },
        { iid: 2, title: 'Fix bug', web_url: 'http://gitlab/mr/2', state: 'opened', draft: false, author: { username: 'alice' }, detailed_merge_status: 'mergeable', head_pipeline: { status: 'success' }, created_at: '2026-01-01', updated_at: '2026-01-01' },
        { iid: 3, title: 'Renovate update', web_url: 'http://gitlab/mr/3', state: 'opened', draft: true, author: { username: 'renovate[bot]' }, detailed_merge_status: 'not_approved', head_pipeline: null, created_at: '2026-01-01', updated_at: '2026-01-01' },
      ];

      vi.mocked(client.get).mockResolvedValue(mrs);

      const result = await service.getSummary();

      expect(result.projects).toHaveLength(1);
      const proj = result.projects[0];
      expect(proj.totalMrCount).toBe(3);
      expect(proj.renovateMrCount).toBe(2); // renovate-bot and renovate[bot]
      expect(proj.standardMrCount).toBe(1);
    });

    it('returns empty projects array when no projects configured', async () => {
      setupSelectSequence([[], [], [{ id: 1, enabled: 1, renovate_bot_usernames: '[]', jira_base_url: null, default_trigger_action_id: null, trigger_disabled: 0, updated_at: '2026-01-01T00:00:00.000Z' }]]);

      const result = await service.getSummary();

      expect(result.projects).toEqual([]);
      expect(result.lastFetchedAt).toBeDefined();
    });

    it('includes dependencyDashboardIid and effectiveTriggerActionId in summary', async () => {
      const actionRows: unknown[] = [];
      const monitoredRows = [
        {
          gitlab_project_id: 10,
          gitlab_project_name: 'org/repo-a',
          dependency_dashboard_iid: 42,
          trigger_action_id: 3,
          trigger_disabled: 0,
        },
      ];
      const settingsRow = {
        id: 1,
        enabled: 1,
        renovate_bot_usernames: '[]',
        jira_base_url: null,
        default_trigger_action_id: 5,
        trigger_disabled: 0,
        updated_at: '2026-01-01T00:00:00.000Z',
      };

      setupSelectSequence([actionRows, monitoredRows, [settingsRow]]);
      vi.mocked(client.get).mockResolvedValue([]);

      const result = await service.getSummary();

      expect(result.projects[0].dependencyDashboardIid).toBe(42);
      expect(result.projects[0].effectiveTriggerActionId).toBe(3); // project override wins
    });
  });

  // ── getProjectMrs ──────────────────────────────────────────────────────────

  describe('getProjectMrs', () => {
    it('returns MR list with isRenovate flag', async () => {
      const settingsRow = {
        id: 1,
        enabled: 1,
        renovate_bot_usernames: '["renovate-bot"]',
        jira_base_url: null,
        default_trigger_action_id: null,
        trigger_disabled: 0,
        updated_at: '2026-01-01T00:00:00.000Z',
      };

      setupSelectSequence([[settingsRow]]);

      const mrs = [
        { iid: 1, title: 'Update', web_url: 'http://gitlab/mr/1', state: 'opened', draft: false, author: { username: 'renovate-bot' }, detailed_merge_status: 'mergeable', head_pipeline: null, created_at: '2026-01-01', updated_at: '2026-01-01' },
        { iid: 2, title: 'Feature', web_url: 'http://gitlab/mr/2', state: 'opened', draft: false, author: { username: 'developer' }, detailed_merge_status: 'mergeable', head_pipeline: { status: 'running' }, created_at: '2026-01-01', updated_at: '2026-01-01' },
      ];

      vi.mocked(client.get).mockResolvedValue(mrs);

      const result = await service.getProjectMrs(10);

      expect(result.projectId).toBe(10);
      expect(result.mrs).toHaveLength(2);
      expect(result.mrs[0].isRenovate).toBe(true);
      expect(result.mrs[1].isRenovate).toBe(false);
      expect(result.mrs[0].authorUsername).toBe('renovate-bot');
      expect(result.mrs[1].headPipeline).toEqual({ status: 'running' });
    });
  });

  // ── resolveEffectiveTriggerAction ──────────────────────────────────────────

  describe('resolveEffectiveTriggerAction', () => {
    it('returns project triggerActionId when project override is set and trigger_disabled=0', () => {
      const project = { projectId: 10, projectName: 'repo', dependencyDashboardIid: null, triggerActionId: 7, triggerDisabled: false };
      const result = service.resolveEffectiveTriggerAction(project, null);
      expect(result).toBe(7);
    });

    it('returns global default when project has no override and trigger_disabled=0', () => {
      const project = { projectId: 10, projectName: 'repo', dependencyDashboardIid: null, triggerActionId: null, triggerDisabled: false };
      const result = service.resolveEffectiveTriggerAction(project, 5);
      expect(result).toBe(5);
    });

    it('returns null when trigger_disabled=1 (even if project has triggerActionId)', () => {
      const project = { projectId: 10, projectName: 'repo', dependencyDashboardIid: null, triggerActionId: 7, triggerDisabled: true };
      const result = service.resolveEffectiveTriggerAction(project, 5);
      expect(result).toBeNull();
    });

    it('returns null when no project override and no global default', () => {
      const project = { projectId: 10, projectName: 'repo', dependencyDashboardIid: null, triggerActionId: null, triggerDisabled: false };
      const result = service.resolveEffectiveTriggerAction(project, null);
      expect(result).toBeNull();
    });
  });
});
