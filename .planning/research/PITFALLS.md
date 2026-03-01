# Pitfalls Research

**Domain:** API proxy dashboard with elevated credentials / CI/CD control plane
**Researched:** 2026-03-01
**Confidence:** HIGH (security pitfalls verified against OWASP, GitLab docs, and multiple independent sources)

---

## Critical Pitfalls

### Pitfall 1: Super-User Token Leakage via Logs, Headers, or Error Responses

**What goes wrong:**
The GitLab API token is stored server-side but leaks to clients or log files through: error stack traces that include HTTP request details, response bodies that echo back request headers, proxy middleware that forwards all upstream headers verbatim, or structured logging that serializes the full request/response objects. GitLab tokens are long-lived and highly privileged — one leak means full GitLab access.

**Why it happens:**
Developers use generic Express/Fastify error handlers and body logging during development, then forget to sanitize them in production. Node.js HTTP client libraries (got, axios, node-fetch) often include the full request config — including headers — in error objects, which then get logged by default error handlers.

**How to avoid:**
- Strip `PRIVATE-TOKEN`, `Authorization`, and `X-Gitlab-Token` headers from all outbound request objects before logging
- Use a dedicated error sanitizer middleware that removes credential fields before forwarding error context
- Never log full `req`/`res` objects — log only safe subsets (method, URL path, status code)
- Set `NODE_ENV=production` to disable verbose error output in Express
- Test by deliberately triggering a 401/500 from GitLab and inspecting what the client receives

**Warning signs:**
- Error responses contain stack traces with URLs that include tokens
- Request logging shows `PRIVATE-TOKEN` headers in server logs
- The axios/got error object is logged directly (`console.error(err)` or `logger.error(err)`)

**Phase to address:**
Backend foundation phase (before any GitLab API calls are wired up). Build the sanitized logging layer first.

---

### Pitfall 2: Authorization Enforced Only on the Frontend (Missing Backend Checks)

**What goes wrong:**
The frontend hides action buttons based on the user's permissions, but the backend API endpoints that actually trigger GitLab pipelines do not independently re-verify that the authenticated user has permission for the requested action. An attacker who knows the endpoint URL sends a direct POST request and triggers any action regardless of what the UI shows.

This is OWASP API Security Top 10 (2023) #5: Broken Function Level Authorization.

**Why it happens:**
Permissions are wired up in the UI because that's visible and testable. Backend authorization is added "later" and sometimes never. The proxy nature of the architecture makes it worse — developers think "the user is authenticated, so the request is authorized."

**How to avoid:**
- Implement a server-side authorization middleware that runs on every action-triggering endpoint
- Middleware must check: (1) session is valid, (2) user has explicit permission for the specific `action_id` in the request
- Default deny: if no permission record exists, reject with 403
- Authorization check must query the database, not trust any client-supplied value
- Write integration tests that verify 403 is returned when a user requests an action they don't have permission for

**Warning signs:**
- Action trigger endpoints exist without a dedicated `checkPermission(userId, actionId)` call
- Middleware only checks `isAuthenticated`, not `hasPermissionForAction`
- Frontend permission state is stored in JWT claims (means it can be forged)

**Phase to address:**
Auth and permissions phase. The authorization check middleware should be built before any action endpoints are wired to GitLab.

---

### Pitfall 3: LDAP Injection via Unsanitized User Input

**What goes wrong:**
LDAP search filters constructed from user-supplied credentials without escaping allow injection. A username or password containing LDAP special characters (`*`, `(`, `)`, `\`, `NUL`) can rewrite the filter logic. Classic example: username `*` with any password matches all users, bypassing authentication. This is the LDAP equivalent of SQL injection.

**Why it happens:**
Developers who are aware of SQL injection don't always know LDAP has analogous injection risks. Simple string concatenation to build the filter like `(&(sAMAccountName=${username})(userPassword=${password}))` is the trap.

**How to avoid:**
- Use `ldapjs`'s built-in `escapeLDAPFilter()` / `ldap.escape()` on all user-supplied values before inserting into LDAP search filters
- Validate username against a strict allowlist regex (e.g., `^[a-zA-Z0-9._-]{1,64}$`) before it ever reaches the LDAP query
- Use bind-based authentication (bind as the user with their credentials) rather than search-then-compare where possible — bind failures indicate invalid credentials without exposing filter injection surface
- Never log raw LDAP filters that contain user input

**Warning signs:**
- LDAP filter strings are built with ES6 template literals using unsanitized inputs
- Login succeeds with `*` as the username
- The `ldapjs` escape function is not imported anywhere in auth code

**Phase to address:**
Auth phase. LDAP escape should be the first line written in any LDAP auth function, before the connection logic.

---

### Pitfall 4: Unauthenticated SSE Endpoint Enables Connection Exhaustion

**What goes wrong:**
The SSE endpoint that streams real-time pipeline status is accessible without authentication, or authentication is only checked once at connection open but not re-validated. Attackers or misconfigured clients open thousands of persistent SSE connections. Each open connection holds a file descriptor and memory. The server runs out of resources and becomes unavailable to legitimate users.

**Why it happens:**
SSE connections are long-lived HTTP responses, which developers often think of differently from REST endpoints. Authentication middleware is sometimes applied only to POST/PUT routes, not GET streaming routes. The denial-of-service risk isn't obvious during development with one or two test connections.

**How to avoid:**
- Apply the same session authentication middleware to SSE endpoints as to all other API routes — no exceptions
- Set a per-user SSE connection limit (e.g., 3 concurrent connections per user); reject new connections beyond the limit with 429
- Implement a heartbeat ping (every 30s) and close connections that don't acknowledge after two missed pings
- Track all open SSE clients in a server-side registry; remove them on `req.on('close', ...)` and `req.on('finish', ...)`
- Set `res.setTimeout()` to terminate connections that have been idle too long

**Warning signs:**
- SSE endpoint returns 200 and starts streaming without checking `req.session` or a valid token
- The active-clients set grows without bound and is never pruned
- Memory usage climbs after running load tests with many concurrent clients

**Phase to address:**
Real-time status phase. Connection lifecycle management and auth guards must be the first things implemented, before any pipeline event logic.

---

### Pitfall 5: SQLite "Database is Locked" Errors Under Concurrent Writes

**What goes wrong:**
SQLite allows only one writer at a time. When SSE polling, audit log writes, and user action triggers all happen concurrently, write transactions collide. The default journal mode results in `SQLITE_BUSY` errors returned to users. Enabling WAL mode fixes most cases, but WAL still serializes writers — long-running write transactions (e.g., ones that make network calls mid-transaction) block all other writes and cause timeout cascades.

**Why it happens:**
SQLite's concurrency model is misunderstood. Developers accustomed to Postgres assume row-level locking is the default. The "database is locked" error only appears under load, not during development with one active user.

**How to avoid:**
- Enable WAL mode immediately: `PRAGMA journal_mode=WAL;` and `PRAGMA synchronous=NORMAL;` on database open
- Use `better-sqlite3` (synchronous API) rather than asynchronous wrappers — it avoids callback-ordering bugs and makes transaction boundaries explicit
- Keep write transactions short: never make network calls, external API requests, or sleeps inside a SQLite transaction
- Set `PRAGMA busy_timeout=5000;` so that write contention retries for 5 seconds instead of failing immediately
- For the audit log (write-heavy), use a dedicated write queue that serializes writes through a single worker rather than relying on SQLite's internal locking

**Warning signs:**
- Code performs a GitLab API call inside a `db.transaction()` block
- `SQLITE_BUSY` errors appear in logs during multi-user testing
- WAL file grows without bound (checkpoint starvation from long-lived readers)

**Phase to address:**
Database foundation phase. WAL mode, busy timeout, and the write queue pattern should be configured before any feature-level database queries are written.

---

## Moderate Pitfalls

### Pitfall 6: Service Worker Caches Authenticated API Responses

**What goes wrong:**
The PWA service worker, configured for offline support, intercepts API responses and caches them. This includes the pipeline status endpoint, user session data, or action lists. When a user logs out, the cached responses remain in the browser and are served to the next user who opens the app on the same device — even if they authenticate as a different user.

**Why it happens:**
Service worker caching is added late in development and configured to cache all GET responses for offline support. Developers focus on caching static assets and don't separate authenticated API routes from cacheable resources.

**How to avoid:**
- Never cache any API responses from `/api/*` routes in the service worker — only cache static assets (JS bundles, CSS, icons, manifest.json)
- Set `Cache-Control: no-store` on all authenticated API endpoints so the browser's HTTP cache also doesn't cache them
- On logout, call `caches.delete()` for all runtime caches in the service worker to prevent stale session data persisting
- Scope the service worker to cache only explicitly allowlisted paths, using an allowlist not a blocklist

**Warning signs:**
- The service worker has `event.respondWith(cache.match(event.request))` without excluding `/api/` paths
- Stale pipeline status is shown after a forced refresh
- A second user on the same device sees the previous user's action list without logging in

**Phase to address:**
PWA phase. The allowlist-only cache strategy should be the first implementation choice before any caching logic is added.

---

### Pitfall 7: Audit Log is Mutable (Records Can Be Deleted or Updated)

**What goes wrong:**
The audit log is implemented as a regular database table with full CRUD. An admin can delete inconvenient entries, or a bug in update logic accidentally modifies records. The audit trail loses its trustworthiness as evidence.

**Why it happens:**
Audit log is built as CRUD because that's the default pattern. Immutability requires deliberate design choices (append-only writes, no UPDATE/DELETE granted to the application user).

**How to avoid:**
- The application database user must have only INSERT and SELECT on the `audit_logs` table — no UPDATE or DELETE
- Never expose a "delete audit entry" API endpoint, even for admins
- Use `STRICT` and `NOT NULL` constraints on all audit columns to prevent partial writes
- Add `created_at` as a server-assigned timestamp (`DEFAULT (datetime('now'))`) — never trust client-supplied timestamps
- For corrections, append a correction event with a reference to the original entry ID; never modify the original row

**Warning signs:**
- The audit log admin view has a delete button
- The ORM model for audit logs inherits from a base class that includes `update()` and `destroy()` methods
- Timestamps are passed from the frontend rather than generated server-side

**Phase to address:**
Database foundation phase. Audit log schema should be designed append-only before any feature uses it.

---

### Pitfall 8: GitLab API Rate Limits Not Handled (Requests Silently Fail)

**What goes wrong:**
The application triggers GitLab pipeline actions and polls status via the GitLab API using a single super-user token. GitLab enforces rate limits and returns HTTP 429 with a `Retry-After` header when limits are exceeded. If the application does not handle 429 responses, users see unexplained failures or the system silently drops status updates without any indication that rate limiting is occurring.

**Why it happens:**
Rate limiting only manifests under real-world load. Development environments rarely hit limits. The 429 error is easy to mistake for a generic failure and gets swallowed by generic error handlers.

**How to avoid:**
- Implement a GitLab API client wrapper that inspects every response status
- On 429: read the `Retry-After` header, wait the specified duration, then retry with exponential backoff (max 3 retries)
- Surface rate limit events in server logs with a structured log entry so the operator can detect when they're hitting limits
- For status polling, implement a polling budget: if a project's status requests are being rate-limited, back off the poll interval for that project
- Monitor authenticated API request counts — GitLab includes `RateLimit-Remaining` headers

**Warning signs:**
- The GitLab API client has no retry logic for 429 responses
- Pipeline status stops updating for some projects but not others during heavy use
- Server logs show 429 errors that are caught and silently discarded

**Phase to address:**
GitLab integration phase. Build the API client with retry logic before any endpoint is wired up.

---

### Pitfall 9: JWT Tokens Cannot Be Invalidated on Admin-Forced Password Reset

**What goes wrong:**
The project requires admin-forced password resets with mandatory change on next login. If session management uses stateless JWTs, a user with a forced reset still has a valid JWT and can bypass the password change requirement for the duration of the token's lifetime. The same applies if an admin revokes a user's access — the user's existing JWT remains valid until expiry.

**Why it happens:**
JWTs are chosen for simplicity (no server-side session store needed). The forced-change-on-login requirement is implemented as a flag in the database, but a valid JWT bypasses database lookups on each request.

**How to avoid:**
- Use server-side sessions (express-session with a SQLite session store) instead of stateless JWTs for this application
- With server-side sessions, the `forcePasswordChange` flag is checked on every request by querying the session store
- When an admin resets a password or revokes access, invalidate the existing session immediately by deleting it from the store
- If JWTs are used, they must be short-lived (15 minutes) with a refresh flow that checks the `forcePasswordChange` flag at refresh time — not at initial issue time

**Warning signs:**
- JWTs have a 24-hour or longer expiry
- The `forcePasswordChange` flag is only checked during login, not on every authenticated request
- Admin can revoke a user but the user continues to have API access

**Phase to address:**
Auth phase. Session strategy must be decided and implemented before user management features are built on top of it.

---

### Pitfall 10: Docker Compose Environment Variables Expose the GitLab Token

**What goes wrong:**
The GitLab API token is set as a `docker-compose.yml` environment variable (`GITLAB_TOKEN: "glpat-xxxxx"`). This file is checked into git. Anyone with repository access — including CI/CD logs if the repository is cloned in a pipeline — can read the token. Docker environment variables are also visible to all processes inside the container and via `docker inspect` to any user with Docker daemon access.

**Why it happens:**
Environment variables are the simplest configuration mechanism and are universally documented as the way to pass secrets to containers. Developers copy examples from Docker documentation that show environment variables in compose files.

**How to avoid:**
- Use Docker Compose `secrets` (file-based mounts under `/run/secrets/`) instead of environment variables for the GitLab token
- The application reads the token from `/run/secrets/gitlab_token` at startup, not from `process.env`
- Store the actual token value in a file that is `.gitignore`d (e.g., `secrets/gitlab_token.txt`) and referenced in `docker-compose.yml` as `file: ./secrets/gitlab_token.txt`
- Document in the README that this file must never be committed
- Add `secrets/` to `.gitignore`

**Warning signs:**
- `GITLAB_TOKEN` appears in `docker-compose.yml` as a literal value
- The secrets file path is committed to git
- `docker inspect <container>` shows the token in the environment section

**Phase to address:**
Infrastructure/deployment phase. Secret mounting strategy should be established in the initial Docker Compose setup before any token value is written.

---

## Minor Pitfalls

### Pitfall 11: LDAP Connection Pooling Ignored (New TCP Connection per Login)

**What goes wrong:**
Each LDAP authentication opens a new TCP connection to the Active Directory server, authenticates, and closes. Under simultaneous logins (e.g., team standup where everyone opens the app), the AD server throttles or drops connections. LDAP connection setup is slow (~100ms per round trip) making the login experience sluggish.

**How to avoid:**
Use `ldapjs` with a connection pool or a persistent bound connection. Authenticate against the pool rather than creating a new connection per request. Implement connection health checks to handle pool connections that were dropped by the AD server.

**Phase to address:**
Auth phase.

---

### Pitfall 12: Pipeline Status Polling Creates N×M GitLab API Requests

**What goes wrong:**
The backend polls GitLab status for every active pipeline across every project on a fixed interval. With 50 configured actions across 10 GitLab projects and a 10-second poll interval, that's 50+ API calls every 10 seconds from a single token — saturating the rate limit quickly and adding unnecessary load to GitLab.

**How to avoid:**
- Poll at the project level (one request per project, not per action), then fan out status to all actions within that project
- Use GitLab's webhook support to receive push-based status updates rather than polling — webhooks eliminate the polling overhead entirely
- Fall back to polling only for status reconciliation if webhooks are missed
- Implement an adaptive poll interval: slow down polling for pipelines in a terminal state (success/failed); poll more frequently for running pipelines

**Phase to address:**
Real-time status phase.

---

### Pitfall 13: Password Reset Flow Leaks User Account Existence

**What goes wrong:**
The admin-reset password flow returns different responses for "user exists" vs. "user not found," or the forced-change login check behaves differently for valid vs. invalid usernames. An attacker enumerates which usernames are registered in the system.

**How to avoid:**
- Return the same HTTP status and response body regardless of whether the username exists during password reset initiation
- Use constant-time comparison for password checks to prevent timing attacks on username enumeration
- Rate-limit the login endpoint to 5 attempts per minute per IP

**Phase to address:**
Auth phase.

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Hardcode GitLab token in `.env` file | Quick to set up locally | Token committed to git, leaked in CI logs | Never — use secrets mounts from day one |
| Single monolithic auth middleware (only checks `isAuthenticated`) | Faster initial development | Per-action authorization requires a rewrite of all endpoint guards | Never — build per-action checks from the start |
| Poll every action individually for status | Simple implementation | Rate limit exhaustion at scale; N×M API calls | Only acceptable with ≤5 total actions; refactor immediately at >10 |
| Store session in memory (no session store) | Zero setup | All sessions lost on server restart; no multi-process support | Only acceptable in earliest prototype; use SQLite session store before first user |
| Trust `forcePasswordChange` flag from JWT payload | Avoids DB lookup per request | Admin-forced resets and revocations are ineffective | Never — this flag must be authoritative from the database |

---

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| GitLab Pipelines API | Triggering a pipeline returns 201 but the pipeline may queue and never start if quota is exhausted — treat 201 as "accepted," not "running" | Poll the returned pipeline ID for status transitions; surface "pending" state to the user |
| GitLab Manual Jobs | `play` endpoint returns the job object; the job may be "waiting for resource" — not immediately "running" | Handle `waiting_for_resource` and `pending` as in-progress states in the status display |
| LDAP bind over cleartext port 389 | LDAP traffic is plaintext and can be intercepted on the network; developers test with port 389 and never switch | Always use LDAPS (port 636) or StartTLS in production; reject connections that downgrade |
| GitLab rate limit headers | Ignoring `RateLimit-Remaining` headers until a 429 is received | Proactively back off when `RateLimit-Remaining` drops below a threshold (e.g., 10% of limit) |
| SQLite and Node.js async event loop | Using `sqlite3` (async) inside an Express route handler creates race conditions for the same connection | Use `better-sqlite3` (synchronous) — its synchronous API eliminates async ordering bugs in single-process Node.js |

---

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Polling every action individually for GitLab status | Rate limit 429 errors; stale status for some actions | Poll at project level, fan out to actions | ~20+ actions across 5+ projects |
| SSE connection per user per browser tab | Memory growth; too many open file descriptors | Deduplicate: one SSE channel per user, multiplex action updates | >50 concurrent users |
| No SQLite WAL mode | "Database is locked" errors under concurrent audit log writes | Enable WAL + busy timeout on startup | >3 concurrent users triggering actions |
| Synchronous LDAP auth blocking the event loop | Login hangs all other requests during the bind round-trip | Use async LDAP client; never block the event loop | Any production load |
| Full pipeline object fetched to display status | Unnecessary large payloads; slow status updates | Fetch only `id`, `status`, `finished_at` fields using GitLab's `fields` parameter or targeted endpoints | Not a problem at small scale but wasteful |

---

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| GitLab token in environment variable in compose file | Token exposed in git history, CI logs, `docker inspect` | Use Docker Compose file-based secrets; read token from `/run/secrets/gitlab_token` |
| Authorization check only on frontend | Any user can trigger any action by hitting the API directly | Server-side per-action authorization middleware on every trigger endpoint |
| LDAP filter built from unsanitized user input | LDAP injection; authentication bypass with `*` as username | Escape all user input with `ldapjs.escape()` before building LDAP filters |
| Error responses include GitLab token in message | Token leakage to end users | Sanitize error objects before responding; strip credential headers from logged requests |
| SSE endpoint has no authentication | Unauthenticated users can connect; DoS via connection exhaustion | Apply session auth middleware to SSE route; enforce per-user connection limit |
| Service worker caches `/api/*` responses | Sensitive data cached in browser; shared across sessions | Cache static assets only; set `Cache-Control: no-store` on all API routes |
| Audit log rows are mutable | Admins or bugs can alter or delete evidence | Remove UPDATE/DELETE grants from application DB user on the audit table |

---

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Action trigger gives no feedback while pipeline queues | Users click trigger multiple times thinking it failed | Show optimistic "Queued" state immediately after trigger; poll for status |
| Pipeline status shows only "running/success/failed" with no timestamp | Users don't know if "success" is from 3 days ago or 30 seconds ago | Always show `finished_at` or `started_at` relative timestamp alongside status |
| Real-time status updates stop without notice | Users think the dashboard is broken | Reconnect SSE automatically with exponential backoff; show a "reconnecting..." indicator |
| Permission denied shown as generic 403 | Users don't know why they can't trigger an action | Return a descriptive message: "You don't have permission for this action. Contact your admin." |
| Forced password change screen has no explanation | Users are confused why login immediately redirects | Show a clear banner: "Your password was reset by an admin. Please choose a new password." |

---

## "Looks Done But Isn't" Checklist

- [ ] **Authentication:** LDAP bind succeeds in dev with cleartext — verify LDAPS is enforced in production config before first deploy
- [ ] **Authorization:** UI hides unauthorized actions — verify backend returns 403 for direct API calls from unauthorized users (write an integration test)
- [ ] **Audit log:** Records are created — verify UPDATE and DELETE are blocked at the database layer, not just missing from the application
- [ ] **SSE:** Status updates work in dev — verify memory doesn't grow with 50 concurrent clients connected for 10 minutes (run a load test)
- [ ] **Token security:** App starts up — verify `docker inspect` does not show the GitLab token in the environment output
- [ ] **Session invalidation:** Admin reset sets `forcePasswordChange` — verify the user with an active session is still required to change password on next request (not just on next login)
- [ ] **LDAP injection:** Login works with valid credentials — verify login fails (not succeeds) when username is `*`
- [ ] **Rate limiting:** Actions trigger successfully — verify the app retries gracefully on GitLab 429 responses rather than showing an error

---

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| GitLab token leaked via logs | HIGH | Rotate token immediately in GitLab; update Docker secret; audit logs for any unauthorized use; notify team |
| Authorization bypass discovered | HIGH | Immediately add server-side per-action checks; audit log all requests made by affected users; notify affected project owners |
| Audit log records deleted | HIGH | Cannot recover deleted records; implement append-only constraints; restore from backup if available |
| SQLite WAL not enabled (locked errors) | LOW | Add `PRAGMA journal_mode=WAL` to database initialization; no data migration needed; restart service |
| SSE memory leak | MEDIUM | Restart service (clears connections); then add proper `req.on('close', cleanup)` handlers before next deploy |
| Token in docker-compose.yml committed to git | HIGH | Rotate the token; rewrite git history to remove the commit (or mark repo as compromised); switch to file-based secrets |

---

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| Token leakage via logs/errors | Backend foundation | Test: trigger a 401 from GitLab, inspect error response for token presence |
| Missing backend authorization | Auth & permissions | Test: authenticated user POSTs to action endpoint they don't have permission for; assert 403 |
| LDAP injection | Auth phase | Test: login with username `*`; assert login fails |
| Unauthenticated SSE DoS | Real-time status phase | Test: unauthenticated request to SSE endpoint; assert 401 |
| SQLite concurrent write errors | Database foundation | Test: 10 concurrent writes; assert no SQLITE_BUSY errors |
| Service worker API caching | PWA phase | Test: log out, inspect browser cache; assert no authenticated API responses cached |
| Mutable audit log | Database foundation | Test: attempt SQL UPDATE on audit_logs table via app user; assert permission denied |
| GitLab 429 not handled | GitLab integration | Test: mock GitLab returning 429; assert app retries rather than returning error to user |
| JWT cannot be invalidated | Auth phase | Test: admin forces password reset, user's existing session is denied on next request |
| Docker Compose token exposure | Infrastructure phase | Test: `docker inspect <container>` does not show GitLab token in Env section |

---

## Sources

- [OWASP API Security Top 10 2023 — A05: Broken Function Level Authorization](https://owasp.org/API-Security/editions/2023/en/0xa5-broken-function-level-authorization/)
- [OWASP Top 10 2025 — A01: Broken Access Control](https://owasp.org/Top10/A01_2021-Broken_Access_Control/)
- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)
- [GitLab Token Overview](https://docs.gitlab.com/security/tokens/) — token lifecycle and leak risks (HIGH confidence)
- [GitLab Rate Limits](https://docs.gitlab.com/security/rate_limits/) — 429 behavior and `Retry-After` header (HIGH confidence)
- [GitLab Personal Access Token Remediation — GitGuardian](https://www.gitguardian.com/remediation/gitlab-personal-access-token) — token leak remediation (MEDIUM confidence)
- [LDAP Injection — Imperva](https://www.imperva.com/learn/application-security/ldap-injection/) — LDAP injection mechanics and prevention (MEDIUM confidence)
- [LDAP Escaping in Node.js — MojoAuth](https://mojoauth.com/escaping/ldap-escaping-in-nodejs/) — ldapjs escape functions (MEDIUM confidence)
- [SQLite Concurrent Writes and Database Locked Errors](https://tenthousandmeters.com/blog/sqlite-concurrent-writes-and-database-is-locked-errors/) — WAL mode tradeoffs (MEDIUM confidence)
- [SQLite WAL Mode — Official Docs](https://sqlite.org/wal.html) — checkpoint starvation, WAL writer serialization (HIGH confidence)
- [better-sqlite3 Performance Docs](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/performance.md) — synchronous API advantages (HIGH confidence)
- [NestJS SSE Memory Leak Issue #11601](https://github.com/nestjs/nest/issues/11601) — EventEmitter listener buildup (MEDIUM confidence, real-world report)
- [Docker Compose Secrets — Official Docs](https://docs.docker.com/compose/how-tos/use-secrets/) — file-based secrets vs env vars (HIGH confidence)
- [Docker Secrets Security — Wiz](https://www.wiz.io/academy/container-security/docker-secrets) — env var exposure risks (MEDIUM confidence)
- [Service Worker Security Best Practices — ZeePalm](https://www.zeepalm.com/blog/service-worker-security-best-practices-2024-guide) — cache poisoning and sensitive data (MEDIUM confidence)
- [PWA Caching — MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching) — cache scope and strategy (HIGH confidence)
- [Compliance by Design: Tamper-Proof Audit Logs — Mattermost](https://mattermost.com/blog/compliance-by-design-18-tips-to-implement-tamper-proof-audit-logs/) — append-only design patterns (MEDIUM confidence)
- [Ian London: Don't Use JWTs for Sessions](https://ianlondon.github.io/posts/dont-use-jwts-for-sessions/) — JWT invalidation pitfalls (MEDIUM confidence)
- [CI/CD Control Plane Security — CyberArk](https://docs.cyberark.com/digital-blueprint/latest/en/content/ci-cd-consoles.htm) — privilege escalation in CI/CD consoles (MEDIUM confidence)
- [Multi-User Session Isolation Failure — Penligent](https://www.penligent.ai/hackinglabs/openclaw-multi-user-session-isolation-failure-authorization-bypass-and-privilege-escalation/) — session boundary failures in multi-user systems (MEDIUM confidence)

---
*Pitfalls research for: GitLab Helper — API proxy dashboard with elevated credentials*
*Researched: 2026-03-01*
