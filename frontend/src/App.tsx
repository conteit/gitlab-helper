import { createBrowserRouter, RouterProvider, Outlet } from 'react-router'
import { AuthProvider } from './context/AuthContext'
import { PrivateRoute } from './components/PrivateRoute'
import { AdminRoute } from './components/AdminRoute'
import { AppLayout } from './components/layout/AppLayout'
import { AdminLayout } from './pages/admin/AdminLayout'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'
import { DashboardPage } from './pages/DashboardPage'
import { ChangePasswordPage } from './pages/ChangePasswordPage'
import { ProfilePage } from './pages/ProfilePage'
import { AdminActionsPage } from './pages/admin/AdminActionsPage'
import { AdminActionFormPage } from './pages/admin/AdminActionFormPage'
import { AdminUsersPage } from './pages/admin/AdminUsersPage'
import { AdminAuditLogPage } from './pages/admin/AdminAuditLogPage'
import { AdminMonitoringPage } from './pages/admin/AdminMonitoringPage'
import { ArtifactExplorerPage } from './pages/admin/ArtifactExplorerPage'

// Root layout: wraps all routes in AuthProvider (inside Router context so useNavigate works)
function RootLayout() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  )
}

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      {
        path: '/login',
        element: <LoginPage />,
      },
      {
        path: '/register',
        element: <RegisterPage />,
      },
      {
        element: <PrivateRoute />,
        children: [
          {
            element: <AppLayout />,
            children: [
              {
                path: '/',
                element: <DashboardPage />,
              },
              {
                path: '/change-password',
                element: <ChangePasswordPage />,
              },
              {
                path: '/profile',
                element: <ProfilePage />,
              },
              {
                element: <AdminRoute />,
                children: [
                  {
                    element: <AdminLayout />,
                    children: [
                      {
                        path: '/admin',
                        element: <AdminActionsPage />,
                      },
                      {
                        path: '/admin/actions/new',
                        element: <AdminActionFormPage />,
                      },
                      {
                        path: '/admin/actions/:id/edit',
                        element: <AdminActionFormPage />,
                      },
                      {
                        path: '/admin/users',
                        element: <AdminUsersPage />,
                      },
                      {
                        path: '/admin/audit-log',
                        element: <AdminAuditLogPage />,
                      },
                      {
                        path: '/admin/monitoring',
                        element: <AdminMonitoringPage />,
                      },
                      {
                        path: '/admin/artifacts',
                        element: <ArtifactExplorerPage />,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
])

function App() {
  return <RouterProvider router={router} />
}

export default App
