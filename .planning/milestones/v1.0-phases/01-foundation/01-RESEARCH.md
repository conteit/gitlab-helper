# Phase 1: Foundation - Research

**Researched:** 2026-03-01
**Domain:** Docker Compose infrastructure, Node.js/TypeScript backend, SQLite + WAL, secret management
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **Backend:** Node.js with TypeScript (Claude picks framework — Express, Fastify, or similar)
- **Frontend:** React + Vite with TypeScript
- **Styling:** shadcn/ui component library + Tailwind CSS
- **Language:** TypeScript across the full stack
- **Package manager:** npm
- **GitLab API token:** Provided via environment variable (`.env` file). Must never appear in HTTP responses, logs, or compose YAML
- **App configuration:** Hybrid model — bootstrap config (admin user, LDAP settings) in a YAML config file; action definitions and runtime config managed via admin UI (stored in database, built in Phase 3)
- **Config file format:** YAML (`config.yaml`), mounted into container as a Docker volume (not baked into image)
- **Config example:** Ship a `config.yaml.example` for users to copy and customize
- **Layout:** `backend/` + `frontend/` top-level directories, each with own `package.json`, `tsconfig.json`, and `Dockerfile`

### Claude's Discretion
- Backend framework choice (Express, Fastify, Hono, etc.)
- Frontend serving strategy (nginx container or backend serves build output)
- Whether to use a shared types package between backend and frontend
- ORM / database library choice for SQLite
- Testing framework selection
- Logging library and format
- Database schema design (tables, columns, constraints for audit log append-only enforcement)

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| INFR-01 | Application deploys via Docker Compose with persistent SQLite volume | Docker Compose secrets pattern, multi-stage Dockerfiles, volume mounts for SQLite and config.yaml |
| INFR-02 | GitLab API token stored server-side only, never exposed to client | Docker Compose file-based secrets mounted at `/run/secrets/`, Node.js `fs.readFileSync` pattern, log redaction via Fastify/pino serializers |
</phase_requirements>

---

## Summary

Phase 1 establishes the production-ready skeleton that all subsequent phases build on. The research covers five domains: backend framework selection, SQLite setup with WAL mode and append-only enforcement, Docker Compose secrets management, frontend toolchain (React + Vite + shadcn/ui), and ORM selection. All findings are backed by official documentation or multiple corroborating sources.

The key insight for this phase is that the security constraint (INFR-02) is best satisfied by Docker Compose file-based secrets rather than environment variables. The token lands at `/run/secrets/gitlab_token` inside the container and is read once at startup — it never touches environment variables or compose YAML. For the database, `better-sqlite3` with WAL mode and BEFORE-trigger-enforced append-only audit log provides the exact guarantees in the success criteria. Drizzle ORM is the correct library choice because it generates SQL migration files that can include custom trigger DDL with a manual edit step.

**Primary recommendation:** Use Fastify v5 + Pino + Drizzle ORM + better-sqlite3. Serve the React frontend from a separate nginx:alpine container. Use Docker Compose file-based secrets for the GitLab token.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| fastify | ^5.x | HTTP server | Built-in TypeScript types, Pino logger included, ~2-3x faster than Express, plugin system purpose-built for type safety |
| better-sqlite3 | ^11.x | SQLite driver | Synchronous API (simplest mental model for single-process app), fastest Node.js SQLite library |
| drizzle-orm | ^0.39.x | ORM / query builder | SQL-first, full TypeScript inference, generates versioned SQL migration files editable for custom DDL (triggers) |
| drizzle-kit | ^0.30.x | Migration CLI | Generates + runs migration files; allows manual addition of trigger DDL |
| pino | ^9.x | Logging | Built into Fastify; JSON output; ~5x faster than alternatives; `pino-pretty` for dev only |
| js-yaml | ^4.x | YAML config parsing | Parse `config.yaml` at startup; minimal footprint; actively maintained |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| @types/better-sqlite3 | ^7.x | TypeScript types for better-sqlite3 | Always when using better-sqlite3 with TypeScript |
| pino-pretty | ^13.x | Human-readable dev logs | Dev only; never in production Dockerfile |
| tsx | ^4.x | TypeScript execution for dev | Run TypeScript directly in development without pre-compiling |
| typescript | ^5.x | TypeScript compiler | Required; target `es2022` or later |
| @types/node | ^22.x | Node.js type definitions | Required for fs, path, etc. |
| vite | ^6.x | Frontend build tool | Locked decision (React + Vite) |
| @vitejs/plugin-react | ^4.x | React HMR and JSX transform | Required for React + Vite |
| tailwindcss | ^4.x | Utility-first CSS | Locked decision; v4 uses `@tailwindcss/vite` plugin (not PostCSS) |
| @tailwindcss/vite | ^4.x | Vite plugin for Tailwind v4 | Required instead of PostCSS config in Tailwind v4 |
| shadcn/ui | latest | Component library | Locked decision; installs via `npx shadcn@latest add` per component |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Fastify | Hono | Hono excels at edge/serverless cold-start; this app runs on Docker Swarm/Compose, so Hono's runtime-agnostic design buys nothing; Fastify has a richer plugin ecosystem for sessions, LDAP, etc. needed in Phase 2+ |
| Fastify | Express | Express is 2-3x slower, has no built-in TypeScript types, requires manual logger setup |
| Drizzle ORM | Knex | Knex lacks native TypeScript inference; requires type annotations everywhere; less ergonomic in 2025 TypeScript projects |
| Drizzle ORM | Prisma | Prisma's query engine binary adds deployment complexity; no SQLite trigger support in schema; overkill for single-file SQLite |
| better-sqlite3 | node:sqlite (Node 22 built-in) | Node.js built-in SQLite API is experimental as of Node 22; no production track record |
| nginx:alpine (frontend) | backend serves static | nginx is ~10MB, highly optimized for static files, separates concerns cleanly; backend serving static files couples deployment unnecessarily |

**Installation (backend):**
```bash
npm install fastify better-sqlite3 drizzle-orm js-yaml pino
npm install -D typescript @types/node @types/better-sqlite3 drizzle-kit tsx pino-pretty
```

**Installation (frontend):**
```bash
npm create vite@latest frontend -- --template react-ts
npm install tailwindcss @tailwindcss/vite
npx shadcn@latest init
```

---

## Architecture Patterns

### Recommended Project Structure

```
gitlab-helper/
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   ├── index.ts        # Load config.yaml + secrets at startup
│   │   │   └── schema.ts       # Zod/TypeScript type for config.yaml
│   │   ├── db/
│   │   │   ├── index.ts        # Database singleton (better-sqlite3 + WAL pragma)
│   │   │   ├── schema.ts       # Drizzle table definitions
│   │   │   └── migrations/     # Generated SQL files (editable for triggers)
│   │   ├── plugins/            # Fastify plugins (db, config, etc.)
│   │   ├── routes/             # Route handlers (empty in Phase 1)
│   │   └── server.ts           # Fastify app factory
│   ├── Dockerfile
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── src/
│   │   ├── components/ui/      # shadcn/ui components (added per-use)
│   │   └── main.tsx
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── package.json
│   └── tsconfig.json
├── docker-compose.yml
├── .env.example                # Documents required env vars
├── config.yaml.example         # Template for bootstrap config
└── data/                       # gitignored; SQLite file lives here in dev
```

### Pattern 1: Docker Compose File-Based Secrets

**What:** Token stored in a plain text file (e.g. `./secrets/gitlab_token`), referenced in compose `secrets:` block. Mounted read-only at `/run/secrets/gitlab_token` inside the container. Never set as an environment variable.

**When to use:** Any value that must not appear in `docker inspect`, `env`, or log output.

**Example:**
```yaml
# docker-compose.yml
services:
  backend:
    build: ./backend
    secrets:
      - gitlab_token
    volumes:
      - ./config.yaml:/app/config.yaml:ro
      - sqlite_data:/app/data
    env_file: .env          # Only non-sensitive config here

secrets:
  gitlab_token:
    file: ./secrets/gitlab_token   # This file in .gitignore

volumes:
  sqlite_data:
```

```typescript
// backend/src/config/index.ts
import fs from 'fs';

export function loadGitLabToken(): string {
  const secretPath = '/run/secrets/gitlab_token';
  const envPath = process.env.GITLAB_TOKEN_FILE;
  const path = envPath ?? secretPath;
  try {
    return fs.readFileSync(path, 'utf-8').trim(); // .trim() is mandatory — file ends with newline
  } catch {
    throw new Error(`GitLab token not found at ${path}. Ensure Docker secret is mounted.`);
  }
}
```

Source: [Docker Docs — Secrets in Compose](https://docs.docker.com/compose/how-tos/use-secrets/)

### Pattern 2: SQLite WAL Mode Initialization

**What:** Open the database and immediately set WAL mode and foreign key enforcement before any other operation.

**When to use:** Always. This must happen before the first query, ideally in the database module's init function.

**Example:**
```typescript
// backend/src/db/index.ts
import Database from 'better-sqlite3';
import path from 'path';

let db: Database.Database;

export function getDb(): Database.Database {
  if (!db) {
    const dbPath = process.env.SQLITE_PATH ?? path.join(process.cwd(), 'data', 'app.db');
    db = new Database(dbPath);
    db.pragma('journal_mode = WAL');   // Must be first pragma
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');  // Prevents SQLITE_BUSY on concurrent writes
  }
  return db;
}
```

Source: [better-sqlite3 performance docs](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/performance.md)

### Pattern 3: Append-Only Audit Log via SQLite Triggers

**What:** BEFORE UPDATE and BEFORE DELETE triggers that call `RAISE(ABORT, message)`, returning `SQLITE_CONSTRAINT` to the caller. This is enforced at the schema level, not application code.

**When to use:** Audit log table — any attempt to mutate a historical record must be rejected.

**Example (manual SQL migration file):**
```sql
-- backend/src/db/migrations/0001_audit_log.sql

CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  user_id     INTEGER,
  action      TEXT    NOT NULL,
  detail      TEXT
);

CREATE TRIGGER audit_log_no_update
BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only: updates are not permitted');
END;

CREATE TRIGGER audit_log_no_delete
BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only: deletes are not permitted');
END;
```

Source: [SQLite CREATE TRIGGER docs](https://sqlite.org/lang_createtrigger.html)

**Critical note:** Drizzle Kit does NOT generate trigger DDL from schema definitions — triggers must be added manually to the generated SQL migration file before running. This is documented behavior; Drizzle Kit migration files are plain SQL and fully editable.

### Pattern 4: Fastify Server Factory (TypeScript)

**What:** Export an async factory function rather than a module-level singleton — enables clean test setup and teardown.

**Example:**
```typescript
// backend/src/server.ts
import Fastify, { FastifyInstance } from 'fastify';

export async function buildServer(): Promise<FastifyInstance> {
  const fastify = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
      // Redact sensitive fields so token never appears in logs
      redact: ['req.headers.authorization', 'req.body.password'],
    },
  });

  // Register plugins
  await fastify.register(import('./plugins/db.js'));
  await fastify.register(import('./plugins/config.js'));

  return fastify;
}
```

Source: [Fastify TypeScript docs](https://fastify.dev/docs/latest/Reference/TypeScript/)

### Pattern 5: Multi-Stage Frontend Dockerfile

**What:** Node build stage produces static assets; nginx:alpine stage serves them. Final image has no Node.js or npm.

**Example:**
```dockerfile
# frontend/Dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine AS runtime
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

```nginx
# frontend/nginx.conf
server {
    listen 80;
    root /usr/share/nginx/html;
    index index.html;

    # SPA routing — all routes fall back to index.html
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Proxy API calls to backend container
    location /api/ {
        proxy_pass http://backend:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

Source: [Docker — Dockerize React App](https://www.docker.com/blog/how-to-dockerize-react-app/)

### Anti-Patterns to Avoid

- **Token in environment variable:** `GITLAB_TOKEN=abc123` in `.env` or compose `environment:` block — visible in `docker inspect` output and process env dumps. Use file-based secrets instead.
- **Token in compose YAML:** Hard-coded or interpolated token in `docker-compose.yml` — committed to git. Never acceptable.
- **WAL mode set after first query:** Setting `journal_mode = WAL` after transactions have begun can fail silently or produce unexpected behavior. Set it immediately after `new Database()`.
- **`pino-pretty` in production Dockerfile:** Adds ~15% overhead and defeats structured log collection. Only install as devDependency; never add to production image.
- **Drizzle `push` in production:** `drizzle-kit push` directly mutates the database without migration history. Use `generate` + `migrate` for all environments.
- **`busyTimeout` not set:** Without it, concurrent writes under load will throw `SQLITE_BUSY` immediately. Set `busy_timeout = 5000` (5 seconds) as a pragma.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| SQL query building with TypeScript types | Custom query builder | `drizzle-orm` | Type inference, SQL injection prevention, migration tracking |
| SQLite connection management | Custom singleton with WAL logic | `better-sqlite3` + documented pragma sequence | Thread-safety caveats, WAL checkpoint starvation edge cases |
| Config file parsing | Custom YAML parser | `js-yaml` | Handles YAML edge cases (anchors, multi-line strings, type coercion) |
| Log redaction of secrets | Custom logger wrapper | Pino `redact` option | Pino redaction is path-based, handles nested objects, runs before serialization |
| Container secret injection | Custom vault / env encryption | Docker Compose `secrets:` block | Zero-code solution, works identically in Swarm and Compose v2 |

**Key insight:** SQLite triggers for append-only enforcement are not a hand-roll — they are the correct SQLite primitive for schema-level immutability. Application-layer enforcement (checking in code before INSERT) is insufficient because it can be bypassed by direct DB access.

---

## Common Pitfalls

### Pitfall 1: Token Appearing in Logs

**What goes wrong:** Fastify/pino logs request bodies and headers by default. If the GitLab token is accidentally passed as a header or in the request body (even in an internal route), it appears in structured logs.

**Why it happens:** Pino serializes the full `req` object unless configured otherwise.

**How to avoid:** Set `redact` option in Fastify logger config:
```typescript
const fastify = Fastify({
  logger: {
    redact: ['req.headers.authorization', 'req.headers["x-gitlab-token"]', 'req.body.token'],
  }
});
```

**Warning signs:** Log output includes `"authorization"` or `"token"` keys with non-`[Redacted]` values.

### Pitfall 2: `SQLITE_BUSY` Under Concurrent Load

**What goes wrong:** Multiple simultaneous write requests throw `SQLITE_BUSY` errors, crashing routes.

**Why it happens:** SQLite's default timeout for acquiring a write lock is 0ms — it fails immediately if another write is in progress.

**How to avoid:** Set `busy_timeout` pragma immediately after opening the database:
```typescript
db.pragma('busy_timeout = 5000'); // Wait up to 5 seconds for write lock
```

**Warning signs:** `SqliteError: database is locked` errors in logs under load.

### Pitfall 3: Drizzle Trigger DDL Lost on Regenerate

**What goes wrong:** Developer runs `drizzle-kit generate` again after schema change, and the manually-added trigger DDL is NOT included in the new migration file. The old trigger file still exists but a new migration file without triggers is generated.

**Why it happens:** Drizzle Kit snapshots only know about table definitions, not custom DDL. Manually-added SQL is invisible to it.

**How to avoid:** Triggers should be in their own dedicated migration file (e.g. `0001_audit_triggers.sql`). Never edit Drizzle-generated files — only create separate files for custom DDL. Verify triggers exist at startup with a check query.

**Warning signs:** `audit_log_no_update` trigger missing from `sqlite_master` after a fresh deployment.

### Pitfall 4: Vite Environment Variables in SPA Exposed to Client

**What goes wrong:** Developer puts `VITE_GITLAB_TOKEN=abc` in `.env` for convenience. Vite inlines all `VITE_*` variables into the built JavaScript bundle, which is publicly served.

**Why it happens:** Vite's design — `VITE_*` prefix signals "this is safe for the client."

**How to avoid:** Never prefix sensitive values with `VITE_`. The frontend should never know the GitLab token. All GitLab API calls go through the backend proxy.

**Warning signs:** Token appears in browser DevTools → Sources → the compiled `assets/index-*.js` file.

### Pitfall 5: Docker Compose Secrets Not Available Outside Swarm (Misconception)

**What goes wrong:** Developer reads Docker Secrets documentation and concludes file-based secrets only work in Swarm mode.

**Why it happens:** Older Docker documentation conflated Swarm secrets (encrypted at rest) with Compose secrets (file mounts). The distinction is real but Compose v2 fully supports file-based secrets without Swarm.

**How to avoid:** Use the `file:` syntax in the top-level `secrets:` block. This works with plain `docker compose up` on Docker Desktop, Docker Engine, and any OCI-compatible runtime.

**Warning signs:** Confusion between `docker secret create` (Swarm CLI) vs `secrets: file:` in compose YAML (Compose v2, no Swarm required).

---

## Code Examples

Verified patterns from official sources:

### Drizzle Schema Definition (SQLite)

```typescript
// backend/src/db/schema.ts
// Source: https://orm.drizzle.team/docs/get-started-sqlite
import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const auditLog = sqliteTable('audit_log', {
  id:         integer('id').primaryKey({ autoIncrement: true }),
  occurredAt: text('occurred_at').notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  userId:     integer('user_id'),
  action:     text('action').notNull(),
  detail:     text('detail'),
});
```

Note: The append-only triggers are NOT expressible in Drizzle schema — they go in a separate manual migration file alongside the Drizzle-generated one.

### Drizzle Database Initialization

```typescript
// backend/src/db/index.ts
// Source: https://orm.drizzle.team/docs/get-started-sqlite
import { drizzle } from 'drizzle-orm/better-sqlite3';
import Database from 'better-sqlite3';
import * as schema from './schema.js';

const sqlite = new Database(process.env.SQLITE_PATH ?? 'data/app.db');
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('busy_timeout = 5000');

export const db = drizzle({ client: sqlite, schema });
```

### config.yaml Structure

```yaml
# config.yaml.example
# Bootstrap configuration — copy to config.yaml and customize.
# Sensitive values (GitLab token) go in ./secrets/gitlab_token, NOT here.

app:
  base_url: "http://localhost:3000"
  log_level: "info"

admin:
  username: "admin"
  # Password set on first run; forced change on next login

ldap:
  enabled: false
  url: "ldap://your-ldap-server:389"
  bind_dn: "cn=reader,dc=example,dc=com"
  bind_password: ""        # Can be set here or in a Docker secret
  search_base: "dc=example,dc=com"
  search_filter: "(uid={{username}})"

self_registration:
  enabled: true
```

### .env.example

```bash
# .env.example — copy to .env, fill in values, never commit .env
# Sensitive secrets go in ./secrets/ directory (gitignored), not here.

# Database path inside container
SQLITE_PATH=/app/data/app.db

# Log level: trace | debug | info | warn | error
LOG_LEVEL=info

# Port the backend listens on inside the container
PORT=3000
```

### Trigger Startup Verification

```typescript
// backend/src/db/verify.ts — call at startup to catch missing triggers
import { getDb } from './index.js';

export function verifyAppendOnlyTriggers(): void {
  const db = getDb();
  const triggers = db.prepare(
    `SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='audit_log'`
  ).all() as Array<{ name: string }>;

  const names = triggers.map(t => t.name);
  if (!names.includes('audit_log_no_update') || !names.includes('audit_log_no_delete')) {
    throw new Error(
      'audit_log append-only triggers are missing. Run migrations before starting the server.'
    );
  }
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Express + body-parser + manual TS types | Fastify v5 with native TypeScript generics | Fastify v5 (2024) | No `@types/express` patching; route types infer automatically |
| Tailwind v3 PostCSS plugin | Tailwind v4 `@tailwindcss/vite` plugin | Tailwind v4 (2024) | No `tailwind.config.js` needed; config in CSS |
| `knex` + `tsd` for typed queries | `drizzle-orm` with inferred TypeScript types | 2023-2024 | Schema = single source of truth for DB + types |
| `node-sqlite3` (async callback) | `better-sqlite3` (synchronous) | ~2019 but now dominant | Simpler code, easier transactions, ~2x faster |
| Docker environment variable for secrets | Docker Compose file-based secrets | Compose v2 (stable) | Token not in `docker inspect` output or process env |

**Deprecated/outdated:**
- `webpack` for frontend bundling: Replaced by Vite in all modern React setups
- `node-sqlite3` / `sqlite3` npm package: Async API with callback hell; `better-sqlite3` is preferred for server apps
- Tailwind `tailwind.config.js` with PostCSS: Still works in v3 but v4 removes it

---

## Open Questions

1. **Shared TypeScript types between backend and frontend**
   - What we know: Two options — a `shared/` package in monorepo style (needs npm workspaces), or independent type definitions in each app
   - What's unclear: Whether Phase 2+ will need enough shared types to justify the workspace overhead
   - Recommendation: Start with independent types in Phase 1. Phase 2 introduces auth types that touch both sides — revisit then. Avoid premature monorepo complexity.

2. **`config.yaml` validation library**
   - What we know: `js-yaml` parses YAML but doesn't validate shape
   - What's unclear: Whether to add `zod` for runtime config validation in Phase 1 or defer
   - Recommendation: Add `zod` schema for `config.yaml` in Phase 1. Invalid config caught at startup is far better than a crash in Phase 2's LDAP plugin. `zod` will be needed anyway for Phase 2 request validation.

3. **Backend Dockerfile — Node.js version**
   - What we know: `node:22-alpine` is LTS as of 2026-03 (Node 22 LTS until April 2027)
   - What's unclear: Whether `better-sqlite3` native addon compilation works on Alpine without additional build tools
   - Recommendation: Add `RUN apk add --no-cache python3 make g++` to backend Dockerfile build stage — `better-sqlite3` requires node-gyp for native compilation. Final runtime stage can be `node:22-alpine` without build tools (multi-stage build).

---

## Sources

### Primary (HIGH confidence)

- [Docker Docs — Secrets in Compose](https://docs.docker.com/compose/how-tos/use-secrets/) — file-based secrets structure, `/run/secrets/` mount path
- [Fastify TypeScript Reference](https://fastify.dev/docs/latest/Reference/TypeScript/) — import patterns, generic types, plugin system, `redact` config
- [better-sqlite3 performance.md](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/performance.md) — WAL pragma, synchronous setting, checkpoint caveats
- [SQLite CREATE TRIGGER docs](https://sqlite.org/lang_createtrigger.html) — RAISE(ABORT) pattern, BEFORE trigger behavior, SQLITE_CONSTRAINT return code
- [Drizzle ORM — Get Started SQLite](https://orm.drizzle.team/docs/get-started-sqlite) — driver init, schema definition, better-sqlite3 client pattern
- [Drizzle ORM — Migrations](https://orm.drizzle.team/docs/migrations) — generate/migrate workflow, confirmed triggers require manual SQL addition
- [shadcn/ui — Vite Installation](https://ui.shadcn.com/docs/installation/vite) — complete Tailwind v4 + shadcn setup steps

### Secondary (MEDIUM confidence)

- [Better Stack — Pino Guide](https://betterstack.com/community/guides/logging/how-to-install-setup-and-use-pino-to-log-node-js-applications/) — verified against Fastify logging docs; pino-pretty dev-only guidance
- [Docker — Dockerize React App](https://www.docker.com/blog/how-to-dockerize-react-app/) — multi-stage nginx Dockerfile pattern, official Docker blog
- [Fastify.dev benchmarks](https://fastify.dev/benchmarks/) — Fastify performance claims (official source)

### Tertiary (LOW confidence)

- [Medium — Fastify vs Hono comparison](https://medium.com/@arifdewi/fastify-vs-express-vs-hono-choosing-the-right-node-js-framework-for-your-project-da629adebd4e) — framework tradeoff analysis; single author, not verified against benchmarks independently
- [DEV Community — Drizzle ORM vs Knex](https://dev.to/rayenmabrouk/why-we-ditched-drizzle-knex-in-favor-of-kyselys-querybuilder-2lgo) — real-world migration story; single source

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — verified against official package docs and official Fastify/Drizzle/shadcn/Docker documentation
- Architecture: HIGH — patterns derived directly from official docs with code examples
- Pitfalls: HIGH for WAL/token exposure (verified by official docs); MEDIUM for Drizzle trigger DDL loss (verified by Drizzle migration docs + community gist)

**Research date:** 2026-03-01
**Valid until:** 2026-04-01 (stable libraries; Tailwind v4 and Drizzle are actively evolving but breaking changes unlikely in 30 days)
