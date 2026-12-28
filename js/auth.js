/**
 * FileFlow Authentication Module — Clearly Labeled Local Demo Account System
 */
(function (FF) {
  'use strict';

  const AUTH_KEY = 'fileflow_auth_v1';

  const DEFAULT_AUTH = {
    loggedIn: true,
    activeEmail: 'demo@fileflow.local',
    accounts: [
      {
        id: 'acc_demo',
        name: 'Demo User',
        email: 'demo@fileflow.local',
        workspaceName: 'Personal Organizer',
        role: 'Local Demo',
        passwordNote: 'demo1234',
        createdAt: Date.now()
      }
    ],
    pendingResetEmail: ''
  };

  function loadAuth() {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      if (!raw) return { ...DEFAULT_AUTH, accounts: [...DEFAULT_AUTH.accounts] };
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_AUTH,
        ...parsed,
        accounts: Array.isArray(parsed.accounts) && parsed.accounts.length ? parsed.accounts : [...DEFAULT_AUTH.accounts]
      };
    } catch {
      return { ...DEFAULT_AUTH, accounts: [...DEFAULT_AUTH.accounts] };
    }
  }

  let authState = loadAuth();
  let currentAuthTab = 'login';

  function saveAuth() {
    try {
      localStorage.setItem(AUTH_KEY, JSON.stringify(authState));
    } catch (err) {
      console.warn('Auth persistence failed:', err);
    }
  }

  function getCurrentUser() {
    const found = authState.accounts.find((a) => a.email === authState.activeEmail);
    return found || authState.accounts[0];
  }

  function getInitials(name) {
    const parts = String(name || 'DU').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function syncUserUI() {
    const user = getCurrentUser();
    const initials = getInitials(user.name);
    const ids = {
      topUserAvatar: initials,
      topUserName: user.name,
      topUserRole: user.role || 'Local Demo',
      sidebarUserAvatar: initials,
      sidebarUserName: user.name,
      sidebarUserEmail: user.email
    };
    Object.entries(ids).forEach(([id, val]) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    });

    const authShell = document.getElementById('authShell');
    const appShell = document.getElementById('appShell');
    if (authShell && appShell) {
      authShell.classList.toggle('is-hidden', authState.loggedIn);
      appShell.classList.toggle('is-hidden', !authState.loggedIn);
    }
  }

  function renderAuthForm(tab = currentAuthTab) {
    currentAuthTab = tab;
    const tabs = document.querySelectorAll('[data-auth-tab]');
    tabs.forEach((btn) => {
      const active = btn.dataset.authTab === tab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    const host = document.getElementById('authFormHost');
    if (!host) return;

    if (tab === 'login') {
      host.innerHTML = `
        <form id="authLoginForm" style="display:flex;flex-direction:column;gap:12px;">
          <div class="form-field">
            <label class="form-label" for="loginEmail">Email</label>
            <input class="input" id="loginEmail" type="email" value="demo@fileflow.local" required>
          </div>
          <div class="form-field">
            <label class="form-label" for="loginPassword">Password (Demo)</label>
            <input class="input" id="loginPassword" type="password" value="demo1234" required>
          </div>
          <div id="authMessage" class="form-error is-hidden"></div>
          <button type="submit" class="btn btn-primary btn-full">Sign In to Workspace</button>
        </form>
      `;
      host.querySelector('#authLoginForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const email = host.querySelector('#loginEmail').value.trim().toLowerCase();
        const pass = host.querySelector('#loginPassword').value;
        const account = authState.accounts.find((a) => a.email.toLowerCase() === email);
        const msg = host.querySelector('#authMessage');
        if (!account || account.passwordNote !== pass) {
          msg.textContent = 'Invalid demo email or password. Try demo@fileflow.local / demo1234.';
          msg.classList.remove('is-hidden');
          return;
        }
        authState.loggedIn = true;
        authState.activeEmail = account.email;
        saveAuth();
        syncUserUI();
        FF.toast(`Signed in as ${account.name} (Local Demo)`);
      });
      return;
    }

    if (tab === 'signup') {
      host.innerHTML = `
        <form id="authSignupForm" style="display:flex;flex-direction:column;gap:12px;">
          <div class="form-field">
            <label class="form-label" for="signupName">Full Name</label>
            <input class="input" id="signupName" type="text" placeholder="Jordan Vance" required>
          </div>
          <div class="form-field">
            <label class="form-label" for="signupEmail">Email</label>
            <input class="input" id="signupEmail" type="email" placeholder="jordan@example.com" required>
          </div>
          <div class="form-field">
            <label class="form-label" for="signupPassword">Demo Password</label>
            <input class="input" id="signupPassword" type="password" minlength="4" placeholder="At least 4 characters" required>
          </div>
          <div id="authMessage" class="form-error is-hidden"></div>
          <button type="submit" class="btn btn-primary btn-full">Create Local Demo Account</button>
        </form>
      `;
      host.querySelector('#authSignupForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = host.querySelector('#signupName').value.trim();
        const email = host.querySelector('#signupEmail').value.trim().toLowerCase();
        const passwordNote = host.querySelector('#signupPassword').value;
        const msg = host.querySelector('#authMessage');
        if (authState.accounts.some((a) => a.email.toLowerCase() === email)) {
          msg.textContent = 'A local demo account with this email already exists.';
          msg.classList.remove('is-hidden');
          return;
        }
        const acc = {
          id: FF.uid('acc'),
          name,
          email,
          workspaceName: `${name.split(' ')[0]}'s Workspace`,
          role: 'Local Demo',
          passwordNote,
          createdAt: Date.now()
        };
        authState.accounts.push(acc);
        authState.activeEmail = acc.email;
        authState.loggedIn = true;
        saveAuth();
        syncUserUI();
        FF.toast(`Created local demo account for ${name}`);
      });
      return;
    }

    if (tab === 'forgot') {
      host.innerHTML = `
        <form id="authForgotForm" style="display:flex;flex-direction:column;gap:12px;">
          <p class="form-hint">Enter your local demo email to simulate a password reset verification flow.</p>
          <div class="form-field">
            <label class="form-label" for="forgotEmail">Account Email</label>
            <input class="input" id="forgotEmail" type="email" value="${FF.escapeHtml(authState.activeEmail)}" required>
          </div>
          <div id="authMessage" class="form-error is-hidden"></div>
          <button type="submit" class="btn btn-primary btn-full">Send Simulated Reset Code</button>
        </form>
      `;
      host.querySelector('#authForgotForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const email = host.querySelector('#forgotEmail').value.trim().toLowerCase();
        const found = authState.accounts.find((a) => a.email.toLowerCase() === email);
        const msg = host.querySelector('#authMessage');
        if (!found) {
          msg.textContent = 'No local demo account matched that email.';
          msg.classList.remove('is-hidden');
          return;
        }
        authState.pendingResetEmail = found.email;
        saveAuth();
        FF.toast('Simulated reset code ready (Demo code: 000000)');
        renderAuthForm('reset');
      });
      return;
    }

    if (tab === 'reset') {
      host.innerHTML = `
        <form id="authResetForm" style="display:flex;flex-direction:column;gap:12px;">
          <div class="form-field">
            <label class="form-label" for="resetEmail">Account Email</label>
            <input class="input" id="resetEmail" type="email" value="${FF.escapeHtml(authState.pendingResetEmail || authState.activeEmail)}" required>
          </div>
          <div class="form-field">
            <label class="form-label" for="resetNewPass">New Demo Password</label>
            <input class="input" id="resetNewPass" type="password" minlength="4" required>
          </div>
          <div id="authMessage" class="form-error is-hidden"></div>
          <button type="submit" class="btn btn-primary btn-full">Update Local Demo Password</button>
        </form>
      `;
      host.querySelector('#authResetForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const email = host.querySelector('#resetEmail').value.trim().toLowerCase();
        const newPass = host.querySelector('#resetNewPass').value;
        const found = authState.accounts.find((a) => a.email.toLowerCase() === email);
        const msg = host.querySelector('#authMessage');
        if (!found) {
          msg.textContent = 'Account not found in local demo store.';
          msg.classList.remove('is-hidden');
          return;
        }
        found.passwordNote = newPass;
        authState.pendingResetEmail = '';
        saveAuth();
        FF.toast('Local demo password updated.');
        renderAuthForm('login');
      });
    }
  }

  function logout() {
    authState.loggedIn = false;
    saveAuth();
    syncUserUI();
    renderAuthForm('login');
    FF.toast('Signed out of local demo session.');
  }

  function loginAsDemo() {
    authState.loggedIn = true;
    authState.activeEmail = authState.accounts[0].email;
    saveAuth();
    syncUserUI();
    FF.toast('Signed in as Demo User.');
  }

  function openProfileModal() {
    const user = getCurrentUser();
    FF.openModal({
      title: 'User Profile & Workspace Preferences',
      bodyHtml: `
        <div class="auth-demo-notice">
          <span>Local Demo Account — Profile changes persist in LocalStorage only. Account isolation & server auth require a backend service.</span>
        </div>
        <form id="profileModalForm" style="display:flex;flex-direction:column;gap:12px;">
          <div class="form-field">
            <label class="form-label" for="profName">Display Name</label>
            <input class="input" id="profName" value="${FF.escapeHtml(user.name)}" required>
          </div>
          <div class="form-field">
            <label class="form-label" for="profEmail">Email</label>
            <input class="input" id="profEmail" type="email" value="${FF.escapeHtml(user.email)}" required>
          </div>
          <div class="form-field">
            <label class="form-label" for="profWorkspace">Workspace Label</label>
            <input class="input" id="profWorkspace" value="${FF.escapeHtml(user.workspaceName || 'Personal Organizer')}">
          </div>
        </form>
        <div class="menu-divider"></div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center;">
          <span class="form-hint">Reset or wipe local demo IndexedDB files</span>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-secondary btn-sm" id="resetDemoDataBtn">Reset Demo Files</button>
            <button type="button" class="btn btn-secondary btn-sm" id="wipeAllDataBtn">Empty Workspace</button>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary btn-sm" data-modal-cancel>Cancel</button>
        <button type="submit" form="profileModalForm" class="btn btn-primary btn-sm">Save Profile</button>
      `,
      onMount: (dialog) => {
        dialog.querySelector('[data-modal-cancel]').addEventListener('click', FF.closeModal);
        dialog.querySelector('#profileModalForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const newName = dialog.querySelector('#profName').value.trim();
          const newEmail = dialog.querySelector('#profEmail').value.trim();
          const newWs = dialog.querySelector('#profWorkspace').value.trim();
          if (!newName || !newEmail) return;
          user.name = newName;
          user.email = newEmail;
          user.workspaceName = newWs;
          authState.activeEmail = newEmail;
          saveAuth();
          syncUserUI();
          FF.closeModal();
          FF.toast('Profile updated.');
        });

        dialog.querySelector('#resetDemoDataBtn').addEventListener('click', async () => {
          const ok = await FF.confirm({
            title: 'Reset Workspace to Starter Demo?',
            message: 'This replaces current files and folders in IndexedDB with the starter demo files.',
            confirmLabel: 'Reset Demo'
          });
          if (!ok) return;
          await FF.storage.resetWorkspaceToDemo();
          FF.closeModal();
          if (FF.app) FF.app.refreshAll();
          FF.toast('Workspace reset to starter demo files.');
        });

        dialog.querySelector('#wipeAllDataBtn').addEventListener('click', async () => {
          const ok = await FF.confirm({
            title: 'Clear All Local Files?',
            message: 'All uploaded files, folders, and version blobs stored in browser IndexedDB will be permanently deleted.',
            confirmLabel: 'Clear Everything',
            danger: true
          });
          if (!ok) return;
          await FF.storage.clearAllWorkspaceData();
          FF.closeModal();
          if (FF.app) FF.app.refreshAll();
          FF.toast('All local workspace files cleared.');
        });
      }
    });
  }

  function init() {
    document.querySelectorAll('[data-auth-tab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => renderAuthForm(tabBtn.dataset.authTab));
    });
    const quickBtn = document.getElementById('authQuickDemoBtn');
    if (quickBtn) quickBtn.addEventListener('click', loginAsDemo);
    renderAuthForm('login');
    syncUserUI();
  }

  FF.auth = {
    init,
    getCurrentUser,
    getInitials,
    syncUserUI,
    logout,
    loginAsDemo,
    openProfileModal
  };
})(window.FileFlow = window.FileFlow || {});
