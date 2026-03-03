import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ChevronDown, Loader2, CheckCircle, AlertCircle, X } from 'lucide-react'

// ---------- Types ----------

interface GitLabProject {
  id: number
  name: string
  path: string
  namespace_full_path: string
}

interface GitLabSchedule {
  id: number
  description: string
  ref: string
  active: boolean
}

interface GitLabJob {
  id: number
  name: string
  status: string
  ref: string
}

interface GitLabRef {
  name: string
  type: 'branch' | 'tag'
  default: boolean
}

interface ActionFormData {
  name: string
  description: string
  type: 'scheduled_pipeline' | 'manual_job'
  gitlab_project_id: number | null
  pipeline_schedule_id: number | null
  gitlab_job_name: string
  gitlab_ref: string
  category: string
  gitlab_project_name: string
}

interface SavedAction extends ActionFormData {
  id: number
  active: boolean
  last_triggered_at: string | null
  trigger_count: number
  last_status: string | null
}

// ---------- Helpers ----------

function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return debounced
}

// ---------- Sub-components ----------

function ProjectSearch({
  value,
  projectLabel,
  onChange,
}: {
  value: number | null
  projectLabel: string
  onChange: (id: number, label: string) => void
}) {
  const [query, setQuery] = useState(projectLabel)
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<GitLabProject[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [manualMode, setManualMode] = useState(false)
  const [manualId, setManualId] = useState(value ? String(value) : '')
  const containerRef = useRef<HTMLDivElement>(null)
  const debouncedQuery = useDebounce(query, 300)

  // Keep query in sync when projectLabel changes externally (edit mode)
  useEffect(() => {
    if (projectLabel && !query) {
      setQuery(projectLabel)
    }
  }, [projectLabel]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!debouncedQuery || debouncedQuery.length < 2 || value !== null) {
      setResults([])
      return
    }
    setIsSearching(true)
    setError(null)
    fetch(`/api/admin/gitlab/projects?search=${encodeURIComponent(debouncedQuery)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Search failed: ${res.status}`)
        return res.json() as Promise<GitLabProject[]>
      })
      .then((data) => {
        setResults(data)
        setOpen(true)
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Search failed')
      })
      .finally(() => setIsSearching(false))
  }, [debouncedQuery, value])

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const handleSelect = (project: GitLabProject) => {
    const label = `${project.namespace_full_path} / ${project.name}`
    setQuery(label)
    setOpen(false)
    setResults([])
    onChange(project.id, label)
  }

  const handleClear = () => {
    setQuery('')
    setResults([])
    setOpen(false)
    setManualId('')
    onChange(0, '')
  }

  const handleManualSave = () => {
    const id = parseInt(manualId, 10)
    if (isNaN(id) || id <= 0) return
    setManualMode(false)
    setQuery(`Project ID: ${id}`)
    onChange(id, `Project ID: ${id}`)
  }

  if (manualMode) {
    return (
      <div className="flex gap-2">
        <input
          type="number"
          value={manualId}
          onChange={(e) => setManualId(e.target.value)}
          placeholder="Enter GitLab project ID"
          className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <button
          type="button"
          onClick={handleManualSave}
          className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Use
        </button>
        <button
          type="button"
          onClick={() => setManualMode(false)}
          className="rounded-md border border-input px-3 py-2 text-sm text-muted-foreground hover:bg-accent"
        >
          Cancel
        </button>
      </div>
    )
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            if (value !== null) onChange(0, '')
          }}
          placeholder="Search for a GitLab project..."
          className="w-full rounded-md border border-input bg-background px-3 py-2 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <div className="absolute inset-y-0 right-2 flex items-center">
          {isSearching ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : value ? (
            <button
              type="button"
              onClick={handleClear}
              className="text-muted-foreground hover:text-foreground"
              aria-label="Clear project"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </div>
      </div>

      {error && (
        <p className="mt-1 text-xs text-destructive">{error}</p>
      )}

      {open && results.length > 0 && (
        <ul className="absolute z-50 mt-1 w-full rounded-md border border-border bg-background shadow-lg max-h-52 overflow-auto">
          {results.map((project) => (
            <li key={project.id}>
              <button
                type="button"
                onClick={() => handleSelect(project)}
                className="w-full px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
              >
                <span className="text-muted-foreground text-xs">{project.namespace_full_path} / </span>
                <span className="font-medium">{project.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!value && (
        <button
          type="button"
          onClick={() => setManualMode(true)}
          className="mt-1 text-xs text-muted-foreground hover:text-foreground underline"
        >
          Enter ID manually
        </button>
      )}
    </div>
  )
}

// ---------- RefSearch ----------

function RefSearch({
  projectId,
  value,
  onChange,
}: {
  projectId: number | null
  value: string
  onChange: (ref: string) => void
}) {
  const [query, setQuery] = useState(value)
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<GitLabRef[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const debouncedQuery = useDebounce(query, 300)

  // Keep query in sync when value prop changes externally (edit mode)
  useEffect(() => {
    if (value && !query) {
      setQuery(value)
    }
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!projectId || debouncedQuery.length < 1) {
      setResults([])
      setOpen(false)
      return
    }
    setIsSearching(true)
    setError(null)
    fetch(`/api/admin/gitlab/projects/${projectId}/refs?search=${encodeURIComponent(debouncedQuery)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Search failed: ${res.status}`)
        return res.json() as Promise<GitLabRef[]>
      })
      .then((data) => {
        setResults(data)
        setOpen(true)
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Search failed')
      })
      .finally(() => setIsSearching(false))
  }, [debouncedQuery, projectId])

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const handleSelect = (ref: GitLabRef) => {
    setQuery(ref.name)
    setOpen(false)
    setResults([])
    onChange(ref.name)
  }

  const handleClear = () => {
    setQuery('')
    setResults([])
    setOpen(false)
    onChange('')
  }

  if (!projectId) {
    return (
      <input
        type="text"
        disabled
        placeholder="Select a project first"
        className="w-full rounded-md border border-input bg-muted px-3 py-2 text-sm text-muted-foreground placeholder:text-muted-foreground cursor-not-allowed"
      />
    )
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          id="ref"
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            onChange(e.target.value)
          }}
          placeholder="Search branches or tags..."
          className="w-full rounded-md border border-input bg-background px-3 py-2 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <div className="absolute inset-y-0 right-2 flex items-center">
          {isSearching ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : query ? (
            <button
              type="button"
              onClick={handleClear}
              className="text-muted-foreground hover:text-foreground"
              aria-label="Clear ref"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </div>
      </div>

      {error && (
        <p className="mt-1 text-xs text-destructive">{error}</p>
      )}

      {open && results.length > 0 && (
        <ul className="absolute z-50 mt-1 w-full rounded-md border border-border bg-background shadow-lg max-h-52 overflow-auto">
          {results.map((ref) => (
            <li key={`${ref.type}-${ref.name}`}>
              <button
                type="button"
                onClick={() => handleSelect(ref)}
                className="w-full px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
              >
                <span className="text-muted-foreground text-xs">({ref.type}) </span>
                <span className="font-medium">{ref.name}</span>
                {ref.default && (
                  <span className="ml-2 text-xs text-muted-foreground">default</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ---------- CategoryCombobox ----------

function CategoryCombobox({
  value,
  onChange,
  categories,
}: {
  value: string
  onChange: (val: string) => void
  categories: string[]
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const filtered = value
    ? categories.filter((c) => c.toLowerCase().includes(value.toLowerCase()))
    : categories

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const handleSelect = (category: string) => {
    onChange(category)
    setOpen(false)
  }

  return (
    <div ref={containerRef} className="relative">
      <input
        id="category"
        type="text"
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || e.key === 'Enter') setOpen(false)
        }}
        placeholder="e.g., Deployments, CI/CD, Infrastructure"
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        autoComplete="off"
      />
      {open && filtered.length > 0 && (
        <ul className="absolute z-50 mt-1 w-full rounded-md border border-border bg-background shadow-lg max-h-48 overflow-auto">
          {filtered.map((category) => (
            <li key={category}>
              <button
                type="button"
                onClick={() => handleSelect(category)}
                className="w-full px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
              >
                {category}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ---------- Main component ----------

export function AdminActionFormPage() {
  const { id } = useParams<{ id?: string }>()
  const navigate = useNavigate()
  const isEdit = Boolean(id)

  const [form, setForm] = useState<ActionFormData>({
    name: '',
    description: '',
    type: 'scheduled_pipeline',
    gitlab_project_id: null,
    pipeline_schedule_id: null,
    gitlab_job_name: '',
    gitlab_ref: '',
    category: '',
    gitlab_project_name: '',
  })
  const [projectLabel, setProjectLabel] = useState('')
  const [categories, setCategories] = useState<string[]>([])
  const [schedules, setSchedules] = useState<GitLabSchedule[]>([])
  const [jobs, setJobs] = useState<GitLabJob[]>([])
  const [isLoadingAction, setIsLoadingAction] = useState(isEdit)
  const [isLoadingSchedules, setIsLoadingSchedules] = useState(false)
  const [isLoadingJobs, setIsLoadingJobs] = useState(false)
  const [schedulesError, setSchedulesError] = useState<string | null>(null)
  const [jobsError, setJobsError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({})

  // Test trigger state (edit mode only)
  const [isTesting, setIsTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)

  // Load action for edit mode
  useEffect(() => {
    if (!isEdit || !id) return
    setIsLoadingAction(true)
    fetch(`/api/admin/actions/${id}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load action: ${res.status}`)
        return res.json() as Promise<SavedAction>
      })
      .then((data) => {
        setForm({
          name: data.name,
          description: data.description ?? '',
          type: data.type,
          gitlab_project_id: data.gitlab_project_id,
          pipeline_schedule_id: data.pipeline_schedule_id,
          gitlab_job_name: data.gitlab_job_name ?? '',
          gitlab_ref: data.gitlab_ref ?? 'main',
          category: data.category ?? '',
          gitlab_project_name: data.gitlab_project_name ?? '',
        })
        setProjectLabel(data.gitlab_project_name || `Project ID: ${data.gitlab_project_id}`)
      })
      .catch((err: unknown) => {
        setSaveError(err instanceof Error ? err.message : 'Failed to load action')
      })
      .finally(() => setIsLoadingAction(false))
  }, [isEdit, id])

  // Fetch existing categories for combobox suggestions
  useEffect(() => {
    fetch('/api/admin/actions/categories')
      .then((r) => r.json())
      .then((data: string[]) => setCategories(data))
      .catch(() => {}) // Non-blocking — input still works without suggestions
  }, [])

  // Fetch schedules when project + type changes
  const fetchSchedules = useCallback(async (projectId: number) => {
    setIsLoadingSchedules(true)
    setSchedulesError(null)
    setSchedules([])
    try {
      const res = await fetch(`/api/admin/gitlab/projects/${projectId}/schedules`)
      if (!res.ok) throw new Error(`Failed to load schedules: ${res.status}`)
      const data = await res.json() as GitLabSchedule[]
      setSchedules(data)
    } catch (err) {
      setSchedulesError(err instanceof Error ? err.message : 'Failed to load schedules')
    } finally {
      setIsLoadingSchedules(false)
    }
  }, [])

  // Fetch jobs when project + type = manual_job
  const fetchJobs = useCallback(async (projectId: number) => {
    setIsLoadingJobs(true)
    setJobsError(null)
    setJobs([])
    try {
      const res = await fetch(`/api/admin/gitlab/projects/${projectId}/jobs`)
      if (!res.ok) throw new Error(`Failed to load jobs: ${res.status}`)
      const data = await res.json() as GitLabJob[]
      // Deduplicate by name
      const seen = new Set<string>()
      const deduped = data.filter((j) => {
        if (seen.has(j.name)) return false
        seen.add(j.name)
        return true
      })
      setJobs(deduped)
    } catch (err) {
      setJobsError(err instanceof Error ? err.message : 'Failed to load jobs')
    } finally {
      setIsLoadingJobs(false)
    }
  }, [])

  useEffect(() => {
    if (!form.gitlab_project_id) return
    if (form.type === 'scheduled_pipeline') {
      void fetchSchedules(form.gitlab_project_id)
    } else {
      void fetchJobs(form.gitlab_project_id)
    }
  }, [form.gitlab_project_id, form.type, fetchSchedules, fetchJobs])

  const fetchDefaultRef = useCallback(async (projectId: number) => {
    try {
      const res = await fetch(`/api/admin/gitlab/projects/${projectId}/refs?search=`)
      if (!res.ok) return
      const refs = await res.json() as GitLabRef[]
      const defaultRef = refs.find((r) => r.default)
      if (defaultRef) {
        setForm((prev) => prev.gitlab_project_id === projectId ? { ...prev, gitlab_ref: defaultRef.name } : prev)
      }
    } catch {
      // Non-blocking — ref field remains empty, user can type manually
    }
  }, [])

  const handleProjectChange = (projectId: number, label: string) => {
    setProjectLabel(label)
    setForm((prev) => ({
      ...prev,
      gitlab_project_id: projectId || null,
      gitlab_project_name: label || '',
      pipeline_schedule_id: null,
      gitlab_job_name: '',
      gitlab_ref: '',
    }))
    setSchedules([])
    setJobs([])
    if (projectId) {
      void fetchDefaultRef(projectId)
    }
  }

  const validate = (): boolean => {
    const errors: Record<string, string> = {}
    if (!form.name.trim()) errors.name = 'Name is required'
    if (!form.gitlab_project_id) errors.gitlab_project_id = 'GitLab project is required'
    if (form.type === 'scheduled_pipeline' && !form.pipeline_schedule_id) {
      errors.pipeline_schedule_id = 'Pipeline schedule is required'
    }
    if (form.type === 'manual_job' && !form.gitlab_job_name.trim()) {
      errors.gitlab_job_name = 'Job name is required'
    }
    setValidationErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validate()) return
    setIsSaving(true)
    setSaveError(null)
    try {
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        type: form.type,
        gitlab_project_id: form.gitlab_project_id,
        gitlab_ref: form.gitlab_ref,
        category: form.category.trim() || undefined,
        gitlab_project_name: form.gitlab_project_name.trim() || undefined,
      }
      if (form.type === 'scheduled_pipeline') {
        body.pipeline_schedule_id = form.pipeline_schedule_id
      } else {
        body.gitlab_job_name = form.gitlab_job_name
      }

      const res = await fetch(
        isEdit ? `/api/admin/actions/${id}` : '/api/admin/actions',
        {
          method: isEdit ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      )

      if (!res.ok) {
        const data = await res.json() as { error?: string; message?: string }
        throw new Error(data.error ?? data.message ?? `Save failed: ${res.status}`)
      }

      navigate('/admin')
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setIsSaving(false)
    }
  }

  const handleTestTrigger = async () => {
    if (!id) return
    setIsTesting(true)
    setTestResult(null)
    try {
      const res = await fetch(`/api/admin/actions/${id}/test`, { method: 'POST' })
      if (res.ok) {
        setTestResult({ ok: true, message: 'Test trigger successful — pipeline queued.' })
      } else {
        const data = await res.json() as { error?: string; message?: string }
        setTestResult({ ok: false, message: data.error ?? data.message ?? `Trigger failed: ${res.status}` })
      }
    } catch (err) {
      setTestResult({ ok: false, message: err instanceof Error ? err.message : 'Network error' })
    } finally {
      setIsTesting(false)
    }
  }

  if (isLoadingAction) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">
          {isEdit ? 'Edit Action' : 'New Action'}
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          {isEdit
            ? 'Update this action configuration.'
            : 'Configure a GitLab pipeline action for users to trigger.'}
        </p>
      </div>

      {saveError && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{saveError}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
        {/* Name */}
        <div className="space-y-1">
          <label htmlFor="name" className="block text-sm font-medium text-foreground">
            Name <span className="text-destructive">*</span>
          </label>
          <input
            id="name"
            type="text"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="e.g., Deploy to Staging"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
          {validationErrors.name && (
            <p className="text-xs text-destructive">{validationErrors.name}</p>
          )}
        </div>

        {/* Description */}
        <div className="space-y-1">
          <label htmlFor="description" className="block text-sm font-medium text-foreground">
            Description
          </label>
          <textarea
            id="description"
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            placeholder="Optional description shown to users"
            rows={2}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
          />
        </div>

        {/* Category */}
        <div className="space-y-1">
          <label htmlFor="category" className="block text-sm font-medium text-foreground">
            Category
          </label>
          <CategoryCombobox
            value={form.category || ''}
            onChange={(val: string) => setForm((prev) => ({ ...prev, category: val }))}
            categories={categories}
          />
          <p className="text-xs text-muted-foreground">Used to group actions on the dashboard.</p>
        </div>

        {/* Action Type */}
        <div className="space-y-1">
          <label htmlFor="type" className="block text-sm font-medium text-foreground">
            Action Type <span className="text-destructive">*</span>
          </label>
          <select
            id="type"
            value={form.type}
            onChange={(e) => {
              const t = e.target.value as 'scheduled_pipeline' | 'manual_job'
              setForm((p) => ({
                ...p,
                type: t,
                pipeline_schedule_id: null,
                gitlab_job_name: '',
              }))
              setSchedules([])
              setJobs([])
            }}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="scheduled_pipeline">Scheduled Pipeline</option>
            <option value="manual_job">Manual Job</option>
          </select>
        </div>

        {/* GitLab Project */}
        <div className="space-y-1">
          <label className="block text-sm font-medium text-foreground">
            GitLab Project <span className="text-destructive">*</span>
          </label>
          <ProjectSearch
            value={form.gitlab_project_id}
            projectLabel={projectLabel}
            onChange={handleProjectChange}
          />
          {validationErrors.gitlab_project_id && (
            <p className="text-xs text-destructive">{validationErrors.gitlab_project_id}</p>
          )}
        </div>

        {/* Scheduled Pipeline: schedule picker */}
        {form.type === 'scheduled_pipeline' && form.gitlab_project_id && (
          <div className="space-y-1">
            <label htmlFor="schedule" className="block text-sm font-medium text-foreground">
              Pipeline Schedule <span className="text-destructive">*</span>
            </label>
            {isLoadingSchedules ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading schedules…
              </div>
            ) : schedulesError ? (
              <div className="space-y-1">
                <p className="text-xs text-destructive">{schedulesError}</p>
                <button
                  type="button"
                  onClick={() => form.gitlab_project_id && void fetchSchedules(form.gitlab_project_id)}
                  className="text-xs text-muted-foreground hover:text-foreground underline"
                >
                  Retry
                </button>
              </div>
            ) : (
              <select
                id="schedule"
                value={form.pipeline_schedule_id ?? ''}
                onChange={(e) => {
                  const scheduleId = e.target.value ? parseInt(e.target.value, 10) : null
                  const schedule = schedules.find((s) => s.id === scheduleId)
                  setForm((p) => ({
                    ...p,
                    pipeline_schedule_id: scheduleId,
                    gitlab_ref: schedule?.ref ?? p.gitlab_ref,
                  }))
                }}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">Select a schedule…</option>
                {schedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.description} (ref: {s.ref}){s.active ? '' : ' [inactive]'}
                  </option>
                ))}
              </select>
            )}
            {validationErrors.pipeline_schedule_id && (
              <p className="text-xs text-destructive">{validationErrors.pipeline_schedule_id}</p>
            )}
          </div>
        )}

        {/* Manual Job: job picker */}
        {form.type === 'manual_job' && form.gitlab_project_id && (
          <div className="space-y-1">
            <label htmlFor="job" className="block text-sm font-medium text-foreground">
              Manual Job <span className="text-destructive">*</span>
            </label>
            {isLoadingJobs ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading jobs…
              </div>
            ) : jobsError ? (
              <div className="space-y-1">
                <p className="text-xs text-destructive">{jobsError}</p>
                <button
                  type="button"
                  onClick={() => form.gitlab_project_id && void fetchJobs(form.gitlab_project_id)}
                  className="text-xs text-muted-foreground hover:text-foreground underline"
                >
                  Retry
                </button>
              </div>
            ) : (
              <select
                id="job"
                value={form.gitlab_job_name}
                onChange={(e) => setForm((p) => ({ ...p, gitlab_job_name: e.target.value }))}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">Select a job…</option>
                {jobs.map((j) => (
                  <option key={j.name} value={j.name}>
                    {j.name}
                  </option>
                ))}
              </select>
            )}
            {validationErrors.gitlab_job_name && (
              <p className="text-xs text-destructive">{validationErrors.gitlab_job_name}</p>
            )}
          </div>
        )}

        {/* Git Ref: shown for both action types when a project is selected */}
        {form.gitlab_project_id && (
          <div className="space-y-1">
            <label htmlFor="ref" className="block text-sm font-medium text-foreground">
              Git Ref
            </label>
            <RefSearch
              projectId={form.gitlab_project_id}
              value={form.gitlab_ref}
              onChange={(ref) => setForm((p) => ({ ...p, gitlab_ref: ref }))}
            />
            <p className="text-xs text-muted-foreground">Branch or tag to trigger the pipeline on.</p>
          </div>
        )}

        {/* Test Trigger (edit mode only) */}
        {isEdit && (
          <div className="rounded-md border border-border bg-muted/20 p-4 space-y-3">
            <div>
              <p className="text-sm font-medium text-foreground">Test Trigger</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Verify this action works by triggering it now.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleTestTrigger()}
              disabled={isTesting}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isTesting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Triggering…
                </>
              ) : (
                'Test Trigger'
              )}
            </button>
            {testResult && (
              <div
                className={`flex items-start gap-2 rounded-md px-3 py-2 text-sm ${
                  testResult.ok
                    ? 'bg-green-50 text-green-800 border border-green-200'
                    : 'bg-red-50 text-red-800 border border-red-200'
                }`}
              >
                {testResult.ok ? (
                  <CheckCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>{testResult.message}</span>
              </div>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Saving…
              </>
            ) : isEdit ? (
              'Save Changes'
            ) : (
              'Create Action'
            )}
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="rounded-md border border-input px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
