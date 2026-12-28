/**
 * FileFlow Folder Management — Nested Folder Tree, Navigation & My Folders View
 */
(function (FF) {
  'use strict';

  function getFolders(includeTrashed = false) {
    const { folders } = FF.storage.getState();
    return includeTrashed ? folders : folders.filter((f) => !f.trashed);
  }

  function getFolder(folderId) {
    if (!folderId) return null;
    return FF.storage.getState().folders.find((f) => f.id === folderId) || null;
  }

  function getFolderPath(folderId) {
    const path = [];
    const seen = new Set();
    let cur = getFolder(folderId);
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      path.unshift(cur);
      cur = cur.parentId ? getFolder(cur.parentId) : null;
    }
    return path;
  }

  function getFolderPathString(folderId) {
    if (!folderId) return 'Root Workspace';
    const path = getFolderPath(folderId);
    return path.length ? `Root / ${path.map((p) => p.name).join(' / ')}` : 'Root Workspace';
  }

  function getDescendantFolderIds(rootFolderId) {
    const all = FF.storage.getState().folders;
    const result = new Set([rootFolderId]);
    const queue = [rootFolderId];
    while (queue.length) {
      const current = queue.shift();
      all.forEach((f) => {
        if (f.parentId === current && !result.has(f.id)) {
          result.add(f.id);
          queue.push(f.id);
        }
      });
    }
    return Array.from(result);
  }

  function createFolder(name, parentId = null) {
    const trimmed = String(name || '').trim();
    if (!trimmed) {
      FF.toast('Folder name cannot be empty.');
      return null;
    }
    const state = FF.storage.getState();
    const duplicate = state.folders.find(
      (f) => !f.trashed && f.parentId === (parentId || null) && f.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      FF.toast(`Folder "${trimmed}" already exists in this location.`);
      return null;
    }
    const now = Date.now();
    const folder = {
      id: FF.uid('fld'),
      name: trimmed,
      parentId: parentId || null,
      createdAt: now,
      updatedAt: now,
      starred: false,
      trashed: false,
      trashedAt: null
    };
    state.folders.push(folder);
    FF.storage.logActivity({
      type: 'modified',
      actionLabel: 'Created folder',
      itemName: trimmed,
      itemType: 'folder',
      targetId: folder.id
    });
    FF.storage.saveState();
    return folder;
  }

  function ensureFolderByName(name, parentId = null) {
    const trimmed = String(name || '').trim();
    if (!trimmed) return null;
    const existing = FF.storage.getState().folders.find(
      (f) => !f.trashed && f.parentId === (parentId || null) && f.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) return existing;
    return createFolder(trimmed, parentId);
  }

  function renameFolder(folderId, newName) {
    const folder = getFolder(folderId);
    const trimmed = String(newName || '').trim();
    if (!folder || !trimmed) return false;
    const conflict = FF.storage.getState().folders.find(
      (f) => !f.trashed && f.id !== folderId && f.parentId === folder.parentId && f.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (conflict) {
      FF.toast(`A folder named "${trimmed}" already exists here.`);
      return false;
    }
    const prev = folder.name;
    folder.name = trimmed;
    folder.updatedAt = Date.now();
    FF.storage.logActivity({
      type: 'modified',
      actionLabel: `Renamed folder from ${prev}`,
      itemName: trimmed,
      itemType: 'folder',
      targetId: folder.id
    });
    FF.storage.saveState();
    return true;
  }

  function toggleStarFolder(folderId) {
    const folder = getFolder(folderId);
    if (!folder) return;
    folder.starred = !folder.starred;
    folder.updatedAt = Date.now();
    FF.storage.saveState();
    FF.toast(folder.starred ? `Starred "${folder.name}"` : `Removed star from "${folder.name}"`);
    if (FF.app) FF.app.refreshAll();
  }

  function trashFolder(folderId) {
    const folder = getFolder(folderId);
    if (!folder) return;
    const state = FF.storage.getState();
    const ids = getDescendantFolderIds(folderId);
    const now = Date.now();

    const affectedFolders = [];
    const affectedFiles = [];

    state.folders.forEach((f) => {
      if (ids.includes(f.id) && !f.trashed) {
        f.trashed = true;
        f.trashedAt = now;
        affectedFolders.push(f.id);
      }
    });

    state.files.forEach((file) => {
      if (ids.includes(file.folderId) && !file.trashed) {
        file.originalFolderId = file.folderId;
        file.trashed = true;
        file.trashedAt = now;
        affectedFiles.push(file.id);
      }
    });

    FF.storage.logActivity({
      type: 'deleted',
      actionLabel: 'Moved folder to Trash',
      itemName: folder.name,
      itemType: 'folder',
      targetId: folder.id
    });
    FF.storage.saveState();

    if (FF.files && ids.includes(FF.files.explorerState.currentFolderId)) {
      FF.files.explorerState.currentFolderId = folder.parentId || null;
    }

    if (FF.app) FF.app.refreshAll();

    FF.toast(`Moved "${folder.name}" to Trash`, {
      actionLabel: 'Undo',
      onAction: () => {
        affectedFolders.forEach((id) => {
          const item = getFolder(id);
          if (item) {
            item.trashed = false;
            item.trashedAt = null;
          }
        });
        affectedFiles.forEach((id) => {
          const file = state.files.find((x) => x.id === id);
          if (file) {
            file.trashed = false;
            file.trashedAt = null;
          }
        });
        FF.storage.saveState();
        if (FF.app) FF.app.refreshAll();
        FF.toast(`Restored "${folder.name}"`);
      }
    });
  }

  function restoreFolder(folderId) {
    const folder = getFolder(folderId);
    if (!folder) return;
    const state = FF.storage.getState();
    const ids = getDescendantFolderIds(folderId);

    if (folder.parentId) {
      const parent = getFolder(folder.parentId);
      if (!parent || parent.trashed) {
        folder.parentId = null;
      }
    }

    state.folders.forEach((f) => {
      if (ids.includes(f.id)) {
        f.trashed = false;
        f.trashedAt = null;
      }
    });

    state.files.forEach((file) => {
      if (ids.includes(file.originalFolderId) || ids.includes(file.folderId)) {
        file.trashed = false;
        file.trashedAt = null;
      }
    });

    FF.storage.logActivity({
      type: 'restored',
      actionLabel: 'Restored folder',
      itemName: folder.name,
      itemType: 'folder',
      targetId: folder.id
    });
    FF.storage.saveState();
    if (FF.app) FF.app.refreshAll();
    FF.toast(`Restored "${folder.name}"`);
  }

  async function permanentlyDeleteFolder(folderId) {
    const folder = getFolder(folderId);
    if (!folder) return;
    const ok = await FF.confirm({
      title: 'Permanently Delete Folder?',
      message: `Delete "${folder.name}" and all nested folders and files permanently? This cannot be undone.`,
      confirmLabel: 'Delete Permanently',
      danger: true
    });
    if (!ok) return;

    const state = FF.storage.getState();
    const ids = new Set(getDescendantFolderIds(folderId));
    const filesToDelete = state.files.filter((f) => ids.has(f.folderId) || ids.has(f.originalFolderId));

    for (const file of filesToDelete) {
      await FF.files.deleteFileBlobsAndVersions(file.id);
    }

    state.files = state.files.filter((f) => !ids.has(f.folderId) && !ids.has(f.originalFolderId));
    state.folders = state.folders.filter((f) => !ids.has(f.id));
    FF.storage.saveState();
    if (FF.app) FF.app.refreshAll();
    FF.toast(`Permanently deleted "${folder.name}"`);
  }

  function buildFolderOptionsHtml(selectedId = null, excludeIds = []) {
    const excluded = new Set(excludeIds);
    const folders = getFolders(false);
    const options = [`<option value="" ${!selectedId ? 'selected' : ''}>Root Workspace</option>`];

    function walk(parentId, depth) {
      const children = folders
        .filter((f) => (f.parentId || null) === parentId && !excluded.has(f.id))
        .sort((a, b) => a.name.localeCompare(b.name));
      children.forEach((f) => {
        const prefix = depth > 0 ? `${'— '.repeat(depth)}` : '';
        options.push(
          `<option value="${FF.escapeHtml(f.id)}" ${selectedId === f.id ? 'selected' : ''}>${prefix}${FF.escapeHtml(f.name)}</option>`
        );
        walk(f.id, depth + 1);
      });
    }

    walk(null, 0);
    return options.join('');
  }

  function openCreateFolderModal(defaultParentId = null) {
    const currentId = defaultParentId !== undefined ? defaultParentId : (FF.files ? FF.files.explorerState.currentFolderId : null);
    FF.openModal({
      title: 'Create New Folder',
      bodyHtml: `
        <form id="createFolderForm" style="display:flex;flex-direction:column;gap:12px;">
          <div class="form-field">
            <label class="form-label" for="newFolderNameInput">Folder Name</label>
            <input class="input" id="newFolderNameInput" placeholder="e.g., Tax Documents 2026" required>
          </div>
          <div class="form-field">
            <label class="form-label" for="newFolderParentSelect">Parent Location</label>
            <select class="select" id="newFolderParentSelect">${buildFolderOptionsHtml(currentId)}</select>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary btn-sm" data-modal-cancel>Cancel</button>
        <button type="submit" form="createFolderForm" class="btn btn-primary btn-sm">Create Folder</button>
      `,
      onMount: (dialog) => {
        dialog.querySelector('[data-modal-cancel]').addEventListener('click', FF.closeModal);
        dialog.querySelector('#createFolderForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const name = dialog.querySelector('#newFolderNameInput').value;
          const parentId = dialog.querySelector('#newFolderParentSelect').value || null;
          const created = createFolder(name, parentId);
          if (created) {
            FF.closeModal();
            if (FF.app) FF.app.refreshAll();
            FF.toast(`Folder "${created.name}" created.`);
          }
        });
      }
    });
  }

  function openRenameFolderModal(folderId) {
    const folder = getFolder(folderId);
    if (!folder) return;
    FF.openModal({
      title: 'Rename Folder',
      bodyHtml: `
        <form id="renameFolderForm" style="display:flex;flex-direction:column;gap:12px;">
          <div class="form-field">
            <label class="form-label" for="renameFolderInput">Folder Name</label>
            <input class="input" id="renameFolderInput" value="${FF.escapeHtml(folder.name)}" required>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary btn-sm" data-modal-cancel>Cancel</button>
        <button type="submit" form="renameFolderForm" class="btn btn-primary btn-sm">Save Name</button>
      `,
      onMount: (dialog) => {
        dialog.querySelector('[data-modal-cancel]').addEventListener('click', FF.closeModal);
        dialog.querySelector('#renameFolderForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const val = dialog.querySelector('#renameFolderInput').value;
          if (renameFolder(folderId, val)) {
            FF.closeModal();
            if (FF.app) FF.app.refreshAll();
            FF.toast('Folder renamed.');
          }
        });
      }
    });
  }

  function getFolderItemCounts(folderId) {
    const state = FF.storage.getState();
    const subfolders = state.folders.filter((f) => !f.trashed && f.parentId === folderId).length;
    const files = state.files.filter((f) => !f.trashed && f.folderId === folderId);
    const notes = state.notes.filter((n) => n.folderId === folderId).length;
    const totalBytes = files.reduce((sum, f) => sum + (f.size || 0), 0);
    return { subfolders, filesCount: files.length, notes, totalBytes };
  }

  function renderMyFoldersView(container) {
    const folders = getFolders(false);

    function renderTree(parentId, depth) {
      const list = folders
        .filter((f) => (f.parentId || null) === parentId)
        .sort((a, b) => a.name.localeCompare(b.name));
      if (!list.length) return '';
      return list.map((f) => {
        const counts = getFolderItemCounts(f.id);
        return `
          <div style="margin-left:${depth * 20}px;border-left:${depth ? '1px solid var(--border-subtle)' : 'none'};padding-left:${depth ? '12px' : '0'};margin-bottom:8px;">
            <div class="activity-row" style="justify-content:space-between;align-items:center;">
              <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                <div class="activity-icon">${FF.svgIcon('folder', 16)}</div>
                <div style="min-width:0;">
                  <div style="font-weight:600;font-size:13.5px;display:flex;align-items:center;gap:6px;">
                    <span>${FF.escapeHtml(f.name)}</span>
                    ${f.starred ? '<span class="mono-badge">Starred</span>' : ''}
                  </div>
                  <div class="activity-meta">
                    ${counts.filesCount} files • ${counts.subfolders} subfolders • ${counts.notes} notes • ${FF.formatBytes(counts.totalBytes)}
                  </div>
                </div>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                <button type="button" class="btn btn-secondary btn-xs" data-folder-open="${f.id}">Open</button>
                <button type="button" class="btn btn-ghost btn-xs" data-folder-sub="${f.id}">+ Subfolder</button>
                <button type="button" class="btn btn-ghost btn-xs" data-folder-share="${f.id}">Share</button>
                <button type="button" class="btn btn-ghost btn-xs" data-folder-rename="${f.id}">Rename</button>
                <button type="button" class="btn btn-ghost btn-xs" data-folder-trash="${f.id}">Delete</button>
              </div>
            </div>
            ${renderTree(f.id, depth + 1)}
          </div>
        `;
      }).join('');
    }

    container.innerHTML = `
      <div class="view-header-card">
        <div>
          <h2>My Folders</h2>
          <p class="panel-subtitle">Nested folder hierarchy, linked notes, and quick folder organization.</p>
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-primary btn-sm" id="foldersViewNewBtn">+ New Folder</button>
        </div>
      </div>
      <div class="view-panel">
        ${folders.length ? renderTree(null, 0) : `
          <div class="empty-state">
            <h3>No folders yet</h3>
            <p>Create nested folders to structure documents, media, and projects.</p>
            <button type="button" class="btn btn-primary btn-sm" id="foldersEmptyNewBtn">Create First Folder</button>
          </div>
        `}
      </div>
    `;

    const newBtn = container.querySelector('#foldersViewNewBtn') || container.querySelector('#foldersEmptyNewBtn');
    if (newBtn) newBtn.addEventListener('click', () => openCreateFolderModal(null));

    container.querySelectorAll('[data-folder-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        FF.files.explorerState.currentFolderId = btn.dataset.folderOpen;
        FF.app.navigate('all-files');
      });
    });
    container.querySelectorAll('[data-folder-sub]').forEach((btn) => {
      btn.addEventListener('click', () => openCreateFolderModal(btn.dataset.folderSub));
    });
    container.querySelectorAll('[data-folder-share]').forEach((btn) => {
      btn.addEventListener('click', () => FF.sharing && FF.sharing.openShareModal('folder', btn.dataset.folderShare));
    });
    container.querySelectorAll('[data-folder-rename]').forEach((btn) => {
      btn.addEventListener('click', () => openRenameFolderModal(btn.dataset.folderRename));
    });
    container.querySelectorAll('[data-folder-trash]').forEach((btn) => {
      btn.addEventListener('click', () => trashFolder(btn.dataset.folderTrash));
    });
  }

  FF.folders = {
    getFolders,
    getFolder,
    getFolderPath,
    getFolderPathString,
    getDescendantFolderIds,
    createFolder,
    ensureFolderByName,
    renameFolder,
    toggleStarFolder,
    trashFolder,
    restoreFolder,
    permanentlyDeleteFolder,
    buildFolderOptionsHtml,
    openCreateFolderModal,
    openRenameFolderModal,
    getFolderItemCounts,
    renderMyFoldersView
  };
})(window.FileFlow = window.FileFlow || {});
