/**
 * FileFlow Sharing & Team Workspace — Simulated Link Sharing, Permissions & Team UI
 */
(function (FF) {
  'use strict';

  function openShareModal(targetType, targetId) {
    const item = targetType === 'folder' ? FF.folders.getFolder(targetId) : FF.files.getFile(targetId);
    if (!item) return;

    const state = FF.storage.getState();
    const existing = state.shares.find((s) => s.targetType === targetType && s.targetId === targetId && !s.revoked);

    const renderBody = (dialog) => {
      const activeShare = state.shares.find((s) => s.targetType === targetType && s.targetId === targetId && !s.revoked);
      const mount = dialog.querySelector('#shareModalMount');
      if (!mount) return;

      mount.innerHTML = `
        <div class="auth-demo-notice">
          <span>Simulated Share Links — Generated URLs are frontend demo previews only. Real encrypted access control and external link sharing require a backend service.</span>
        </div>
        <form id="shareConfigForm" style="display:flex;flex-direction:column;gap:12px;">
          <div class="two-col-grid">
            <div class="form-field">
              <label class="form-label" for="sharePermissionSelect">Access Permission</label>
              <select class="select" id="sharePermissionSelect">
                <option value="Viewer" ${(activeShare?.permission || 'Viewer') === 'Viewer' ? 'selected' : ''}>Viewer (Read &amp; Download)</option>
                <option value="Editor" ${activeShare?.permission === 'Editor' ? 'selected' : ''}>Editor (Can Modify)</option>
              </select>
            </div>
            <div class="form-field">
              <label class="form-label" for="shareExpiryInput">Expiry Date (Optional)</label>
              <input class="input" type="date" id="shareExpiryInput" value="${FF.escapeHtml(activeShare?.expiryDate || '')}">
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary btn-sm">${activeShare ? 'Update Simulated Link' : 'Generate Simulated Share Link'}</button>
            ${activeShare ? '<button type="button" class="btn btn-secondary btn-sm" id="revokeShareBtn">Revoke Access</button>' : ''}
          </div>
        </form>
        ${activeShare ? `
          <div class="storage-summary-box">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="mono-badge">Simulated Link • ${FF.escapeHtml(activeShare.permission)}</span>
              ${activeShare.expiryDate ? `<span class="activity-meta">Expires ${FF.escapeHtml(activeShare.expiryDate)}</span>` : '<span class="activity-meta">No expiry</span>'}
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <input class="input" readonly id="shareLinkReadout" value="${FF.escapeHtml(activeShare.link)}">
              <button type="button" class="btn btn-secondary btn-sm" id="copyShareLinkBtn">Copy Link</button>
            </div>
          </div>
        ` : ''}
      `;

      mount.querySelector('#shareConfigForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const permission = mount.querySelector('#sharePermissionSelect').value;
        const expiryDate = mount.querySelector('#shareExpiryInput').value;
        if (activeShare) {
          activeShare.permission = permission;
          activeShare.expiryDate = expiryDate;
        } else {
          const token = FF.uid('sim');
          state.shares.unshift({
            id: FF.uid('shr'),
            targetId,
            targetType,
            targetName: item.name,
            permission,
            expiryDate,
            link: `https://fileflow.demo.local/share/${token}?mode=simulated`,
            createdAt: Date.now(),
            revoked: false
          });
        }
        FF.storage.saveState();
        FF.notifications.add('Simulated Share Link Updated', `${item.name} (${permission})`, 'share');
        FF.toast('Simulated share link saved.');
        renderBody(dialog);
      });

      const revokeBtn = mount.querySelector('#revokeShareBtn');
      if (revokeBtn && activeShare) {
        revokeBtn.addEventListener('click', () => {
          activeShare.revoked = true;
          FF.storage.saveState();
          FF.toast(`Revoked access for "${item.name}".`);
          renderBody(dialog);
          if (FF.app) FF.app.refreshAll();
        });
      }

      const copyBtn = mount.querySelector('#copyShareLinkBtn');
      if (copyBtn && activeShare) {
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(activeShare.link);
            FF.toast('Simulated link copied to clipboard.');
          } catch {
            mount.querySelector('#shareLinkReadout').select();
            document.execCommand('copy');
            FF.toast('Simulated link copied.');
          }
        });
      }
    };

    FF.openModal({
      title: `Share ${targetType === 'folder' ? 'Folder' : 'File'} — ${item.name}`,
      bodyHtml: `<div id="shareModalMount" style="display:flex;flex-direction:column;gap:12px;"></div>`,
      footerHtml: `<button type="button" class="btn btn-secondary btn-sm" data-modal-done>Done</button>`,
      onMount: (dialog) => {
        renderBody(dialog);
        dialog.querySelector('[data-modal-done]').addEventListener('click', FF.closeModal);
      }
    });
  }

  function renderSharedWithMeView(container) {
    const state = FF.storage.getState();
    const activeLinks = state.shares.filter((s) => !s.revoked);

    const simulatedInbound = [
      { name: 'Q4-Design-System-Specs.pdf', owner: 'Alex Morgan', permission: 'Editor', sharedAt: 'Simulated collaborator share', size: '2.4 MB' },
      { name: 'Vendor-Compliance-Checklist.csv', owner: 'Samira Chen', permission: 'Viewer', sharedAt: 'Simulated collaborator share', size: '184 KB' }
    ];

    container.innerHTML = `
      <div class="view-header-card">
        <div>
          <h2>Shared With Me &amp; Active Links</h2>
          <p class="panel-subtitle">Manage simulated share permissions, expiry dates, and inbound collaborator previews.</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="goToTeamWsBtn">Open Team Workspace</button>
      </div>

      <div class="auth-demo-notice">
        <span>Frontend Demo Mode: External sharing, access tokens, and inbound collaborator feeds are simulated until a backend service is connected.</span>
      </div>

      <div class="view-panel" style="display:flex;flex-direction:column;gap:12px;">
        <h3 style="font-size:15px;">Your Outgoing Simulated Share Links (${activeLinks.length})</h3>
        ${activeLinks.length === 0 ? `
          <div class="empty-state" style="min-height:150px;">
            <h3>No active outgoing share links</h3>
            <p>Use the Share option on any file or folder in the Explorer to create a simulated link.</p>
          </div>
        ` : `
          <div class="file-table-wrap">
            <table class="file-table">
              <thead><tr><th>Item</th><th>Type</th><th>Permission</th><th>Expiry</th><th>Link</th><th>Actions</th></tr></thead>
              <tbody>
                ${activeLinks.map((s) => `
                  <tr>
                    <td><strong>${FF.escapeHtml(s.targetName)}</strong></td>
                    <td><span class="mono-badge">${FF.escapeHtml(s.targetType)}</span></td>
                    <td><span class="mono-badge mono-badge-solid">${FF.escapeHtml(s.permission)}</span></td>
                    <td>${s.expiryDate ? FF.escapeHtml(s.expiryDate) : 'No expiry'}</td>
                    <td style="font-family:var(--font-mono);font-size:11px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${FF.escapeHtml(s.link)}</td>
                    <td style="white-space:nowrap;">
                      <button type="button" class="btn btn-secondary btn-xs" data-share-copy="${FF.escapeHtml(s.link)}">Copy</button>
                      <button type="button" class="btn btn-ghost btn-xs" data-share-revoke="${s.id}">Revoke</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>

      <div class="view-panel" style="display:flex;flex-direction:column;gap:12px;">
        <h3 style="font-size:15px;">Inbound Shared Items (Simulated Preview)</h3>
        <div class="file-table-wrap">
          <table class="file-table">
            <thead><tr><th>Name</th><th>Shared By</th><th>Permission</th><th>Size</th><th>Status</th></tr></thead>
            <tbody>
              ${simulatedInbound.map((item) => `
                <tr>
                  <td><strong>${FF.escapeHtml(item.name)}</strong></td>
                  <td>${FF.escapeHtml(item.owner)}</td>
                  <td><span class="mono-badge">${FF.escapeHtml(item.permission)}</span></td>
                  <td>${FF.escapeHtml(item.size)}</td>
                  <td><span class="mono-badge mono-badge-outline">Simulated</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('#goToTeamWsBtn').addEventListener('click', () => FF.app.navigate('team'));
    container.querySelectorAll('[data-share-copy]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(btn.dataset.shareCopy);
        } catch {}
        FF.toast('Simulated share link copied.');
      });
    });
    container.querySelectorAll('[data-share-revoke]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = state.shares.find((s) => s.id === btn.dataset.shareRevoke);
        if (target) {
          target.revoked = true;
          FF.storage.saveState();
          renderSharedWithMeView(container);
          FF.toast('Share link revoked.');
        }
      });
    });
  }

  function renderTeamWorkspaceView(container) {
    const state = FF.storage.getState();
    const { team } = state;

    container.innerHTML = `
      <div class="view-header-card">
        <div>
          <h2>Team Workspace</h2>
          <p class="panel-subtitle">Simulated team folders, member invitations, roles &amp; permissions preview.</p>
        </div>
        <span class="mono-badge mono-badge-outline">Simulated Data — Backend Required</span>
      </div>

      <div class="two-col-grid">
        <div class="view-panel" style="display:flex;flex-direction:column;gap:12px;">
          <h3 style="font-size:15px;">Members &amp; Roles (${team.members.length})</h3>
          <form id="teamInviteForm" style="display:flex;flex-wrap:wrap;gap:8px;">
            <input class="input" id="inviteNameInput" placeholder="Member name" style="flex:1;min-width:120px;" required>
            <input class="input" id="inviteEmailInput" type="email" placeholder="email@company.com" style="flex:1;min-width:140px;" required>
            <select class="select" id="inviteRoleSelect" style="width:110px;">
              <option value="Viewer">Viewer</option>
              <option value="Editor" selected>Editor</option>
              <option value="Admin">Admin</option>
            </select>
            <button type="submit" class="btn btn-primary btn-sm">Invite</button>
          </form>
          <div class="file-table-wrap">
            <table class="file-table">
              <thead><tr><th>Member</th><th>Role</th><th>Action</th></tr></thead>
              <tbody>
                ${team.members.map((m) => `
                  <tr>
                    <td><strong>${FF.escapeHtml(m.name)}</strong><div class="activity-meta">${FF.escapeHtml(m.email)}</div></td>
                    <td>
                      <select class="filter-select" data-member-role="${m.id}" aria-label="Role for ${FF.escapeHtml(m.name)}">
                        <option value="Admin" ${m.role === 'Admin' ? 'selected' : ''}>Admin</option>
                        <option value="Editor" ${m.role === 'Editor' ? 'selected' : ''}>Editor</option>
                        <option value="Viewer" ${m.role === 'Viewer' ? 'selected' : ''}>Viewer</option>
                      </select>
                    </td>
                    <td><button type="button" class="btn btn-ghost btn-xs" data-remove-member="${m.id}">Remove</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="view-panel" style="display:flex;flex-direction:column;gap:12px;">
          <h3 style="font-size:15px;">Team Folders &amp; Simulated Activity</h3>
          ${team.folders.map((tf) => `
            <div class="activity-row" style="justify-content:space-between;align-items:center;">
              <div>
                <div style="font-weight:600;font-size:13px;">${FF.escapeHtml(tf.name)}</div>
                <div class="activity-meta">${tf.members} members • Default role: ${FF.escapeHtml(tf.permission)}</div>
              </div>
              <span class="mono-badge">Simulated</span>
            </div>
          `).join('')}
          <div class="menu-divider"></div>
          <span class="sidebar-heading" style="padding:0;">Team Activity</span>
          ${team.activity.map((ta) => `
            <div class="activity-row">
              <div class="activity-icon">${FF.svgIcon('history', 14)}</div>
              <div class="activity-copy">
                <div class="activity-title">${FF.escapeHtml(ta.actor)}</div>
                <div class="activity-meta">${FF.escapeHtml(ta.action)} • ${FF.formatRelativeTime(ta.timestamp)}</div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    container.querySelector('#teamInviteForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = container.querySelector('#inviteNameInput').value.trim();
      const email = container.querySelector('#inviteEmailInput').value.trim();
      const role = container.querySelector('#inviteRoleSelect').value;
      team.members.push({ id: FF.uid('tm'), name, email, role, status: 'Simulated' });
      team.activity.unshift({ id: FF.uid('ta'), actor: FF.auth.getCurrentUser().name, action: `Simulated invite sent to ${name} (${role})`, timestamp: Date.now() });
      FF.storage.saveState();
      renderTeamWorkspaceView(container);
      FF.toast(`Added simulated member ${name}.`);
    });

    container.querySelectorAll('[data-member-role]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const m = team.members.find((x) => x.id === sel.dataset.memberRole);
        if (m) {
          m.role = sel.value;
          FF.storage.saveState();
          FF.toast(`Updated ${m.name}'s simulated role to ${m.role}.`);
        }
      });
    });

    container.querySelectorAll('[data-remove-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        team.members = team.members.filter((x) => x.id !== btn.dataset.removeMember);
        FF.storage.saveState();
        renderTeamWorkspaceView(container);
        FF.toast('Removed simulated member.');
      });
    });
  }

  FF.sharing = {
    openShareModal,
    renderSharedWithMeView,
    renderTeamWorkspaceView
  };
})(window.FileFlow = window.FileFlow || {});
