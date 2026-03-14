import { GitLabApiError } from '../gitlab/client.js';
import type { GitLabClient } from '../gitlab/client.js';

export interface CleanupSseClient {
  sendEvent: (eventName: string, data: unknown) => boolean;
  close: () => void;
}

export interface ActiveCleanup {
  projectId: number;
  projectName: string;
  startedBy: number;
  startedAt: Date;
}

export interface StartCleanupParams {
  projectId: number;
  projectName: string;
  jobIds: number[];
  startedBy: number;
  interBatchDelayMs?: number; // default 500
}

export interface BatchProgressEvent {
  jobId: number;
  jobResult: 'confirmed' | 'skipped' | 'errored';
  totalProcessed: number;
  totalConfirmed: number;
  totalSkipped: number;
  totalErrored: number;
  totalArtifacts: number;
  elapsedMs: number;
  estimatedRemainingMs: number | null;
}

export interface CleanupCompleteEvent {
  totalProcessed: number;
  totalConfirmed: number;
  totalSkipped: number;
  totalErrored: number;
  elapsedMs: number;
}

export interface CleanupAbortedEvent {
  totalProcessed: number;
  totalConfirmed: number;
  totalSkipped: number;
  totalErrored: number;
  elapsedMs: number;
}

const BACKOFF_DELAYS_MS = [1000, 2000, 4000, 8000, 30000];

export class CleanupExecutor {
  private activeCleanup: ActiveCleanup | null = null;
  private abortRequested = false;
  private readonly sseClients: Set<CleanupSseClient> = new Set();

  constructor(private readonly gitLabClient: GitLabClient) {}

  isActive(): boolean {
    return this.activeCleanup !== null;
  }

  getActiveCleanupContext(): ActiveCleanup | null {
    if (this.activeCleanup === null) return null;
    return { ...this.activeCleanup };
  }

  subscribe(client: CleanupSseClient): void {
    this.sseClients.add(client);
  }

  unsubscribe(client: CleanupSseClient): void {
    this.sseClients.delete(client);
  }

  abort(): boolean {
    if (this.activeCleanup === null) return false;
    this.abortRequested = true;
    return true;
  }

  /**
   * Deletes artifacts for the given jobs using the REST API.
   *
   * Uses `DELETE /projects/:id/jobs/:job_id/artifacts` per job.
   * Each job deletion is one "unit" of progress. Rate-limited requests
   * are retried with exponential backoff.
   */
  async start(params: StartCleanupParams): Promise<void> {
    if (this.activeCleanup !== null) {
      throw new Error('Cleanup already active');
    }

    const {
      projectId,
      projectName,
      jobIds,
      startedBy,
      interBatchDelayMs = 500,
    } = params;

    this.activeCleanup = { projectId, projectName, startedBy, startedAt: new Date() };
    this.abortRequested = false;

    const startEpoch = Date.now();

    let totalProcessed = 0;
    let totalConfirmed = 0;
    let totalSkipped = 0;
    let totalErrored = 0;
    const totalArtifacts = jobIds.length;

    try {
      for (const jobId of jobIds) {
        if (this.abortRequested) {
          const elapsedMs = Date.now() - startEpoch;
          const event: CleanupAbortedEvent = {
            totalProcessed,
            totalConfirmed,
            totalSkipped,
            totalErrored,
            elapsedMs,
          };
          this.broadcast('cleanup:aborted', event);
          this.closeAllClients();
          return;
        }

        let backoffIndex = 0;
        let done = false;
        let jobResult: 'confirmed' | 'skipped' | 'errored' = 'confirmed';

        while (!done) {
          try {
            await this.gitLabClient.delete(`/projects/${projectId}/jobs/${jobId}/artifacts`);
            totalProcessed++;
            totalConfirmed++;
            jobResult = 'confirmed';
            done = true;
          } catch (err) {
            if (err instanceof GitLabApiError && err.status === 429) {
              const delayMs = BACKOFF_DELAYS_MS[Math.min(backoffIndex, BACKOFF_DELAYS_MS.length - 1)];
              backoffIndex++;
              this.broadcast('rate:limited', { retryAfterMs: delayMs });
              await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
              // retry same job
            } else if (err instanceof GitLabApiError && err.status === 404) {
              totalProcessed++;
              totalSkipped++;
              jobResult = 'skipped';
              done = true;
            } else {
              totalProcessed++;
              totalErrored++;
              jobResult = 'errored';
              this.broadcast('batch:error', {
                errors: [err instanceof Error ? err.message : String(err)],
                batchSize: 1,
              });
              done = true;
            }
          }
        }

        const elapsedMs = Date.now() - startEpoch;
        const estimatedRemainingMs =
          totalProcessed > 0
            ? Math.round((totalArtifacts - totalProcessed) * (elapsedMs / totalProcessed))
            : null;

        const progressEvent: BatchProgressEvent = {
          jobId,
          jobResult,
          totalProcessed,
          totalConfirmed,
          totalSkipped,
          totalErrored,
          totalArtifacts,
          elapsedMs,
          estimatedRemainingMs,
        };
        this.broadcast('batch:progress', progressEvent);

        if (interBatchDelayMs > 0 && totalProcessed < totalArtifacts) {
          await new Promise<void>((resolve) => setTimeout(resolve, interBatchDelayMs));
        }
      }

      const elapsedMs = Date.now() - startEpoch;
      const completeEvent: CleanupCompleteEvent = {
        totalProcessed,
        totalConfirmed,
        totalSkipped,
        totalErrored,
        elapsedMs,
      };
      this.broadcast('cleanup:complete', completeEvent);
      this.closeAllClients();
    } finally {
      this.activeCleanup = null;
      this.abortRequested = false;
    }
  }

  private broadcast(eventName: string, data: unknown): void {
    const toEvict: CleanupSseClient[] = [];
    for (const client of this.sseClients) {
      const alive = client.sendEvent(eventName, data);
      if (!alive) {
        toEvict.push(client);
      }
    }
    for (const client of toEvict) {
      this.sseClients.delete(client);
    }
  }

  private closeAllClients(): void {
    for (const client of this.sseClients) {
      client.close();
    }
  }
}
