-- Phase 3: Usage stats for actions, soft delete for users and actions
ALTER TABLE actions ADD COLUMN last_triggered_at TEXT;
ALTER TABLE actions ADD COLUMN last_triggered_by INTEGER REFERENCES users(id);
ALTER TABLE actions ADD COLUMN trigger_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE actions ADD COLUMN last_status TEXT;
ALTER TABLE actions ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;
