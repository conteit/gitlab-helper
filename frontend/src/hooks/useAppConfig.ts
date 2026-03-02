import { useEffect, useState } from 'react'

interface AppConfig {
  gitlab_url: string | null
}

let cached: AppConfig | null = null

export function useAppConfig(): AppConfig {
  const [config, setConfig] = useState<AppConfig>(cached ?? { gitlab_url: null })

  useEffect(() => {
    if (cached) return

    fetch('/api/app-config')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<AppConfig>
      })
      .then((data) => {
        cached = data
        setConfig(data)
      })
      .catch(() => {
        // Leave gitlab_url as null — links will be hidden
      })
  }, [])

  return config
}
