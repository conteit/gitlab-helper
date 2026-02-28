'use strict';

const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const router = express.Router();

const COOKIE_NAME = 'gitlab_helper_token';
const TOKEN_EXPIRY_SECONDS = 24 * 60 * 60; // 24 hours

/**
 * Get config from parent module (injected at setup time).
 */
let _config = null;
let _jwtSecret = null;

function setConfig(config, jwtSecret) {
  _config = config;
  _jwtSecret = jwtSecret;
}

/**
 * Find a user by username from the loaded config.
 */
function findUser(username) {
  if (!_config || !Array.isArray(_config.users)) return null;
  return _config.users.find((u) => u.username === username) || null;
}

/**
 * Middleware: verify JWT from httpOnly cookie and attach user info to req.
 */
function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  try {
    const payload = jwt.verify(token, _jwtSecret);
    // Re-check user still exists in config (in case config was reloaded)
    const user = findUser(payload.username);
    if (!user) {
      return res.status(401).json({ error: 'User no longer valid' });
    }
    req.user = {
      username: user.username,
      allowed_actions: user.allowed_actions,
    };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
}

/**
 * POST /api/auth/login
 * Body: { username: string, password: string }
 */
router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const user = findUser(username);
  if (!user) {
    // Consistent timing to prevent username enumeration
    await bcrypt.compare(password, '$2b$10$invalidhashfillerthatisignored000000000000000000000000');
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const match = await bcrypt.compare(password, user.password_hash);
  if (!match) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const token = jwt.sign(
    { username: user.username },
    _jwtSecret,
    { expiresIn: TOKEN_EXPIRY_SECONDS }
  );

  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: TOKEN_EXPIRY_SECONDS * 1000,
  });

  return res.json({
    username: user.username,
    allowed_actions: user.allowed_actions,
  });
});

/**
 * POST /api/auth/logout
 */
router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: 'strict' });
  return res.json({ message: 'Logged out' });
});

/**
 * GET /api/auth/me
 * Returns current user info from JWT.
 */
router.get('/me', requireAuth, (req, res) => {
  return res.json({
    username: req.user.username,
    allowed_actions: req.user.allowed_actions,
  });
});

module.exports = { router, requireAuth, setConfig };
