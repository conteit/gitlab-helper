import type { GitLabClient } from '../gitlab/client.js';

export interface SidekiqQueueStats {
  backlog: number;
  latency: number;
}

export interface SidekiqProcess {
  process: {
    pid: number;
    tag: string;
    started_at: string;
    queues: string[];
    concurrency: number;
    busy: number;
  };
}

export interface SidekiqJobs {
  processed: number;
  failed: number;
  enqueued: number;
  dead: number;
}

export interface SidekiqCompoundMetrics {
  queues: Record<string, SidekiqQueueStats>;
  processes: SidekiqProcess[];
  jobs: SidekiqJobs;
}

export class SidekiqMonitor {
  constructor(private readonly gitLabClient: GitLabClient) {}

  async getCompoundMetrics(): Promise<SidekiqCompoundMetrics> {
    return this.gitLabClient.get('/sidekiq/compound_metrics');
  }
}
