type BadgeStatus = 'verified' | 'partial' | 'unverified'

interface CleanupHistoryBadgeProps {
  status: BadgeStatus
}

const STATUS_CONFIG: Record<BadgeStatus, { classes: string; label: string }> = {
  verified: {
    classes:
      'bg-green-600 text-white',
    label: 'Verified',
  },
  partial: {
    classes:
      'bg-amber-500 text-white',
    label: 'Partial',
  },
  unverified: {
    classes: 'bg-gray-500 text-white',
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
