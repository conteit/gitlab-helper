# Phase 2: Auth and User Lifecycle - Context

**Gathered:** 2026-03-01
**Status:** Ready for planning

<domain>
## Phase Boundary

Every user can authenticate (local or LDAP) and access only what they should. Local and LDAP credentials work, password flows are complete, and new users arrive with zero permissions until an admin grants them. Self-registration is configurable. Admin bootstrap happens automatically on first startup.

</domain>

<decisions>
## Implementation Decisions

### Session Management
- Server-side sessions stored in SQLite (Fastify session plugin + SQLite store)
- Session duration configurable via config.yaml, default 2 hours
- Sliding expiry — timer resets on each request, expires after configured duration of inactivity
- On session expiry: API returns 401, frontend redirects to login page
- Multiple concurrent sessions allowed (user can be logged in from multiple devices)
- All sessions invalidated when admin resets a user's password

### Login Experience
- Single login form — backend auto-detects auth source (tries local first, then LDAP if enabled)
- Generic error messages: "Invalid username or password" — no account enumeration
- After successful login, redirect to the page the user originally tried to access (not always dashboard)
- "Don't have an account? Register" link shown on login page when self-registration is enabled in config

### Self-Registration
- Registration form collects username + password only (no email, no display name)
- Username rules: alphanumeric + dots + hyphens, minimum 3 characters, case-insensitive
- After registration: auto-login and redirect to dashboard (empty state — zero permissions)
- Registration recorded in audit log; no push notification to admin (notifications are v2)

### Password Policy & Flows
- Password complexity rules configurable via config.yaml (admin defines min length, complexity requirements)
- Admin password reset offers two modes: generate random password (shown once in UI) OR admin sets the password manually — admin chooses on the spot
- Forced password change uses a full-page interstitial: "You must change your password before continuing." No access to any other page until done
- "Change password" option lives in the user dropdown menu in the top nav
- Password change option hidden for LDAP users (they authenticate via LDAP, not the app)

### Admin Bootstrap
- On first startup, if admin.username from config doesn't exist in DB, auto-create the account with a random password printed to the server log once
- Admin is forced to change password on first login (uses the same must_change_password flow)
- Config-declared admin.username is protected: cannot be demoted or deleted via the UI — ensures recovery path always exists
- If admin.username changes in config, new admin is created and old admin.username account is demoted (loses admin flag)

### LDAP Account Handling
- On first LDAP login, auto-create local account storing: username + display name (from LDAP cn/displayName attribute) + auth_source='ldap'
- LDAP attribute used for username is configurable in config.yaml (sAMAccountName, uid, mail, etc.)
- LDAP users cannot change password in the app — option is hidden entirely
- If LDAP is disabled in config after LDAP users exist: accounts remain in DB but login fails. Re-enable LDAP to restore access. No data loss.

### Zero-Permissions UX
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

</decisions>

<specifics>
## Specific Ideas

- Auto-detect auth source on single form: try local first, then LDAP — user never needs to choose
- Admin bootstrap password printed to server log matches patterns like Docker first-run credentials
- Display name from LDAP adds a human touch without requiring local users to set one

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `backend/src/db/schema.ts`: Users table with username, password_hash, is_admin, must_change_password, auth_source columns — ready for auth
- `backend/src/config/schema.ts`: LDAP config (url, bind_dn, bind_password, search_base, search_filter) and self_registration.enabled toggle already defined
- `backend/src/server.ts`: Fastify server with logger redaction for authorization headers and password fields
- Drizzle ORM with SQLite/WAL — session store can use the same DB

### Established Patterns
- Zod schemas for config validation — password policy config should follow same pattern
- Drizzle migrations in `backend/src/db/migrations/` — new tables (sessions) use same migration approach
- Fastify plugin registration pattern — auth middleware registers as a Fastify plugin

### Integration Points
- Users table needs display_name column added for LDAP display names
- Config schema needs session duration and password policy fields added
- LDAP config needs username_attribute field added for configurable mapping
- Server needs session middleware registered before route handlers
- Frontend needs auth context provider, login/register pages, and protected route wrapper
- Frontend needs user dropdown component in layout header

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 02-auth-and-user-lifecycle*
*Context gathered: 2026-03-01*
