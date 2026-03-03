---
phase: quick
plan: 1
type: execute
wave: 1
depends_on: []
files_modified:
  - backend/src/routes/admin/gitlab-proxy.ts
  - frontend/src/pages/admin/AdminActionFormPage.tsx
autonomous: true
requirements: [REF-SEARCH]

must_haves:
  truths:
    - "Admin can search for branches/tags by typing in the ref field after selecting a project"
    - "Ref autocomplete is disabled until a project is selected"
    - "Ref field appears for both manual_job and scheduled_pipeline action types"
    - "Selected ref value is saved with the action form"
  artifacts:
    - path: "backend/src/routes/admin/gitlab-proxy.ts"
      provides: "GET /projects/:id/refs endpoint returning branches and tags"
      contains: "/refs"
    - path: "frontend/src/pages/admin/AdminActionFormPage.tsx"
      provides: "RefSearch autocomplete component"
      contains: "RefSearch"
  key_links:
    - from: "frontend/src/pages/admin/AdminActionFormPage.tsx"
      to: "/api/admin/gitlab/projects/:id/refs"
      via: "fetch in useEffect with debounced search"
      pattern: "gitlab/projects.*refs.*search"
---

<objective>
Add branch/ref autocomplete search to the admin action form, replacing the plain text input for git ref with a searchable dropdown (matching the existing ProjectSearch pattern).

Purpose: Allow admins to search and select real branches/tags from GitLab instead of typing ref names manually, reducing configuration errors.
Output: New backend proxy endpoint + RefSearch component in action form.
</objective>

<execution_context>
@/Users/conteit/.claude/get-shit-done/workflows/execute-plan.md
@/Users/conteit/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@backend/src/routes/admin/gitlab-proxy.ts
@frontend/src/pages/admin/AdminActionFormPage.tsx
@backend/src/gitlab/client.ts

<interfaces>
<!-- Existing GitLab client used by proxy routes -->
From backend/src/gitlab/client.ts:
```typescript
export class GitLabApiError extends Error {
  constructor(public readonly status: number, message: string);
}
export class GitLabClient {
  async get<T>(path: string): Promise<T>;
}
```

<!-- Existing proxy route pattern (all endpoints follow this) -->
From backend/src/routes/admin/gitlab-proxy.ts:
```typescript
export async function gitlabProxyRoutes(
  fastify: FastifyInstance,
  opts: { gitLabClient: GitLabClient }
): Promise<void>;

// Pattern: fastify.get<{ Params; Querystring }>('/path', async (request, reply) => {
//   try { gitLabClient.get<T[]>(...) → simplified → reply.send() }
//   catch { GitLabApiError → status(err.status) | else → 502 }
// })
```

<!-- Frontend ProjectSearch component pattern (lines 61-235) to replicate -->
Props: { value: number | null, projectLabel: string, onChange: (id, label) => void }
State: query, open, results[], isSearching, error
Hooks: useDebounce(query, 300), outside-click-to-close, fetch on debouncedQuery change
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Add GET /projects/:id/refs backend endpoint</name>
  <files>backend/src/routes/admin/gitlab-proxy.ts</files>
  <action>
Add a new endpoint in gitlabProxyRoutes following the exact same pattern as the existing /projects/:id/schedules and /projects/:id/jobs endpoints:

1. Define a `GitLabBranch` interface at the top with the other interfaces:
   ```typescript
   interface GitLabBranch {
     name: string;
     default: boolean;
     [key: string]: unknown;
   }
   ```

2. Add route `GET /projects/:id/refs` with Params `{ id: string }` and Querystring `{ search?: string }`:
   - Call GitLab API: `/projects/${id}/repository/branches?search=${encodeURIComponent(search)}&per_page=20`
   - Also call: `/projects/${id}/repository/tags?search=${encodeURIComponent(search)}&per_page=10`
   - Use Promise.allSettled for both calls so a tags failure does not block branches
   - Combine results into a single array of `{ name: string, type: 'branch' | 'tag', default: boolean }` — branches first, then tags
   - Simplify: map branches to `{ name, type: 'branch', default: b.default }` and tags to `{ name, type: 'tag', default: false }`
   - Same error handling pattern: GitLabApiError -> status(err.status), else -> 502 (only if both calls fail; if one succeeds, return partial results)

3. Keep the response flat and simple — the frontend will render branch/tag indicators from the `type` field.
  </action>
  <verify>
    <automated>cd /Users/conteit/Code/gitlab-helper && npx tsc --noEmit --project backend/tsconfig.json 2>&1 | head -20</automated>
  </verify>
  <done>New endpoint compiles, follows existing error handling pattern, returns branches and tags with type indicators.</done>
</task>

<task type="auto">
  <name>Task 2: Replace plain text ref input with RefSearch autocomplete component</name>
  <files>frontend/src/pages/admin/AdminActionFormPage.tsx</files>
  <action>
Create a `RefSearch` sub-component in AdminActionFormPage.tsx (right after the existing `ProjectSearch` component, before `CategoryCombobox`), closely following the ProjectSearch pattern:

1. Define a `GitLabRef` interface near the other type definitions:
   ```typescript
   interface GitLabRef {
     name: string;
     type: 'branch' | 'tag';
     default: boolean;
   }
   ```

2. Create `RefSearch` component with props: `{ projectId: number | null, value: string, onChange: (ref: string) => void }`:
   - State: `query` (initialized from `value` prop), `open`, `results: GitLabRef[]`, `isSearching`, `error`
   - Use existing `useDebounce(query, 300)` helper
   - When `projectId` is null, render a disabled input with placeholder "Select a project first"
   - When `debouncedQuery` changes and `projectId` is set and query length >= 1, fetch `GET /api/admin/gitlab/projects/${projectId}/refs?search=${query}`
   - Show dropdown with results. Display branch/tag type indicator: prepend a small label like `(branch)` or `(tag)` in muted text, similar to how ProjectSearch shows namespace
   - Default branch should appear first or be visually marked
   - On select: set query to the ref name, close dropdown, call `onChange(ref.name)`
   - Include a clear button (X icon) like ProjectSearch when a value is selected
   - On clear: reset query to empty, call `onChange('main')` to restore default
   - Outside click closes dropdown (same useRef + mousedown pattern as ProjectSearch)
   - Keep query in sync when `value` prop changes externally (for edit mode) — same useEffect pattern as ProjectSearch's projectLabel sync

3. Replace the plain text ref input (currently at lines 729-742) with `<RefSearch>`:
   - Replace the `<input id="ref" ...>` block with:
     ```tsx
     <RefSearch
       projectId={form.gitlab_project_id}
       value={form.gitlab_ref}
       onChange={(ref) => setForm((p) => ({ ...p, gitlab_ref: ref }))}
     />
     ```
   - Keep the label and helper text as-is

4. IMPORTANT: Move the ref field OUTSIDE the `{form.type === 'manual_job' && ...}` conditional block. The ref field must be shown for BOTH action types (scheduled_pipeline and manual_job) whenever a project is selected. Place it after the schedule/job picker sections, wrapped in:
   ```tsx
   {form.gitlab_project_id && (
     <div className="space-y-1">
       <label htmlFor="ref" className="block text-sm font-medium text-foreground">Git Ref</label>
       <RefSearch ... />
       <p className="text-xs text-muted-foreground">Branch or tag to trigger the pipeline on.</p>
     </div>
   )}
   ```

5. When a project changes (in `handleProjectChange`), also reset `gitlab_ref` to `'main'` to avoid stale refs from a previous project.

6. Allow typing a custom ref that is not in the dropdown (the input should still be editable as free text, similar to CategoryCombobox behavior) — the dropdown is a suggestion aid, not a strict picker. Update `onChange` on every keystroke so `form.gitlab_ref` stays in sync with what the user types.
  </action>
  <verify>
    <automated>cd /Users/conteit/Code/gitlab-helper && npx tsc --noEmit --project frontend/tsconfig.json 2>&1 | head -20</automated>
  </verify>
  <done>
- RefSearch component renders with autocomplete dropdown for branches/tags
- Ref field appears for both scheduled_pipeline and manual_job types when project is selected
- Disabled state shown when no project selected
- Free-text typing still works (not a strict picker)
- Clear button resets to "main"
- Edit mode populates correctly from saved value
  </done>
</task>

</tasks>

<verification>
1. `npx tsc --noEmit` passes for both backend and frontend
2. Manual test: create new action, select a project, verify ref field appears and typing triggers branch/tag suggestions
3. Manual test: switch action type between scheduled_pipeline and manual_job, ref field remains visible
4. Manual test: edit existing action, ref field pre-populates with saved value
</verification>

<success_criteria>
- Backend endpoint returns branches and tags from GitLab with type indicators
- Frontend ref field has working autocomplete with debounced search
- Ref field visible for both action types when project is selected
- TypeScript compiles without errors in both projects
</success_criteria>

<output>
After completion, create `.planning/quick/1-add-branch-ref-search-to-action-form/1-SUMMARY.md`
</output>
