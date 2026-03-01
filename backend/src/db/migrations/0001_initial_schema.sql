-- Migration: 0001_initial_schema
-- Creates all application tables with indexes

CREATE TABLE IF NOT EXISTS users (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  username             TEXT    NOT NULL UNIQUE,
  password_hash        TEXT    NOT NULL,
  is_admin             INTEGER NOT NULL DEFAULT 0,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  auth_source          TEXT    NOT NULL DEFAULT 'local',
  created_at           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS users_username_idx ON users (username);

CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  user_id     INTEGER REFERENCES users(id),
  action      TEXT    NOT NULL,
  detail      TEXT
);

CREATE TABLE IF NOT EXISTS actions (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  name                 TEXT    NOT NULL,
  description          TEXT,
  type                 TEXT    NOT NULL CHECK (type IN ('scheduled_pipeline', 'manual_job')),
  gitlab_project_id    INTEGER NOT NULL,
  gitlab_ref           TEXT    NOT NULL DEFAULT 'main',
  gitlab_job_name      TEXT,
  pipeline_schedule_id INTEGER,
  created_at           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS user_action_permissions (
  user_id   INTEGER NOT NULL REFERENCES users(id),
  action_id INTEGER NOT NULL REFERENCES actions(id),
  PRIMARY KEY (user_id, action_id)
);
