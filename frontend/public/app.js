'use strict';

// ── State ────────────────────────────────────────────────────────────────
const state = {
  user: null,
  actions: [],
  auditLogs: [],
  loading: false,
};

let actionsRefreshTimer = null;

// ── DOM helpers ───────────────────────────────────────────────────────────
function $(id) {
  return document.getElementById(id);
}

function show(id) {
  $(id).classList.remove('hidden');
}

function hide(id) {
  $(id).classList.add('hidden');
}

// ── API helpers ───────────────────────────────────────────────────────────
async function apiFetch(url, options = {}) {
  const defaults = {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  };
  const merged = { ...defaults, ...options, headers: { ...defaults.headers, ...options.headers } };

  const resp = await fetch(url, merged);

  if (resp.status === 401) {
    showLogin();
    throw new Error('Not authenticated');
  }

  return resp;
}

// ── Toast notifications ───────────────────────────────────────────────────
function showToast(message, type = 'info') {
  const container = $('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  // Trigger slide-in
  requestAnimationFrame(() => toast.classList.add('toast-visible'));

  setTimeout(() => {
    toast.classList.remove('toast-visible');
    toast.addEventListener('transitionend', () => toast.remove(), { once: true });
  }, 4000);
}

// ── Views ─────────────────────────────────────────────────────────────────
function showLogin() {
  clearInterval(actionsRefreshTimer);
  actionsRefreshTimer = null;
  state.user = null;
  state.actions = [];
  state.auditLogs = [];

  hide('dashboard-section');
  show('login-section');

  // Clear form
  const form = $('login-form');
  if (form) form.reset();
  hide('login-error');
}

function showDashboard() {
  hide('login-section');
  show('dashboard-section');

  $('header-username').textContent = state.user.username;

  // Show audit section for admins
  if (state.user.allowed_actions.includes('*')) {
    show('audit-section');
    fetchAuditLogs();
  } else {
    hide('audit-section');
  }

  fetchActions();

  // Auto-refresh every 15 seconds
  clearInterval(actionsRefreshTimer);
  actionsRefreshTimer = setInterval(fetchActions, 15000);
}

// ── Auth ──────────────────────────────────────────────────────────────────
async function checkSession() {
  try {
    const resp = await apiFetch('/api/auth/me');
    if (resp.ok) {
      state.user = await resp.json();
      showDashboard();
    } else {
      showLogin();
    }
  } catch {
    showLogin();
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const errorEl = $('login-error');
  hide('login-error');

  const username = $('username').value.trim();
  const password = $('password').value;
  const loginBtn = $('login-btn');

  if (!username || !password) {
    errorEl.textContent = 'Please enter both username and password.';
    show('login-error');
    return;
  }

  loginBtn.disabled = true;
  loginBtn.textContent = 'Signing in...';

  try {
    const resp = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });

    if (resp.ok) {
      state.user = await resp.json();
      showDashboard();
    } else {
      const data = await resp.json().catch(() => ({}));
      errorEl.textContent = data.error || 'Login failed. Check your credentials.';
      show('login-error');
    }
  } catch (err) {
    if (err.message !== 'Not authenticated') {
      errorEl.textContent = 'Network error. Please try again.';
      show('login-error');
    }
  } finally {
    loginBtn.disabled = false;
    loginBtn.textContent = 'Sign In';
  }
}

async function handleLogout() {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // Best effort
  }
  showLogin();
}

// ── Actions ───────────────────────────────────────────────────────────────
async function fetchActions() {
  try {
    const resp = await apiFetch('/api/actions');
    if (!resp.ok) return;

    const data = await resp.json();
    state.actions = data.actions || [];
    renderActions();
  } catch {
    // Non-fatal refresh failure
  }
}

function renderActions() {
  const grid = $('actions-grid');
  const empty = $('actions-empty');

  if (state.actions.length === 0) {
    grid.innerHTML = '';
    show('actions-empty');
    return;
  }

  hide('actions-empty');

  grid.innerHTML = state.actions
    .map((action) => renderActionCard(action))
    .join('');

  // Attach trigger listeners
  grid.querySelectorAll('.trigger-btn').forEach((btn) => {
    btn.addEventListener('click', () => handleTrigger(btn.dataset.actionId));
  });
}

function renderActionCard(action) {
  const statusClass = action.is_running ? 'status-running' : 'status-idle';
  const statusText = action.is_running ? 'Running' : 'Idle';
  const btnDisabled = action.is_running ? 'disabled' : '';
  const btnText = action.is_running ? 'Pipeline running...' : 'Trigger Pipeline';

  return `
    <div class="action-card" id="card-${action.id}">
      <div class="action-header">
        <div class="action-title-row">
          <span class="status-dot ${statusClass}" title="${statusText}"></span>
          <h3 class="action-name">${escapeHtml(action.name)}</h3>
        </div>
        <span class="status-label ${statusClass}">${statusText}</span>
      </div>
      <p class="action-description">${escapeHtml(action.description)}</p>
      <button
        class="btn btn-primary btn-full trigger-btn"
        data-action-id="${action.id}"
        ${btnDisabled}
      >${btnText}</button>
    </div>
  `;
}

async function handleTrigger(actionId) {
  const card = $(`card-${actionId}`);
  const btn = card && card.querySelector('.trigger-btn');

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-inline"></span> Triggering...';
  }

  try {
    const resp = await apiFetch(`/api/actions/${actionId}/trigger`, {
      method: 'POST',
    });

    const data = await resp.json().catch(() => ({}));

    if (resp.ok) {
      showToast(`Pipeline triggered successfully!${data.pipeline_url ? ' ' + data.pipeline_url : ''}`, 'success');
      // Refresh to get updated status
      await fetchActions();
    } else {
      showToast(data.error || 'Failed to trigger pipeline', 'error');
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Trigger Pipeline';
      }
    }
  } catch (err) {
    if (err.message !== 'Not authenticated') {
      showToast('Network error. Could not trigger pipeline.', 'error');
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Trigger Pipeline';
      }
    }
  }
}

// ── Audit log ─────────────────────────────────────────────────────────────
async function fetchAuditLogs() {
  try {
    const resp = await apiFetch('/api/audit');
    if (!resp.ok) return;

    const data = await resp.json();
    state.auditLogs = data.logs || [];
    renderAuditLogs();
  } catch {
    // Non-fatal
  }
}

function renderAuditLogs() {
  const tbody = $('audit-tbody');

  if (state.auditLogs.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="table-empty">No audit entries yet.</td></tr>';
    return;
  }

  tbody.innerHTML = state.auditLogs
    .map((log) => {
      const time = new Date(log.created_at + 'Z').toLocaleString();
      const statusClass = log.status === 'success' ? 'badge-success' : 'badge-error';
      return `
        <tr>
          <td>${escapeHtml(time)}</td>
          <td>${escapeHtml(log.username)}</td>
          <td>${escapeHtml(log.action_id)}</td>
          <td><span class="badge ${statusClass}">${escapeHtml(log.status)}</span></td>
        </tr>
      `;
    })
    .join('');
}

// ── Utilities ─────────────────────────────────────────────────────────────
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Event listeners ───────────────────────────────────────────────────────
$('login-form').addEventListener('submit', handleLogin);
$('logout-btn').addEventListener('click', handleLogout);

// ── Initialize ─────────────────────────────────────────────────────────────
checkSession();
