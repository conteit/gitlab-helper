# Stack Research

**Domain:** Secure pipeline proxy dashboard (Node.js + React + SQLite, LDAP auth, real-time SSE, Docker Compose)
**Researched:** 2026-03-01
**Confidence:** HIGH (most recommendations verified with official docs or multiple authoritative sources)

---

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| Node.js | 22 LTS (22.x) | Runtime | Active LTS until April 2027; required by Fastify v5; Vite 6 also requires Node 22.12+. Node 20 EOL is 2026 — skip it. |
| Fastify | 5.7.x | HTTP server framework | ~3-5x throughput advantage over Express; native TypeScript; first-class plugin system for auth, CORS, helmet, rate-limit; built-in JSON schema validation via Ajv; Pino logger included. v5 stable since Oct 2024. |
| React | 19.x | Frontend UI framework | Required by latest shadcn/ui + Vite 6 setup; project decision already made; React 19's concurrent features help dashboard responsiveness. |
| Vite | 6.x | Frontend build tool | Standard for React 19 SPAs in 2025; uses esbuild/Rollup; dev server HMR is instant; `vite-plugin-pwa` for PWA support; SWC plugin (`@vitejs/plugin-react-swc`) replaces Babel for faster builds. |
| TypeScript | 5.x | Type safety across frontend + backend | Fastify v5 is built in TypeScript; shadcn/ui generates typed components; TanStack Router requires TypeScript for its killer feature (type-safe routes). Use for both `backend/` and `frontend/`. |
| SQLite (better-sqlite3) | 12.6.x | Application database | Synchronous API is 11-24x faster than async node-sqlite3 wrappers in benchmarks; v12.6.2 released Jan 2026; 176k dependent projects; ideal for single-VM SQLite use. |
| Docker Compose | v2.x | Container orchestration | Project constraint. Two services: `backend` (Node/Fastify) + `frontend` (Nginx serving Vite build). No Kubernetes overhead needed for a single-VM deployment with 15-50 users. |

### Supporting Libraries — Backend

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `ldapts` | 8.1.x | LDAP/AD bind + search for user authentication | Required for LDAP login. ldapjs was **decommissioned May 2024** and receives no security patches — do not use it. ldapts is TypeScript-first, promise/async-await API, last released Dec 2025. |
| `@gitbeaker/rest` | latest (^40.x) | GitLab API client | Official GitLab-recommended SDK; `@gitbeaker/node` is deprecated (last published 3 years ago). `@gitbeaker/rest` uses native fetch, works in Node.js 22, covers all GitLab APIs through v16.5+, 593k weekly downloads. Use to trigger pipelines and play manual jobs server-side. |
| `@fastify/session` | ^11.x | Server-side session management | Session cookies (httpOnly, secure, sameSite=strict) are more appropriate than JWTs for this app — sessions can be instantly invalidated on logout/admin revoke, which matters for audit-sensitive pipelines. Store in SQLite. |
| `@fastify/cookie` | ^11.x | Cookie parsing (required by @fastify/session) | Peer dependency of @fastify/session. |
| `fastify-session-better-sqlite3-store` | ^1.x | Session store backed by better-sqlite3 | Keeps sessions in the same SQLite DB file as app data; no Redis needed for 15-50 users; avoids MemoryStore memory leak in production. Verify maintenance status before use — if stale, implement a thin custom store using better-sqlite3 directly (50 lines). |
| `@fastify/cors` | 11.1.x | CORS headers | Required when frontend and backend are on different origins during dev; configure to same-origin in production. |
| `@fastify/helmet` | 13.0.x | HTTP security headers | Applies CSP, X-Frame-Options, HSTS, etc. One-line registration. |
| `@fastify/rate-limit` | 10.3.x | Login brute-force protection | Apply to `/auth/login` route; in-memory store sufficient for single-instance single-VM deployment. |
| `zod` | 4.x | Runtime schema validation | Zod 4 stable; 2kb gzipped; use for validating API request bodies and config inputs in the backend. Fastify has built-in Ajv validation via schemas, but Zod gives richer error messages and can be shared with frontend. Choose one approach and be consistent — recommend Zod for shared schemas, Fastify JSON Schema for Ajv-optimized route schemas. |
| `pino` | ^9.x | Structured JSON logging | Included in Fastify by default (Fastify uses Pino internally). Use `pino` directly for audit log writes to SQLite; Pino is 5-10x faster than Winston. Audit trail records go to SQLite; application logs go to stdout (captured by Docker). |
| `bcrypt` | ^5.x | Password hashing for local accounts | Industry standard for password hashing; use 12 rounds in production. Do not use MD5/SHA for passwords. |
| `dotenv` | ^16.x | Environment variable loading | Load `.env` in dev; in Docker Compose use `environment:` block. Never commit secrets. |

### Supporting Libraries — Frontend

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `@tanstack/react-query` | v5.x | Server state, caching, background sync | Best-in-class for managing async data in React. Use for all API calls (action list, audit log, user list). Handles loading/error states, retries, and cache invalidation out of the box. |
| `@tanstack/react-router` | v1.x | Type-safe client-side routing | Type-safe route params and search params — the primary advantage over React Router v7 (which requires framework mode for equivalent type safety). Integrates tightly with TanStack Query. Use for the SPA routing (dashboard, admin, login). |
| `shadcn/ui` | latest (CLI-based) | UI component library | Copy-paste components built on Radix UI + Tailwind CSS; no dependency lock-in; supports Tailwind v4; excellent for accessible dashboards. Init with `npx shadcn@latest init`. |
| `tailwindcss` | v4.x | Utility-first CSS | shadcn/ui now targets Tailwind v4 by default for new projects; CSS-first config (no `tailwind.config.js`). |
| `vite-plugin-pwa` | 1.2.x | Service worker + PWA manifest generation | Zero-config PWA via Workbox; provides offline shell, installability, manifest. Use `generateSW` strategy (simpler than `injectManifest` for this use case). |
| `react-hook-form` | ^7.x | Form state management | Required for login form, admin config forms; integrates well with Zod for validation via `@hookform/resolvers`. |
| `@hookform/resolvers` | ^3.x | Zod adapter for react-hook-form | Connects Zod schemas to react-hook-form for consistent validation rules. |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| `vitest` | Unit/integration testing for both backend and frontend | Same config as Vite; no Jest config overhead; fast; supports TypeScript natively. Use for backend route handlers and frontend component tests. |
| `@testing-library/react` | React component testing | Pairs with vitest for frontend tests. |
| `supertest` | HTTP integration tests for Fastify | Test routes end-to-end without starting a real server. |
| `tsx` | TypeScript execution for Node.js scripts and dev | Replaces `ts-node`; uses esbuild under the hood; faster startup. Use `tsx watch` for backend dev reloading. |
| `eslint` + `@typescript-eslint` | Linting | TypeScript-aware linting. |
| `prettier` | Code formatting | Consistent style across frontend and backend. |

---

## Installation

```bash
# --- Backend ---
npm install fastify @fastify/session @fastify/cookie @fastify/cors @fastify/helmet @fastify/rate-limit
npm install better-sqlite3 ldapts @gitbeaker/rest zod bcrypt dotenv pino
npm install fastify-session-better-sqlite3-store

# --- Frontend (in frontend/) ---
npm create vite@latest . -- --template react-swc-ts
npm install @tanstack/react-query @tanstack/react-router
npm install react-hook-form @hookform/resolvers zod
npm install -D vite-plugin-pwa tailwindcss

# shadcn/ui — run after tailwind is configured
npx shadcn@latest init

# --- Dev dependencies (backend) ---
npm install -D vitest supertest tsx typescript @typescript-eslint/parser @typescript-eslint/eslint-plugin eslint prettier

# --- Dev dependencies (frontend) ---
npm install -D vitest @testing-library/react @testing-library/jest-dom eslint prettier
```

---

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| Fastify 5 | Express 4/5 | If the team has deep Express experience and the project timeline is very tight. Express's ecosystem is larger for middleware, but Fastify's plugin equivalents exist for everything needed here. |
| `ldapts` | `ldap-authentication` (npm) | `ldap-authentication` is a convenience wrapper around `ldapjs` — avoid because ldapjs is decommissioned. `ldapts` gives you full control over the bind/search flow needed for AD. |
| `@gitbeaker/rest` | Raw `fetch` to GitLab API | Only if gitbeaker's abstraction causes issues (API coverage gaps, typing problems). Raw fetch gives maximum control but requires manually implementing retry, pagination, and error handling. |
| `@fastify/session` (server sessions) | `@fastify/jwt` with HTTP-only cookie | JWTs cannot be invalidated server-side without a blocklist (which adds complexity). For a dashboard where admin needs to revoke access immediately, server sessions with SQLite store are simpler and more correct. |
| `better-sqlite3` | `node:sqlite` (Node 22 built-in) | Node 22's built-in SQLite module is still experimental (flagged as `--experimental-sqlite` in Node 22). better-sqlite3 is stable, battle-tested, and has a synchronous API. Revisit in Node 24 LTS cycle. |
| `shadcn/ui` + Tailwind | Material UI (MUI) | MUI adds a larger bundle and enforces Material Design aesthetics. shadcn/ui gives full component ownership and matches the "copy-paste into your codebase" ethos — no fighting the library. |
| `TanStack Router` | React Router v7 | React Router v7 is fine in SPA library mode, but its type safety only activates in framework mode (Remix-like). TanStack Router's type safety works in plain Vite SPA mode, which is this project's setup. |
| `vitest` | Jest | Jest requires a transformer for TypeScript + ESM; vitest uses the same Vite config as the project and starts faster. No reason to use Jest for a greenfield project in 2025. |

---

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| `ldapjs` | **Decommissioned May 2024** — no security patches, no updates | `ldapts` |
| `@gitbeaker/node` | Deprecated; last published 3 years ago | `@gitbeaker/rest` |
| `node-sqlite3` (sqlite3 npm) | Async wrapper with callback API; 11-24x slower than better-sqlite3 in benchmarks | `better-sqlite3` |
| `node:sqlite` (built-in) | Still experimental in Node 22 (`--experimental-sqlite` flag required) | `better-sqlite3` (revisit for Node 24 LTS) |
| `winston` | 5-10x slower than Pino; JSON output requires extra config; Fastify already bundles Pino | `pino` (already included with Fastify) |
| MemoryStore (default @fastify/session store) | Leaks memory in production; not persistent across restarts | `fastify-session-better-sqlite3-store` or custom better-sqlite3 store |
| `passport.js` | Heavy abstraction for a simple local + LDAP auth flow; adds indirection and debugging complexity | Implement auth directly with `ldapts` + `bcrypt` + `@fastify/session` (~100 lines, fully transparent) |
| `sequelize` or `typeorm` | ORM overhead is unnecessary for SQLite at this scale; adds complexity and migration tooling with little benefit over raw better-sqlite3 queries | `better-sqlite3` with raw SQL + a simple migration script |
| `socket.io` | WebSocket overhead is unnecessary when SSE covers the one-way server→client pipeline status updates; SSE works over HTTP/1.1, traverses proxies without upgrade headers, and auto-reconnects natively | Native SSE (`text/event-stream` response with Fastify) |

---

## Stack Patterns by Variant

**For the SSE real-time pipeline status stream:**
- Implement as a Fastify route returning `Content-Type: text/event-stream`
- The route polls GitLab API on a server-side interval (or on-demand) and pushes `data:` events
- Client subscribes via `EventSource` — no library needed on the frontend; TanStack Query does not handle raw SSE; use `EventSource` directly with React `useEffect` and update local state
- Do NOT use socket.io or a WebSocket for this — one-way updates don't need bidirectional channels

**For session management with SQLite:**
- Register `@fastify/cookie` then `@fastify/session` with `fastify-session-better-sqlite3-store`
- If the session store package is unmaintained, write a thin custom store: better-sqlite3's synchronous API makes this ~50 lines
- Cookie config: `httpOnly: true`, `secure: true` (HTTPS in prod), `sameSite: 'strict'`, `maxAge: 8h`

**For LDAP authentication flow:**
- Bind to AD with a service account (from env vars), then search for the user DN by `sAMAccountName` or `userPrincipalName`
- Re-bind with the user's DN and their provided password to verify credentials
- On success, create a session record; never store the AD password server-side
- Fall through to local DB lookup if LDAP bind fails with "no such user" (allows local-only admin accounts)

**For GitLab API proxying:**
- All GitLab API calls happen server-side using `@gitbeaker/rest` with the super-user token from env
- Never expose the token to the frontend; the frontend calls your API, your API calls GitLab
- Cache GitLab project/pipeline metadata in SQLite to reduce API calls (pipelines list, last known status)
- For triggering: `Pipelines.trigger()` for scheduled pipelines; `Jobs.play()` for manual jobs

---

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| `fastify@5.x` | `Node.js >= 20` | Fastify v5 dropped Node 18 support |
| `vite@6.x` | `Node.js >= 20.19 or 22.12` | Check exact minor version if on Node 20 |
| `vite-plugin-pwa@1.x` | `vite@5 or vite@6` | Requires Vite >= 5; uses Workbox v7 internally |
| `shadcn/ui` (latest CLI) | `React 19`, `tailwindcss@4.x` | New installs default to React 19 + Tailwind v4 |
| `@tanstack/react-router@1.x` | `React >= 18` | Works with React 19 |
| `@tanstack/react-query@5.x` | `React >= 18` | Works with React 19 |
| `better-sqlite3@12.x` | `Node.js >= 14.21.1` | Prebuilt binaries for Node 22 LTS available |
| `ldapts@8.x` | `Node.js >= 18` | ES modules; last released Dec 2025 |

---

## Sources

- Fastify v5 release: https://openjsf.org/blog/fastifys-growth-and-success (HIGH confidence — official OpenJS Foundation blog)
- Fastify v5 latest 5.7.4: https://releasebot.io/updates/fastify (MEDIUM confidence — tracks npm releases)
- better-sqlite3 v12.6.2: https://github.com/WiseLibs/better-sqlite3 (HIGH confidence — official GitHub)
- ldapts decommissioning of ldapjs: https://npm-compare.com/ldapjs,ldapts (MEDIUM confidence — multiple sources confirm ldapjs decommissioned May 2024)
- @gitbeaker/rest as successor: https://www.npmjs.com/package/@gitbeaker/node (MEDIUM confidence — npm page states @gitbeaker/node is deprecated)
- Node.js 22 LTS recommendation: https://nodejs.org/en/about/previous-releases (HIGH confidence — official Node.js site)
- Vite 6 Node requirements: https://vite.dev/guide/ (HIGH confidence — official Vite docs)
- shadcn/ui Tailwind v4 support: https://ui.shadcn.com/docs/tailwind-v4 (HIGH confidence — official shadcn/ui docs)
- vite-plugin-pwa v1.2.0: https://github.com/vite-pwa/vite-plugin-pwa/releases (HIGH confidence — official GitHub releases)
- Zod 4 stable: https://zod.dev/ (HIGH confidence — official Zod docs)
- @fastify/session + better-sqlite3 store: https://github.com/mrdcvlsc/fastify-session-better-sqlite3-store (LOW confidence — small community package, verify maintenance)
- TanStack Router vs React Router 2025: https://betterstack.com/community/comparisons/tanstack-router-vs-react-router/ (MEDIUM confidence — well-researched comparison article)
- SSE comeback 2025: https://portalzine.de/sses-glorious-comeback-why-2025-is-the-year-of-server-sent-events/ (MEDIUM confidence — corroborated by multiple sources)
- Pino logging: https://betterstack.com/community/guides/logging/how-to-install-setup-and-use-pino-to-log-node-js-applications/ (HIGH confidence — Fastify docs also confirm Pino as built-in logger)

---

*Stack research for: GitLab pipeline proxy dashboard*
*Researched: 2026-03-01*
