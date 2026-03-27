-- Migration: 0006_phase16_mr_monitoring
-- Creates MR monitoring settings (singleton) and monitored projects tables

CREATE TABLE IF NOT EXISTS `mr_monitoring_settings` (
  id                         INTEGER PRIMARY KEY CHECK (id = 1),
  enabled                    INTEGER NOT NULL DEFAULT 0,
  renovate_bot_usernames     TEXT    NOT NULL DEFAULT '[]',
  jira_base_url              TEXT,
  default_trigger_action_id  INTEGER REFERENCES actions(id) ON DELETE SET NULL,
  trigger_disabled           INTEGER NOT NULL DEFAULT 0,
  updated_at                 TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Seed singleton row
INSERT OR IGNORE INTO mr_monitoring_settings (id) VALUES (1);

CREATE TABLE IF NOT EXISTS `mr_monitored_projects` (
  id                       INTEGER PRIMARY KEY AUTOINCREMENT,
  gitlab_project_id        INTEGER NOT NULL UNIQUE,
  gitlab_project_name      TEXT,
  dependency_dashboard_iid INTEGER,
  trigger_action_id        INTEGER REFERENCES actions(id) ON DELETE SET NULL,
  trigger_disabled         INTEGER NOT NULL DEFAULT 0,
  added_at                 TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
