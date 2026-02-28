'use strict';

// Helper: generate bcrypt hash from CLI
if (process.argv[2] === '--hash-password') {
  const password = process.argv[3];
  if (!password) {
    console.error('Usage: node server.js --hash-password <password>');
    process.exit(1);
  }
  const bcrypt = require('bcrypt');
  bcrypt.hash(password, 10).then((hash) => {
    console.log(hash);
    process.exit(0);
  });
  return; // Stop execution here when hashing
}

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const { router: authRouter, requireAuth, setConfig } = require('./auth');
const { initDb, logAction, getRecentLogs } = require('./audit');

// ── Environment variables ──────────────────────────────────────────────────
const GITLAB_URL = process.env.GITLAB_URL || 'https://gitlab.com';
const GITLAB_TOKEN = process.env.GITLAB_TOKEN;
const JWT_SECRET = process.env.JWT_SECRET;
const PORT = parseInt(process.env.PORT || '3000', 10);
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || 'http://localhost:8080';

if (!JWT_SECRET) {
  console.error('ERROR: JWT_SECRET environment variable is required');
  process.exit(1);
}

if (!GITLAB_TOKEN) {
  console.warn('WARNING: GITLAB_TOKEN is not set — pipeline triggers will fail');
}

// ── Load and validate config.yaml ─────────────────────────────────────────
const CONFIG_PATH = path.join(__dirname, 'config.yaml');

function loadConfig() {
  const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  const config = yaml.load(raw);

  if (!config || !Array.isArray(config.actions) || !Array.isArray(config.users)) {
    throw new Error('config.yaml must have top-level "actions" and "users" arrays');
  }

  for (const action of config.actions) {
    if (!action.id || !action.name || !action.gitlab_project_id || !action.gitlab_ref) {
      throw new Error(`Action missing required fields: ${JSON.stringify(action)}`);
    }
  }

  for (const user of config.users) {
    if (!user.username || !user.password_hash || !Array.isArray(user.allowed_actions)) {
      throw new Error(`User missing required fields: ${JSON.stringify(user)}`);
    }
  }

  return config;
}

let config;
try {
  config = loadConfig();
  console.log(`Config loaded: ${config.actions.length} actions, ${config.users.length} users`);
} catch (err) {
  console.error('ERROR loading config.yaml:', err.message);
  process.exit(1);
}

// ── Inject config into auth module ────────────────────────────────────────
setConfig(config, JWT_SECRET);

// ── Initialize audit database ─────────────────────────────────────────────
try {
  initDb();
  console.log('Audit database initialized');
} catch (err) {
  console.error('ERROR initializing audit database:', err.message);
  process.exit(1);
}

// ── GitLab API helper ─────────────────────────────────────────────────────
function gitlabClient() {
  return axios.create({
    baseURL: `${GITLAB_URL}/api/v4`,
    headers: {
      'PRIVATE-TOKEN': GITLAB_TOKEN,
      'Content-Type': 'application/json',
    },
    timeout: 10000,
  });
}

/**
 * Check if a pipeline is currently running for a project+ref.
 */
async function isPipelineRunning(projectId, ref) {
  if (!GITLAB_TOKEN) return false;
  try {
    const client = gitlabClient();
    const resp = await client.get(`/projects/${projectId}/pipelines`, {
      params: { ref, status: 'running', per_page: 1 },
    });
    return Array.isArray(resp.data) && resp.data.length > 0;
  } catch {
    return false;
  }
}

// ── Check user permission for an action ───────────────────────────────────
function userCanTrigger(user, actionId) {
  const allowed = user.allowed_actions;
  return allowed.includes('*') || allowed.includes(actionId);
}

// ── Express app setup ─────────────────────────────────────────────────────
const app = express();

app.use(helmet());
app.use(
  cors({
    origin: FRONTEND_ORIGIN,
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());

// ── Auth routes ───────────────────────────────────────────────────────────
app.use('/api/auth', authRouter);

// ── GET /api/actions ──────────────────────────────────────────────────────
app.get('/api/actions', requireAuth, async (req, res) => {
  const user = req.user;

  // Filter actions by user permissions
  const allowedActions = config.actions.filter((action) =>
    userCanTrigger(user, action.id)
  );

  // Check running status for each allowed action in parallel
  const actionsWithStatus = await Promise.all(
    allowedActions.map(async (action) => {
      const is_running = await isPipelineRunning(action.gitlab_project_id, action.gitlab_ref);
      return {
        id: action.id,
        name: action.name,
        description: action.description,
        is_running,
      };
    })
  );

  return res.json({ actions: actionsWithStatus });
});

// ── POST /api/actions/:actionId/trigger ───────────────────────────────────
app.post('/api/actions/:actionId/trigger', requireAuth, async (req, res) => {
  const { actionId } = req.params;
  const user = req.user;

  // Check permission
  if (!userCanTrigger(user, actionId)) {
    return res.status(403).json({ error: 'You are not authorized to trigger this action' });
  }

  // Find action in config
  const action = config.actions.find((a) => a.id === actionId);
  if (!action) {
    return res.status(404).json({ error: 'Action not found' });
  }

  if (!GITLAB_TOKEN) {
    return res.status(503).json({ error: 'GitLab token not configured' });
  }

  try {
    const client = gitlabClient();
    const payload = {
      ref: action.gitlab_ref,
    };

    // Add pipeline variables if configured
    if (action.gitlab_pipeline_variables && action.gitlab_pipeline_variables.length > 0) {
      payload.variables = action.gitlab_pipeline_variables.map((v) => ({
        key: v.key,
        value: v.value,
      }));
    }

    const resp = await client.post(
      `/projects/${action.gitlab_project_id}/pipeline`,
      payload
    );

    const pipelineData = resp.data;
    await logAction(user.username, actionId, pipelineData, 'success');

    return res.json({
      message: 'Pipeline triggered successfully',
      pipeline_url: pipelineData.web_url,
      pipeline_id: pipelineData.id,
      status: pipelineData.status,
    });
  } catch (err) {
    const errInfo = {
      message: err.message,
      status: err.response?.status,
      data: err.response?.data,
    };

    await logAction(user.username, actionId, errInfo, 'error');

    const statusCode = err.response?.status || 500;
    return res.status(statusCode).json({
      error: 'Failed to trigger pipeline',
      details: err.response?.data?.message || err.message,
    });
  }
});

// ── GET /api/audit ─────────────────────────────────────────────────────────
app.get('/api/audit', requireAuth, (req, res) => {
  const user = req.user;

  // Admin only: allowed_actions must include "*"
  if (!user.allowed_actions.includes('*')) {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const logs = getRecentLogs(50);
  return res.json({ logs });
});

// ── Health check ──────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// ── Start server ──────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`GitLab Helper backend listening on port ${PORT}`);
  console.log(`GitLab URL: ${GITLAB_URL}`);
  console.log(`Frontend origin: ${FRONTEND_ORIGIN}`);
});

module.exports = app;
