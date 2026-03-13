export function AppFooter() {
  const version = import.meta.env.VITE_APP_VERSION ?? 'dev'
  return (
    <footer className="border-t border-border py-2 pb-14 text-center">
      <span className="text-xs text-muted-foreground">{version}</span>
    </footer>
  )
}
