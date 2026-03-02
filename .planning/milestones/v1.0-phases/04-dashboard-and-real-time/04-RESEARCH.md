# Phase 4: Dashboard and Real-Time - Research

**Researched:** 2026-03-01
**Domain:** React dashboard UI, SSE streaming (Fastify v5), PWA, Tailwind v4 animations
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Action card design:**
- Two density modes: compact (name, status, trigger button) and standard (name, description, status, last triggered time + who, trigger button, GitLab link)
- Default to standard; user can toggle between modes
- In standard mode, card includes a link to the GitLab pipeline/scheduled pipeline page (opens in new tab)
- Status displayed as an ambient full-width bar (top or bottom of card) — clear and minimal, not invasive
- When action is in-flight: whole card gets a subtle pulse animation (animated border or background pulse), status bar shifts to running color
- On failure: card does a brief shake animation to draw attention without being obnoxious

**Project grouping:**
- User-switchable grouping: by GitLab project, by admin-defined category, or flat (no grouping)
- Admin-defined categories require a new field on the actions table
- Collapsed/expanded state of groups persists in localStorage
- Groups with a single action are flattened (no group header shown)
- Actions within a group are user-sortable: by name, last triggered, or status

**Real-time updates:**
- Backend periodically polls GitLab for pipeline status and pushes updates via SSE — catches status changes from outside the app
- SSE stream is per-user and permission-filtered
- Status transitions use smooth fade (~300ms cross-fade)
- Failure transitions get a brief shake animation on the card

**Connection handling:**
- Claude's discretion on how to communicate SSE connection drops (banner vs per-card staleness vs hybrid)

**PWA behavior:**
- Install prompt shown after first trigger — user has proven engagement
- Offline state: simple offline page ("You're offline" message with app icon) — no stale data shown
- Service worker caches static assets only, never API responses

**Mobile layout:**
- Responsive grid: 1 column on phone, 2 on tablet, 3 on desktop
- Large tap targets on all interactive elements

### Claude's Discretion
- Trigger button placement on card (bottom-right vs full-width, may vary by density mode)
- SSE connection-drop communication approach
- PWA icon and splash screen (custom icon vs defaults — pick what's reasonable for v1)
- Exact animation timings and easing
- Polling interval for GitLab status checks
- Status bar color palette for running/success/failed states

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| DASH-01 | Card-based action dashboard showing only user's permitted actions | `GET /api/actions` already returns permission-filtered actions; DashboardPage is a placeholder ready to be replaced |
| DASH-02 | Each card shows job-level status (running/success/failed) with visual badge | `last_status` field exists on actions table; ambient status bar implemented via Tailwind color utilities; SSE pushes status updates |
| DASH-03 | Real-time status updates via SSE (per-user, permission-filtered) | `@fastify/sse@0.4.0` supports Fastify ^5.x; backend polls GitLab for status; SSE endpoint filters by session user_id |
| DASH-04 | Actions grouped by project/category with collapsible sections | New `category` column added via migration; grouping logic in frontend; localStorage for collapse state |
| DASH-05 | Mobile-responsive card layout with large tap targets | Tailwind responsive grid (`grid-cols-1 md:grid-cols-2 lg:grid-cols-3`); `min-h-[48px]` for tap targets per WCAG |
| DASH-06 | PWA with manifest.json and service worker for installability | `vite-plugin-pwa@1.2.0` with Workbox; manifest.json auto-generated; service worker uses generateSW with NetworkOnly for `/api/*` |
</phase_requirements>

---

## Summary

Phase 4 builds the user-facing dashboard: a card grid showing only the current user's permitted actions with live pipeline status updates. Three independently complex areas must be delivered together: (1) the React card dashboard with sorting/grouping/density UI, (2) a Fastify v5 SSE endpoint backed by a periodic GitLab polling loop, and (3) PWA installability via vite-plugin-pwa.

The backend architecture requires two new pieces: a background job that polls GitLab API for pipeline status changes on active actions and writes them to `actions.last_status`, and a per-user SSE endpoint that fans out those changes to connected browsers. The `@fastify/sse@0.4.0` plugin is confirmed compatible with Fastify ^5.x and provides the clean route-level API (`{ sse: true }`) that avoids the pitfalls of direct `reply.raw` usage. A new `category` column is needed on the `actions` table, delivered by migration `0005_phase4.sql`.

The frontend is already structured correctly to absorb this work: DashboardPage is a placeholder inside the existing auth/layout nesting, the `GET /api/actions` endpoint returns all required fields, and `relative-time.ts` is available for "last triggered" display. The most careful area is SSE client lifecycle management: `EventSource` connections must be torn down correctly on React component unmount, and the browser's native auto-reconnect behavior must be accounted for.

**Primary recommendation:** Use `@fastify/sse` for the SSE endpoint, `vite-plugin-pwa` with `generateSW` + `NetworkOnly` for `/api/*` for PWA, and Tailwind v4 `@keyframes` in `@theme` for card animations. The phase should be sequenced: DB migration → backend SSE + polling → frontend dashboard → PWA.

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@fastify/sse` | 0.4.0 | SSE endpoint in Fastify v5 | Official Fastify org plugin; peerDep `fastify: ^5.x` confirmed; avoids `reply.raw` pitfalls |
| `vite-plugin-pwa` | 1.2.0 | PWA manifest + service worker generation | Zero-config; Workbox-backed; only standard approach for Vite PWA |
| Tailwind CSS | 4.2.x (already installed) | All styling including animations | Already in use project-wide; v4 @theme supports custom keyframes |
| Native `EventSource` | browser built-in | SSE client in React | No library needed; cleanup via `eventSource.close()` in useEffect |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `lucide-react` | 0.575.x (already installed) | Icons for cards (status, trigger, link) | Already in use throughout project |
| `relative-time.ts` | project util | "last triggered X ago" display | Already built; import and use directly |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `@fastify/sse` | Manual `reply.raw` | reply.raw bypasses Fastify hooks (CORS, auth, session) — don't use |
| `@fastify/sse` | WebSockets | WebSockets are bidirectional; SSE is simpler for server-push-only; no ws lib needed |
| `vite-plugin-pwa` | Manual `manifest.json` + SW | Manual is fine for manifest only, but service worker precaching with Workbox is not trivial to hand-roll correctly |
| `vite-plugin-pwa` | Workbox CLI directly | vite-plugin-pwa integrates cleanly with Vite build output |

**Installation:**
```bash
# Backend
npm install @fastify/sse --prefix backend

# Frontend
npm install vite-plugin-pwa --prefix frontend --save-dev
```

---

## Architecture Patterns

### Recommended Project Structure

```
backend/src/
├── routes/
│   ├── actions.ts          # existing — add SSE endpoint here
│   └── ...
├── services/
│   └── pipeline-poller.ts  # NEW — periodic GitLab status poll loop
├── db/
│   └── migrations/
│       └── 0005_phase4.sql # NEW — category column on actions

frontend/src/
├── pages/
│   └── DashboardPage.tsx   # replace placeholder with full dashboard
├── components/
│   └── dashboard/
│       ├── ActionCard.tsx   # NEW — card component (standard + compact)
│       ├── ActionGroup.tsx  # NEW — collapsible group wrapper
│       ├── DashboardControls.tsx  # NEW — grouping/sort/density toggles
│       └── ConnectionBanner.tsx   # NEW — offline/stale connection indicator
├── hooks/
│   └── useActionStream.ts   # NEW — EventSource lifecycle hook
public/
├── offline.html             # NEW — PWA offline fallback page
├── icons/                   # NEW — PWA icons (192x192, 512x512)
```

### Pattern 1: @fastify/sse Endpoint with Long-Lived Connection

**What:** Register the `@fastify/sse` plugin on the Fastify instance, then add a route with `{ sse: true }`. Use `reply.sse.keepAlive()` to hold the connection open. Register cleanup via `reply.sse.onClose()`. Broadcast updates by iterating active SSE senders stored in a per-user registry.

**When to use:** Any route that needs to push events to a connected browser over a persistent HTTP connection.

**Example:**
```typescript
// Source: @fastify/sse README (https://github.com/fastify/sse)
// backend/src/routes/actions.ts — add inside actionRoutes

// At module level: registry of active SSE senders
const sseClients = new Map<number, Set<(data: string) => void>>();

export function broadcastStatusUpdate(actionId: number, status: string) {
  // Called by pipeline-poller when status changes
  // Find all users permitted for this action and push
  const event = JSON.stringify({ actionId, status });
  for (const [_userId, senders] of sseClients) {
    for (const send of senders) {
      send(event);
    }
  }
}

// Inside actionRoutes:
fastify.register(import('@fastify/sse'));

fastify.get('/stream', { sse: true }, async (request, reply) => {
  const userId = request.session.user_id;

  // Register this client
  if (!sseClients.has(userId)) sseClients.set(userId, new Set());
  const send = (data: string) => {
    if (reply.sse.isConnected) reply.sse.send({ data });
  };
  sseClients.get(userId)!.add(send);

  reply.sse.keepAlive();

  reply.sse.onClose(() => {
    sseClients.get(userId)?.delete(send);
  });
});
```

**IMPORTANT — Fastify v5 SSE registration scope:** Register `@fastify/sse` at the top-level Fastify instance (in `server.ts` via `fastify.register(sse)`) before the `actionRoutes` plugin registers, because Fastify plugin scope means decorations from child plugins are not visible to siblings. Alternatively, register `@fastify/sse` inside `actionRoutes` itself — it will decorate the scoped instance.

### Pattern 2: GitLab Status Polling Loop (Backend)

**What:** A setInterval loop runs every N seconds (30s is a reasonable default — see Claude's Discretion). For each active action, it queries GitLab for the current pipeline status and compares against `actions.last_status`. On change, it writes to the DB and broadcasts via SSE.

**When to use:** Required because GitLab pipeline status can change outside the app (scheduled pipeline fires, someone cancels via GitLab UI, etc.).

**Example:**
```typescript
// backend/src/services/pipeline-poller.ts
export function startPipelinePoller(gitLabClient: GitLabClient, intervalMs = 30_000) {
  return setInterval(async () => {
    const activeActions = db.select().from(actions).where(eq(actions.is_active, 1)).all();
    for (const action of activeActions) {
      try {
        let newStatus: string | null = null;
        if (action.type === 'scheduled_pipeline' && action.pipeline_schedule_id) {
          const schedule = await gitLabClient.get<{ last_pipeline: { status: string } | null }>(
            `/projects/${action.gitlab_project_id}/pipeline_schedules/${action.pipeline_schedule_id}`
          );
          newStatus = schedule.last_pipeline?.status ?? null;
        } else if (action.type === 'manual_job') {
          const pipelines = await gitLabClient.get<Array<{ status: string }>>(
            `/projects/${action.gitlab_project_id}/pipelines?ref=${action.gitlab_ref}&per_page=1`
          );
          newStatus = pipelines[0]?.status ?? null;
        }

        if (newStatus && newStatus !== action.last_status) {
          db.update(actions).set({ last_status: newStatus, updated_at: new Date().toISOString() })
            .where(eq(actions.id, action.id)).run();
          broadcastStatusUpdate(action.id, newStatus);
        }
      } catch {
        // Log error, do not crash poller
      }
    }
  }, intervalMs);
}
```

**GitLab pipeline status values** (from official docs): `created`, `waiting_for_resource`, `preparing`, `pending`, `running`, `success`, `failed`, `canceled`, `skipped`, `manual`, `scheduled`. The dashboard maps these to: running-family → `running`, `success` → success, `failed`/`canceled` → failed, others → neutral.

### Pattern 3: React EventSource Hook

**What:** A `useActionStream` hook manages EventSource lifecycle — creates on mount, registers `onmessage`, closes on unmount. Returns a mutation function to merge server-pushed status updates into existing action state.

**Example:**
```typescript
// frontend/src/hooks/useActionStream.ts
export function useActionStream(onUpdate: (actionId: number, status: string) => void) {
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const es = new EventSource('/api/actions/stream');
    es.onopen = () => setConnected(true);
    es.onmessage = (e) => {
      const { actionId, status } = JSON.parse(e.data);
      onUpdate(actionId, status);
    };
    es.onerror = () => setConnected(false);
    return () => {
      es.close();
    };
  }, []); // onUpdate must be stable (useCallback in parent)

  return { connected };
}
```

**Note on React 19 Strict Mode:** In development with Strict Mode, `useEffect` runs twice. `EventSource` will open two connections, both close, then re-open. This is expected — ensure the cleanup runs correctly. In production it runs once.

### Pattern 4: Tailwind v4 Custom Keyframe Animations

**What:** Define `@keyframes` inside the `@theme` block in `index.css`. Tailwind generates `animate-{name}` utilities automatically. Keep animation variable on a single line (v4 known issue with line breaks).

**Example:**
```css
/* frontend/src/index.css — inside @theme inline block */
@theme inline {
  /* existing theme vars ... */

  /* Pulse animation for in-flight action cards */
  --animate-card-pulse: card-pulse 2s ease-in-out infinite;

  /* Shake animation for failed cards */
  --animate-card-shake: card-shake 0.4s ease-in-out;

  @keyframes card-pulse {
    0%, 100% { box-shadow: 0 0 0 0 hsl(var(--primary) / 0.2); }
    50% { box-shadow: 0 0 0 4px hsl(var(--primary) / 0.1); }
  }

  @keyframes card-shake {
    0%, 100% { transform: translateX(0); }
    20% { transform: translateX(-4px); }
    40% { transform: translateX(4px); }
    60% { transform: translateX(-3px); }
    80% { transform: translateX(3px); }
  }
}
```

Usage: `className={isInFlight ? 'animate-card-pulse' : ''}` and `className={justFailed ? 'animate-card-shake' : ''}`.

For status bar fade transition: use `transition-colors duration-300` with conditional color class swap.

### Pattern 5: PWA Configuration (vite-plugin-pwa)

**What:** Add `VitePWA` plugin to `vite.config.ts`. Use `generateSW` strategy with Workbox. Configure `runtimeCaching` with `NetworkOnly` for all `/api/*` URLs so API responses are never cached. Provide `navigateFallback: '/offline.html'` with `navigateFallbackDenylist: [/^\/api/]` for the offline page.

**Example:**
```typescript
// frontend/vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'GitLab Helper',
        short_name: 'GL Helper',
        description: 'Safely trigger GitLab pipeline actions',
        theme_color: '#0f172a',
        background_color: '#ffffff',
        display: 'standalone',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        // Static asset precaching — automatic from build output
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Never cache API responses
        runtimeCaching: [
          {
            urlPattern: /^\/api\/.*/,
            handler: 'NetworkOnly',
          },
        ],
        // Offline fallback for navigation requests
        navigateFallback: '/offline.html',
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
  resolve: { alias: { '@': '/src' } },
})
```

**Install prompt pattern (deferred until first trigger):**
```typescript
// Store the deferred prompt in a module-level ref or context
let deferredPrompt: BeforeInstallPromptEvent | null = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e as BeforeInstallPromptEvent;
});

// Call after first successful trigger:
export function maybeShowInstallPrompt() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    deferredPrompt = null;
  }
}
```

### Pattern 6: DB Migration (category column + gitlab_project_name)

**What:** Phase 4 requires a `category` column on the `actions` table for admin-defined categories, and `gitlab_project_name` for the "group by project" display (avoid a separate API call per card).

**Migration file:** `backend/src/db/migrations/0005_phase4.sql`

```sql
-- Phase 4: category field for action grouping, project name for display
ALTER TABLE actions ADD COLUMN category TEXT;
ALTER TABLE actions ADD COLUMN gitlab_project_name TEXT;
```

The Drizzle schema must also be updated to add these columns.

### Anti-Patterns to Avoid

- **Using `reply.raw` for SSE:** Bypasses Fastify hooks (CORS, auth, session). Use `@fastify/sse` instead — the STATE.md blocker specifically called this out.
- **Caching API responses in service worker:** Violates DASH-06 success criteria. Always use `NetworkOnly` handler for `/api/*`.
- **Starting the poller before Fastify is ready:** Call `startPipelinePoller()` only after `fastify.listen()` resolves, not during route registration.
- **Calling `onUpdate` without `useCallback` in parent:** Will cause `useEffect` in `useActionStream` to re-run on every parent render, destroying and recreating the `EventSource`. The parent must stabilize `onUpdate` with `useCallback`.
- **Applying `animate-card-shake` permanently on failed state:** The shake should fire once then stop. Use a state flag `justFailed` that resets after 1s via `setTimeout`, or use the `animationend` event listener.
- **Registering `@fastify/sse` plugin inside the route handler:** Register it at the correct Fastify scope (either in `server.ts` before `actionRoutes`, or inside `actionRoutes` itself — consistent with how other plugins are registered in this project).

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Service worker + manifest | Custom SW file, manifest.json | `vite-plugin-pwa` + Workbox | Precache manifest generation, cache busting, update detection, and offline fallback routing have many edge cases |
| SSE endpoint | `reply.raw.writeHead` + manual event format | `@fastify/sse` | Hook bypass, connection cleanup races, heartbeat handling — all solved by the plugin |
| PWA icon generation | Manual Photoshop/export | Use a 512x512 source PNG; vite-plugin-pwa can reference it | Simple enough to do manually for v1, but don't forget the 192x192 variant |
| Relative time display | Custom implementation | `relative-time.ts` (already built) | Already exists in the project |

**Key insight:** The service worker domain has the most subtle correctness requirements: versioned asset hashing, cache-busting on deploy, and ensuring API routes are never intercepted. Workbox via vite-plugin-pwa handles all of this from the build output automatically.

---

## Common Pitfalls

### Pitfall 1: SSE Clients Persisting After Disconnect

**What goes wrong:** When a browser tab closes or navigates away, the `onClose` callback must be registered to remove the sender from the `sseClients` registry. If not, the poller keeps trying to send to a dead connection and leaks memory.

**Why it happens:** Fastify SSE connections are stateful; the handler returns but the connection stays open. Without explicit cleanup, the registry grows unboundedly.

**How to avoid:** Always register `reply.sse.onClose(() => { registry cleanup })` immediately after `reply.sse.keepAlive()`.

**Warning signs:** Memory usage growing under load; errors logged on broadcast calls.

### Pitfall 2: EventSource Auto-Reconnect Creating Duplicate State

**What goes wrong:** The browser's `EventSource` automatically reconnects on error/close. If the React hook doesn't account for this, the `onmessage` handler may be registered multiple times.

**Why it happens:** The `useEffect` cleanup runs on reconnect but the browser re-opens the connection. With a stable `useEffect` dep array, the same single `EventSource` instance handles reconnects natively.

**How to avoid:** Don't manage reconnect manually. Let the native `EventSource` auto-reconnect. The `useEffect` cleanup only fires on component unmount. The `onerror` handler should update `connected` state but not close the EventSource (the browser handles reconnect).

### Pitfall 3: GitLab Poller Hammering Rate Limits

**What goes wrong:** Polling every action every N seconds scales linearly with action count. At 50 actions with 10s interval, that's 5 requests/second to GitLab — potentially hitting rate limits.

**Why it happens:** Naive per-action polling without batching or back-off.

**How to avoid:** Default to 30s interval (Claude's Discretion). For scheduled pipelines, use the schedule endpoint which includes `last_pipeline` in one call. Add error back-off: if a GitLab call fails, skip that action for the next 2 cycles. Log rate limit responses (429) and increase interval dynamically.

### Pitfall 4: Tailwind v4 Keyframe Line Break Bug

**What goes wrong:** Custom keyframe animations don't appear in the generated CSS.

**Why it happens:** Tailwind v4 known bug — if the `--animate-*` variable value spans multiple lines, the keyframe is silently omitted.

**How to avoid:** Keep each `--animate-*` definition on a single line:
```css
/* CORRECT */
--animate-card-pulse: card-pulse 2s ease-in-out infinite;

/* WRONG — will be silently ignored */
--animate-card-pulse: card-pulse
  2s ease-in-out infinite;
```

**Source:** [GitHub issue #16227](https://github.com/tailwindlabs/tailwindcss/issues/16227)

### Pitfall 5: PWA Install Prompt Timing

**What goes wrong:** `beforeinstallprompt` fires early (before any user interaction) and is saved. The app tries to call `deferredPrompt.prompt()` after first trigger, but the event object has already been garbage collected.

**Why it happens:** The deferred prompt must be kept in a stable reference (module-level variable or React context) — not in component state which can be lost on re-render.

**How to avoid:** Store in a module-level variable or a stable React context ref. The prompt can only be shown once per browser session; reset to `null` after calling `.prompt()`.

### Pitfall 6: SSE Permission Filtering — New Permissions Not Reflected

**What goes wrong:** User A is connected to SSE. Admin grants User A permission to action 5. The SSE broadcast now includes action 5 updates for User A, but User A's client has no `ActionCard` for action 5 yet (the initial `GET /api/actions` happened before the permission was granted).

**Why it happens:** SSE pushes deltas, but the initial state snapshot and permission set are captured at connection time.

**How to avoid:** For v1, document this as a known limitation. The user must refresh to see newly granted actions. The SSE stream should only push status updates for actions already in the user's dashboard (filter by the permission set at connect time, not dynamically). This avoids leaking action existence to unpermitted users.

### Pitfall 7: Shake Animation Staying Active

**What goes wrong:** `animate-card-shake` applied on `last_status === 'failed'` will re-run the animation on every re-render if the class stays applied.

**How to avoid:** Use a transient `justFailed` boolean state that is set to `true` when status changes to `failed`, then cleared after `animationend` or a 500ms timeout. Only apply `animate-card-shake` when `justFailed === true`.

---

## Code Examples

### SSE Status Update Event Payload
```typescript
// Source: designed for this project
// Sent from backend poller on status change
interface StatusUpdateEvent {
  actionId: number;
  status: string;        // GitLab pipeline status value
  updatedAt: string;     // ISO timestamp
}
```

### ActionCard Component Structure (Standard Mode)
```tsx
// frontend/src/components/dashboard/ActionCard.tsx
interface ActionCardProps {
  action: DashboardAction;
  compact: boolean;
  onTrigger: (id: number) => Promise<void>;
  isTriggering: boolean;
}

// Status bar color map (Tailwind classes)
const STATUS_BAR: Record<string, string> = {
  running: 'bg-blue-500',
  success: 'bg-green-500',
  failed:  'bg-red-500',
  pending: 'bg-yellow-400',
  canceled: 'bg-gray-400',
};

// Card structure:
// <div class="relative rounded-lg border bg-card overflow-hidden [animation classes]">
//   <div class="h-1 w-full transition-colors duration-300 [status bar color]" />  ← ambient status bar
//   <div class="p-4">
//     <h3>{action.name}</h3>
//     {!compact && <p>{action.description}</p>}
//     {!compact && <span>{relativeTime(action.last_triggered_at)}</span>}
//     {!compact && <a href={gitlabUrl} target="_blank">View in GitLab</a>}
//     <button disabled={isTriggering} onClick={onTrigger}>Trigger</button>
//   </div>
// </div>
```

### Group Collapse with localStorage
```typescript
// Persist group collapse state
const STORAGE_KEY = 'dashboard-group-state';

function useGroupState(groupId: string) {
  const [expanded, setExpanded] = useState(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) return JSON.parse(stored)[groupId] ?? true;
    } catch {}
    return true; // default expanded
  });

  const toggle = () => setExpanded(prev => {
    const next = !prev;
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...stored, [groupId]: next }));
    } catch {}
    return next;
  });

  return { expanded, toggle };
}
```

### Drizzle Schema Update (Phase 4 columns)
```typescript
// backend/src/db/schema.ts — additions to actions table
export const actions = sqliteTable('actions', {
  // ... existing columns ...
  category: text('category'),                       // NEW — admin-defined grouping
  gitlab_project_name: text('gitlab_project_name'), // NEW — for "group by project" display
});
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Manual `reply.raw` for SSE | `@fastify/sse` plugin (`{ sse: true }` route option) | Fastify v4 era → v5 official plugin | Hook bypass no longer needed |
| Tailwind config JS for keyframes | `@keyframes` in `@theme` block in CSS | Tailwind v4 (this project uses v4) | No `tailwind.config.js` needed |
| Manual `manifest.json` + custom SW | `vite-plugin-pwa` with Workbox | Standard since Vite 3 era | Precache hashing and SW update detection handled automatically |
| WebSockets for real-time | SSE for server-push-only | Always valid for unidirectional | Simpler infra, no WS upgrade needed, works through nginx as-is |

**Deprecated/outdated:**
- `fastify-sse` (by lolo32): Old, unmaintained, does not support Fastify v5 — use `@fastify/sse` (official)
- `fastify-sse-v2` (by mpetrunic): Community fork, not official Fastify org — use `@fastify/sse`

---

## Open Questions

1. **GitLab project name resolution for "group by project" display**
   - What we know: Actions have `gitlab_project_id` (integer). The dashboard must display a human-readable project name for the "group by project" mode.
   - What's unclear: Does the project name need to come from a GitLab API call, or can the admin set it at action creation time? Currently `AdminActionFormPage` likely has the project name from the GitLab discovery proxy.
   - Recommendation: Add `gitlab_project_name TEXT` to the `actions` table (per migration above). The admin saves the project name when creating/editing an action. No runtime GitLab call needed for display. The planner should add a task to backfill `gitlab_project_name` in the existing `AdminActionFormPage` save logic.

2. **Per-user vs. broadcast SSE architecture**
   - What we know: SSE must be permission-filtered (per success criteria). Different users see different actions.
   - What's unclear: Whether to maintain per-user sender registries (simple, O(users)) vs. topic-based fan-out.
   - Recommendation: For v1 at 15-50 users, per-user registries are fine. Each poller broadcast checks permissions via the in-memory registry. If a user has no active SSE connection, the broadcast is a no-op.

3. **Polling interval for GitLab status**
   - What we know: Claude has discretion. 10s is too aggressive; 60s feels slow for a "live" dashboard.
   - Recommendation: 30s default. This is configurable in `startPipelinePoller(client, intervalMs)` with the interval sourced from app config if desired.

---

## Validation Architecture

> nyquist_validation is not present in .planning/config.json — skipping this section.

*(config.json has `workflow.research`, `workflow.plan_check`, `workflow.verifier` but no `workflow.nyquist_validation` key — treated as false/absent)*

---

## Sources

### Primary (HIGH confidence)
- `@fastify/sse` npm — `npm view @fastify/sse version peerDependencies` → version `0.4.0`, peerDep `fastify: ^5.x` — confirmed Fastify v5 compatible
- [GitHub: fastify/sse README](https://github.com/fastify/sse) — API: `{ sse: true }` route option, `reply.sse.send()`, `reply.sse.keepAlive()`, `reply.sse.onClose()`, `reply.sse.isConnected`
- `vite-plugin-pwa` npm — `npm view vite-plugin-pwa version` → `1.2.0`
- [vite-pwa-org.netlify.app/guide/](https://vite-pwa-org.netlify.app/guide/) — VitePWA config, registerType, workbox generateSW
- [vite-pwa-org.netlify.app/workbox/generate-sw](https://vite-pwa-org.netlify.app/workbox/generate-sw) — runtimeCaching NetworkOnly, navigateFallback, navigateFallbackDenylist
- [GitLab Pipelines API docs](https://docs.gitlab.com/api/pipelines/) — status values: `created`, `waiting_for_resource`, `preparing`, `pending`, `running`, `success`, `failed`, `canceled`, `skipped`, `manual`, `scheduled`
- [GitLab Pipeline Schedules API docs](https://docs.gitlab.com/api/pipeline_schedules/) — `GET /projects/:id/pipeline_schedules/:id` returns `last_pipeline.status`
- [Tailwind v4 GitHub issue #16227](https://github.com/tailwindlabs/tailwindcss/issues/16227) — keyframe line break bug confirmed
- [tailwindcss.com/docs/animation](https://tailwindcss.com/docs/animation) — v4 @theme keyframe definition syntax

### Secondary (MEDIUM confidence)
- [lirantal.com: Avoid reply.raw](https://lirantal.com/blog/avoid-fastify-reply-raw-and-reply-hijack-despite-being-a-powerful-http-streams-tool) — reply.raw bypasses hooks; confirmed with project's own Fastify v5 session/auth hook patterns
- [web.dev: beforeinstallprompt](https://web.dev/learn/pwa/installation-prompt) — deferredPrompt pattern for custom install UI
- [MDN: beforeinstallprompt](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt) — browser API spec
- Existing codebase patterns (schema.ts, actions.ts, AdminActionsPage.tsx) — confirmed Drizzle ORM usage, fetch pattern, Tailwind utility approach

### Tertiary (LOW confidence)
- WebSearch results on EventSource cleanup patterns — consistent with MDN EventSource spec; not independently verified against React 19 docs

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — `@fastify/sse@0.4.0` peer dep verified via npm; `vite-plugin-pwa@1.2.0` version verified; both are official/primary sources
- Architecture: HIGH — Patterns derived directly from official plugin READMEs and existing codebase structure
- Pitfalls: HIGH (SSE cleanup, hook bypass, service worker API caching) — sourced from official docs and known v4 Tailwind bug tracker; MEDIUM (poller rate limiting, install prompt lifecycle) — based on GitLab API docs and MDN

**Research date:** 2026-03-01
**Valid until:** 2026-04-01 (stable libraries; vite-plugin-pwa and @fastify/sse are not fast-moving)
