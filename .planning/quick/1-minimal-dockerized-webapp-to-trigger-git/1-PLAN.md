---
phase: quick-1
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - docker-compose.yml
  - backend/Dockerfile
  - backend/package.json
  - backend/server.js
  - backend/config.yaml
  - backend/audit.js
  - backend/auth.js
  - frontend/Dockerfile
  - frontend/nginx.conf
  - frontend/public/index.html
  - frontend/public/app.js
  - frontend/public/manifest.json
  - frontend/public/sw.js
  - frontend/public/style.css
  - .env.example
autonomous: true
requirements: [QUICK-1]

must_haves:
  truths:
    - "User can log in with credentials defined in config.yaml"
    - "Authenticated user sees available GitLab pipeline actions as buttons"
    - "Clicking an action button triggers the GitLab pipeline via super user token"
    - "Pipeline status is shown per action (running/idle)"
    - "All triggered actions are audit logged with user, action, and timestamp"
    - "Super user GitLab token is never exposed to the frontend"
  artifacts:
    - path: "docker-compose.yml"
      provides: "Orchestrates backend and frontend services"
    - path: "backend/server.js"
      provides: "Express API with auth, action triggering, audit logging"
    - path: "backend/config.yaml"
      provides: "Action definitions and user permissions"
    - path: "frontend/public/index.html"
      provides: "PWA shell with login and action UI"
  key_links:
    - from: "frontend/public/app.js"
      to: "backend/server.js"
      via: "fetch calls to /api/* endpoints"
      pattern: "fetch.*/api/"
    - from: "backend/server.js"
      to: "GitLab API"
      via: "axios with GITLAB_TOKEN from env"
      pattern: "axios.*gitlab"
---

<objective>
Build a minimal dockerized webapp that lets authorized users trigger GitLab pipeline actions using a shared super user token. The backend holds the token securely, checks user authorization against a YAML config, forwards requests to GitLab API, and logs all actions. The frontend is a PWA with login and action buttons showing pipeline status.

Purpose: Enable team members to trigger specific GitLab pipelines without needing direct GitLab access or knowing the super user token.
Output: A fully working docker-compose stack with backend API and frontend PWA.
</objective>

<execution_context>
@/Users/conteit/.claude/get-shit-done/workflows/execute-plan.md
@/Users/conteit/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.gitignore
</context>

<tasks>

<task type="auto">
  <name>Task 1: Backend API with auth, GitLab proxy, and audit logging</name>
  <files>
    backend/package.json
    backend/server.js
    backend/audit.js
    backend/auth.js
    backend/config.yaml
    backend/Dockerfile
    .env.example
  </files>
  <action>
Create an Express.js backend with the following structure:

**backend/package.json** - Dependencies: express, cors, helmet, axios, js-yaml, better-sqlite3, bcrypt, jsonwebtoken, cookie-parser.

**backend/config.yaml** - Configuration file defining:
```yaml
actions:
  - id: deploy-staging
    name: "Deploy to Staging"
    description: "Triggers the staging deployment pipeline"
    gitlab_project_id: 123
    gitlab_ref: "main"
    gitlab_pipeline_variables: []
  - id: deploy-production
    name: "Deploy to Production"
    description: "Triggers the production deployment pipeline"
    gitlab_project_id: 123
    gitlab_ref: "main"
    gitlab_pipeline_variables:
      - key: ENVIRONMENT
        value: production

users:
  - username: admin
    password_hash: "$2b$10$..." # bcrypt hash
    allowed_actions: ["*"]  # wildcard = all actions
  - username: developer
    password_hash: "$2b$10$..."
    allowed_actions: ["deploy-staging"]
```

**backend/auth.js** - Auth middleware module:
- `POST /api/auth/login` - Validates username/password against config.yaml bcrypt hashes, returns JWT in httpOnly cookie (24h expiry). JWT payload: { username, iat, exp }.
- `POST /api/auth/logout` - Clears the JWT cookie.
- `GET /api/auth/me` - Returns current user info (username, allowed_actions) from JWT.
- Middleware function `requireAuth` that verifies JWT from cookie and attaches user to req.

**backend/audit.js** - Audit logging module:
- Initialize SQLite database at `/data/audit.db` with table: `audit_log(id INTEGER PRIMARY KEY, username TEXT, action_id TEXT, gitlab_response TEXT, status TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`.
- Export `logAction(username, actionId, gitlabResponse, status)` function.
- Export `getRecentLogs(limit=50)` function for admin viewing.

**backend/server.js** - Main Express app:
- Load config.yaml on startup, validate structure.
- Mount auth routes from auth.js.
- `GET /api/actions` (requireAuth) - Returns actions the authenticated user is allowed to trigger (filter by user's allowed_actions, wildcard "*" means all). For each action, query GitLab API `GET /projects/:id/pipelines?ref=:ref&status=running` to check if a pipeline is currently running. Return: `{ actions: [{ id, name, description, is_running: bool }] }`.
- `POST /api/actions/:actionId/trigger` (requireAuth) - Verify user has permission for this action. Call GitLab API `POST /projects/:id/pipeline` with ref and variables from config. Log to audit. Return pipeline URL and status.
- `GET /api/audit` (requireAuth, admin only - allowed_actions includes "*") - Return recent audit logs.
- Use helmet for security headers, cors configured for frontend origin, cookie-parser for JWT cookies.
- Read GITLAB_URL and GITLAB_TOKEN from environment variables. Default GITLAB_URL to `https://gitlab.com`.
- Read JWT_SECRET from environment (required).
- Listen on port 3000.

**backend/Dockerfile** - Node 22 alpine, workdir /app, copy package*.json, npm ci --production, copy source, expose 3000, CMD node server.js. Create /data volume for SQLite.

**.env.example** - Template with:
```
GITLAB_URL=https://gitlab.com
GITLAB_TOKEN=glpat-xxxxxxxxxxxxxxxxxxxx
JWT_SECRET=change-me-to-a-random-string
```

Include a small helper script or startup note in server.js that generates a bcrypt hash when run with `node server.js --hash-password <password>` so users can generate hashes for config.yaml.
  </action>
  <verify>
    cd /Users/conteit/Code/gitlab-helper && cd backend && npm install && node -e "require('./server.js')" 2>&1 | head -5 || echo "Syntax check: node --check server.js" && node --check server.js && node --check audit.js && node --check auth.js
  </verify>
  <done>Backend starts without errors, all endpoints defined, config.yaml parsed, SQLite audit DB created on startup, JWT auth works with httpOnly cookies, password hash helper available.</done>
</task>

<task type="auto">
  <name>Task 2: Frontend PWA with login and action dashboard</name>
  <files>
    frontend/public/index.html
    frontend/public/app.js
    frontend/public/style.css
    frontend/public/manifest.json
    frontend/public/sw.js
    frontend/nginx.conf
    frontend/Dockerfile
  </files>
  <action>
Create a vanilla JS PWA frontend served by nginx.

**frontend/public/index.html** - Single page app shell:
- Viewport meta, PWA manifest link, service worker registration.
- Two sections toggled by auth state: login form and action dashboard.
- Login form: username, password fields, submit button, error message area.
- Dashboard: header with username and logout button, grid of action cards, audit log section (visible to admins).
- Link to style.css and app.js.

**frontend/public/app.js** - Application logic (vanilla JS, no framework):
- State management: `{ user: null, actions: [], auditLogs: [], loading: false }`.
- On load: call `GET /api/auth/me` to check existing session. If authenticated, show dashboard. If not, show login.
- Login: `POST /api/auth/login` with `{ username, password }` as JSON body, credentials: 'include' for cookies. On success, fetch actions and show dashboard.
- Logout: `POST /api/auth/logout`, credentials: 'include'. Clear state, show login.
- Fetch actions: `GET /api/actions`, credentials: 'include'. Render as cards in a grid.
- Each action card shows: name, description, status indicator (green idle / yellow running), trigger button (disabled if running with "Pipeline running..." text).
- Trigger action: `POST /api/actions/:id/trigger`, credentials: 'include'. Show loading spinner on button, refresh actions list after response to update status. Show success/error toast.
- Auto-refresh actions every 15 seconds to update pipeline status.
- Audit log section (admin only - check if user.allowed_actions includes "*"): `GET /api/audit`, display as a simple table with columns: Time, User, Action, Status.
- All fetch calls include `credentials: 'include'` for cookie auth. On 401 response, redirect to login.
- Simple toast notification system (CSS-only, append/remove div).

**frontend/public/style.css** - Clean, minimal design:
- CSS variables for colors (--primary, --success, --warning, --danger, --bg, --surface).
- Mobile-first responsive layout. Max-width container 800px centered.
- Login form: centered card, max-width 400px.
- Action grid: CSS grid, 1 column mobile, 2 columns on 600px+.
- Action cards: white surface, subtle shadow, rounded corners, padding. Status dot (8px circle, green/yellow). Trigger button full-width at card bottom.
- Button styles: primary (blue), danger (red), disabled (grey). Hover/active states.
- Toast notifications: fixed bottom-right, slide-in animation.
- Loading spinner: CSS-only spinning border.
- Audit table: simple bordered table, striped rows, overflow-x scroll on mobile.

**frontend/public/manifest.json** - PWA manifest:
```json
{
  "name": "GitLab Pipeline Trigger",
  "short_name": "GL Trigger",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#2563eb",
  "icons": []
}
```

**frontend/public/sw.js** - Minimal service worker:
- Cache app shell (index.html, app.js, style.css) on install.
- Network-first strategy for API calls, cache-first for static assets.

**frontend/nginx.conf** - Nginx configuration:
- Listen on port 80.
- Serve static files from /usr/share/nginx/html.
- Proxy /api/* requests to backend:3000 (docker-compose service name).
- SPA fallback: try_files $uri $uri/ /index.html.
- Gzip compression for text assets.
- Security headers (X-Frame-Options, X-Content-Type-Options).

**frontend/Dockerfile** - nginx:alpine, copy nginx.conf to /etc/nginx/conf.d/default.conf, copy public/ to /usr/share/nginx/html, expose 80.
  </action>
  <verify>
    cd /Users/conteit/Code/gitlab-helper && test -f frontend/public/index.html && test -f frontend/public/app.js && test -f frontend/public/style.css && test -f frontend/public/manifest.json && test -f frontend/public/sw.js && test -f frontend/nginx.conf && test -f frontend/Dockerfile && echo "All frontend files exist"
  </verify>
  <done>Frontend PWA files all exist. Login form, action dashboard with cards, audit log table, auto-refresh, toast notifications, responsive CSS, service worker caching, nginx proxy config all implemented.</done>
</task>

<task type="auto">
  <name>Task 3: Docker Compose orchestration and documentation</name>
  <files>
    docker-compose.yml
    .gitignore
  </files>
  <action>
**docker-compose.yml** - Orchestrate both services:
```yaml
services:
  backend:
    build: ./backend
    environment:
      - GITLAB_URL=${GITLAB_URL:-https://gitlab.com}
      - GITLAB_TOKEN=${GITLAB_TOKEN}
      - JWT_SECRET=${JWT_SECRET}
    volumes:
      - audit-data:/data
      - ./backend/config.yaml:/app/config.yaml:ro
    restart: unless-stopped

  frontend:
    build: ./frontend
    ports:
      - "8080:80"
    depends_on:
      - backend
    restart: unless-stopped

volumes:
  audit-data:
```

Only the frontend exposes a port (8080). Backend is only accessible via the docker network through nginx proxy. This ensures the GitLab token never leaks.

**Update .gitignore** - Add to existing .gitignore:
- `*.db` (SQLite files)
- `audit-data/` (Docker volume data)
- `backend/node_modules/` (explicit)

Do NOT add config.yaml to gitignore - it should be tracked (it contains bcrypt hashes, not plaintext passwords). But DO add a comment in .env.example noting that .env must be created manually.
  </action>
  <verify>
    cd /Users/conteit/Code/gitlab-helper && docker compose config --quiet 2>&1 && echo "docker-compose.yml is valid"
  </verify>
  <done>docker-compose.yml validates, both services defined, backend not exposed externally, audit volume persisted, .gitignore updated.</done>
</task>

</tasks>

<verification>
1. `docker compose config` validates without errors
2. `node --check backend/server.js` passes syntax check
3. All expected files exist in backend/ and frontend/public/
4. .env.example documents all required environment variables
5. config.yaml has example actions and users structure
</verification>

<success_criteria>
- docker-compose up --build starts both services without errors
- Frontend loads at http://localhost:8080
- Login form authenticates against config.yaml users
- Authenticated users see action buttons filtered by their permissions
- Triggering an action calls GitLab API with the super user token
- Pipeline running status is reflected on action cards
- Audit log records all triggered actions with username and timestamp
- Super user token is only in backend environment, never in frontend responses
</success_criteria>

<output>
After completion, create `.planning/quick/1-minimal-dockerized-webapp-to-trigger-git/1-SUMMARY.md`
</output>
