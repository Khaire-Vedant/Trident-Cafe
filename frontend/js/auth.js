(function () {
  const DASHBOARDS = {
    admin: 'admindashboard.html',
    staff: 'staffdashboard.html',
    kitchen: 'kitchendashboard.html'
  };
  const TOKEN_KEY = 'trident_auth_token';
  const USER_KEY = 'trident_auth_user';

  function getToken() { return sessionStorage.getItem(TOKEN_KEY) || ''; }
  function clearAuth() { sessionStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(USER_KEY); }
  function saveAuth(user, token) {
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  }
  function updateCurrentUser(user) {
    if (user) sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  // Attach the tab-specific bearer token to every API request. This is the key
  // isolation mechanism: sessionStorage belongs to this browser tab, unlike
  // the legacy express-session cookie.
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init = {}) {
    const token = getToken();
    const url = typeof input === 'string' ? input : input?.url || '';
    if (token && url.startsWith('/api/')) {
      const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
      if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
      init = { ...init, headers };
    }
    return nativeFetch(input, init);
  };

  async function login(form) {
    const username = form.elements.username.value.trim();
    const password = form.elements.password.value;
    const requestedRole = String(form.dataset.role || form.querySelector('[name=role]')?.value || '').trim().toLowerCase();
    const button = form.querySelector('button[type="submit"]');
    const error = form.querySelector('.login-error');

    if (error) error.textContent = '';
    if (!requestedRole) {
      if (error) error.textContent = 'Please select a role first.';
      return;
    }
    button.disabled = true;
    button.textContent = 'Signing in...';

    try {
      const response = await nativeFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ username, password, role: requestedRole })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to sign in');

      if (requestedRole && data.user.role !== requestedRole) {
        // The token belongs only to this tab, so revoke exactly this login.
        await nativeFetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { Authorization: `Bearer ${data.token}` }
        });
        throw new Error(`This account is not a ${requestedRole || 'selected'} account.`);
      }

      saveAuth(data.user, data.token);
      window.location.replace(DASHBOARDS[data.user.role] || 'login.html');
    } catch (err) {
      if (error) error.textContent = err.message;
      else alert(err.message);
      button.disabled = false;
      button.textContent = 'Login';
    }
  }

  function attachLogin() {
    const form = document.querySelector('#loginForm');
    if (!form) return;
    form.addEventListener('submit', event => { event.preventDefault(); login(form); });
  }

  async function guard(allowedRoles) {
    try {
      const response = await nativeFetch('/api/auth/me', {
        credentials: 'same-origin',
        headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : undefined
      });
      if (!response.ok) throw new Error('Not authenticated');
      const data = await response.json();
      saveAuth(data.user, getToken());
      if (!allowedRoles.includes(data.user.role)) {
        window.location.replace(DASHBOARDS[data.user.role] || 'login.html');
        return;
      }
      const roleLabels = { admin: 'Admin', staff: 'Staff', kitchen: 'Chef' };
      const roleLabel = roleLabels[data.user.role] || data.user.role;
      const displayName = `${data.user.name || data.user.username} - ${roleLabel}`;
      document.querySelectorAll('[data-user-name]').forEach(el => el.textContent = data.user.name || data.user.username);
      document.querySelectorAll('[data-user-role]').forEach(el => el.textContent = roleLabel);

      // Keep one consistent identity box on every authenticated page, including Settings.
      ensureUserDisplayBox(displayName);
      document.querySelectorAll('[data-user-display]').forEach(el => el.textContent = displayName);
      document.documentElement.classList.add('trident-authenticated');
    } catch (_) {
      clearAuth();
      window.location.replace('login.html');
    }
  }


  function ensureUserDisplayBox(displayName) {
    if (!document.getElementById('trident-user-display-style')) {
      const style = document.createElement('style');
      style.id = 'trident-user-display-style';
      style.textContent = `
        .sidebar .user-info {
          text-align: center;
          margin-bottom: 30px;
          background: rgba(255,255,255,0.05);
          padding: 15px;
          border-radius: 8px;
        }
        .sidebar .user-info small {
          display: block;
          color: #aaa;
          font-size: 11px;
          text-transform: uppercase;
        }
        .sidebar .user-info strong {
          display: block;
          margin-top: 3px;
          font-size: 16px;
          color: white;
          overflow-wrap: anywhere;
          line-height: 1.35;
        }
      `;
      document.head.appendChild(style);
    }

    const sidebar = document.querySelector('.sidebar');
    if (!sidebar) return;

    // Reuse the page's existing identity box when present; otherwise create it.
    let box = sidebar.querySelector('.user-info');
    if (!box) {
      box = document.createElement('div');
      box.className = 'user-info';
      box.innerHTML = '<small>Logged in as</small><strong data-user-display></strong>';
      const nav = sidebar.querySelector('.nav-links');
      if (nav) sidebar.insertBefore(box, nav);
      else sidebar.appendChild(box);
    }

    // Remove the previous dynamically-created class if an older build left it behind.
    sidebar.querySelectorAll('.trident-user-info').forEach(old => {
      if (old !== box) old.remove();
    });

    // There must be exactly one identity box.
    sidebar.querySelectorAll('.user-info').forEach(other => {
      if (other !== box) other.remove();
    });

    let display = box.querySelector('[data-user-display]');
    if (!display) {
      box.innerHTML = '<small>Logged in as</small><strong data-user-display></strong>';
      display = box.querySelector('[data-user-display]');
    }
    if (display) display.textContent = displayName;
  }

  async function logout(event) {
    if (event) event.preventDefault();
    try {
      const token = getToken();
      await nativeFetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      });
    } finally {
      clearAuth();
      window.location.replace('login.html');
    }
  }

  window.TridentAuth = { guard, logout, getToken, clearAuth, updateCurrentUser, getCurrentUser: () => { try { return JSON.parse(sessionStorage.getItem(USER_KEY)||'null'); } catch(_) { return null; } } };
  document.addEventListener('DOMContentLoaded', () => {
    attachLogin();
    const role = document.body.dataset.authRole;
    if (role) guard([role]);
    document.querySelectorAll('.logout-btn').forEach(link => link.addEventListener('click', logout));
  });
})();
