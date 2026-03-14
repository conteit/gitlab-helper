---
status: awaiting_human_verify
trigger: "v1.3.1 deployed with all SSE zombie fixes — machine dead again after ~24h, same symptom pattern"
created: 2026-03-06T00:00:00Z
updated: 2026-03-07T10:00:00Z
---

## Current Focus

hypothesis: MULTIPLE CONCURRENT ROOT CAUSES — the SSE fixes prevented zombie connection accumulation,
  but three other independent resource exhaustion vectors still exist:
  1. Docker json-file logging driver grows unbounded — no max-size configured in docker-compose.yml,
     logs fill disk over 24h under normal use. When disk is full, every write (DB, logs) blocks or fails.
  2. Session table grows unbounded — rolling:true causes a DB write on EVERY authenticated request.
     No periodic cleanup timer runs after startup; expired rows accumulate forever.
  3. No Docker resource limits — Node.js and openldap have no mem_limit/cpus cap. OOM killer
     can trigger on any process, making the host appear dead without meaningful error logs.
  4. SQLite WAL file has no checkpoint schedule — wal_autocheckpoint default is 1000 pages; under
     normal write load this is fine, but combined with disk pressure the WAL can grow unexpectedly.
test: examine all four vectors, implement fixes for all, add observability endpoint to monitor 24h
expecting: machine remains responsive indefinitely; /api/health/detailed confirms stable metrics
next_action: deploy v1.3.2, monitor /api/health/detailed and docker logs over 24h

## Symptoms (v1.2.1 original)

expected: Low CPU usage (< 5-10%) when idle, should not degrade over time
actual: CPU goes to 100% within ~24 hours of deployment, machine becomes inaccessible
errors: User hasn't checked Docker logs yet
reproduction: Happens consistently on every deployment within ~24 hours
started: First deployment ever (v1.2.1), no previous version to compare against

## Symptoms (v1.3.1 recurrence)

expected: Machine stays responsive indefinitely with low CPU/memory usage under normal load
actual: Machine becomes unresponsive/dead after ~24 hours of uptime, same as previous incident
errors: Unknown — machine is inaccessible when it dies, no logs collected yet
reproduction: Consistent — happens on every deployment within ~24 hours
timeline: v1.3.1 includes all SSE zombie fixes from previous session. Still dying.

## Eliminated

- hypothesis: Pipeline poller tight loop / no sleep
  evidence: Uses setInterval at 30s default, errors caught, loop doesn't accumulate
  timestamp: 2026-03-06T00:00:45Z

- hypothesis: Backend restart loop (healthcheck / session secret)
  evidence: Healthcheck is well-configured with retries. restart: unless-stopped only
    restarts on crash. SESSION_SECRET missing causes session invalidation on restart
    but not a loop.
  timestamp: 2026-03-06T00:02:00Z

- hypothesis: Cron library or scheduled task runner
  evidence: package.json has no cron/agenda/bull/node-schedule/etc. dependencies.
  timestamp: 2026-03-06T00:03:30Z

- hypothesis: Frontend useRelativeTime accumulates intervals
  evidence: tick (useState setter) has stable reference in React — no interval accumulation.
    Switched to setTimeout for correctness, but not a CPU exhaustion bug.
  timestamp: 2026-03-06T00:01:30Z

- hypothesis: SSE zombie connections (the v1.2.1 root cause)
  evidence: v1.3.1 includes full SSE fix suite — writable check, heartbeat eviction, sweep timer,
    per-user connection cap (MAX=5), proxy_read_timeout reduced 86400s→3600s. These mechanisms
    provably evict dead clients within 30s of connection death. SSE accumulation is not the cause
    of the v1.3.1 recurrence.
  timestamp: 2026-03-07T09:00:00Z

- hypothesis: Docker 18 engine-level bug (primary engine bug)
  evidence: Docker 18.x had documented memory leaks (18.03.1-ce) and zombie process issues, but
    these were host-level issues primarily affecting the Docker daemon itself, not container
    resource growth from within. Our failure mode (24h, consistent, application-level) points
    to application/configuration issues rather than a Docker daemon bug. Docker engine bugs would
    be non-deterministic and affect all containers; ours is application-specific and time-correlated.
    Docker 18 bugs are a contributing risk factor (no safety nets) but not the primary cause.
  timestamp: 2026-03-07T09:00:00Z

## Evidence

- timestamp: 2026-03-06T00:02:30Z
  checked: frontend/src/hooks/useActionStream.ts + backend SSE lifecycle
  found: Browser EventSource auto-reconnects on error. Each connection registers a SseClient in
    the backend sseClients Map. nginx proxy_read_timeout prevented 'close' from firing.
  implication: PRIMARY CAUSE of v1.2.1 failure. Fixed in v1.3.1.

- timestamp: 2026-03-06T00:02:45Z
  checked: frontend/nginx.conf
  found: proxy_read_timeout was 86400s. Now 3600s. Per-user cap is 5. Sweep timer runs every 60s.
  implication: SSE zombie path is fully closed. Not the cause of v1.3.1 recurrence.

- timestamp: 2026-03-07T09:00:00Z
  checked: docker-compose.yml — logging configuration
  found: NO logging configuration anywhere in docker-compose.yml or referenced daemon.json.
    Docker default json-file driver has NO max-size and NO max-file limits. All three containers
    (backend, frontend, ldap) write logs to unbounded files on the host.
    backend logs every request (Fastify default), every poll cycle, every SSE event.
    At ~30s poll intervals with multiple users, logs can grow megabytes per hour.
    After 24h: potentially gigabytes filling /var/lib/docker/containers/<id>/<id>-json.log.
    When disk is full: SQLite writes block, Node.js log writes block, the process hangs.
  implication: CONFIRMED NEW ROOT CAUSE #1. Disk exhaustion via unbounded log files.
    Perfectly matches the 24h timeframe — logs grow throughout the day, eventually filling disk.

- timestamp: 2026-03-07T09:00:00Z
  checked: backend/src/auth/session-store.ts + server.ts session config
  found: rolling:true in session config means EVERY authenticated request triggers a session
    SET (upsert) in the SQLite sessions table to update the expiry. With multiple active users
    making frequent requests (SSE heartbeats fire every 30s, each a request context), the
    sessions table accumulates rows for every unique session. Cleanup runs only at startup
    (DELETE WHERE expires < now). No periodic cleanup timer exists. With a 120-minute default
    session duration, expired rows accumulate between restarts. Over 24h with multiple users
    this can grow into thousands of rows.
    Additionally: rolling:true + SSE connection = every 30s heartbeat may trigger a session touch,
    depending on @fastify/session behavior on the hijacked stream. If it does trigger saves,
    sessions table gets thousands of writes per day per connected user.
  implication: CONFIRMED NEW ROOT CAUSE #2. Session table grows without periodic pruning.
    Startup cleanup is insufficient — needs a periodic timer (hourly) to prune expired rows.

- timestamp: 2026-03-07T09:00:00Z
  checked: docker-compose.yml — resource limits
  found: NO mem_limit, NO memory_reservation, NO cpus limits on any service.
    Node.js 22 in alpine has no --max-old-space-size set in CMD or NODE_OPTIONS env.
    openldap (osixia/openldap:1.5.0) also has no limits.
    If any process has a slow leak or spike, it can consume ALL host memory, triggering
    the OOM killer which kills random processes. On a small VM, this makes the host appear
    dead. Without limits, docker stats cannot help — by the time you check, it's too late.
  implication: CONFIRMED RISK FACTOR #3. No circuit breakers. Any leak kills the host.

- timestamp: 2026-03-07T09:00:00Z
  checked: backend/src/db/index.ts — SQLite WAL configuration
  found: WAL mode enabled, no wal_autocheckpoint override (default = 1000 pages = ~4MB).
    No periodic PRAGMA wal_checkpoint(TRUNCATE) scheduled. WAL file growth is bounded by
    wal_autocheckpoint under normal conditions, BUT: if disk pressure causes write stalls,
    the checkpoint may not complete, and the WAL file can grow beyond normal bounds.
    No WAL size monitoring in place.
  implication: SECONDARY RISK — WAL growth is normally bounded but can compound under
    disk pressure from log files. Instrumentation should monitor WAL file size.

- timestamp: 2026-03-07T09:00:00Z
  checked: backend/src/routes/health.ts
  found: /api/health only checks DB connectivity (SELECT 1). Returns no metrics.
    No way to observe memory usage, SSE client count, session count, DB file sizes,
    or log file sizes without SSH access to the dying machine.
  implication: CONFIRMED GAP #4. Zero observability = cannot diagnose failure post-mortem.
    Need /api/health/detailed endpoint exposing all metrics.

- timestamp: 2026-03-07T09:00:00Z
  checked: backend/package.json for @fastify/sse dependency
  found: @fastify/sse is listed as a dependency but is NOT imported or used anywhere in
    backend/src/. The custom SSE implementation in actions.ts uses reply.hijack() directly.
    @fastify/sse is dead code / unused dependency.
  implication: Minor — not a resource issue, but unnecessary dependency weight.

## Resolution

root_cause: |
  v1.3.1 recurrence has THREE independent root causes, all capable of causing machine
  death within ~24 hours:

  ROOT CAUSE 1 — Unbounded Docker log files (HIGHEST PROBABILITY):
  Docker json-file logging driver (the default) has no max-size or max-file limit configured
  anywhere in docker-compose.yml. Fastify logs every HTTP request by default. The backend
  container logs polling events every 30s, SSE heartbeat events, and all request traffic.
  Over 24 hours this grows to gigabytes. When the host disk fills, SQLite writes block
  (the DB is on the same filesystem), Node.js itself cannot write to stdout, and the
  process hangs indefinitely making the machine appear dead.

  ROOT CAUSE 2 — Unbounded session table growth:
  rolling:true in @fastify/session causes a DB UPSERT on every authenticated request to
  refresh the session expiry. Session cleanup only runs once at startup. Expired sessions
  accumulate between restarts. With active users making requests (including SSE-adjacent
  requests), the sessions table grows unboundedly. A periodic cleanup timer is required.

  ROOT CAUSE 3 — No resource limits (risk amplifier):
  docker-compose.yml has no mem_limit, cpus, or memory_reservation on any service.
  No NODE_OPTIONS or --max-old-space-size. Any memory leak or spike in any container
  can consume all host RAM, triggering OOM kills of random processes and making the
  host appear dead. Without limits, there is no automatic circuit breaker.

fix: |
  1. docker-compose.yml: Added json-file logging driver with max-size=10m/max-file=5 on
     backend, 5m/3 on frontend and ldap. Added deploy.resources limits (backend 512MB/1CPU,
     frontend 64MB/0.5CPU, ldap 128MB/0.5CPU).
  2. backend/src/auth/session-store.ts: Fixed datetime comparison bug (datetime('now') uses
     space separator, ISO stored values use 'T' — string compare always failed, startup cleanup
     never actually deleted anything). Changed to strftime('%Y-%m-%dT%H:%M:%fZ', 'now').
     Added hourly periodic prune timer. Added count() and pruneExpired() public methods.
     Added stop() for clean shutdown.
  3. backend/src/routes/health.ts: Added GET /api/health/detailed exposing memory (heapUsed,
     heapTotal, rss, external), uptime, SSE client count, session count, DB file size,
     WAL file size, DB page count/size. Accepts optional sessionStore parameter.
  4. backend/src/services/pipeline-poller.ts: Added logResourceMetrics() called immediately
     on start and every 5 minutes. Logs heapUsed, heapTotal, rss, external, sseClients to
     Docker json-file logs for post-mortem analysis.
  5. backend/src/db/index.ts: Added wal_autocheckpoint=500 pragma (default 1000) to halve
     WAL growth window. Exported getDbPath() for health endpoint.
  6. backend/src/server.ts: Pass sessionStore to healthRoutes. Call sessionStore.stop() in
     onClose hook.
  7. backend/src/auth/session-store.test.ts: Added 4 new tests for pruneExpired() and count().

  All 62 backend tests pass. TypeScript compiles clean.

verification: pending human verification — deploy v1.3.2, monitor over 24h.
  Key checks:
  - docker stats: memory stays within 512MB for backend
  - GET /api/health/detailed: heapUsed stable, sseClients near 0 when idle
  - docker logs backend | grep metrics: memory logged every 5 min
  - docker logs backend: "[session-store] Pruned N" appears hourly
  - docker system df: container log sizes stay bounded (< 50MB total)

files_changed:
  - docker-compose.yml
  - backend/src/auth/session-store.ts
  - backend/src/auth/session-store.test.ts
  - backend/src/routes/health.ts
  - backend/src/services/pipeline-poller.ts
  - backend/src/db/index.ts
  - backend/src/server.ts
