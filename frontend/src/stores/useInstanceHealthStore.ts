import { create } from 'zustand';
import {
  buildStorageSnapshot,
  buildSidekiqSnapshot,
  buildStorageSummarySnapshot,
} from './health-helpers';
import type {
  StorageSnapshot,
  SidekiqSnapshot,
  ActiveCleanup,
  ProjectWithStats,
  SidekiqCompoundMetrics,
  StorageSummary,
} from './health-helpers';

// Re-export types for convenience — consumers import from this file only
export type { HealthStatus, StorageSnapshot, SidekiqSnapshot, ActiveCleanup } from './health-helpers';

// ─── Timer handles (module-level, NOT in reactive state) ─────────────────────
// Keeping timers outside Zustand state prevents re-renders when set/cleared.
// This is the critical fix for the v1.2.1 and v1.3.1 CPU exhaustion incidents.
let _storageTimer: ReturnType<typeof setInterval> | null = null;
let _sidekiqTimer: ReturnType<typeof setInterval> | null = null;

// ─── Polling intervals ────────────────────────────────────────────────────────
const STORAGE_POLL_INTERVAL_MS = 5 * 60 * 1000;  // 5 minutes
const SIDEKIQ_POLL_INTERVAL_MS = 30 * 1000;       // 30 seconds
const MANUAL_REFRESH_COOLDOWN_MS = 30 * 1000;     // 30 second cooldown

// ─── State ────────────────────────────────────────────────────────────────────

interface InstanceHealthState {
  storage: StorageSnapshot | null;
  sidekiq: SidekiqSnapshot | null;
  activeCleanup: ActiveCleanup | null;
  isStorageLoading: boolean;
  isSidekiqLoading: boolean;
  storageError: string | null;
  sidekiqError: string | null;
  isExpanded: boolean;
  /** Epoch ms timestamp of last refresh attempt — for 30s manual refresh cooldown */
  lastRefreshAttempt: number | null;
  /** Whether the current user is admin — controls endpoint selection and Sidekiq polling */
  isAdmin: boolean;
  /**
   * Configured disk quota in bytes from STORAGE_LIMIT_GB env var, or null if not set.
   * Fetched once from /api/admin/monitoring/config at startPolling time (admin only).
   * Used by StorageGauge to show proportional fill and percentage-based status colors.
   */
  storageLimitBytes: number | null;
}

// ─── Actions ──────────────────────────────────────────────────────────────────

interface InstanceHealthActions {
  /**
   * Start polling lifecycle.
   * Idempotent — calling twice does not create duplicate timers.
   * For admin users: polls both storage (/api/admin/monitoring/storage/projects)
   *   and Sidekiq (/api/admin/monitoring/sidekiq).
   * For non-admin users: polls only storage (/api/monitoring/storage-summary).
   */
  startPolling(isAdmin: boolean): void;

  /** Stop all polling timers cleanly. */
  stopPolling(): void;

  /**
   * Refresh storage data.
   * - Skips fetch when activeCleanup is non-null (storage scan suspended during cleanup)
   * - Respects 30s manual refresh cooldown
   * - Role-aware: admin fetches full project list; non-admin fetches summary
   */
  refreshStorage(): Promise<void>;

  /**
   * Refresh Sidekiq metrics.
   * Only called for admin users — non-admins never see Sidekiq data.
   */
  refreshSidekiq(): Promise<void>;

  setExpanded(expanded: boolean): void;
  setActiveCleanup(cleanup: ActiveCleanup | null): void;
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useInstanceHealthStore = create<InstanceHealthState & InstanceHealthActions>()(
  (set, get) => ({
    // Initial state
    storage: null,
    sidekiq: null,
    activeCleanup: null,
    isStorageLoading: false,
    isSidekiqLoading: false,
    storageError: null,
    sidekiqError: null,
    isExpanded: false,
    lastRefreshAttempt: null,
    isAdmin: false,
    storageLimitBytes: null,

    // ── startPolling ────────────────────────────────────────────────────────
    startPolling(isAdmin: boolean): void {
      // Store isAdmin in state so refreshStorage can read it
      set({ isAdmin });

      // Idempotency guard — critical fix for v1.2.1/v1.3.1 timer accumulation bug
      if (_storageTimer !== null || _sidekiqTimer !== null) return;

      // Admin-only: fetch disk quota config before first storage refresh so the
      // snapshot is built with percentage-based status when a limit is configured.
      // Non-admin path has no access to /api/admin/monitoring/config — falls back to absolute thresholds.
      const configReady = isAdmin
        ? fetch('/api/admin/monitoring/config')
            .then((res) => {
              if (!res.ok) return;
              return res.json() as Promise<{ success: boolean; data: { storageLimitBytes: number | null } }>;
            })
            .then((json) => {
              if (json) set({ storageLimitBytes: json.data.storageLimitBytes });
            })
            .catch(() => {
              // storageLimitBytes stays null — StorageGauge falls back to absolute thresholds
            })
        : Promise.resolve();

      // Fire storage refresh after config is loaded so status color reflects the limit
      void configReady.then(() => get().refreshStorage());
      if (isAdmin) {
        void get().refreshSidekiq();
      }

      // Start storage polling interval (all users)
      _storageTimer = setInterval(() => {
        void get().refreshStorage();
      }, STORAGE_POLL_INTERVAL_MS);

      // Start Sidekiq polling interval (admin only)
      if (isAdmin) {
        _sidekiqTimer = setInterval(() => {
          void get().refreshSidekiq();
        }, SIDEKIQ_POLL_INTERVAL_MS);
      }
    },

    // ── stopPolling ─────────────────────────────────────────────────────────
    stopPolling(): void {
      if (_storageTimer !== null) {
        clearInterval(_storageTimer);
        _storageTimer = null;
      }
      if (_sidekiqTimer !== null) {
        clearInterval(_sidekiqTimer);
        _sidekiqTimer = null;
      }
    },

    // ── refreshStorage ──────────────────────────────────────────────────────
    async refreshStorage(): Promise<void> {
      const state = get();

      // Skip if a cleanup operation is in progress (shares rate-limit budget)
      if (state.activeCleanup !== null) return;

      // Enforce 30s manual refresh cooldown
      if (
        state.lastRefreshAttempt !== null &&
        Date.now() - state.lastRefreshAttempt < MANUAL_REFRESH_COOLDOWN_MS
      ) {
        return;
      }

      set({ isStorageLoading: true, lastRefreshAttempt: Date.now() });

      try {
        const { storageLimitBytes } = get();
        if (get().isAdmin) {
          // Admin path: full per-project breakdown
          const res = await fetch('/api/admin/monitoring/storage/projects');
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = (await res.json()) as { success: boolean; data: ProjectWithStats[] };
          const snapshot = buildStorageSnapshot(json.data, storageLimitBytes);
          set({ storage: snapshot, isStorageLoading: false, storageError: null });
        } else {
          // Non-admin path: summary totals only
          const res = await fetch('/api/monitoring/storage-summary');
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = (await res.json()) as { success: boolean; data: StorageSummary };
          const snapshot = buildStorageSummarySnapshot(json.data, storageLimitBytes);
          set({ storage: snapshot, isStorageLoading: false, storageError: null });
        }
      } catch {
        set({ storageError: 'Unavailable', isStorageLoading: false });
      }
    },

    // ── refreshSidekiq ──────────────────────────────────────────────────────
    async refreshSidekiq(): Promise<void> {
      set({ isSidekiqLoading: true });

      try {
        const res = await fetch('/api/admin/monitoring/sidekiq');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { success: boolean; data: SidekiqCompoundMetrics };
        const snapshot = buildSidekiqSnapshot(json.data);
        set({ sidekiq: snapshot, isSidekiqLoading: false, sidekiqError: null });
      } catch {
        set({ sidekiqError: 'Unavailable', isSidekiqLoading: false });
      }
    },

    // ── setExpanded ─────────────────────────────────────────────────────────
    setExpanded(expanded: boolean): void {
      set({ isExpanded: expanded });
    },

    // ── setActiveCleanup ────────────────────────────────────────────────────
    setActiveCleanup(cleanup: ActiveCleanup | null): void {
      set({ activeCleanup: cleanup });
    },
  })
);
