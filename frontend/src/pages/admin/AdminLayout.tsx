import { useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import { Zap, Users, ScrollText, Menu, X, Shield, HardDrive } from 'lucide-react'

const navItems = [
  { label: 'Actions', href: '/admin', icon: Zap, end: true },
  { label: 'Users', href: '/admin/users', icon: Users, end: false },
  { label: 'Audit Log', href: '/admin/audit-log', icon: ScrollText, end: false },
  { label: 'Storage', href: '/admin/monitoring', icon: HardDrive, end: false },
]

export function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)]">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed inset-y-14 left-0 z-30 w-56 flex-col border-r border-border bg-background
          transition-transform duration-200 ease-in-out
          lg:static lg:inset-auto lg:flex lg:translate-x-0 lg:shrink-0
          ${sidebarOpen ? 'flex translate-x-0' : '-translate-x-full flex lg:flex'}
        `}
      >
        {/* Sidebar header with Admin accent */}
        <div className="flex items-center gap-2 border-b border-border px-4 py-3 border-t-2 border-t-primary">
          <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
          <span className="text-sm font-semibold text-foreground">Admin Area</span>
          <button
            className="ml-auto lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Nav links */}
        <nav className="flex flex-col gap-1 p-2">
          {navItems.map(({ label, href, icon: Icon, end }) => (
            <NavLink
              key={href}
              to={href}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile header */}
        <div className="flex items-center gap-3 border-b border-border px-4 py-2 lg:hidden">
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label="Open sidebar"
            className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-medium text-foreground">Admin Area</span>
        </div>

        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
