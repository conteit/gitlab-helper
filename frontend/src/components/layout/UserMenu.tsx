import { useState, useRef, useEffect } from 'react'
import { Link } from 'react-router'
import { ChevronDown, LogOut, KeyRound, UserRound } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

export function UserMenu() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [open])

  if (!user) return null

  const displayName = user.display_name ?? user.username

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
        aria-haspopup="true"
        aria-expanded={open}
      >
        <span>{displayName}</span>
        <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      </button>

      {open && (
        <div
          className="absolute right-0 mt-1 w-48 rounded-md border border-border bg-popover shadow-md z-50"
          role="menu"
        >
          <Link
            to="/profile"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 w-full px-3 py-2 text-sm text-popover-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            role="menuitem"
          >
            <UserRound className="h-4 w-4" aria-hidden="true" />
            Profile
          </Link>
          {user.auth_source === 'local' && (
            <Link
              to="/change-password"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 w-full px-3 py-2 text-sm text-popover-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
              role="menuitem"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              Change Password
            </Link>
          )}
          <hr className="border-border my-1" />
          <button
            onClick={() => {
              setOpen(false)
              logout()
            }}
            className="flex items-center gap-2 w-full px-3 py-2 text-sm text-popover-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            role="menuitem"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Log out
          </button>
        </div>
      )}
    </div>
  )
}
