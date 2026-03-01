-- Phase 4: Dashboard grouping columns for actions
ALTER TABLE actions ADD COLUMN category TEXT;
ALTER TABLE actions ADD COLUMN gitlab_project_name TEXT;
