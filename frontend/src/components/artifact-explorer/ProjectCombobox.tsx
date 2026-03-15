import { useState, useRef, useEffect } from 'react'
import { Search, ChevronDown } from 'lucide-react'
import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore'
import { formatBytes } from '../../lib/format-bytes'

const EMPTY_PROJECTS: { id: number; name: string; group: string; artifactBytes: number }[] = []

interface ProjectComboboxProps {
  activeProjectId: number | null
  onSelect: (projectId: number) => void
}

export function ProjectCombobox({ activeProjectId, onSelect }: ProjectComboboxProps) {
  const topProjects = useInstanceHealthStore((s) => s.storage?.topProjects ?? EMPTY_PROJECTS)
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [manualId, setManualId] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Close on click-outside
  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    return () => document.removeEventListener('mousedown', handleMouseDown)
  }, [])

  // Focus search input when opening
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus()
    }
  }, [isOpen])

  const searchLower = search.toLowerCase()
  const filtered = topProjects.filter((p) =>
    p.name.toLowerCase().includes(searchLower) ||
    p.group.toLowerCase().includes(searchLower)
  )

  const activeProject = topProjects.find((p) => p.id === activeProjectId)

  function handleManualLoad() {
    const id = parseInt(manualId, 10)
    if (!isNaN(id) && id > 0) {
      onSelect(id)
      setManualId('')
      setIsOpen(false)
    }
  }

  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-accent transition-colors"
      >
        <span className={activeProject ? 'text-foreground' : 'text-muted-foreground'}>
          {activeProject ? (
            <>
              {activeProject.group && (
                <span className="text-muted-foreground">{activeProject.group} / </span>
              )}
              {activeProject.name}
            </>
          ) : 'Select a project...'}
        </span>
        <ChevronDown className="h-4 w-4 text-muted-foreground" />
      </button>

      {isOpen && (
        <div className="absolute top-full left-0 right-0 z-50 mt-1 rounded-md border border-border bg-popover shadow-lg">
          {/* Search input */}
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
            <input
              ref={inputRef}
              type="text"
              placeholder="Search projects..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>

          {/* Project list */}
          <ul className="max-h-60 overflow-auto py-1">
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-xs text-muted-foreground">No matching projects</li>
            ) : (
              filtered.map((proj) => (
                <li key={proj.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(proj.id)
                      setIsOpen(false)
                      setSearch('')
                    }}
                    className={`flex w-full items-center justify-between px-3 py-1.5 text-sm hover:bg-accent transition-colors ${
                      proj.id === activeProjectId ? 'bg-accent' : ''
                    }`}
                  >
                    <span className="truncate">
                      {proj.group && (
                        <span className="text-muted-foreground text-xs">{proj.group} / </span>
                      )}
                      <span className="font-medium">{proj.name}</span>
                    </span>
                    <span className="text-xs text-muted-foreground shrink-0 ml-2">
                      {formatBytes(proj.artifactBytes)}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>

          {/* Manual project ID input */}
          <div className="border-t border-border px-3 py-2">
            <div className="flex items-center gap-2">
              <input
                type="number"
                placeholder="Project ID"
                value={manualId}
                onChange={(e) => setManualId(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleManualLoad() }}
                className="flex-1 rounded-md border border-input bg-background px-2 py-1 text-sm outline-none"
              />
              <button
                type="button"
                onClick={handleManualLoad}
                className="rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                Load
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
