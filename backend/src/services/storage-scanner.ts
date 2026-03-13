import type { GitLabClient } from '../gitlab/client.js';

export interface ProjectStatistics {
  commit_count: number;
  storage_size: number;
  repository_size: number;
  wiki_size: number;
  lfs_objects_size: number;
  job_artifacts_size: number;
  pipeline_artifacts_size: number;
  packages_size: number;
  snippets_size: number;
  uploads_size: number;
  container_registry_size: number;
}

export interface ProjectWithStats {
  id: number;
  name: string;
  path_with_namespace: string;
  statistics: ProjectStatistics;
}

export class StorageScanner {
  constructor(private readonly gitLabClient: GitLabClient) {}

  async getAllProjects(): Promise<ProjectWithStats[]> {
    // Single page fetch (first 100 projects ordered by storage size descending).
    // Phase 12 will add pagination and caching.
    return this.gitLabClient.get(
      '/projects?statistics=true&per_page=100&order_by=storage_size&sort=desc'
    );
  }

  async getProjectStats(projectId: number): Promise<ProjectWithStats> {
    return this.gitLabClient.get(`/projects/${projectId}?statistics=true`);
  }
}
