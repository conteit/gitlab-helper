import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router'

interface AuthUser {
  user_id: number
  username: string
  is_admin: boolean
  auth_source: 'local' | 'ldap'
  must_change_password: boolean
  display_name: string | null
}

interface AuthContextType {
  user: AuthUser | null
  isLoading: boolean
  isLoggingOut: React.RefObject<boolean>
  login: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>
  logout: () => Promise<void>
  refetch: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const isLoggingOut = useRef(false)
  const navigate = useNavigate()

  const fetchMe = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me')
      if (res.ok) {
        const data = await res.json() as AuthUser
        setUser(data)
      } else {
        setUser(null)
      }
    } catch {
      setUser(null)
    }
  }, [])

  useEffect(() => {
    fetchMe().finally(() => setIsLoading(false))
  }, [fetchMe])

  // Poll /api/auth/me periodically to detect server-side session changes
  // (e.g., admin role change or session destruction by another admin)
  useEffect(() => {
    if (!user) return
    const interval = setInterval(() => {
      fetch('/api/auth/me').then(res => {
        if (!res.ok) {
          setUser(null)
        }
      }).catch(() => {
        // Network error — ignore, will retry next interval
      })
    }, 30_000)
    return () => clearInterval(interval)
  }, [user])

  const login = useCallback(async (username: string, password: string) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const data = await res.json() as AuthUser & { error?: string }
      if (res.ok) {
        setUser(data)
        return { ok: true }
      } else {
        return { ok: false, error: data.error ?? 'Invalid username or password' }
      }
    } catch {
      return { ok: false, error: 'Network error. Please try again.' }
    }
  }, [])

  const logout = useCallback(async () => {
    isLoggingOut.current = true
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } finally {
      setUser(null)
      navigate('/login')
    }
  }, [navigate])

  const refetch = useCallback(async () => {
    await fetchMe()
  }, [fetchMe])

  return (
    <AuthContext.Provider value={{ user, isLoading, isLoggingOut, login, logout, refetch }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
