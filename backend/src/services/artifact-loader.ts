import type { GitLabClient } from '../gitlab/client.js';

export interface GitLabJobArtifact {
  file_type: string;
  size: number;
  filename: string;
}

export interface GitLabJob {
  id: number;
  name: string;
  status: string;
  created_at: string;
  artifacts: GitLabJobArtifact[];
  artifacts_file: { filename: string; size: number } | null;
}

export class ArtifactLoader {
  constructor(private readonly gitLabClient: GitLabClient) {}

  /**
   * Yields batches of jobs that have artifacts for the given project.
   *
   * Only fetches jobs with status success/failed (running/pending/created
   * jobs cannot have artifacts). Stops after MAX_PAGES to avoid unbounded
   * iteration on projects with massive job histories.
   */
  async *getProjectJobs(projectId: number): AsyncGenerator<GitLabJob[]> {
    const MAX_PAGES = 50; // 5,000 jobs max (50 × 100)
    let cursor: number | null = null;
    let hasMore = true;
    let page = 0;

    while (hasMore && page < MAX_PAGES) {
      // scope[]=success&scope[]=failed skips running/pending/created jobs
      // which cannot have artifacts, significantly reducing the result set
      const base = `/projects/${projectId}/jobs?per_page=100&pagination=keyset&order_by=id&sort=desc&scope[]=success&scope[]=failed`;
      const path = cursor ? `${base}&id_before=${cursor}` : base;

      const jobs: GitLabJob[] = await this.gitLabClient.get(path);
      page++;

      // Filter out jobs with no artifacts (some succeed without producing any)
      const withArtifacts = jobs.filter(
        (j) => j.artifacts.length > 0 || j.artifacts_file !== null
      );

      if (withArtifacts.length > 0) {
        yield withArtifacts;
      }

      hasMore = jobs.length === 100;
      if (hasMore) {
        cursor = jobs[jobs.length - 1].id;
      }
    }
  }
}
