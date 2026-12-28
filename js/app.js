/**
 * FileFlow Main Application Controller — Navigation, Dashboard Panels, Theme & Security View
 */
(function (FF) {
  'use strict';

  let currentView = 'overview';
  let currentActivityFilter = 'all';

  function applyTheme(theme) {
    const mode = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    FF.storage.getState().theme = mode;
    FF.storage.saveState();
    const sun = document.getElementById('themeIconSun');
    const moon = document.getElementById('themeIconMoon');
    if (sun && moon) {
      sun.classList.toggle('is-hidden', mode === 'light');
      moon.classList.toggle('is-hidden', mode === 'dark');
    }
  }

  function closeAllDropdowns() {
    const notif = document.getElementById('notificationsDropdown');
    const prof = document.getElementById('profileDropdownMenu');
    const notifBtn = document.getElementById('notificationsBtn');
    const profBtn = document.getElementById('profileDropdownBtn');
    if (notif) notif.classList.add('is-hidden');
    if (prof) prof.classList.add('is-hidden');
    if (notifBtn) notifBtn.setAttribute('aria-expanded', 'false');
    if (profBtn) profBtn.setAttribute('aria-expanded', 'false');
  }

  function renderProfileDropdown() {
    const menu = document.getElementById('profileDropdownMenu');
    if (!menu) return;
    const user = FF.auth.getCurrentUser();
    menu.innerHTML = `
      <div style="padding:8px 10px;">
        <div style="font-weight:700;font-size:13px;">${FF.escapeHtml(user.name)}</div>
        <div class="activity-meta">${FF.escapeHtml(user.email)} • ${FF.escapeHtml(user.workspaceName || 'Workspace')}</div>
      </div>
      <div class="menu-divider"></div>
      <button type="button" class="menu-item-btn" data-prof-act="profile">${FF.svgIcon('edit', 14)}<span>Profile &amp; Demo Data</span></button>
      <button type="button" class="menu-item-btn" data-prof-act="team">${FF.svgIcon('share', 14)}<span>Team Workspace</span></button>
      <button type="button" class="menu-item-btn" data-prof-act="security">${FF.svgIcon('file', 14)}<span>Security &amp; Integrations</span></button>
      <button type="button" class="menu-item-btn" data-prof-act="shortcuts">${FF.svgIcon('code', 14)}<span>Keyboard Shortcuts (?)</span></button>
      <div class="menu-divider"></div>
      <button type="button" class="menu-item-btn" data-prof-act="logout">${FF.svgIcon('close', 14)}<span>Log Out / Switch Account</span></button>
    `;

    menu.querySelectorAll('[data-prof-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.profAct;
        closeAllDropdowns();
        if (act === 'profile') FF.auth.openProfileModal();
        if (act === 'team') navigate('team');
        if (act === 'security') navigate('security');
        if (act === 'shortcuts') FF.shortcuts.openShortcutsModal();
        if (act === 'logout') FF.auth.logout();
      });
    });
  }

  function renderRecentActivityPanel() {
    const feed = document.getElementById('recentActivityFeed');
    if (!feed) return;
    const { activities } = FF.storage.getState();
    const filtered = currentActivityFilter === 'all'
      ? activities
      : activities.filter((a) => a.type === currentActivityFilter);

    if (!filtered.length) {
      feed.innerHTML = `
        <div class="empty-state" style="min-height:180px;">
          <h3>No matching activity</h3>
          <p>File uploads, edits, opens, and deletions appear here in real time.</p>
        </div>
      `;
      return;
    }

    feed.innerHTML = filtered.slice(0, 20).map((act) => {
      const iconName = act.type === 'uploaded' ? 'upload'
        : act.type === 'deleted' ? 'trash'
          : act.type === 'opened' ? 'eye'
            : 'edit';
      return `
        <div class="activity-row">
          <div class="activity-icon">${FF.svgIcon(iconName, 14)}</div>
          <div class="activity-copy">
            <div class="activity-title" title="${FF.escapeHtml(act.actionLabel)} ${FF.escapeHtml(act.itemName)}">
              ${FF.escapeHtml(act.actionLabel)} <span>${FF.escapeHtml(act.itemName)}</span>
            </div>
            <div class="activity-meta">${FF.escapeHtml(act.actor || 'Demo User')} • ${FF.formatRelativeTime(act.timestamp)}</div>
          </div>
        </div>
      `;
    }).join('');
  }

  function refreshOverviewWidgets() {
    const state = FF.storage.getState();
    const metrics = FF.analytics.computeMetrics();

    const setEl = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    setEl('statTotalFiles', String(metrics.totalFiles));
    setEl('statTotalFolders', String(metrics.totalFolders));
    setEl('statStorageUsed', FF.formatBytes(metrics.usedBytes));
    setEl('statRecentActivity', `${state.activities.length} events`);

    setEl('navCountAllFiles', String(metrics.totalFiles));
    setEl('navCountFolders', String(metrics.totalFolders));
    setEl('navCountStarred', String(
      state.files.filter((f) => !f.trashed && f.starred).length
      + state.folders.filter((f) => !f.trashed && f.starred).length
    ));
    setEl('navCountTrash', String(
      state.files.filter((f) => f.trashed).length
      + state.folders.filter((f) => f.trashed).length
    ));

    FF.analytics.renderSidebarIndicator(metrics);
    FF.analytics.renderOverviewStoragePanel(document.getElementById('overviewStoragePanel'), metrics);
    renderRecentActivityPanel();
  }

  function renderSecurityIntegrationsView(container) {
    const state = FF.storage.getState();
    const { security, activities } = state;

    const integrationCards = [
      { key: 'googleDrive', name: 'Google Drive', desc: 'OAuth 2.0 sync & bi-directional folder mirroring' },
      { key: 'dropbox', name: 'Dropbox', desc: 'Webhook delta sync & team space connector' },
      { key: 'oneDrive', name: 'OneDrive', desc: 'Microsoft Graph enterprise document sync' },
      { key: 'zapier', name: 'Zapier', desc: 'Automated webhook triggers for uploads & tagging' }
    ];

    const capabilities = [
      { name: 'Two-Factor Authentication (2FA)', status: 'Backend Auth Required', desc: 'TOTP / WebAuthn enrollment UI ready; requires server-side secret verification.' },
      { name: 'End-to-End File Encryption', status: 'Architecture Ready', desc: 'Web Crypto AES-GCM wrapper ready; server KMS / key exchange not connected.' },
      { name: 'OCR Document Search', status: 'Backend / Engine Required', desc: 'Requires OCR worker pipeline (e.g., Tesseract WASM or cloud Vision API).' },
      { name: 'Full-Text Document Indexing', status: 'Backend / Search Engine Required', desc: 'Currently searches names, tags, folders, extensions, dates, and plain-text previews.' },
      { name: 'Expiry Reminders', status: 'Local Notification Check', desc: 'Monitors local simulated share expiry dates on startup; email reminders require backend.' }
    ];

    container.innerHTML = `
      <div class="view-header-card">
        <div>
          <h2>Security, Activity Logs &amp; Integrations</h2>
          <p class="panel-subtitle">Architecture readiness, local activity audit log, and external service connector status.</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="exportAuditLogBtn">Export Activity Log (JSON)</button>
      </div>

      <div class="auth-demo-notice">
        <span>Honest Integration Status: Third-party OAuth providers (Google Drive, Dropbox, OneDrive, Zapier), 2FA, encryption KMS, and OCR require backend API credentials and are not active in this standalone frontend demo.</span>
      </div>

      <div class="two-col-grid">
        <div class="view-panel" style="display:flex;flex-direction:column;gap:10px;">
          <h3 style="font-size:15px;">Security &amp; Advanced Architecture</h3>
          ${capabilities.map((cap) => `
            <div class="activity-row" style="justify-content:space-between;align-items:flex-start;">
              <div>
                <div style="font-weight:600;font-size:13px;">${FF.escapeHtml(cap.name)}</div>
                <div class="activity-meta">${FF.escapeHtml(cap.desc)}</div>
              </div>
              <span class="mono-badge mono-badge-outline" style="flex-shrink:0;">${FF.escapeHtml(cap.status)}</span>
            </div>
          `).join('')}
        </div>

        <div class="view-panel" style="display:flex;flex-direction:column;gap:10px;">
          <h3 style="font-size:15px;">External Cloud Integrations</h3>
          ${integrationCards.map((intg) => `
            <div class="activity-row" style="justify-content:space-between;align-items:center;">
              <div>
                <div style="font-weight:600;font-size:13px;">${FF.escapeHtml(intg.name)}</div>
                <div class="activity-meta">${FF.escapeHtml(intg.desc)}</div>
              </div>
              <button type="button" class="btn btn-secondary btn-xs" data-config-intg="${intg.key}">Not Configured</button>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="view-panel" style="display:flex;flex-direction:column;gap:10px;">
        <h3 style="font-size:15px;">Workspace Activity Audit Log (${activities.length} entries)</h3>
        <div class="file-table-wrap" style="max-height:300px;overflow-y:auto;">
          <table class="file-table">
            <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Item</th></tr></thead>
            <tbody>
              ${activities.slice(0, 30).map((a) => `
                <tr>
                  <td>${FF.formatDateTime(a.timestamp)}</td>
                  <td>${FF.escapeHtml(a.actor || 'Demo User')}</td>
                  <td><span class="mono-badge">${FF.escapeHtml(a.actionLabel)}</span></td>
                  <td>${FF.escapeHtml(a.itemName)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('#exportAuditLogBtn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(activities, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fileflow-activity-log-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      FF.toast('Activity log exported.');
    });

    container.querySelectorAll('[data-config-intg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.configIntg;
        const label = security.integrations[key]?.label || key;
        FF.openModal({
          title: `${label} Integration`,
          bodyHtml: `
            <div class="auth-demo-notice">
              <span>${FF.escapeHtml(label)} is not connected. Connecting third-party cloud storage requires OAuth 2.0 client credentials and a backend token exchange server.</span>
            </div>
            <p class="form-hint">Once your backend API endpoint is deployed, register the webhook/OAuth callback URL in your deployment configuration.</p>
          `,
          footerHtml: `<button type="button" class="btn btn-primary btn-sm" data-modal-done>Close</button>`,
          onMount: (dialog) => dialog.querySelector('[data-modal-done]').addEventListener('click', FF.closeModal)
        });
      });
    });
  }

  function renderExplorerDedicatedView(container, scope, title, subtitle) {
    FF.files.explorerState.scope = scope;
    const isTrash = scope === 'trash';

    container.innerHTML = `
      <div class="view-header-card">
        <div>
          <h2>${FF.escapeHtml(title)}</h2>
          <p class="panel-subtitle">${FF.escapeHtml(subtitle)}</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${isTrash
            ? `<button type="button" class="btn btn-danger btn-sm" id="dedicatedEmptyTrashBtn">Empty Trash</button>`
            : `
              <button type="button" class="btn btn-secondary btn-sm" id="dedicatedNewFolderBtn">+ New Folder</button>
              <button type="button" class="btn btn-primary btn-sm" id="dedicatedUploadBtn">Upload Files</button>
            `
          }
        </div>
      </div>
      <div class="view-panel" id="dedicatedExplorerMount"></div>
    `;

    const emptyTrashBtn = container.querySelector('#dedicatedEmptyTrashBtn');
    if (emptyTrashBtn) emptyTrashBtn.addEventListener('click', () => FF.files.emptyTrash());
    const newFldBtn = container.querySelector('#dedicatedNewFolderBtn');
    if (newFldBtn) newFldBtn.addEventListener('click', () => FF.folders.openCreateFolderModal());
    const upBtn = container.querySelector('#dedicatedUploadBtn');
    if (upBtn) upBtn.addEventListener('click', () => FF.upload.openUploadModal());

    FF.files.renderExplorer(container.querySelector('#dedicatedExplorerMount'));
  }

  function navigate(viewName) {
    currentView = viewName || 'overview';
    FF.files.closeContextMenu();
    closeAllDropdowns();

    // Close mobile sidebar if open
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (sidebar && sidebar.classList.contains('is-mobile-open')) {
      sidebar.classList.remove('is-mobile-open');
      if (backdrop) backdrop.classList.add('is-hidden');
    }

    document.querySelectorAll('.nav-item[data-nav]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.nav === currentView);
    });

    const overviewEl = document.getElementById('overviewView');
    const dedicatedEl = document.getElementById('dedicatedView');
    if (!overviewEl || !dedicatedEl) return;

    if (currentView === 'overview') {
      overviewEl.classList.remove('is-hidden');
      dedicatedEl.classList.add('is-hidden');
      dedicatedEl.innerHTML = '';
      FF.files.explorerState.scope = 'all';
    } else {
      overviewEl.classList.add('is-hidden');
      dedicatedEl.classList.remove('is-hidden');
    }

    refreshAll();
  }

  function refreshAll() {
    refreshOverviewWidgets();

    const overviewEl = document.getElementById('overviewView');
    const dedicatedEl = document.getElementById('dedicatedView');
    const subtitleEl = document.getElementById('explorerContextSubtitle');

    if (currentView === 'overview') {
      if (subtitleEl) {
        subtitleEl.textContent = FF.folders.getFolderPathString(FF.files.explorerState.currentFolderId);
      }
      FF.files.renderExplorer(document.getElementById('overviewExplorerSlot'));
      return;
    }

    if (!dedicatedEl) return;
    if (currentView === 'all-files') {
      renderExplorerDedicatedView(dedicatedEl, 'all', 'All Files', 'Browse folders, filter by format/size/date/tags, and perform bulk actions.');
    } else if (currentView === 'folders') {
      FF.folders.renderMyFoldersView(dedicatedEl);
    } else if (currentView === 'recent') {
      renderExplorerDedicatedView(dedicatedEl, 'recent', 'Recent Files', 'Files sorted by most recently opened, modified, or uploaded.');
    } else if (currentView === 'starred') {
      renderExplorerDedicatedView(dedicatedEl, 'starred', 'Starred Items', 'Quick access to your pinned files and folders.');
    } else if (currentView === 'shared') {
      FF.sharing.renderSharedWithMeView(dedicatedEl);
    } else if (currentView === 'trash') {
      renderExplorerDedicatedView(dedicatedEl, 'trash', 'Trash', 'Restore deleted files and folders or remove them permanently.');
    } else if (currentView === 'duplicates') {
      FF.files.renderDuplicatesView(dedicatedEl);
    } else if (currentView === 'ai-assistant') {
      FF.ai.renderAIAssistantView(dedicatedEl);
    } else if (currentView === 'analytics') {
      FF.analytics.renderFullAnalyticsView(dedicatedEl);
    } else if (currentView === 'auto-organize') {
      FF.files.renderAutoOrganizeView(dedicatedEl);
    } else if (currentView === 'notes') {
      FF.notes.renderNotesView(dedicatedEl);
    } else if (currentView === 'team') {
      FF.sharing.renderTeamWorkspaceView(dedicatedEl);
    } else if (currentView === 'security') {
      renderSecurityIntegrationsView(dedicatedEl);
    }

    if (overviewEl) overviewEl.classList.toggle('is-hidden', currentView !== 'overview');
  }

  function checkShareExpiryReminders() {
    const shares = FF.storage.getState().shares || [];
    const now = Date.now();
    const weekMs = 86400000 * 7;
    shares.forEach((s) => {
      if (!s.revoked && s.expiryDate) {
        const expTs = new Date(s.expiryDate).getTime();
        if (!Number.isNaN(expTs) && expTs >= now && expTs - now <= weekMs) {
          FF.notifications.add('Share Link Expiring Soon', `"${s.targetName}" simulated share expires on ${s.expiryDate}.`, 'share');
        }
      }
    });
  }

  function bindShellEvents() {
    // Sidebar Navigation
    document.querySelectorAll('.nav-item[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.dataset.nav));
    });

    const brandHome = document.getElementById('brandHomeLink');
    if (brandHome) {
      brandHome.addEventListener('click', (e) => {
        e.preventDefault();
        FF.files.explorerState.currentFolderId = null;
        navigate('overview');
      });
    }

    // Sidebar toggle (Desktop collapse & Mobile drawer)
    const toggleBtn = document.getElementById('sidebarToggleBtn');
    const closeMobileBtn = document.getElementById('mobileSidebarCloseBtn');
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    const workspaceBody = document.querySelector('.workspace-body');

    const toggleSidebar = () => {
      if (window.innerWidth <= 1024) {
        const open = !sidebar.classList.contains('is-mobile-open');
        sidebar.classList.toggle('is-mobile-open', open);
        if (backdrop) backdrop.classList.toggle('is-hidden', !open);
        toggleBtn.setAttribute('aria-expanded', String(open));
      } else if (workspaceBody) {
        const collapsed = workspaceBody.classList.toggle('is-sidebar-collapsed');
        toggleBtn.setAttribute('aria-expanded', String(!collapsed));
      }
    };

    if (toggleBtn) toggleBtn.addEventListener('click', toggleSidebar);
    if (closeMobileBtn) closeMobileBtn.addEventListener('click', toggleSidebar);
    if (backdrop) backdrop.addEventListener('click', toggleSidebar);

    // Topbar actions
    document.getElementById('topUploadBtn')?.addEventListener('click', () => FF.upload.openUploadModal());
    document.getElementById('bannerUploadBtn')?.addEventListener('click', () => FF.upload.openUploadModal());
    document.getElementById('bannerNewFolderBtn')?.addEventListener('click', () => FF.folders.openCreateFolderModal());
    document.getElementById('sidebarAddFolderBtn')?.addEventListener('click', () => FF.folders.openCreateFolderModal());
    document.getElementById('bannerAutoSortBtn')?.addEventListener('click', () => navigate('auto-organize'));
    document.getElementById('overviewOpenAllFilesBtn')?.addEventListener('click', () => navigate('all-files'));
    document.getElementById('overviewFullAnalyticsBtn')?.addEventListener('click', () => navigate('analytics'));

    document.getElementById('sidebarAddNoteBtn')?.addEventListener('click', () => {
      FF.notes.createNote(FF.files.explorerState.currentFolderId);
      navigate('notes');
    });
    document.getElementById('sidebarAiBtn')?.addEventListener('click', () => navigate('ai-assistant'));

    document.getElementById('sidebarAuthBtn')?.addEventListener('click', () => FF.auth.logout());

    document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    // Notifications popover
    const notifBtn = document.getElementById('notificationsBtn');
    const notifDrop = document.getElementById('notificationsDropdown');
    if (notifBtn && notifDrop) {
      notifBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = notifDrop.classList.contains('is-hidden');
        closeAllDropdowns();
        if (willOpen) {
          FF.notifications.renderDropdown();
          notifDrop.classList.remove('is-hidden');
          notifBtn.setAttribute('aria-expanded', 'true');
        }
      });
    }

    // Profile dropdown
    const profBtn = document.getElementById('profileDropdownBtn');
    const profDrop = document.getElementById('profileDropdownMenu');
    if (profBtn && profDrop) {
      profBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = profDrop.classList.contains('is-hidden');
        closeAllDropdowns();
        if (willOpen) {
          renderProfileDropdown();
          profDrop.classList.remove('is-hidden');
          profBtn.setAttribute('aria-expanded', 'true');
        }
      });
    }

    // Activity filter pills
    document.querySelectorAll('#activityFilterBar [data-activity-filter]').forEach((chip) => {
      chip.addEventListener('click', () => {
        currentActivityFilter = chip.dataset.activityFilter;
        document.querySelectorAll('#activityFilterBar [data-activity-filter]').forEach((c) => {
          c.classList.toggle('is-active', c === chip);
        });
        renderRecentActivityPanel();
      });
    });

    // Global click outside closes dropdowns and context menu
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.dropdown-wrap')) {
        closeAllDropdowns();
      }
      if (!e.target.closest('#contextMenu')) {
        FF.files.closeContextMenu();
      }
    });
  }

  async function bootstrap() {
    applyTheme(FF.storage.getState().theme || 'light');
    FF.auth.init();
    await FF.storage.seedStarterWorkspace();
    checkShareExpiryReminders();
    FF.notifications.updateBadge();
    FF.search.init();
    FF.upload.init();
    FF.shortcuts.init();
    bindShellEvents();
    navigate('overview');
  }

  FF.app = {
    navigate,
    refreshAll,
    refreshOverviewWidgets,
    closeAllDropdowns
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(window.FileFlow = window.FileFlow || {});
