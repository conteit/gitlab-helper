import { useRef, useEffect } from 'react'
import { Outlet, Navigate, useLocation } from 'react-router'
import { useAuth } from '../context/AuthContext'

export function PrivateRoute() {
  const { user, isLoading, isLoggingOut } = useAuth()
  const location = useLocation()

  // Track whether user was previously logged in so we can show a flash message
  // if the session expired while they were using the app.
  const prevUserRef = useRef(user)
  useEffect(() => {
    prevUserRef.current = user
  }, [user])

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    )
  }

  if (!user) {
    const wasLoggedIn = prevUserRef.current !== null && !isLoggingOut.current
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: location,
          ...(wasLoggedIn
            ? { flash: 'Your session has expired. Please log in again.' }
            : {}),
        }}
      />
    )
  }

  if (user.must_change_password && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />
  }

  return <Outlet />
}
