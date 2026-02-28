'use strict';

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_PATH = process.env.AUDIT_DB_PATH || '/data/audit.db';

let db;

function initDb() {
  // Ensure /data directory exists (for local dev outside Docker)
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  db = new Database(DB_PATH);

  db.exec(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL,
      action_id TEXT NOT NULL,
      gitlab_response TEXT,
      status TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  return db;
}

function getDb() {
  if (!db) {
    initDb();
  }
  return db;
}

/**
 * Log an action to the audit database.
 * @param {string} username - The authenticated user who triggered the action
 * @param {string} actionId - The action ID from config.yaml
 * @param {object|string} gitlabResponse - The response from GitLab API (or error info)
 * @param {string} status - 'success' or 'error'
 */
function logAction(username, actionId, gitlabResponse, status) {
  const stmt = getDb().prepare(
    'INSERT INTO audit_log (username, action_id, gitlab_response, status) VALUES (?, ?, ?, ?)'
  );
  const responseStr =
    typeof gitlabResponse === 'string'
      ? gitlabResponse
      : JSON.stringify(gitlabResponse);
  stmt.run(username, actionId, responseStr, status);
}

/**
 * Get recent audit log entries.
 * @param {number} limit - Maximum number of entries to return (default 50)
 * @returns {Array} Array of audit log rows
 */
function getRecentLogs(limit = 50) {
  return getDb()
    .prepare(
      'SELECT id, username, action_id, status, created_at FROM audit_log ORDER BY created_at DESC LIMIT ?'
    )
    .all(limit);
}

module.exports = { initDb, logAction, getRecentLogs };
