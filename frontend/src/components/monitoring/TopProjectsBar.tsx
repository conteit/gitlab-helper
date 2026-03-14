import { useState } from 'react';
import { useNavigate } from 'react-router';
import { formatBytes } from '../../lib/format-bytes';
import { SEGMENT_COLORS } from '../../lib/storage-labels';

// ─── Constants ────────────────────────────────────────────────────────────────

// Fixed ordered palette — applied by rank position (index) for the bar and legend
const PALETTE: string[] = [
  SEGMENT_COLORS['artifacts'],          // rank 1  — blue
  SEGMENT_COLORS['repositories'],       // rank 2  — purple
  SEGMENT_COLORS['lfs'],                // rank 3  — cyan
  SEGMENT_COLORS['packages'],           // rank 4  — amber
  SEGMENT_COLORS['container_registry'], // rank 5  — red
  SEGMENT_COLORS['wiki'],               // rank 6  — emerald
  SEGMENT_COLORS['uploads'],            // rank 7  — orange
  SEGMENT_COLORS['snippets'],           // rank 8  — indigo
  SEGMENT_COLORS['pipeline_artifacts'], // rank 9  — pink
  '#64748b',                            // rank 10 — slate (extra slot)
];

const OTHER_COLOR = SEGMENT_COLORS['other']; // slate-400

// ─── Types ────────────────────────────────────────────────────────────────────

export interface TopProject {
  id: number;
  name: string;
  artifactBytes: number;
}

interface TopProjectsBarProps {
  topProjects: TopProject[];
}

// ─── Component ────────────────────────────────────────────────────────────────

export function TopProjectsBar({ topProjects }: TopProjectsBarProps) {
  const navigate = useNavigate();
  const [highlightedId, setHighlightedId] = useState<number | null>(null);

  if (topProjects.length === 0) {
    return (
      <p className="text-sm text-muted-foreground italic">No project data available.</p>
    );
  }

  // Compute total bytes across the passed projects for proportional sizing
  const totalBytes = topProjects.reduce((sum, p) => sum + p.artifactBytes, 0);

  // Assign colors by rank index
  const projectsWithColor = topProjects.map((project, idx) => ({
    ...project,
    color: PALETTE[idx] ?? OTHER_COLOR,
    widthPercent: totalBytes > 0 ? (project.artifactBytes / totalBytes) * 100 : 0,
  }));

  function handleNavigate(projectId: number) {
    void navigate(`/admin/artifacts?projectId=${projectId}`);
  }

  return (
    <div className="space-y-3">
      {/*
        Stacked bar — iPhone Storage style.
        Aspect-ratio responsive:
          - Portrait (default):  flex-direction: row,  full width, fixed height (32px)
          - Landscape (≥1:1 AR): flex-direction: column-reverse, fixed width (32px), auto height
        We use an inline <style> for the aspect-ratio media query because Tailwind's
        arbitrary media query syntax for aspect-ratio is too verbose for class attributes.
      */}
      <style>{`
        .top-projects-bar {
          display: flex;
          flex-direction: row;
          width: 100%;
          height: 32px;
          border-radius: 6px;
          overflow: hidden;
        }
        @media (min-aspect-ratio: 1/1) {
          .top-projects-bar {
            flex-direction: column-reverse;
            width: 32px;
            height: 200px;
          }
        }
      `}</style>

      <div className="top-projects-bar" aria-label="Top projects by artifact size">
        {projectsWithColor.map((project, idx) => {
          const isHighlighted = highlightedId === project.id;
          const isDimmed = highlightedId !== null && !isHighlighted;
          const isLast = idx === projectsWithColor.length - 1;

          return (
            <div
              key={project.id}
              title={`${project.name}: ${formatBytes(project.artifactBytes)}`}
              style={{
                backgroundColor: project.color,
                // Last segment uses flex:1 to absorb rounding errors; others use widthPercent
                ...(isLast ? { flex: 1 } : { flexBasis: `${project.widthPercent}%` }),
                opacity: isDimmed ? 0.35 : 1,
                transition: 'opacity 150ms ease',
              }}
              onMouseEnter={() => setHighlightedId(project.id)}
              onMouseLeave={() => setHighlightedId(null)}
            />
          );
        })}
      </div>

      {/* Ranked list */}
      <ol className="space-y-1">
        {projectsWithColor.map((project, idx) => {
          const isHighlighted = highlightedId === project.id;
          const isDimmed = highlightedId !== null && !isHighlighted;

          return (
            <li
              key={project.id}
              className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-muted/60"
              style={{
                opacity: isDimmed ? 0.35 : 1,
                transition: 'opacity 150ms ease',
              }}
              onMouseEnter={() => setHighlightedId(project.id)}
              onMouseLeave={() => setHighlightedId(null)}
              onClick={() => handleNavigate(project.id)}
            >
              {/* Rank number */}
              <span className="w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {idx + 1}
              </span>

              {/* Color dot matching bar segment */}
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: project.color }}
                aria-hidden="true"
              />

              {/* Project name — truncated */}
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                {project.name}
              </span>

              {/* Artifact size */}
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {formatBytes(project.artifactBytes)}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
