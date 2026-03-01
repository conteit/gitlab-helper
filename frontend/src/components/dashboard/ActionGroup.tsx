import { useState, useEffect } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'

interface ActionGroupProps {
  groupId: string
  groupName: string
  children: React.ReactNode
  actionCount: number
}

const GROUP_STATE_KEY = 'dashboard-group-state'

function loadGroupState(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(GROUP_STATE_KEY)
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {}
  } catch {
    return {}
  }
}

function saveGroupState(state: Record<string, boolean>): void {
  try {
    localStorage.setItem(GROUP_STATE_KEY, JSON.stringify(state))
  } catch {
    // localStorage may be unavailable
  }
}

export function ActionGroup({ groupId, groupName, children, actionCount }: ActionGroupProps) {
  // Groups with a single action are flattened — per locked decision
  if (actionCount <= 1) {
    return <>{children}</>
  }

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const [expanded, setExpanded] = useState<boolean>(() => {
    const state = loadGroupState()
    return state[groupId] !== undefined ? state[groupId] : true // default: expanded
  })

  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    const state = loadGroupState()
    state[groupId] = expanded
    saveGroupState(state)
  }, [groupId, expanded])

  return (
    <div className="col-span-full">
      {/* Group header */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex items-center gap-2 w-full text-left py-2 px-1 rounded-md hover:bg-muted transition-colors group"
        aria-expanded={expanded}
      >
        {expanded ? (
          <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        )}
        <span className="font-medium text-foreground">{groupName}</span>
        <span className="ml-1 inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
          {actionCount}
        </span>
      </button>

      {/* Group contents */}
      {expanded && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-2">
          {children}
        </div>
      )}
    </div>
  )
}
