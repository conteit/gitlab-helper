# Architecture Research

**Domain:** Secure API proxy dashboard with real-time pipeline status
**Researched:** 2026-03-01
**Confidence:** HIGH (patterns verified against official docs and multiple credible sources)

## Standard Architecture

### System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                         Browser / PWA                           │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐  │
│  │  React App   │  │ Service      │  │  Web App Manifest    │  │
│  │  (SPA)       │  │ Worker       │  │  (installability)    │  │
│  │              │  │ (app shell   │  │                      │  │
│  │  - Dashboard │  │  cache)      │  │                      │  │
│  │  - Admin UI  │  └──────────────┘  └──────────────────────┘  │
│  │  - Auth      │                                               │
│  └──────┬───────┘                                               │
└─────────┼───────────────────────────────────────────────────────┘
          │ HTTPS (REST + SSE)
┌─────────┼───────────────────────────────────────────────────────┐
│         │              Nginx (reverse proxy)                     │
│  ┌──────▼────────────────────────────────────────────────────┐  │
│  │  / → static files (React build)                           │  │
│  │  /api/* → proxy_pass to Node.js backend                   │  │
│  │  /events/* → proxy_pass, proxy_buffering off              │  │
│  └──────────────────────────────────────────────────────────-┘  │
└─────────────────────────────────────────────────────────────────┘
          │
┌─────────┼───────────────────────────────────────────────────────┐
│         │              Node.js / Express Backend                 │
│  ┌──────▼──────────────────────────────────────────────────┐    │
│  │                  Middleware Layer                        │    │
│  │  auth (JWT httpOnly cookie) → rate limit → audit log    │    │
│  └──────┬──────────────────────────────────────────────────┘    │
│         │                                                        │
│  ┌──────▼──────────┐  ┌──────────────┐  ┌───────────────────┐  │
│  │  Route Handlers  │  │ SSE Manager  │  │  LDAP Client      │  │
│  │  /auth           │  │              │  │  (passport-       │  │
│  │  /actions        │  │  Connection  │  │   ldapauth)       │  │
│  │  /admin          │  │  registry    │  └───────────────────┘  │
│  │  /audit          │  │  per-user    │                         │
│  └──────┬───────────┘  └──────┬───────┘                         │
│         │                     │                                  │
│  ┌──────▼─────────────────────▼──────────────────────────────┐  │
│  │                    Service Layer                           │  │
│  │  AuthService  ActionService  PipelineService  AuditService │  │
│  └──────────────────────────┬─────────────────────────────────┘  │
│                             │                                    │
│  ┌──────────────────────────▼─────────────────────────────────┐  │
│  │                    Repository Layer                        │  │
│  │  UserRepo  ActionRepo  AuditRepo  PermissionRepo           │  │
│  └──────────────────────────┬─────────────────────────────────┘  │
│                             │                                    │
│  ┌──────────────────────────▼─────────────────────────────────┐  │
│  │               SQLite (better-sqlite3)                      │  │
│  │  users  actions  permissions  audit_log  sessions          │  │
│  └────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
          │ HTTPS (GitLab API — server-side only)
┌─────────▼───────────────────────────────────────────────────────┐
│                    GitLab Instance                               │
│  POST /projects/:id/pipeline_schedules/:id/play                 │
│  POST /projects/:id/jobs/:job_id/play                           │
│  GET  /projects/:id/pipelines/:id/jobs (status polling)         │
└─────────────────────────────────────────────────────────────────┘
```

### Component Responsibilities

| Component | Responsibility | Communicates With |
|-----------|----------------|-------------------|
| Nginx | TLS termination, static file serving, reverse proxy, SSE buffering disabled | React build (static), Node.js backend |
| React SPA | Dashboard UI, admin UI, auth forms, SSE subscription, PWA shell | Backend via REST + SSE |
| Service Worker | App shell caching, offline fallback, installability | Browser cache API |
| Express Middleware | Auth enforcement (JWT from httpOnly cookie), rate limiting, request audit stamping | All route handlers |
| Auth Routes | Login (local + LDAP), logout, password change/reset, session issuance | AuthService, LDAP client |
| Action Routes | List permitted actions, trigger action (schedule/manual job play) | ActionService, PipelineService |
| Admin Routes | CRUD for users, actions, projects, permissions; audit log view | All services |
| SSE Manager | Manages open SSE connections per-user, broadcasts pipeline status changes | PipelineService (receives updates), React (pushes events) |
| LDAP Client | Authenticates credentials against Active Directory | AD/LDAP server, AuthService |
| AuthService | Local user auth, JWT issuance, password hashing, LDAP auth delegation | UserRepo, LDAP client |
| ActionService | Resolves which actions a user is permitted to trigger | ActionRepo, PermissionRepo |
| PipelineService | Calls GitLab API (schedule play, job play, status poll), holds super-user token | GitLab API, SSE Manager |
| AuditService | Writes structured audit records (who, what, when, outcome) | AuditRepo |
| SQLite (better-sqlite3) | Persistence — users, actions, permissions, audit_log | All repositories |

## Recommended Project Structure

```
gitlab-helper/
├── backend/
│   ├── src/
│   │   ├── routes/             # Express route handlers (thin — delegate to services)
│   │   │   ├── auth.js         # /auth/login, /auth/logout, /auth/password
│   │   │   ├── actions.js      # /actions (list, trigger)
│   │   │   ├── admin.js        # /admin/* (users, actions, projects, permissions)
│   │   │   └── audit.js        # /admin/audit
│   │   ├── services/           # Business logic
│   │   │   ├── auth.service.js
│   │   │   ├── action.service.js
│   │   │   ├── pipeline.service.js   # GitLab API calls — super-user token here only
│   │   │   └── audit.service.js
│   │   ├── repositories/       # SQLite data access (better-sqlite3)
│   │   │   ├── user.repo.js
│   │   │   ├── action.repo.js
│   │   │   ├── permission.repo.js
│   │   │   └── audit.repo.js
│   │   ├── sse/
│   │   │   └── manager.js      # SSE connection registry + broadcast
│   │   ├── middleware/
│   │   │   ├── authenticate.js # JWT httpOnly cookie validation
│   │   │   ├── authorize.js    # Per-action permission check
│   │   │   └── audit.js        # Request audit stamping middleware
│   │   ├── db/
│   │   │   ├── database.js     # better-sqlite3 singleton
│   │   │   └── migrations/     # SQL migration files (numbered)
│   │   └── config.js           # Env + config.yaml loading
│   ├── tests/
│   │   ├── unit/
│   │   ├── integration/
│   │   └── e2e/
│   ├── server.js               # Express app bootstrap
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── dashboard/      # Action cards, status indicators
│   │   │   ├── admin/          # Admin panels (users, actions, audit)
│   │   │   └── common/         # Shared UI elements
│   │   ├── hooks/
│   │   │   ├── useSSE.js       # SSE connection + auto-reconnect
│   │   │   └── useAuth.js      # Auth state + redirect logic
│   │   ├── api/                # Fetch wrappers (centralized, no direct fetch in components)
│   │   │   ├── actions.api.js
│   │   │   ├── auth.api.js
│   │   │   └── admin.api.js
│   │   ├── store/              # React Context or Zustand for global state
│   │   ├── App.jsx
│   │   └── service-worker.js   # App shell cache + offline fallback
│   ├── public/
│   │   └── manifest.json       # PWA manifest (icons, display: standalone)
│   └── package.json
├── nginx/
│   └── nginx.conf              # SSE-aware proxy config (proxy_buffering off)
├── docker-compose.yml
└── .env.example                # Token + secrets reference (never committed)
```

### Structure Rationale

- **routes/ thin, services/ thick:** Routes handle HTTP concerns only (parsing, response codes). Business logic in services keeps routes testable without HTTP.
- **repositories/ isolated:** SQLite access never leaks into services directly — repo layer makes swapping storage possible and simplifies unit testing with mocks.
- **pipeline.service.js is the only place the GitLab token lives:** No other module imports or references it. This enforces the security constraint that the token never reaches the client.
- **sse/manager.js separate:** SSE connection registry is stateful and crosses request boundaries — it cannot live inside a route handler.
- **frontend/api/ centralized:** No `fetch()` calls scattered in components. Centralizing API calls makes base URL changes, auth header injection, and error normalization manageable.

## Architectural Patterns

### Pattern 1: Proxy Gateway with Credential Isolation

**What:** The backend holds the GitLab super-user token in environment variables (never in config committed to source control). All GitLab API calls are made server-side by `PipelineService`. The token is never returned in any API response.

**When to use:** Any time a privileged credential must be shared across users without distributing the credential itself. Standard pattern for internal tooling dashboards.

**Trade-offs:** Centralized trust — if the backend is compromised, the token is exposed. Mitigated by least-privilege token scope (only CI-related permissions) and audit logging every use.

**Example:**
```javascript
// pipeline.service.js — token isolated here
const GITLAB_TOKEN = process.env.GITLAB_API_TOKEN; // never exported

async function playSchedule(projectId, scheduleId) {
  const response = await fetch(
    `${GITLAB_BASE_URL}/projects/${projectId}/pipeline_schedules/${scheduleId}/play`,
    {
      method: 'POST',
      headers: { 'PRIVATE-TOKEN': GITLAB_TOKEN },
    }
  );
  if (!response.ok) throw new GitLabAPIError(response.status);
  return response.json();
}
```

### Pattern 2: SSE Channel per User (Not Broadcast)

**What:** Each authenticated user gets their own SSE connection. The server maintains a `Map<userId, Response>` of open connections. When a pipeline status changes (via polling GitLab), only the users who have permission to see that action receive the update.

**When to use:** Whenever SSE updates must be permission-filtered — users should not see status of actions they aren't permitted to trigger.

**Trade-offs:** Slightly more complex than a global broadcast. Worth it for security (avoids information leakage) and relevance (users only see their own actions).

**Example:**
```javascript
// sse/manager.js
const connections = new Map(); // userId -> res (SSE response stream)

function addConnection(userId, res) {
  connections.set(userId, res);
  res.on('close', () => connections.delete(userId));
}

function sendToUser(userId, event, data) {
  const res = connections.get(userId);
  if (res) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }
}
```

### Pattern 3: Layered Auth — LDAP Delegates to Local Session

**What:** Authentication attempts local user lookup first; if the user is configured as LDAP-backed, credentials are validated against Active Directory via `passport-ldapauth`. Regardless of the auth path (local or LDAP), a JWT is issued as an httpOnly Secure cookie. Permissions remain entirely app-managed.

**When to use:** Organizations with AD/LDAP who want SSO-like experience without managing app-specific passwords for most users, while retaining the ability to create local-only accounts (e.g., a service account or initial admin).

**Trade-offs:** Slightly more complex auth flow. LDAP is auth-only — no group-to-permission mapping — keeping the permission model simple.

**Example:**
```javascript
// middleware/authenticate.js
function authenticate(req, res, next) {
  const token = req.cookies.session;
  if (!token) return res.status(401).json({ error: 'Unauthenticated' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Session expired' });
  }
}
```

### Pattern 4: Polling-Driven SSE Push (Not WebSocket)

**What:** The backend polls GitLab's Jobs API on a configurable interval (e.g., every 5 seconds) for pipeline/job status of recently-triggered actions. When status changes, it pushes updates over SSE to relevant users. No WebSocket needed because updates are unidirectional (server → client).

**When to use:** When you need real-time feel for status that originates from a third-party API (GitLab) that you cannot receive webhooks from without public ingress.

**Trade-offs:** Polling adds load on GitLab API. Mitigated by only polling active/recent jobs, not all historical pipelines. Alternative: GitLab webhooks require the app to have a public URL — not guaranteed in this deployment context.

## Data Flow

### Action Trigger Flow

```
User clicks "Trigger" button
    ↓
React: POST /api/actions/:actionId/trigger
    ↓
authenticate middleware (validates JWT cookie)
    ↓
authorize middleware (checks user has permission for actionId)
    ↓
audit middleware (stamps request with userId, actionId, timestamp)
    ↓
Action route handler
    ↓
ActionService.trigger(actionId, userId)
    ↓
PipelineService.playSchedule(projectId, scheduleId)
    → POST https://gitlab.example.com/api/v4/projects/:id/pipeline_schedules/:id/play
    ← { message: "201 Created" }
    ↓
AuditService.log({ userId, action: 'TRIGGER', actionId, outcome: 'success' })
    ↓
AuditRepo.insert(auditRecord) → SQLite
    ↓
SSEManager.sendToUser(userId, 'action:triggered', { actionId, status: 'running' })
    ↓
Response: 202 Accepted → React updates card status optimistically
```

### Real-Time Status Update Flow

```
Background: PipelineService polls GitLab every 5s for active jobs
    ↓
GET /projects/:id/pipelines/:pipelineId/jobs (with PRIVATE-TOKEN)
    ↓
Compare new status vs last known status (in-memory map or SQLite)
    ↓ (if changed)
SSEManager.sendToUser(permittedUserId, 'status:update', { actionId, status, finishedAt })
    ↓
React useSSE hook receives event
    ↓
React updates action card (running → success/failed)
```

### Authentication Flow

```
User submits login form
    ↓
POST /api/auth/login { username, password }
    ↓
AuthService.authenticate(username, password)
    ├── UserRepo.findByUsername(username) → user record
    ├── If user.authType === 'local': bcrypt.compare(password, user.passwordHash)
    └── If user.authType === 'ldap': passport-ldapauth → AD bind + search
    ↓ (success)
JWT issued: { userId, role, exp: +8h }
Set-Cookie: session=<jwt>; HttpOnly; Secure; SameSite=Strict
    ↓
Response: 200 OK { user: { id, username, role } }
    ↓
React stores user context (no token in JS memory — token is httpOnly)
```

### State Management (Frontend)

```
SSE stream → useSSE hook → dispatch({ type: 'STATUS_UPDATE', payload })
                                ↓
                        Action state store (React Context or Zustand)
                                ↓
                        Dashboard cards re-render (status badge, timestamp)

REST calls → useAuth hook → AuthContext (user identity, role)
                                ↓
                        Route guards (redirect if unauthenticated)
                        Admin UI visibility
```

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| 0-50 users | Current design — single Node.js process, SQLite, in-process SSE Map. Entirely sufficient. |
| 50-500 users | Add connection pooling awareness in SSE manager. Consider moving SSE connections to Redis pub/sub if multiple backend instances needed. SQLite remains viable. |
| 500+ users | SQLite → Postgres. Node.js → clustered or moved behind a load balancer with sticky sessions. SSE → Redis pub/sub for cross-instance delivery. Not in scope for this project. |

### Scaling Priorities

1. **First bottleneck:** SQLite write contention if audit log writes become frequent. `better-sqlite3` handles this well for this team size (15-50 users). No action needed.
2. **Second bottleneck:** GitLab API rate limits if poll interval is too aggressive with many active pipelines. Fix: exponential backoff + only poll jobs triggered in last N minutes.

## Anti-Patterns

### Anti-Pattern 1: Exposing the GitLab Token to the Frontend

**What people do:** Store the token in a `.env` file and reference it in the React app build, or return it from a `/config` endpoint so the frontend can call GitLab directly.

**Why it's wrong:** Any user with devtools can extract the token. The token has super-user access across all projects — its exposure is a critical security incident.

**Do this instead:** All GitLab API calls happen in `PipelineService` on the backend. The token is loaded from environment variable at startup and never referenced outside that service module. The client only ever talks to `/api/*` endpoints which enforce authentication and per-action authorization.

### Anti-Pattern 2: Storing JWT in localStorage

**What people do:** Store the JWT in `localStorage` for easy access from JS, often because it simplifies API call headers.

**Why it's wrong:** Any XSS vulnerability — including third-party script injection — can steal the token from `localStorage` and make authenticated API calls.

**Do this instead:** Issue the JWT as an `HttpOnly; Secure; SameSite=Strict` cookie. The browser sends it automatically on every request. JS code never has access to the token value. Pair with CSRF protection (SameSite=Strict provides strong CSRF protection for modern browsers).

### Anti-Pattern 3: Polling GitLab from the Frontend

**What people do:** The React app calls GitLab's API directly (with the token passed through) every few seconds to get job status.

**Why it's wrong:** Exposes the token (see anti-pattern 1). Also bypasses the permission layer — users could query status for projects they shouldn't know about.

**Do this instead:** Backend polls GitLab, compares status, and pushes only the relevant status updates per-user over SSE. Frontend has no direct GitLab access.

### Anti-Pattern 4: Flat Express App (No Layering)

**What people do:** Write all GitLab API calls, database queries, and business logic directly inside route handlers.

**Why it's wrong:** Makes unit testing nearly impossible (can't test a route without spinning up Express + SQLite + a mock GitLab). Changes to one concern (e.g., SQLite → different DB) require touching routes.

**Do this instead:** Routes → Services → Repositories. Each layer is independently testable. Services use repository interfaces. Repositories use `better-sqlite3` directly.

### Anti-Pattern 5: Broadcasting SSE to All Connected Users

**What people do:** When any pipeline status changes, broadcast the update to all SSE connections to simplify the manager.

**Why it's wrong:** Users receive status updates for actions they don't have permission to trigger. This leaks information about what other people are running, what projects exist, and what pipeline states look like.

**Do this instead:** The SSE manager only sends updates to users whose permission record includes the relevant actionId. Permission check in SSE push mirrors the permission check on trigger.

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| GitLab API | HTTPS REST from Node.js backend only | Token in env var; use `node-fetch` or built-in `fetch` (Node 18+); handle 401/403/429 gracefully |
| Active Directory / LDAP | `passport-ldapauth` wrapping `ldapauth-fork`/`ldapjs` | Configure `searchBase`, `searchFilter` for your AD schema; TLS required; bind credentials in env var |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| React ↔ Express | HTTP REST (JSON) + SSE stream | All over `/api/*`; auth via httpOnly cookie |
| Nginx ↔ Node.js | HTTP (docker network) | `proxy_buffering off` on `/events/*` path for SSE; `proxy_read_timeout` extended |
| Nginx ↔ React build | Static file serving | React build output mounted as volume or copied into nginx image |
| PipelineService ↔ SSE Manager | Direct function call (same process) | If multi-instance ever needed, replace with Redis pub/sub |
| SSE Manager ↔ React | HTTP long-lived SSE connection | `EventSource` API in browser; reconnection is automatic; send `retry:` to tune |

### GitLab API Endpoints Used

| Action | Method | Endpoint |
|--------|--------|----------|
| Trigger scheduled pipeline | POST | `/projects/:id/pipeline_schedules/:schedule_id/play` |
| Play manual job | POST | `/projects/:id/jobs/:job_id/play` |
| Get pipeline jobs (status poll) | GET | `/projects/:id/pipelines/:pipeline_id/jobs` |
| List pipeline schedules (admin setup) | GET | `/projects/:id/pipeline_schedules` |
| List pipeline jobs (find manual jobs) | GET | `/projects/:id/pipelines/:pipeline_id/jobs?scope=manual` |

### Nginx SSE Configuration

```nginx
location /api/events {
    proxy_pass http://backend:3000;
    proxy_http_version 1.1;
    proxy_set_header Connection '';          # disable keep-alive on upstream
    proxy_buffering off;                     # CRITICAL: SSE requires no buffering
    chunked_transfer_encoding on;
    proxy_read_timeout 3600s;               # keep SSE connection open for 1 hour
}
```

## Build Order Implications

The component dependencies dictate this build order for phases:

1. **Database schema + migrations** — everything persists to SQLite; schema must exist first
2. **Repository layer** — data access needed by all services
3. **Auth (local login + JWT)** — all other routes require authentication; build this before any protected routes
4. **Action + permission model** — core data model: what actions exist, who can trigger them
5. **Pipeline service (GitLab proxy)** — depends on action model to know what to call
6. **SSE manager** — depends on pipeline service to have something to push
7. **Admin routes** — depends on all services being stable
8. **React frontend** — can develop in parallel after auth + action routes exist; mock SSE if needed
9. **PWA / service worker** — add last; it's a progressive enhancement over a working app
10. **Docker Compose + Nginx** — integrate last, after each component is independently tested

## Sources

- GitLab Pipeline Schedules API: [https://docs.gitlab.com/api/pipeline_schedules/](https://docs.gitlab.com/api/pipeline_schedules/) — HIGH confidence (official docs)
- GitLab Jobs API (play manual job): [https://docs.gitlab.com/api/jobs/](https://docs.gitlab.com/api/jobs/) — HIGH confidence (official docs)
- SSE with Express.js: [https://www.digitalocean.com/community/tutorials/nodejs-server-sent-events-build-realtime-app](https://www.digitalocean.com/community/tutorials/nodejs-server-sent-events-build-realtime-app) — MEDIUM confidence (DigitalOcean tutorial, verified against multiple sources)
- SSE vs WebSocket comparison (2025): [https://dev.to/itaybenami/sse-websockets-or-polling-build-a-real-time-stock-app-with-react-and-hono-1h1g](https://dev.to/itaybenami/sse-websockets-or-polling-build-a-real-time-stock-app-with-react-and-hono-1h1g) — MEDIUM confidence
- passport-ldapauth (LDAP auth): [https://www.passportjs.org/packages/passport-ldapauth/](https://www.passportjs.org/packages/passport-ldapauth/) — HIGH confidence (official Passport.js registry)
- better-sqlite3: [https://www.npmjs.com/package/better-sqlite3](https://www.npmjs.com/package/better-sqlite3) — HIGH confidence (npm official)
- JWT httpOnly cookie security: [https://hub.corgea.com/articles/express-security-best-practices-2025](https://hub.corgea.com/articles/express-security-best-practices-2025) — MEDIUM confidence (verified against multiple 2025 sources)
- Nginx SSE proxy config: [https://medium.com/@wang645788/troubleshooting-server-sent-events-sse-in-a-multi-service-architecture-5084ce155ea0](https://medium.com/@wang645788/troubleshooting-server-sent-events-sse-in-a-multi-service-architecture-5084ce155ea0) — MEDIUM confidence

---
*Architecture research for: GitLab pipeline proxy dashboard*
*Researched: 2026-03-01*
