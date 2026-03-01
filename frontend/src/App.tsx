import { createBrowserRouter, RouterProvider, Outlet } from 'react-router'
import { AuthProvider } from './context/AuthContext'
import { PrivateRoute } from './components/PrivateRoute'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'

function DashboardPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
      <div className="text-center space-y-4">
        <h1 className="text-4xl font-bold">GitLab Helper</h1>
        <p className="text-muted-foreground">Welcome to your dashboard.</p>
      </div>
    </div>
  )
}

function ChangePasswordPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
      <div className="text-center space-y-4">
        <h1 className="text-2xl font-bold">Change Password</h1>
        <p className="text-muted-foreground">Change password coming soon.</p>
      </div>
    </div>
  )
}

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
            path: '/',
            element: <DashboardPage />,
          },
          {
            path: '/change-password',
            element: <ChangePasswordPage />,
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
