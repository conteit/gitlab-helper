# Phase 7: Version Display - Context

**Gathered:** 2026-03-02
**Status:** Ready for planning

<domain>
## Phase Boundary

The app footer displays the running version — exact git tag on tagged commits and tag+short-SHA on untagged commits — injected at build time with no runtime API call required. Backend also exposes version via health endpoint and logs it at startup.

</domain>

<decisions>
## Implementation Decisions

### Footer placement & style
- Sticky footer bar at the bottom of every page, always visible even on short pages
- Minimal muted-foreground text — small, unobtrusive, consistent with existing UI tone
- Version string only — no links, no app name, no extra content
- Visible on ALL pages including login, register, and change-password (useful for support/debugging)

### Version string format
- Tagged commit: `v1.1.0` (exact git tag)
- Untagged commit: `v1.1.0-abc1234` (most recent tag + 7-char short SHA)
- Missing build-arg / local dev: `dev`
- Local development (`npm run dev` without Docker) shows `dev`

### Build injection method
- Docker build-arg `APP_VERSION` passed to both frontend and backend Dockerfiles
- A wrapper build script (`scripts/build.sh`) computes the version from `git describe`, exports APP_VERSION, then calls `docker compose build`
- Frontend receives it as a Vite env var (VITE_APP_VERSION) baked at build time
- Backend receives it as a build-arg, available at runtime via environment or embedded constant
- docker-compose.yml passes build args to both services

### Backend version exposure
- Add `version` field to existing `/api/health` endpoint response — no new endpoint
- Log version to stdout at startup for debugging container deployments
- Frontend does NOT fetch version from backend — uses its own build-time value (roadmap: "no runtime API call required")

### Claude's Discretion
- Exact footer height, padding, and typography sizing
- How build script handles edge cases (no git tags, shallow clones)
- Backend environment variable vs embedded constant approach

</decisions>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `AppLayout.tsx`: Shared layout with header + `<Outlet />` — footer goes here, inside the min-h-screen flex column
- Tailwind CSS design system with `text-muted-foreground`, `border-border`, `bg-background` tokens already in use
- `lucide-react` for icons if needed

### Established Patterns
- Layout uses `min-h-screen flex flex-col` — footer naturally pushes to bottom with `mt-auto`
- Pages use `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8` container pattern
- Auth pages (login, register) have their own layout — footer needs to be added there too, or extracted to a shared wrapper

### Integration Points
- `frontend/Dockerfile`: Needs `ARG APP_VERSION=dev` and Vite env var injection during build
- `backend/Dockerfile`: Needs `ARG APP_VERSION=dev` and env/constant for runtime access
- `docker-compose.yml`: Needs `build.args` section for both services
- `backend/src/server.ts`: Health endpoint to include version field
- New file: `scripts/build.sh` — wrapper that computes version from git

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 07-version-display*
*Context gathered: 2026-03-02*
