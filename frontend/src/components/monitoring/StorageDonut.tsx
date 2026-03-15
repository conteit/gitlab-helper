import { useState, useMemo } from 'react';
import { TYPE_LABELS, SEGMENT_COLORS } from '../../lib/storage-labels';
import { formatBytes } from '../../lib/format-bytes';
import { useCleanupStore } from '../../stores/useCleanupStore';
import { useArtifactStore } from '../../stores/useArtifactStore';
import { getJobTotalSize } from '../artifact-explorer/artifact-helpers';

// ─── Constants ────────────────────────────────────────────────────────────────

const RADIUS = 70;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

// Segments below this fraction of total are merged into "other"
const SMALL_SEGMENT_THRESHOLD = 0.02;

// ─── Types ────────────────────────────────────────────────────────────────────

export interface DonutSegment {
  key: string;
  label: string;
  bytes: number;
  color: string;
  dashArray: string;
  dashOffset: number;
}

// ─── Pure computation ─────────────────────────────────────────────────────────

/**
 * Compute the SVG stroke-dash* values for a donut chart of storage types.
 *
 * - Filters entries where bytes === 0
 * - Merges entries below 2% of totalBytes into a single "other" entry
 * - Appends a "free" segment when limitBytes is provided and limitBytes > totalBytes
 * - Computes dashArray and dashOffset for each segment starting at 12 o'clock
 *
 * @param byType  Map of storage type key → bytes
 * @param totalBytes  Sum of all known storage (pre-computed)
 * @param limitBytes  Optional configured storage limit (null = no limit set)
 */
export function computeDonutSegments(
  byType: Record<string, number>,
  totalBytes: number,
  limitBytes: number | null
): DonutSegment[] {
  // Guard: no storage at all
  if (totalBytes <= 0) return [];

  // 1. Filter out zero-byte entries
  const nonZero = Object.entries(byType).filter(([, bytes]) => bytes > 0);

  // 2. Split into big (≥ 2%) and small (< 2%) entries
  const big: Array<[string, number]> = [];
  let otherBytes = 0;

  for (const [key, bytes] of nonZero) {
    if (bytes / totalBytes < SMALL_SEGMENT_THRESHOLD) {
      otherBytes += bytes;
    } else {
      big.push([key, bytes]);
    }
  }

  // 3. Build ordered entry list
  const entries: Array<[string, number]> = [...big];
  if (otherBytes > 0) {
    entries.push(['other', otherBytes]);
  }

  // 4. Add free segment if limit is configured and we are under it
  const displayTotal =
    limitBytes !== null && limitBytes > totalBytes ? limitBytes : totalBytes;

  if (limitBytes !== null && limitBytes > totalBytes) {
    entries.push(['free', limitBytes - totalBytes]);
  }

  // 5. Compute SVG stroke values — starting offset places segment at 12 o'clock
  let cumulativeLength = 0;
  const segments: DonutSegment[] = [];

  for (const [key, bytes] of entries) {
    const segmentLength = (bytes / displayTotal) * CIRCUMFERENCE;
    const dashArray = `${segmentLength} ${CIRCUMFERENCE - segmentLength}`;
    // dashOffset: -(cumulative - CIRCUMFERENCE/4) starts the segment at 12 o'clock
    const dashOffset = -(cumulativeLength - CIRCUMFERENCE / 4);
    cumulativeLength += segmentLength;

    segments.push({
      key,
      label: TYPE_LABELS[key] ?? (key === 'other' ? 'Other' : key === 'free' ? 'Free' : key),
      bytes,
      color: SEGMENT_COLORS[key] ?? '#94a3b8',
      dashArray,
      dashOffset,
    });
  }

  return segments;
}

// ─── Component ────────────────────────────────────────────────────────────────

interface StorageDonutProps {
  byType: Record<string, number>;
  totalBytes: number;
  storageLimitBytes: number | null;
}

export function StorageDonut({ byType, totalBytes, storageLimitBytes }: StorageDonutProps) {
  const segments = computeDonutSegments(byType, totalBytes, storageLimitBytes);
  const hasLimit = storageLimitBytes !== null && storageLimitBytes > 0;
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);

  // Legend shows all individual byType entries (not merged), sorted largest first
  const legendEntries = Object.entries(byType)
    .filter(([, bytes]) => bytes > 0)
    .sort(([, a], [, b]) => b - a);

  // Pending reclaim: computed from actual job data (not cleanup store's totalBytes which resets)
  const cleanedJobIds = useCleanupStore((s) => s.cleanedJobIds);
  const selectedJobIds = useArtifactStore((s) => s.selectedJobIds);
  const activeJobs = useArtifactStore((s) => s.activeJobs);
  const lockedJobIds = useArtifactStore((s) => s.lockedJobIds);

  const { cleanedReclaimBytes, selectedReclaimBytes } = useMemo(() => {
    let cleaned = 0;
    let selected = 0;
    for (const job of activeJobs) {
      const size = getJobTotalSize(job);
      if (cleanedJobIds.has(job.id)) {
        cleaned += size;
      } else if (selectedJobIds.has(job.id) && !lockedJobIds.has(job.id)) {
        selected += size;
      }
    }
    return { cleanedReclaimBytes: cleaned, selectedReclaimBytes: selected };
  }, [activeJobs, cleanedJobIds, selectedJobIds, lockedJobIds]);

  const pendingReclaimBytes = cleanedReclaimBytes || selectedReclaimBytes;

  return (
    <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
      {/* SVG Donut */}
      <div className="relative mx-auto shrink-0 sm:mx-0" style={{ width: 200, height: 200 }}>
        <svg
          viewBox="0 0 200 200"
          width={200}
          height={200}
          role="img"
          aria-label="Storage breakdown donut chart"
        >
          {/* Background track */}
          <circle
            cx="100"
            cy="100"
            r={RADIUS}
            fill="none"
            stroke="hsl(var(--border))"
            strokeWidth="28"
          />

          {/* Segments */}
          {segments.map((seg) => {
            const isDimmed = highlightedKey !== null && highlightedKey !== seg.key;
            return (
              <circle
                key={seg.key}
                cx="100"
                cy="100"
                r={RADIUS}
                fill="none"
                stroke={seg.color}
                strokeWidth="28"
                strokeDasharray={seg.dashArray}
                strokeDashoffset={seg.dashOffset}
                style={{
                  opacity: isDimmed ? 0.35 : 1,
                  transition: 'opacity 150ms ease, stroke-dashoffset 0.3s ease',
                  cursor: 'pointer',
                }}
                onMouseEnter={() => setHighlightedKey(seg.key)}
                onMouseLeave={() => setHighlightedKey(null)}
              />
            );
          })}

          {/* Center text */}
          {hasLimit ? (
            <>
              <text
                x="100"
                y="97"
                textAnchor="middle"
                fontSize="13"
                fontWeight="600"
                fill="currentColor"
                className="fill-foreground"
              >
                {formatBytes(totalBytes)}
              </text>
              <text
                x="100"
                y="113"
                textAnchor="middle"
                fontSize="11"
                fill="currentColor"
                className="fill-muted-foreground"
              >
                / {formatBytes(storageLimitBytes!)}
              </text>
            </>
          ) : (
            <>
              <text
                x="100"
                y="97"
                textAnchor="middle"
                fontSize="13"
                fontWeight="600"
                fill="currentColor"
                className="fill-foreground"
              >
                {formatBytes(totalBytes)}
              </text>
              <text
                x="100"
                y="113"
                textAnchor="middle"
                fontSize="10"
                fill="currentColor"
                className="fill-muted-foreground"
              >
                Total Used
              </text>
            </>
          )}
        </svg>
      </div>

      {/* Legend */}
      <div className="flex flex-1 flex-col gap-1.5 overflow-hidden">
        {legendEntries.length === 0 && (
          <p className="text-sm text-muted-foreground">No storage data available.</p>
        )}
        {legendEntries.map(([key, bytes]) => {
          const isDimmed = highlightedKey !== null && highlightedKey !== key;
          return (
            <div
              key={key}
              className="flex items-center gap-2 min-w-0"
              style={{ opacity: isDimmed ? 0.35 : 1, transition: 'opacity 150ms ease', cursor: 'default' }}
              onMouseEnter={() => setHighlightedKey(key)}
              onMouseLeave={() => setHighlightedKey(null)}
            >
              <span
                className="inline-block h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: SEGMENT_COLORS[key] ?? '#94a3b8' }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                {TYPE_LABELS[key] ?? key}
              </span>
              <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                {formatBytes(bytes)}
              </span>
            </div>
          );
        })}
        {pendingReclaimBytes > 0 && (
          <div className="flex items-center gap-2 mt-1 border-t border-border pt-1.5">
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-full bg-green-500"
              style={{
                backgroundImage: 'repeating-linear-gradient(135deg, transparent, transparent 2px, rgba(255,255,255,0.4) 2px, rgba(255,255,255,0.4) 4px)',
              }}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate text-sm text-green-600 dark:text-green-400">
              Pending reclaim
            </span>
            <span className="shrink-0 text-sm tabular-nums text-green-600 dark:text-green-400">
              &minus;{formatBytes(pendingReclaimBytes)}
            </span>
          </div>
        )}
        {hasLimit && (() => {
          const isDimmedFree = highlightedKey !== null && highlightedKey !== 'free';
          return (
            <div
              className="flex items-center gap-2 mt-1 border-t border-border pt-1.5"
              style={{ opacity: isDimmedFree ? 0.35 : 1, transition: 'opacity 150ms ease', cursor: 'default' }}
              onMouseEnter={() => setHighlightedKey('free')}
              onMouseLeave={() => setHighlightedKey(null)}
            >
              <span
                className="inline-block h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: SEGMENT_COLORS['free'] }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">Free</span>
              <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                {formatBytes(Math.max(0, storageLimitBytes! - totalBytes))}
              </span>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
