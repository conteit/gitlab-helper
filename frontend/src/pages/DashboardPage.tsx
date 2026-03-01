import { Inbox } from 'lucide-react'

export function DashboardPage() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-4">
      <Inbox className="h-12 w-12 text-muted-foreground" aria-hidden="true" />
      <div className="space-y-1">
        <h2 className="text-lg font-semibold text-foreground">
          You don&apos;t have any actions yet.
        </h2>
        <p className="text-sm text-muted-foreground">
          Ask your admin to grant you access.
        </p>
      </div>
    </div>
  )
}
