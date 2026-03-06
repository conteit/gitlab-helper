---
status: awaiting_human_verify
trigger: "v1.2.1 deployed on Docker 18 causes 100% CPU usage within ~24 hours"
created: 2026-03-06T00:00:00Z
updated: 2026-03-06T01:00:00Z
---

## Current Focus

hypothesis: CONFIRMED — backend fixes applied for all four root-cause mechanisms
test: all 58 backend tests pass, TypeScript compiles clean
expecting: CPU stays bounded regardless of proxy timeout or reconnect rate
next_action: deploy and verify CPU remains stable over 24+ hours

## Symptoms

expected: Low CPU usage (< 5-10%) when idle, should not degrade over time
actual: CPU goes to 100% within ~24 hours of deployment, machine becomes inaccessible
errors: User hasn't checked Docker logs yet
reproduction: Happens consistently on every deployment within ~24 hours
started: First deployment ever (v1.2.1), no previous version to compare against

## Eliminated

- hypothesis: Pipeline poller tight loop / no sleep
  evidence: Uses setInterval at 30s default, errors caught, loop doesn't accumulate
  timestamp: 2026-03-06T00:00:45Z

- hypothesis: Backend restart loop (healthcheck / session secret)
  evidence: Healthcheck is well-configured with retries. restart: unless-stopped only
    restarts on crash. SESSION_SECRET missing causes session invalidation on restart
    but not a loop.
  timestamp: 2026-03-06T00:02:00Z

- hypothesis: Session table growth causing CPU pressure
  evidence: Session get() uses indexed sid lookup, not full scan. No periodic cleanup
    timer running.
  timestamp: 2026-03-06T00:03:00Z

- hypothesis: Cron library or scheduled task runner
  evidence: package.json has no cron/agenda/bull/node-schedule/etc. dependencies.
  timestamp: 2026-03-06T00:03:30Z

- hypothesis: Frontend useRelativeTime accumulates intervals
  evidence: tick (useState setter) has stable reference in React — including it in
    useEffect deps does not cause re-runs. Effect only fires on mount and when
    isoString (last_triggered_at) changes. No interval accumulation occurs.
    However: interval rate is computed once and never adapts to aging timestamp.
    This is a correctness bug but not a CPU exhaustion bug at typical action counts.
  timestamp: 2026-03-06T00:01:30Z

## Evidence

- timestamp: 2026-03-06T00:02:30Z
  checked: frontend/src/hooks/useActionStream.ts + backend SSE lifecycle
  found: Browser EventSource auto-reconnects on error. The onerror handler does NOT
    call eventSource.close(), so the browser retries indefinitely. Each connection
    registers a SseClient in the backend sseClients Map. On disconnect, raw.on('close')
    removes it. CRITICAL: if nginx holds the connection open after the browser leaves,
    'close' never fires on the backend.
  implication: SseClient entries in backend sseClients Map are never cleaned up for
    as long as nginx holds the upstream connection.

- timestamp: 2026-03-06T00:02:45Z
  checked: frontend/nginx.conf line 24
  found: proxy_read_timeout 86400s — nginx holds upstream SSE connections for EXACTLY
    24 hours. This is the precise timeframe the user reports (CPU hits 100% within ~24h).
    Every browser session that opens the dashboard creates a zombie SseClient on the
    backend that lives for up to 24 hours after the browser disconnects.
  implication: PRIMARY ROOT CAUSE. After a day of normal use, the sseClients Map
    accumulates all connections from the past 24 hours. broadcastStatusUpdate() iterates
    ALL of them on every 30s poller cycle. Work grows linearly with zombie count.
    Additionally, when the 24h timeout expires for all connections at once, a thundering
    herd of browser reconnects floods the backend simultaneously.

- timestamp: 2026-03-06T00:03:00Z
  checked: backend/src/services/pipeline-poller.ts broadcastStatusUpdate
  found: Iterates every client in sseClients Map with no eviction of stale/dead clients.
    Dead clients only removed via raw.on('close') which nginx prevents from firing
    for 86400s.
  implication: Confirms accumulation mechanism. Fix needed in backend.

- timestamp: 2026-03-06T00:03:15Z
  checked: frontend/src/hooks/useRelativeTime.ts
  found: Uses setInterval with delay computed once at effect run time. Delay never
    adapts as timestamp ages. Minor correctness bug: a card triggered 30s ago starts
    a 10s interval and keeps it forever instead of switching to 30s after 1 minute.
    Switched to setTimeout (re-scheduled each tick) to fix the rate adaptation.
  implication: SECONDARY BUG. Fixed to save unnecessary DOM renders at high action counts.

- timestamp: 2026-03-06T01:00:00Z
  checked: backend/src/services/pipeline-poller.ts + backend/src/routes/actions.ts
  found: Four backend vulnerabilities confirmed and fixed:
    1. sender() checked raw.destroyed but not raw.writable — a zombie TCP connection
       held open by nginx has destroyed=false and writable=false. Writes silently
       buffered/dropped, client never evicted.
    2. broadcastStatusUpdate() silently swallowed send errors — dead clients never evicted
       during broadcast cycles even if write throws.
    3. No SSE connection limit per user — a misbehaving client or rapid reconnect loop
       could register hundreds of connections.
    4. pollOnce() called via setInterval with no overlap guard — if GitLab is slow and
       a poll takes >30s, a second pollOnce() starts before the first finishes, doubling
       work and allowing poll cycles to pile up indefinitely.
  implication: All four confirmed and fixed — see Resolution below.

## Resolution

root_cause: |
  nginx proxy_read_timeout 86400s causes zombie SSE connections to accumulate
  on the backend server over a ~24-hour window. Each browser tab that loads the dashboard
  creates an SSE connection. When the tab is closed/navigated away, nginx (not the browser)
  holds the upstream TCP connection open for up to 24 hours, preventing the backend's
  raw.on('close') event from firing. The SseClient entry in pipeline-poller.ts sseClients
  Map is never removed. broadcastStatusUpdate() iterates ALL registered clients (including
  dead ones) on every 30-second poll cycle. CPU load grows linearly with accumulated
  zombie connections throughout the day. The ~24-hour failure window matches the exact
  nginx timeout value.

  Compounding factors in the backend:
  - sender() only checked raw.destroyed (always false for nginx-held zombie connections)
    and not raw.writable — dead writes silently buffered, never detected, clients never evicted.
  - broadcastStatusUpdate() caught but swallowed write errors — dead clients survived indefinitely.
  - No per-user connection cap — unbounded connection growth with no safety valve.
  - setInterval() poll overlap — slow GitLab responses could cause concurrent poll cycles
    to accumulate, multiplying work per interval.

fix: |
  Backend fixes (backend/src/services/pipeline-poller.ts):
  1. SseClient.send() now returns boolean — false means stream is dead (writable=false or
     an exception was thrown). Callers must evict on false return.
  2. broadcastStatusUpdate() and notifyPermissionsChanged() call client.evict() immediately
     when send() returns false — dead clients removed at point of first failed broadcast.
  3. sweepDeadSseClients() added — probes every registered client every 60s and evicts any
     that cannot accept a write. Catches zombies that never receive a broadcast (quiet periods).
  4. startPipelinePoller() now returns a stop() function (not a raw timer handle) that stops
     both the poll timer AND the sweep timer together. Added polling=true guard so overlapping
     poll cycles are detected and skipped with a log warning.

  Backend fixes (backend/src/routes/actions.ts):
  5. sender() now checks raw.writable (not just raw.destroyed) and catches write exceptions,
     returning boolean true/false to report liveness.
  6. doEvict() function added — idempotent cleanup that clears the heartbeat interval and
     calls evictSseClient(). Called from both heartbeat failure AND the close event handler,
     preventing double-eviction.
  7. Heartbeat calls sender() and calls doEvict() if it returns false — catches zombies even
     during quiet periods between poll cycles.
  8. Per-user connection limit (MAX_SSE_CONNECTIONS_PER_USER = 5) enforced at connection time.
     If a user already has 5 connections, the oldest is evicted before the new one is registered.
     This is the hard safety valve against all accumulation paths regardless of proxy behavior.

  Previously applied fixes:
  9. frontend/nginx.conf: proxy_read_timeout reduced from 86400s to 3600s (1 hour), limiting
     the zombie accumulation window to 1 hour in environments where backend eviction is delayed.
  10. frontend/src/hooks/useRelativeTime.ts: switched to setTimeout for correct rate adaptation.

verification: pending human verification — deploy and observe CPU over 24+ hours.
  Short-term check: docker stats should show stable backend CPU with multiple browser
  tabs opened and closed repeatedly.

files_changed:
  - frontend/nginx.conf
  - frontend/src/hooks/useRelativeTime.ts
  - backend/src/services/pipeline-poller.ts
  - backend/src/routes/actions.ts
  - backend/src/server.ts
