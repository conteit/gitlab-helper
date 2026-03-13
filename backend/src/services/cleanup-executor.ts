import { GitLabApiError } from '../gitlab/client.js';
import type { GitLabClient } from '../gitlab/client.js';
import { intToGid, projectIntToGid } from '../gitlab/gid.js';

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
  artifactIds: number[];
  startedBy: number;
  batchSize?: number;         // default 20
  interBatchDelayMs?: number; // default 500
}

export interface BatchProgressEvent {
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

interface BulkDestroyResult {
  bulkDestroyJobArtifacts: {
    destroyedCount: number;
    destroyedIds: string[];
    errors: string[];
  };
}

const BULK_DESTROY_MUTATION = `
  mutation BulkDestroyArtifacts($projectId: ProjectID!, $ids: [CiJobArtifactID!]!) {
    bulkDestroyJobArtifacts(input: { projectId: $projectId, ids: $ids }) {
      destroyedCount
      destroyedIds
      errors
    }
  }
`;

const BACKOFF_DELAYS_MS = [1000, 2000, 4000, 8000, 30000];

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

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

  async start(params: StartCleanupParams): Promise<void> {
    if (this.activeCleanup !== null) {
      throw new Error('Cleanup already active');
    }

    const {
      projectId,
      projectName,
      artifactIds,
      startedBy,
      batchSize = 20,
      interBatchDelayMs = 500,
    } = params;

    this.activeCleanup = { projectId, projectName, startedBy, startedAt: new Date() };
    this.abortRequested = false;

    const startEpoch = Date.now();

    let totalProcessed = 0;
    let totalConfirmed = 0;
    let totalSkipped = 0;
    let totalErrored = 0;

    const batches = chunkArray(artifactIds, batchSize);
    const projectGid = projectIntToGid(projectId);

    try {
      for (const batch of batches) {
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

        const artifactGids = batch.map((id) => intToGid(id));

        let backoffIndex = 0;
        let batchDone = false;

        while (!batchDone) {
          try {
            const result = await this.gitLabClient.graphql<BulkDestroyResult>(
              BULK_DESTROY_MUTATION,
              { projectId: projectGid, ids: artifactGids }
            );

            const { destroyedCount, errors } = result.bulkDestroyJobArtifacts;
            totalProcessed += batch.length;
            totalConfirmed += destroyedCount;
            const unaccounted = batch.length - destroyedCount - errors.length;
            totalSkipped += unaccounted > 0 ? unaccounted : 0;

            const elapsedMs = Date.now() - startEpoch;
            const processedSoFar = totalProcessed;
            const estimatedRemainingMs =
              processedSoFar > 0
                ? Math.round(
                    (artifactIds.length - processedSoFar) *
                      (elapsedMs / processedSoFar)
                  )
                : null;

            const progressEvent: BatchProgressEvent = {
              totalProcessed,
              totalConfirmed,
              totalSkipped,
              totalErrored,
              totalArtifacts: artifactIds.length,
              elapsedMs,
              estimatedRemainingMs,
            };
            this.broadcast('batch:progress', progressEvent);

            if (errors.length > 0) {
              totalErrored += errors.length;
              this.broadcast('batch:error', { errors, batchSize: batch.length });
            }

            batchDone = true;
          } catch (err) {
            if (err instanceof GitLabApiError && err.status === 429) {
              const delayMs = BACKOFF_DELAYS_MS[Math.min(backoffIndex, BACKOFF_DELAYS_MS.length - 1)];
              backoffIndex++;
              this.broadcast('rate:limited', { retryAfterMs: delayMs });
              await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
              // retry same batch
            } else {
              // Non-429 error: count as errored and move on to next batch
              totalProcessed += batch.length;
              totalErrored += batch.length;
              this.broadcast('batch:error', {
                errors: [err instanceof Error ? err.message : String(err)],
                batchSize: batch.length,
              });
              batchDone = true;
            }
          }
        }

        if (interBatchDelayMs > 0) {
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
