---
phase: 02-auth-and-user-lifecycle
plan: "03"
subsystem: frontend-auth
tags: [react-router, auth, context, typescript, vite, react]

requires:
  - phase: 02-02
    provides: POST /api/auth/login, POST /api/auth/register, POST /api/auth/logout, GET /api/auth/me, POST /api/auth/config
  - phase: 01-foundation
    provides: Vite+React+Tailwind frontend scaffold, Docker Compose setup

provides:
  - React Router v7 (library mode, createBrowserRouter) with public and private routes
  - AuthContext with user state, login/logout/refetch, session check via GET /api/auth/me on mount
  - PrivateRoute component enforcing authentication and must_change_password redirect
  - LoginPage with username/password form, conditional register link (self_registration_enabled)
  - RegisterPage with username/password form, 403/409 error handling

affects:
  - 02-04 (will extend dashboard and change-password placeholder pages)
  - future frontend plans (all protected pages use PrivateRoute and AuthContext)

tech-stack:
  added:
    - "react-router@7.x (library mode, createBrowserRouter + RouterProvider)"
  patterns:
    - RootLayout pattern: AuthProvider placed in root layout component inside Router so useNavigate is available
    - PrivateRoute uses Outlet pattern — nested protected routes render via <Outlet />
    - AuthContext exposes refetch() so pages can update user state post-mutation (e.g. after register or password change)

key-files:
  created:
    - frontend/src/context/AuthContext.tsx
    - frontend/src/components/PrivateRoute.tsx
    - frontend/src/pages/LoginPage.tsx
    - frontend/src/pages/RegisterPage.tsx
  modified:
    - frontend/src/App.tsx

key-decisions:
  - "AuthProvider placed inside RootLayout (a router child) — not wrapping RouterProvider — so useNavigate is available for logout() redirect"
  - "react-router library mode (createBrowserRouter) chosen over framework mode — app is Vite SPA, not SSR"
  - "Placeholder DashboardPage and ChangePasswordPage defined inline in App.tsx — will be extracted to separate files in Plan 04"

patterns-established:
  - "RootLayout pattern: wrap AuthProvider in a layout route so router context is available inside the provider"
  - "PrivateRoute: checks isLoading → !user → must_change_password in order; renders <Outlet /> on pass"
  - "POST /api/auth/config fetched on LoginPage mount to conditionally show register link"

requirements-completed: [AUTH-01, AUTH-02, AUTH-07]

duration: 8min
completed: 2026-03-01
---

# Phase 02 Plan 03: Frontend Auth — React Router, AuthContext, Login/Register Pages

**React Router v7 library mode with AuthContext (session check on mount), PrivateRoute guard, LoginPage with conditional register link, and RegisterPage — full frontend auth flow against the existing backend API.**

## Performance

- **Duration:** 8 min
- **Started:** 2026-03-01T11:29:37Z
- **Completed:** 2026-03-01T11:37:00Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments

- Installed react-router v7 and configured createBrowserRouter in library mode
- AuthContext provides global user state: GET /api/auth/me on mount, login/logout/refetch actions
- PrivateRoute enforces authentication and must_change_password redirect transparently
- LoginPage with form validation, POST /api/auth/login, redirect-to-original-page on success, conditional register link
- RegisterPage with form, POST /api/auth/register, explicit 403/409 error handling

## Task Commits

Each task was committed atomically:

1. **Task 1: Install react-router, create AuthContext and PrivateRoute** - `5274758` (feat)
2. **Task 2: Login page, Register page, and App router setup** - `4798bfd` (feat)

**Plan metadata:** (docs commit, see final commit)

## Files Created/Modified

- `frontend/src/context/AuthContext.tsx` — AuthProvider + useAuth hook; fetches /api/auth/me on mount; login/logout/refetch
- `frontend/src/components/PrivateRoute.tsx` — Route guard: loading spinner → /login redirect → /change-password redirect → Outlet
- `frontend/src/pages/LoginPage.tsx` — Login form; fetches /api/auth/config for conditional register link; redirects to original URL on success
- `frontend/src/pages/RegisterPage.tsx` — Register form; POST /api/auth/register; 403/409 error handling; links back to /login
- `frontend/src/App.tsx` — createBrowserRouter with RootLayout(AuthProvider), public routes (login/register), private routes (/, /change-password)
- `frontend/package.json` + `frontend/package-lock.json` — react-router added

## Decisions Made

- **AuthProvider inside RootLayout:** `useNavigate` requires Router context. Wrapping `RouterProvider` with `AuthProvider` would break navigate calls. Solution: `RootLayout` component renders `<AuthProvider><Outlet /></AuthProvider>` as the outermost router element — router is initialized first, then AuthProvider renders inside it.
- **createBrowserRouter (library mode) over framework mode:** App is a Vite SPA with a Nginx reverse proxy. Framework mode adds SSR complexity that's out of scope.
- **Placeholder pages inline in App.tsx:** DashboardPage and ChangePasswordPage are single-line placeholders. Extracting them to separate files before they have real content adds churn with no benefit.

## Deviations from Plan

None — plan executed exactly as written. The RootLayout pattern for AuthProvider placement was determined during implementation (plan specified AuthProvider wrapping but not exact nesting) — this is standard React Router v7 library mode practice and not a deviation.

## Issues Encountered

None. TypeScript check passed cleanly on first attempt for both tasks. `npm run build` succeeded without errors.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- Auth frontend complete: users can navigate to /login, authenticate, and reach protected pages
- PrivateRoute and AuthContext are ready for all subsequent protected pages
- Plan 04 will replace DashboardPage and ChangePasswordPage placeholders with real implementations
- No blockers

---
*Phase: 02-auth-and-user-lifecycle*
*Completed: 2026-03-01*
