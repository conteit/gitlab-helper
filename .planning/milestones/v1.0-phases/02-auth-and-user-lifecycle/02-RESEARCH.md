# Phase 2: Auth and User Lifecycle - Research

**Researched:** 2026-03-01
**Domain:** Authentication, session management, LDAP integration, React auth UI
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Session Management**
- Server-side sessions stored in SQLite (Fastify session plugin + SQLite store)
- Session duration configurable via config.yaml, default 2 hours
- Sliding expiry — timer resets on each request, expires after configured duration of inactivity
- On session expiry: API returns 401, frontend redirects to login page
- Multiple concurrent sessions allowed (user can be logged in from multiple devices)
- All sessions invalidated when admin resets a user's password

**Login Experience**
- Single login form — backend auto-detects auth source (tries local first, then LDAP if enabled)
- Generic error messages: "Invalid username or password" — no account enumeration
- After successful login, redirect to the page the user originally tried to access (not always dashboard)
- "Don't have an account? Register" link shown on login page when self-registration is enabled in config

**Self-Registration**
- Registration form collects username + password only (no email, no display name)
- Username rules: alphanumeric + dots + hyphens, minimum 3 characters, case-insensitive
- After registration: auto-login and redirect to dashboard (empty state — zero permissions)
- Registration recorded in audit log; no push notification to admin (notifications are v2)

**Password Policy & Flows**
- Password complexity rules configurable via config.yaml (admin defines min length, complexity requirements)
- Admin password reset offers two modes: generate random password (shown once in UI) OR admin sets the password manually — admin chooses on the spot
- Forced password change uses a full-page interstitial: "You must change your password before continuing." No access to any other page until done
- "Change password" option lives in the user dropdown menu in the top nav
- Password change option hidden for LDAP users (they authenticate via LDAP, not the app)

**Admin Bootstrap**
- On first startup, if admin.username from config doesn't exist in DB, auto-create the account with a random password printed to the server log once
- Admin is forced to change password on first login (uses the same must_change_password flow)
- Config-declared admin.username is protected: cannot be demoted or deleted via the UI — ensures recovery path always exists
- If admin.username changes in config, new admin is created and old admin.username account is demoted (loses admin flag)

**LDAP Account Handling**
- On first LDAP login, auto-create local account storing: username + display name (from LDAP cn/displayName attribute) + auth_source='ldap'
- LDAP attribute used for username is configurable in config.yaml (sAMAccountName, uid, mail, etc.)
- LDAP users cannot change password in the app — option is hidden entirely
- If LDAP is disabled in config after LDAP users exist: accounts remain in DB but login fails. Re-enable LDAP to restore access. No data loss.

**Zero-Permissions UX**
- New users with no action permissions see a friendly empty state: "You don't have any actions yet. Ask your admin to grant you access."
- Full navigation chrome (header, user menu with logout/change password) — only the content area shows the empty state
- Consistent layout whether user has permissions or not

### Claude's Discretion
- Session store implementation details (table schema, cleanup strategy)
- Password hashing algorithm (bcrypt/argon2)
- LDAP connection pooling and error handling
- Login page visual design and layout
- Form validation UX (inline vs on-submit)
- Rate limiting on login attempts

### Deferred Ideas (OUT OF SCOPE)

None — discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| AUTH-01 | User can log in with username and password and maintain a server-side session | @fastify/session + SQLite store, argon2 for hash verification, session TypeScript extension |
| AUTH-02 | User can log out from any page | `request.session.destroy()` API; frontend calls POST /api/auth/logout then redirects |
| AUTH-03 | User can change their own password (local accounts only) | Argon2 hash update + audit log entry; hidden for LDAP users via auth_source check |
| AUTH-04 | Admin can reset any local user's password to a temporary one | Two-mode reset (random/manual); must_change_password flag set; all user sessions invalidated |
| AUTH-05 | User is forced to change password on next login after admin reset | must_change_password DB flag + preHandler hook that intercepts all routes and redirects to /change-password interstitial |
| AUTH-06 | User can log in via LDAP/AD credentials (auto-creates account on first login) | ldapts v8 bind flow; configurable username_attribute; auto-create with display_name + auth_source='ldap' |
| AUTH-07 | New local user can self-register (feature can be disabled via config) | self_registration.enabled config flag; username validation; auto-login post-registration |
| AUTH-08 | Newly registered or LDAP-first-login users start with zero action permissions | Default state — no rows in user_action_permissions; empty-state UI shown |
</phase_requirements>

## Summary

Phase 2 builds full authentication on top of the Phase 1 foundation. The backend stack is settled: `@fastify/session` v11 + `@fastify/cookie` v11 for session management, `fastify-session-better-sqlite3-store` v2.1.3 for SQLite-backed session persistence, and `ldapts` v8 for LDAP/AD authentication. `argon2` v0.44.0 is the recommended password hashing choice (OWASP Winner PHC 2015, memory-hard) — it compiles cleanly from source on the `node:22-alpine` image because `python3 make g++` are already installed in the Dockerfile.

The most architecturally important decision is the "all sessions invalidated on password reset" requirement. The `fastify-session-better-sqlite3-store` package's session table stores session JSON without a `user_id` column, making bulk-delete by user impossible via the store's public API. The solution is to write a **custom session store** (~60 lines) that adds a `user_id` column to the session table, enabling a `DELETE FROM sessions WHERE user_id = ?` on password reset. This is the fallback already flagged in STATE.md and is the correct approach.

The frontend needs `react-router` v7 in library mode (not framework mode) — used purely as a client-side SPA router with Vite. The `PrivateRoute` pattern with a global `AuthContext` is the standard approach. The `must_change_password` interstitial is implemented as a route guard that intercepts navigation before any protected page loads.

**Primary recommendation:** Write a custom session store (user_id column), use argon2id for hashing, use ldapts v8 with bind-then-search pattern for LDAP, and implement React Router v7 in library mode with an AuthContext + PrivateRoute wrapper.

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@fastify/session` | 11.1.1 | Server-side session middleware for Fastify | Official Fastify org plugin; continuation of unmaintained `fastify-session` |
| `@fastify/cookie` | 11.0.2 | Cookie parsing (required by `@fastify/session`) | Required peer; official Fastify org plugin |
| `argon2` | 0.44.0 | Password hashing (Argon2id algorithm) | OWASP recommended, PHC 2015 winner, memory-hard, resists GPU attacks |
| `ldapts` | 8.1.7 | LDAP/AD client | Actively maintained (2026-02-27), TypeScript-first, no external ASN.1 dep since v8.1.1 |
| `react-router` | 7.13.1 | Client-side routing | Official React Router v7 — single package (replaces react-router-dom split) |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `fastify-session-better-sqlite3-store` | 2.1.3 | SQLite session store for @fastify/session | Reference only — use as basis for custom store with user_id column |
| `crypto` (Node built-in) | built-in | Generate random passwords for admin bootstrap and password reset | No install needed |

### Custom Component: Session Store with User ID

The standard `fastify-session-better-sqlite3-store` does not support bulk-delete by user ID. A custom store is required. The store interface for `@fastify/session` is simple:

```typescript
// Required interface (express-session compatible)
interface SessionStore {
  set(sessionId: string, session: SessionData, callback: (err?: Error) => void): void;
  get(sessionId: string, callback: (err: Error | null, session: SessionData | null) => void): void;
  destroy(sessionId: string, callback: (err?: Error) => void): void;
}
```

The custom store adds one method beyond the interface:
```typescript
destroyByUserId(userId: number): void  // synchronous — uses better-sqlite3
```

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `argon2` | `bcryptjs` (pure JS) | bcryptjs has zero native deps/no alpine issues but is CPU-only (not memory-hard). Argon2id is OWASP preferred. Since alpine has build tools already, argon2 compiles fine. |
| `ldapts` | `ldapjs` | ldapjs is older, callback-based; ldapts is Promise/async-native with better TypeScript |
| React Router v7 library mode | React Router v7 framework mode | Framework mode requires @react-router/dev build tooling replacing Vite; library mode integrates with existing Vite setup |
| Custom session store | `fastify-session-better-sqlite3-store` as-is | Off-the-shelf store lacks user_id column for bulk invalidation; ~60-line custom store solves this cleanly |

**Installation (backend):**
```bash
npm install @fastify/session @fastify/cookie argon2 ldapts
```

**Installation (frontend):**
```bash
npm install react-router
```

## Architecture Patterns

### Recommended Project Structure

```
backend/src/
├── auth/
│   ├── service.ts        # AuthService: login, register, changePassword, resetPassword
│   ├── ldap.ts           # LdapService: bind + search against AD/LDAP
│   └── session-store.ts  # Custom SQLite session store with user_id column
├── config/
│   ├── index.ts          # loadConfig() — extend to include session/password-policy fields
│   └── schema.ts         # Zod schema — add session_duration_minutes, password_policy, ldap.username_attribute
├── db/
│   ├── migrations/
│   │   ├── 0001_initial_schema.sql   # Existing
│   │   ├── 0002_audit_triggers.sql   # Existing
│   │   └── 0003_auth_phase.sql       # NEW: sessions table + users.display_name column
│   └── schema.ts         # Add display_name to users; add sessions table definition
├── routes/
│   ├── health.ts         # Existing
│   └── auth.ts           # POST /api/auth/login, /logout, /register, /change-password, /reset-password/:id
├── middleware/
│   └── require-auth.ts   # preHandler: checks session, enforces must_change_password redirect
└── server.ts             # Register @fastify/cookie, @fastify/session, then routes

frontend/src/
├── context/
│   └── AuthContext.tsx   # AuthContext + useAuth hook; fetches /api/auth/me on mount
├── components/
│   ├── PrivateRoute.tsx   # Redirects to /login if !isAuthenticated
│   ├── ForceChangePassword.tsx  # Interstitial if must_change_password
│   └── layout/
│       ├── AppLayout.tsx        # Header + user dropdown (logout, change password)
│       └── UserMenu.tsx         # Dropdown: hide "Change Password" for LDAP users
├── pages/
│   ├── LoginPage.tsx     # Login + optional register link
│   ├── RegisterPage.tsx  # Self-registration form (shown only when enabled)
│   └── DashboardPage.tsx # Placeholder — empty-state for zero-permission users
└── App.tsx               # Router setup with PrivateRoute wrapping protected pages
```

### Pattern 1: @fastify/session Plugin Registration

**What:** Register `@fastify/cookie` then `@fastify/session` as Fastify plugins in `buildServer()`. Session secret loaded from environment variable or generated on startup with a warning.

**When to use:** Always — must register before any route handlers.

```typescript
// Source: https://github.com/fastify/session (README)
import fastifyCookie from '@fastify/cookie';
import fastifySession from '@fastify/session';
import { SqliteSessionStore } from './auth/session-store.js';
import { sqlite } from './db/index.js';

// In buildServer():
await fastify.register(fastifyCookie);
await fastify.register(fastifySession, {
  secret: process.env.SESSION_SECRET ?? generateSecret(), // min 32 chars
  rolling: true,           // sliding expiry — resets on each request
  cookieName: 'sid',
  cookie: {
    secure: false,         // nginx terminates HTTP; set 'auto' if HTTPS added later
    httpOnly: true,
    sameSite: 'lax',
    maxAge: config.session.duration_minutes * 60 * 1000,
  },
  store: new SqliteSessionStore(sqlite),
  saveUninitialized: false,
});

// TypeScript session type extension
declare module 'fastify' {
  interface Session {
    user_id: number;
    username: string;
    is_admin: boolean;
    auth_source: 'local' | 'ldap';
    must_change_password: boolean;
  }
}
```

### Pattern 2: Custom SQLite Session Store with user_id

**What:** A custom session store that stores `user_id` alongside the session so all sessions for a user can be invalidated with a single DELETE.

**When to use:** Required — the standard store cannot support bulk invalidation by user.

```typescript
// Source: Derived from fastify-session-better-sqlite3-store source + @fastify/session store interface
import type { Database } from 'better-sqlite3';
import { EventEmitter } from 'events';

export class SqliteSessionStore extends EventEmitter {
  private set_stmt: ReturnType<Database['prepare']>;
  private get_stmt: ReturnType<Database['prepare']>;
  private destroy_stmt: ReturnType<Database['prepare']>;
  private destroy_by_user_stmt: ReturnType<Database['prepare']>;

  constructor(db: Database) {
    super();
    // Table created via migration (0003_auth_phase.sql)
    this.set_stmt = db.prepare(
      `INSERT INTO sessions (sid, user_id, expires, data)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires = excluded.expires`
    );
    this.get_stmt = db.prepare(`SELECT data, expires FROM sessions WHERE sid = ?`);
    this.destroy_stmt = db.prepare(`DELETE FROM sessions WHERE sid = ?`);
    this.destroy_by_user_stmt = db.prepare(`DELETE FROM sessions WHERE user_id = ?`);
  }

  set(sessionId: string, session: Record<string, unknown>, callback: (err?: Error) => void): void {
    try {
      const expires = (session.cookie as { _expires?: Date })?._expires?.toISOString()
        ?? new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      this.set_stmt.run(sessionId, (session as { user_id?: number }).user_id ?? null, expires, JSON.stringify(session));
      callback();
    } catch (err) { callback(err as Error); }
  }

  get(sessionId: string, callback: (err: Error | null, session: Record<string, unknown> | null) => void): void {
    try {
      const row = this.get_stmt.get(sessionId) as { data: string; expires: string } | undefined;
      if (!row || new Date() >= new Date(row.expires)) return callback(null, null);
      callback(null, JSON.parse(row.data) as Record<string, unknown>);
    } catch (err) { callback(err as Error, null); }
  }

  destroy(sessionId: string, callback: (err?: Error) => void): void {
    try { this.destroy_stmt.run(sessionId); callback(); }
    catch (err) { callback(err as Error); }
  }

  /** Invalidate all sessions for a user (called on password reset) */
  destroyByUserId(userId: number): void {
    this.destroy_by_user_stmt.run(userId);
  }
}
```

### Pattern 3: Auth Middleware (preHandler Hook)

**What:** A reusable `requireAuth` preHandler that checks `request.session.user_id` and enforces the `must_change_password` interstitial.

**When to use:** Applied to all routes except `/api/auth/*` and `/api/health`.

```typescript
// Source: https://fastify.dev/docs/latest/Reference/Hooks/ (preHandler pattern)
import type { FastifyRequest, FastifyReply } from 'fastify';

export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.session.user_id) {
    return reply.status(401).send({ error: 'Unauthorized' });
  }
  // must_change_password check: block everything except the change-password endpoint
  if (request.session.must_change_password && request.url !== '/api/auth/change-password') {
    return reply.status(403).send({ error: 'must_change_password', message: 'Password change required' });
  }
}
```

The frontend `PrivateRoute` checks for `403 + must_change_password` and redirects to `/change-password`.

### Pattern 4: LDAP Authentication (ldapts v8)

**What:** Bind as the service account, search for the user entry, then bind as the user to validate their password.

**When to use:** When `config.ldap.enabled` is true and local auth fails (auto-detect strategy).

```typescript
// Source: https://github.com/ldapts/ldapts (README — Search example adapted)
import { Client } from 'ldapts';

export class LdapService {
  private config: LdapConfig;

  async authenticate(username: string, password: string): Promise<LdapUser | null> {
    const client = new Client({
      url: this.config.url,
      connectTimeout: 5000,
      timeout: 10000,
    });

    try {
      // Step 1: Bind as service account to search directory
      await client.bind(this.config.bind_dn, this.config.bind_password);

      // Step 2: Search for user by configurable username attribute
      const filter = this.config.search_filter.replace('{{username}}', username);
      const { searchEntries } = await client.search(this.config.search_base, {
        scope: 'sub',
        filter,
        attributes: ['dn', this.config.username_attribute, 'cn', 'displayName'],
      });

      if (searchEntries.length === 0) return null;

      const entry = searchEntries[0];
      const userDn = entry.dn;

      // Step 3: Bind as user to validate password
      await client.bind(userDn, password);

      return {
        username: String(entry[this.config.username_attribute] ?? username),
        displayName: String(entry['displayName'] ?? entry['cn'] ?? username),
      };
    } catch {
      return null; // Invalid credentials or LDAP error
    } finally {
      await client.unbind();
    }
  }
}
```

**No connection pool in ldapts v8:** ldapts creates a new TCP connection per `Client` instance. For a 15-50 user app with infrequent LDAP logins, creating a new client per login attempt is acceptable. Do not implement pooling in Phase 2 (deferred).

### Pattern 5: argon2 Password Hashing

**What:** Argon2id hashing for local password storage and verification.

```typescript
// Source: https://www.npmjs.com/package/argon2
import argon2 from 'argon2';

// Hash (on register/password-change)
const hash = await argon2.hash(password, { type: argon2.argon2id });

// Verify (on login)
const valid = await argon2.verify(hash, password);
```

Default argon2 parameters (memory=65536 KiB, time=3, parallelism=4) are appropriate. The backend Dockerfile already installs `python3 make g++` on alpine so argon2 compiles from source without issues.

### Pattern 6: React Router v7 Auth Context + PrivateRoute

**What:** Global auth state managed by `AuthContext`; `PrivateRoute` wraps protected routes; `must_change_password` intercepted in the route guard.

```typescript
// Source: https://dev.to/ra1nbow1/building-reliable-protected-routes-with-react-router-v7-1ka0
// AuthContext.tsx
interface AuthUser {
  user_id: number;
  username: string;
  is_admin: boolean;
  auth_source: 'local' | 'ldap';
  must_change_password: boolean;
}

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  refetch: () => Promise<void>;
}

// PrivateRoute.tsx
export const PrivateRoute: React.FC = () => {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (user.must_change_password && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  return <Outlet />;
};

// App.tsx route config
<Route element={<PrivateRoute />}>
  <Route element={<AppLayout />}>
    <Route path="/" element={<DashboardPage />} />
    <Route path="/change-password" element={<ChangePasswordPage />} />
  </Route>
</Route>
```

### Pattern 7: Admin Bootstrap on Startup

**What:** Check if `config.admin.username` exists in DB on server startup; create with random password if not; set `must_change_password = 1`.

```typescript
// Runs in main() after runMigrations(), before server starts
import crypto from 'crypto';

async function bootstrapAdmin(config: AppConfig, db: DrizzleDB): Promise<void> {
  const existing = db.select().from(users)
    .where(eq(users.username, config.admin.username.toLowerCase()))
    .get();

  if (!existing) {
    const randomPassword = crypto.randomBytes(16).toString('hex');
    const hash = await argon2.hash(randomPassword, { type: argon2.argon2id });
    db.insert(users).values({
      username: config.admin.username.toLowerCase(),
      password_hash: hash,
      is_admin: 1,
      must_change_password: 1,
    }).run();
    // Print ONCE to stdout — matches Docker first-run credential pattern
    console.log(`\n>>> ADMIN BOOTSTRAP: username="${config.admin.username}" password="${randomPassword}" <<<\n`);
    console.log('>>> Change this password immediately after first login. <<<\n');
  }
}
```

### Anti-Patterns to Avoid

- **Storing session secret in config.yaml:** Session secret must come from environment variable or Docker secret, not the YAML config (which is world-readable). Use `SESSION_SECRET` env var; add to `.env.example`.
- **Using in-memory session store in production:** `@fastify/session` defaults to memory store which leaks. Always pass the SQLite store.
- **Checking `must_change_password` only in frontend:** The `requireAuth` preHandler enforces this server-side. Frontend is UX only.
- **Account enumeration on login:** Always return generic "Invalid username or password" — never "user not found" vs "wrong password".
- **Logging passwords or hashes:** Pino redaction is already configured for `req.body.password` in server.ts. Do not add additional password fields.
- **Rolling the LDAP client into the auth service:** Keep `LdapService` separate from `AuthService`. `AuthService.login()` calls `LdapService.authenticate()` only when local auth fails and LDAP is enabled.
- **React Router v7 framework mode:** This requires `@react-router/dev` replacing Vite as the build tool. Use library mode — just `npm install react-router`, `createBrowserRouter`, `RouterProvider`.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Password hashing | Custom SHA/MD5/bcrypt | `argon2` (argon2id) | Timing attacks, salting, parameter tuning — all solved |
| Cookie signing/HMAC | Custom cookie signing | `@fastify/session` (uses `@fastify/cookie`) | Session ID tampering; replay attacks |
| LDAP wire protocol | Raw TCP to LDAP port | `ldapts` | ASN.1/BER encoding, TLS negotiation, bind protocol |
| Session expiry cleanup | Cron job scanning sessions | SQLite `WHERE expires < datetime('now')` DELETE on get/startup | Built into session store get() — expired rows return null; periodic cleanup optional |
| Random password generator | Math.random() | `crypto.randomBytes(16).toString('hex')` | Cryptographically secure; built into Node |

**Key insight:** Password hashing, session management, and LDAP are domains with severe, non-obvious security edge cases. Every hand-rolled solution in these areas will miss something critical.

## Common Pitfalls

### Pitfall 1: Session Secret Rotation / Missing Secret

**What goes wrong:** If `SESSION_SECRET` is not set, sessions cannot be verified across restarts. If it changes between restarts, all existing sessions are invalidated (users logged out).
**Why it happens:** Forgetting to wire the secret into the Docker environment.
**How to avoid:** Require `SESSION_SECRET` in `.env` (min 32 chars, hex-encoded). Add to `.env.example`. Log a startup warning (not the value) if not set. Generate a temporary one in dev with `crypto.randomBytes(32).toString('hex')` and warn loudly.
**Warning signs:** Users report being logged out after server restart.

### Pitfall 2: All Sessions Invalidated on Password Reset — Store Limitation

**What goes wrong:** The standard `fastify-session-better-sqlite3-store` only exposes `set/get/destroy(sessionId)`. There is no method to delete all sessions for a user.
**Why it happens:** The session table has no `user_id` column in the off-the-shelf package.
**How to avoid:** Write the custom `SqliteSessionStore` (Pattern 2 above). The sessions table must include `user_id INTEGER REFERENCES users(id)` and be created via migration `0003_auth_phase.sql`.
**Warning signs:** After admin password reset, old sessions remain valid — user can still access the app.

### Pitfall 3: `must_change_password` Not Enforced Server-Side

**What goes wrong:** Enforcing only in the frontend allows users to bypass the interstitial by calling the API directly.
**Why it happens:** Treating `must_change_password` as a UX concern only.
**How to avoid:** The `requireAuth` preHandler checks `request.session.must_change_password` and returns `403` for all requests except `POST /api/auth/change-password` and `POST /api/auth/logout`.

### Pitfall 4: LDAP Bind Reveals User Existence

**What goes wrong:** Attempting to bind directly with the user DN (without a service-account search step) fails differently for "user not found" vs "wrong password" — leaks account existence.
**Why it happens:** Shortcutting the bind-then-search pattern.
**How to avoid:** Always bind as service account first, search for the user entry, then bind as user. Both failure modes (user not found, wrong password) surface as `null` from `LdapService.authenticate()`.

### Pitfall 5: argon2 `node_modules` Binary Mismatch Between Build and Runtime Docker Stages

**What goes wrong:** The multi-stage Dockerfile runs `npm ci --omit=dev` in the runtime stage. If argon2 binary is compiled in the build stage and then the runtime stage rebuilds it separately, there can be ABI mismatches if Node versions differ between stages.
**Why it happens:** Both stages use `node:22-alpine` with the same build tools — this is fine. But if stages ever diverge in Node version, argon2 binary may silently fail.
**How to avoid:** Both Dockerfile stages use `node:22-alpine`. The runtime stage runs `npm ci --omit=dev` which recompiles argon2 for that exact Node version. This is correct and the current Dockerfile pattern already does this correctly for `better-sqlite3`.

### Pitfall 6: React Router v7 Library vs Framework Mode Confusion

**What goes wrong:** Following tutorials that use `@react-router/dev`, file-based routing, or `<Scripts />` — these are framework mode features that conflict with Vite's setup.
**Why it happens:** React Router v7 merged with Remix; many docs assume framework mode.
**How to avoid:** Use library mode: `import { createBrowserRouter, RouterProvider } from 'react-router'`. No `@react-router/dev`. No changes to `vite.config.ts`. Just the `react-router` package.

### Pitfall 7: Cookie `secure: true` Behind HTTP nginx

**What goes wrong:** Session cookie is marked `Secure` but nginx serves HTTP (port 80) — browser never sends the cookie back, breaking all sessions.
**Why it happens:** The production Docker setup uses nginx on port 80 without TLS termination.
**How to avoid:** Set `cookie.secure: false` (current setup is HTTP only). Comment in the code that this should be changed to `'auto'` if HTTPS is added at the nginx layer.

### Pitfall 8: Username Case Sensitivity

**What goes wrong:** User registers as "Alice", LDAP returns "alice" — two different accounts created.
**Why it happens:** SQLite's `UNIQUE` constraint on `username` is case-sensitive by default for non-ASCII, but the decision requires case-insensitive usernames.
**How to avoid:** Normalize all usernames to lowercase (`username.toLowerCase()`) before DB insert and query. The migration can add `CREATE UNIQUE INDEX users_username_lower_idx ON users (lower(username))` or the application layer enforces this consistently.

## Code Examples

Verified patterns from official sources:

### Session Destroy on Logout

```typescript
// Source: https://github.com/fastify/session (README — Session#destroy)
fastify.post('/api/auth/logout', async (request, reply) => {
  await request.session.destroy();
  return reply.send({ ok: true });
});
```

### Sliding Expiry (rolling: true)

```typescript
// Source: https://github.com/fastify/session (rolling option)
// rolling: true means @fastify/session automatically calls session.touch()
// on every response, resetting the maxAge. No manual touch() call needed.
await fastify.register(fastifySession, {
  rolling: true,
  cookie: { maxAge: config.session.duration_minutes * 60 * 1000 },
  // ...
});
```

### argon2 Hash + Verify

```typescript
// Source: https://www.npmjs.com/package/argon2
import argon2 from 'argon2';

const hash = await argon2.hash(password, { type: argon2.argon2id });
const isValid = await argon2.verify(hash, candidatePassword);
```

### ldapts Authenticate Flow

```typescript
// Source: https://github.com/ldapts/ldapts (README — Authenticate + Search examples combined)
const client = new Client({ url: config.ldap.url, connectTimeout: 5000 });
try {
  await client.bind(config.ldap.bind_dn, config.ldap.bind_password);
  const filter = config.ldap.search_filter.replace('{{username}}', escapeFilter(username));
  const { searchEntries } = await client.search(config.ldap.search_base, {
    scope: 'sub', filter,
    attributes: ['dn', config.ldap.username_attribute, 'cn', 'displayName'],
  });
  if (!searchEntries.length) return null;
  await client.bind(searchEntries[0].dn, password); // validates password
  return searchEntries[0];
} catch { return null; }
finally { await client.unbind(); }
```

### React Router PrivateRoute

```typescript
// Source: https://dev.to/ra1nbow1/building-reliable-protected-routes-with-react-router-v7-1ka0
import { Outlet, Navigate, useLocation } from 'react-router';

export const PrivateRoute: React.FC = () => {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (user.must_change_password && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  return <Outlet />;
};
```

### Post-Login Redirect to Original URL

```typescript
// Frontend: after successful login API call
const location = useLocation();
const from = (location.state as { from?: Location })?.from?.pathname ?? '/';
navigate(from, { replace: true });
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `fastify-session` (SerayaEryn) | `@fastify/session` | ~2022 | Official Fastify org adopted it; `fastify-session` unmaintained |
| `bcrypt` (native) | `argon2` (argon2id) | PHC 2015 | Argon2id is OWASP preferred; bcrypt still safe but not memory-hard |
| `react-router-dom` + `react-router` (split) | `react-router` only (v7+) | v7 (2024) | Single package; `react-router-dom` just re-exports from `react-router` now |
| Callback-based LDAP (`ldapjs`) | Promise/async LDAP (`ldapts`) | ldapts v1+ | Better TypeScript, simpler error handling |
| `ldapts` with external `asn1` dependency | `ldapts` v8.1.1+ (internal BER) | 2025-12-31 | Fewer supply-chain dependencies |

**Deprecated/outdated:**
- `fastify-session` (SerayaEryn): unmaintained — use `@fastify/session`
- `react-router-dom`: still works but now just a re-export; import from `react-router` directly
- `bcrypt` on alpine: known build issues with older node-pre-gyp; `argon2` is preferred and compiles reliably with the project's existing build tools

## Open Questions

1. **Session secret management**
   - What we know: Must be ≥32 chars; must be consistent across restarts; must not be in config.yaml
   - What's unclear: Should it be a Docker secret (like the GitLab token) or an environment variable in `.env`?
   - Recommendation: Use `SESSION_SECRET` env var in `.env` (added to `.env.example`). For production, generate with `openssl rand -hex 32`. A Docker secret file approach is also valid but adds ceremony for a value that doesn't need file-based rotation.

2. **Session store periodic cleanup**
   - What we know: Expired sessions are ignored by the custom store's `get()` method but rows remain in the table
   - What's unclear: Whether cleanup is worth implementing for a 15-50 user app
   - Recommendation: Add `DELETE FROM sessions WHERE expires < datetime('now')` in the store constructor as a startup cleanup, and optionally every hour via `setInterval`. At 15-50 users this table will never grow large enough to matter, but it's good hygiene.

3. **LDAP filter injection**
   - What we know: The `search_filter` config uses `{{username}}` as a template; user-supplied usernames are substituted in
   - What's unclear: ldapts does not provide built-in LDAP filter escaping
   - Recommendation: Implement a simple `escapeLdapFilter(value: string)` function that escapes `\*()\0` characters per RFC 4515. This is ~5 lines and prevents LDAP injection.

4. **Password policy enforcement**
   - What we know: Config will have `password_policy.min_length` and complexity fields; Zod validates config
   - What's unclear: Exact set of complexity options (uppercase, digits, special chars)
   - Recommendation: Add `password_policy` to config schema with `min_length: z.number().min(8).default(12)`, `require_uppercase: z.boolean().default(false)`, `require_digit: z.boolean().default(false)`, `require_special: z.boolean().default(false)`. Implement a `validatePassword(password, policy)` utility used server-side on register/change-password routes.

## Sources

### Primary (HIGH confidence)
- `@fastify/session` GitHub README (https://raw.githubusercontent.com/fastify/session/main/README.md) — plugin API, store interface, TypeScript extension, session methods
- `ldapts` GitHub README (https://raw.githubusercontent.com/ldapts/ldapts/main/README.md) — Client API, bind, search, authenticate pattern, TLS options
- `ldapts` CHANGELOG (https://raw.githubusercontent.com/ldapts/ldapts/main/CHANGELOG.md) — Confirmed v8.1.7 released 2026-02-27, actively maintained
- `fastify-session-better-sqlite3-store` source (GitHub) — Confirmed session table schema (sid, expires, session TEXT); confirmed no user_id column; confirmed store interface matches @fastify/session requirement
- npm registry — Confirmed all package versions: @fastify/session@11.1.1, @fastify/cookie@11.0.2, argon2@0.44.0, ldapts@8.1.7, react-router@7.13.1, fastify-session-better-sqlite3-store@2.1.3

### Secondary (MEDIUM confidence)
- React Router v7 PrivateRoute pattern (https://dev.to/ra1nbow1/building-reliable-protected-routes-with-react-router-v7-1ka0) — Verified pattern; consistent with react-router official docs structure
- argon2 vs bcrypt comparison (OWASP recommendation, PHC 2015 outcome) — multiple sources confirm argon2id as current OWASP recommendation

### Tertiary (LOW confidence)
- ldapts connection pooling absence — confirmed no pool API in README/CHANGELOG, but absence of documentation ≠ confirmed absence; check ldapts source if concurrency becomes an issue

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — All versions verified via npm registry; README APIs confirmed via GitHub raw fetch
- Architecture: HIGH — Patterns derived from official docs; custom store design based on actual source inspection
- Pitfalls: HIGH — Most pitfalls derived from reading actual source code (session store), project Dockerfile, and official docs; not speculation

**Research date:** 2026-03-01
**Valid until:** 2026-04-01 (stable ecosystem; ldapts is actively releasing but API is stable)
