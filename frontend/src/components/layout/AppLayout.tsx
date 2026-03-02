import { Link, Outlet } from 'react-router'
import { LogOut, Shield } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { UserMenu } from './UserMenu'
import { AppFooter } from './AppFooter'

export function AppLayout() {
  const { user, logout } = useAuth()
  const isForced = user?.must_change_password === true

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border bg-background sticky top-0 z-40">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-14 items-center justify-between">
            {isForced ? (
              <>
                <span className="text-sm font-semibold text-foreground">
                  GitLab Helper
                </span>
                <button
                  onClick={logout}
                  className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/"
                  className="text-sm font-semibold text-foreground hover:text-foreground/80 transition-colors"
                >
                  GitLab Helper
                </Link>
                <div className="flex items-center gap-3">
                  {user?.is_admin && (
                    <Link
                      to="/admin"
                      className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <Shield className="h-4 w-4" aria-hidden="true" />
                      Admin Area
                    </Link>
                  )}
                  <UserMenu />
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6">
          <Outlet />
        </div>
      </main>

      <AppFooter />
    </div>
  )
}
