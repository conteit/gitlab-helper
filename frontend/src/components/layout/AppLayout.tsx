import { useEffect } from 'react'
import { Link, Outlet } from 'react-router'
import { LogOut, Shield } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore'
import { detectIndexedDbAvailable, recoverStaleRecords } from '../../db/cleanupHistoryDb'
import { HealthBar } from '../health-bar/HealthBar'
import { CleanupProgressDialog } from '../cleanup/CleanupProgressDialog'
import { UserMenu } from './UserMenu'

export function AppLayout() {
  const { user, logout } = useAuth()
  const isForced = user?.must_change_password === true
  const startPolling = useInstanceHealthStore((s) => s.startPolling)
  const stopPolling = useInstanceHealthStore((s) => s.stopPolling)
  const isAdmin = user?.is_admin ?? false

  // Single polling lifecycle per authenticated session.
  // startPolling is idempotent — calling twice does not create duplicate timers.
  // isAdmin controls endpoint selection: admin gets full data + Sidekiq; non-admin gets storage summary only.
  useEffect(() => {
    startPolling(isAdmin)
    // Probe IndexedDB availability and recover any stale records (fire-and-forget)
    void detectIndexedDbAvailable().then((available) => {
      if (available) void recoverStaleRecords()
    })
    return () => stopPolling()
  }, [startPolling, stopPolling, isAdmin])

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
      <main className="flex-1 pb-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6">
          <Outlet />
        </div>
      </main>

      <HealthBar />
      <CleanupProgressDialog />
    </div>
  )
}
