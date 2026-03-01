-- Migration: 0002_audit_triggers
-- Enforce append-only semantics on audit_log via SQLite triggers.
-- These triggers make audit_log immutable at the database level,
-- preventing bypasses from direct DB access or future code changes.

CREATE TRIGGER IF NOT EXISTS audit_log_no_update
BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only: updates are not permitted');
END;

CREATE TRIGGER IF NOT EXISTS audit_log_no_delete
BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only: deletes are not permitted');
END;
