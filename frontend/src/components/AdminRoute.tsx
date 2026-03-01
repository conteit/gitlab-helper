import { Navigate, Outlet } from 'react-router'
import { useAuth } from '../context/AuthContext'

export function AdminRoute() {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return null
  }

  if (!user?.is_admin) {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}
