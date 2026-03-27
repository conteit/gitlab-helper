import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { actions, mrMonitoredProjects, mrMonitoringSettings } from '../db/schema.js';
import type { GitLabClient } from '../gitlab/client.js';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface MonitoredProject {
  projectId: number;
  projectName: string | null;
  dependencyDashboardIid: number | null;
  triggerActionId: number | null;
  triggerDisabled: boolean;
}

interface GitLabMr {
  iid: number;
  title: string;
  web_url: string;
  state: string;
  draft: boolean;
  author: { username: string };
  detailed_merge_status: string;
  head_pipeline: { status: string } | null;
  created_at: string;
  updated_at: string;
}

export interface MrSummaryData {
  projects: Array<{
    projectId: number;
    projectName: string | null;
    totalMrCount: number;
    renovateMrCount: number;
    standardMrCount: number;
    dependencyDashboardIid: number | null;
    effectiveTriggerActionId: number | null;
  }>;
  lastFetchedAt: string;
}

export interface ProjectMrsData {
  projectId: number;
  mrs: Array<{
    iid: number;
    title: string;
    webUrl: string;
    state: string;
    draft: boolean;
    authorUsername: string;
    isRenovate: boolean;
    detailedMergeStatus: string;
    headPipeline: { status: string } | null;
    createdAt: string;
    updatedAt: string;
  }>;
}

// ─── MrService ────────────────────────────────────────────────────────────────

export class MrService {
  constructor(private readonly gitLabClient: GitLabClient) {}

  /**
   * Returns the union of projects that have actions configured and projects
   * that are explicitly added to mr_monitored_projects, deduplicated by
   * gitlab_project_id. For projects in both tables, the mr_monitored_projects
   * row takes precedence for dependency_dashboard_iid and trigger fields.
   */
  async getMonitoredProjectIds(): Promise<MonitoredProject[]> {
    // Query action-derived projects
    const actionRows = db
      .select({ gitlab_project_id: actions.gitlab_project_id, gitlab_project_name: actions.gitlab_project_name })
      .from(actions)
      .all();

    // Query explicitly monitored projects
    const monitoredRows = db
      .select()
      .from(mrMonitoredProjects)
      .all();

    // Build a map from project ID to MonitoredProject, starting with action-derived projects
    const projectMap = new Map<number, MonitoredProject>();

    for (const row of actionRows) {
      if (!projectMap.has(row.gitlab_project_id)) {
        projectMap.set(row.gitlab_project_id, {
          projectId: row.gitlab_project_id,
          projectName: row.gitlab_project_name ?? null,
          dependencyDashboardIid: null,
          triggerActionId: null,
          triggerDisabled: false,
        });
      }
    }

    // Overlay/add explicit monitored project rows — these take precedence
    for (const row of monitoredRows) {
      projectMap.set(row.gitlab_project_id, {
        projectId: row.gitlab_project_id,
        projectName: row.gitlab_project_name ?? null,
        dependencyDashboardIid: row.dependency_dashboard_iid ?? null,
        triggerActionId: row.trigger_action_id ?? null,
        triggerDisabled: row.trigger_disabled === 1,
      });
    }

    return Array.from(projectMap.values());
  }

  /**
   * Fetches open MRs for all monitored projects and returns aggregated summary
   * with Renovate vs standard breakdown.
   */
  async getSummary(): Promise<MrSummaryData> {
    const projects = await this.getMonitoredProjectIds();

    // Fetch settings for renovate bot usernames and global trigger default
    const settings = db
      .select()
      .from(mrMonitoringSettings)
      .where(eq(mrMonitoringSettings.id, 1))
      .get();

    const renovateUsernames: string[] = settings
      ? (JSON.parse(settings.renovate_bot_usernames) as string[])
      : [];
    const globalDefaultTriggerActionId = settings?.default_trigger_action_id ?? null;

    const projectSummaries = await Promise.all(
      projects.map(async (project) => {
        const mrs = await this.gitLabClient.get<GitLabMr[]>(
          `/projects/${project.projectId}/merge_requests?state=opened&per_page=100`
        );

        const renovateMrCount = mrs.filter((mr) =>
          renovateUsernames.includes(mr.author.username)
        ).length;

        return {
          projectId: project.projectId,
          projectName: project.projectName,
          totalMrCount: mrs.length,
          renovateMrCount,
          standardMrCount: mrs.length - renovateMrCount,
          dependencyDashboardIid: project.dependencyDashboardIid,
          effectiveTriggerActionId: this.resolveEffectiveTriggerAction(
            project,
            globalDefaultTriggerActionId
          ),
        };
      })
    );

    return {
      projects: projectSummaries,
      lastFetchedAt: new Date().toISOString(),
    };
  }

  /**
   * Fetches the MR list for a single project with isRenovate classification.
   */
  async getProjectMrs(projectId: number): Promise<ProjectMrsData> {
    // Fetch settings for renovate bot usernames
    const settings = db
      .select()
      .from(mrMonitoringSettings)
      .where(eq(mrMonitoringSettings.id, 1))
      .get();

    const renovateUsernames: string[] = settings
      ? (JSON.parse(settings.renovate_bot_usernames) as string[])
      : [];

    const mrs = await this.gitLabClient.get<GitLabMr[]>(
      `/projects/${projectId}/merge_requests?state=opened&per_page=100`
    );

    return {
      projectId,
      mrs: mrs.map((mr) => ({
        iid: mr.iid,
        title: mr.title,
        webUrl: mr.web_url,
        state: mr.state,
        draft: mr.draft,
        authorUsername: mr.author.username,
        isRenovate: renovateUsernames.includes(mr.author.username),
        detailedMergeStatus: mr.detailed_merge_status,
        headPipeline: mr.head_pipeline,
        createdAt: mr.created_at,
        updatedAt: mr.updated_at,
      })),
    };
  }

  /**
   * Resolves the effective trigger action for a project:
   * - Returns null when trigger_disabled=1
   * - Returns project.triggerActionId when set and trigger not disabled
   * - Falls back to globalDefault
   * - Returns null if none configured
   */
  resolveEffectiveTriggerAction(
    project: MonitoredProject,
    globalDefault: number | null
  ): number | null {
    if (project.triggerDisabled) {
      return null;
    }
    if (project.triggerActionId !== null) {
      return project.triggerActionId;
    }
    return globalDefault;
  }
}
