-- Sessions table for server-side session storage
CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  expires TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires);

-- Add display_name to users for LDAP display names
ALTER TABLE users ADD COLUMN display_name TEXT;

-- Case-insensitive unique index on username (drop the implicit one from UNIQUE constraint — SQLite doesn't allow dropping, so this is additive)
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_idx ON users (lower(username));
