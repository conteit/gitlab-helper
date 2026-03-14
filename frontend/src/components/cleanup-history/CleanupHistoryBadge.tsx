type BadgeStatus = 'verified' | 'partial' | 'unverified'

interface CleanupHistoryBadgeProps {
  status: BadgeStatus
}

const STATUS_CONFIG: Record<BadgeStatus, { classes: string; label: string }> = {
  verified: {
    classes:
      'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400',
    label: 'Verified',
  },
  partial: {
    classes:
      'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400',
    label: 'Partial',
  },
  unverified: {
    classes: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
    label: 'Unverified',
  },
}

export function CleanupHistoryBadge({ status }: CleanupHistoryBadgeProps) {
  const { classes, label } = STATUS_CONFIG[status]
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${classes}`}
    >
      {label}
    </span>
  )
}
