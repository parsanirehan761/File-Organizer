/**
 * FileFlow Files, Tagging, Duplicates, Auto-Sort Rules & Version History
 */
(function (FF) {
  'use strict';

  const SUPPORTED_EXT_MAP = {
    pdf: { category: 'pdf', label: 'PDF', icon: 'pdf', filterGroup: 'pdf' },
    doc: { category: 'document', label: 'DOC', icon: 'file', filterGroup: 'doc' },
    docx: { category: 'document', label: 'DOCX', icon: 'file', filterGroup: 'doc' },
    txt: { category: 'document', label: 'TXT', icon: 'file', filterGroup: 'doc' },
    md: { category: 'document', label: 'MD', icon: 'code', filterGroup: 'doc' },
    json: { category: 'document', label: 'JSON', icon: 'code', filterGroup: 'doc' },
    xls: { category: 'document', label: 'XLS', icon: 'sheet', filterGroup: 'sheet' },
    xlsx: { category: 'document', label: 'XLSX', icon: 'sheet', filterGroup: 'sheet' },
    csv: { category: 'document', label: 'CSV', icon: 'sheet', filterGroup: 'sheet' },
    ppt: { category: 'document', label: 'PPT', icon: 'file', filterGroup: 'ppt' },
    pptx: { category: 'document', label: 'PPTX', icon: 'file', filterGroup: 'ppt' },
    jpg: { category: 'image', label: 'JPG', icon: 'image', filterGroup: 'image' },
    jpeg: { category: 'image', label: 'JPEG', icon: 'image', filterGroup: 'image' },
    png: { category: 'image', label: 'PNG', icon: 'image', filterGroup: 'image' },
    svg: { category: 'image', label: 'SVG', icon: 'image', filterGroup: 'image' },
    webp: { category: 'image', label: 'WEBP', icon: 'image', filterGroup: 'image' },
    gif: { category: 'image', label: 'GIF', icon: 'image', filterGroup: 'image' },
    mp3: { category: 'other', label: 'MP3', icon: 'audio', filterGroup: 'audio' },
    wav: { category: 'other', label: 'WAV', icon: 'audio', filterGroup: 'audio' },
    mp4: { category: 'video', label: 'MP4', icon: 'video', filterGroup: 'video' },
    webm: { category: 'video', label: 'WEBM', icon: 'video', filterGroup: 'video' },
    zip: { category: 'other', label: 'ZIP', icon: 'archive', filterGroup: 'archive' },
    rar: { category: 'other', label: 'RAR', icon: 'archive', filterGroup: 'archive' }
  };

  const thumbUrlCache = new Map();

  const explorerState = {
    currentFolderId: null,
    scope: 'all', // 'all' | 'recent' | 'starred' | 'trash'
    sortBy: 'updated-desc',
    filterType: 'all',
    filterDate: 'all',
    filterSize: 'all',
    filterTag: 'all',
    searchQuery: '',
    selectedIds: new Set() // 'file:<id>' or 'folder:<id>'
  };

  function getExt(filename) {
    const idx = String(filename || '').lastIndexOf('.');
    if (idx <= 0 || idx === filename.length - 1) return '';
    return filename.slice(idx + 1).toLowerCase();
  }

  function classifyExt(ext) {
    return SUPPORTED_EXT_MAP[ext] || { category: 'other', label: (ext || 'FILE').toUpperCase(), icon: 'file', filterGroup: 'other' };
  }

  function getFile(fileId) {
    return FF.storage.getState().files.find((f) => f.id === fileId) || null;
  }

  function getFiles(includeTrashed = false) {
    const { files } = FF.storage.getState();
    return includeTrashed ? files : files.filter((f) => !f.trashed);
  }

  function getTag(tagId) {
    return FF.storage.getState().tags.find((t) => t.id === tagId) || null;
  }

  async function deleteFileBlobsAndVersions(fileId) {
    const state = FF.storage.getState();
    const file = getFile(fileId);
    const versions = state.versions.filter((v) => v.fileId === fileId);
    const blobIds = new Set();
    if (file && file.blobId) blobIds.add(file.blobId);
    versions.forEach((v) => {
      if (v.blobId) blobIds.add(v.blobId);
    });
    for (const bId of blobIds) {
      if (thumbUrlCache.has(bId)) {
        URL.revokeObjectURL(thumbUrlCache.get(bId));
        thumbUrlCache.delete(bId);
      }
      await FF.storage.deleteBlob(bId);
    }
    state.versions = state.versions.filter((v) => v.fileId !== fileId);
  }

  function recordFileVersion(file, blobId, note = 'Updated file') {
    const state = FF.storage.getState();
    const existing = state.versions.filter((v) => v.fileId === file.id);
    const nextNum = existing.length ? Math.max(...existing.map((v) => v.versionNumber)) + 1 : 1;
    state.versions.push({
      id: FF.uid('ver'),
      fileId: file.id,
      versionNumber: nextNum,
      fileName: file.name,
      size: file.size,
      updatedAt: Date.now(),
      owner: FF.auth.getCurrentUser().name,
      blobId,
      note
    });
    file.versionCount = nextNum;
  }

  async function renameFile(fileId, newName) {
    const file = getFile(fileId);
    const trimmed = String(newName || '').trim();
    if (!file || !trimmed) return false;
    const prevName = file.name;
    if (prevName === trimmed) return true;

    file.name = trimmed;
    const ext = getExt(trimmed);
    file.ext = ext;
    file.category = classifyExt(ext).category;
    file.updatedAt = Date.now();
    recordFileVersion(file, file.blobId, `Renamed from "${prevName}"`);
    FF.storage.logActivity({
      type: 'modified',
      actionLabel: `Renamed from ${prevName}`,
      itemName: trimmed,
      itemType: 'file',
      targetId: file.id
    });
    FF.storage.saveState();
    return true;
  }

  function toggleStarFile(fileId) {
    const file = getFile(fileId);
    if (!file) return;
    file.starred = !file.starred;
    file.updatedAt = Date.now();
    FF.storage.saveState();
    FF.toast(file.starred ? `Starred "${file.name}"` : `Removed star from "${file.name}"`);
    if (FF.app) FF.app.refreshAll();
  }

  async function downloadFile(fileId) {
    const file = getFile(fileId);
    if (!file) return;
    const blob = await FF.storage.getBlob(file.blobId);
    if (!blob) {
      FF.toast('File binary data is unavailable in browser storage.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    FF.storage.logActivity({
      type: 'opened',
      actionLabel: 'Downloaded',
      itemName: file.name,
      itemType: 'file',
      targetId: file.id
    });
    FF.storage.saveState();
  }

  function trashFiles(fileIds) {
    const state = FF.storage.getState();
    const now = Date.now();
    const affected = [];
    fileIds.forEach((id) => {
      const file = getFile(id);
      if (file && !file.trashed) {
        file.originalFolderId = file.folderId;
        file.trashed = true;
        file.trashedAt = now;
        affected.push(file.id);
        explorerState.selectedIds.delete(`file:${file.id}`);
      }
    });
    if (!affected.length) return;
    const label = affected.length === 1 ? getFile(affected[0]).name : `${affected.length} files`;
    FF.storage.logActivity({
      type: 'deleted',
      actionLabel: 'Moved to Trash',
      itemName: label,
      itemType: 'file',
      targetId: affected[0]
    });
    FF.storage.saveState();
    if (FF.app) FF.app.refreshAll();

    FF.toast(`Moved ${label} to Trash`, {
      actionLabel: 'Undo',
      onAction: () => {
        restoreFiles(affected);
      }
    });
  }

  function restoreFiles(fileIds) {
    let count = 0;
    fileIds.forEach((id) => {
      const file = getFile(id);
      if (file && file.trashed) {
        const origFolder = FF.folders.getFolder(file.originalFolderId);
        file.folderId = origFolder && !origFolder.trashed ? origFolder.id : null;
        file.trashed = false;
        file.trashedAt = null;
        count += 1;
        explorerState.selectedIds.delete(`file:${file.id}`);
      }
    });
    if (!count) return;
    FF.storage.logActivity({
      type: 'restored',
      actionLabel: 'Restored from Trash',
      itemName: count === 1 ? getFile(fileIds[0]).name : `${count} files`,
      itemType: 'file'
    });
    FF.storage.saveState();
    if (FF.app) FF.app.refreshAll();
    FF.toast(`Restored ${count} ${count === 1 ? 'file' : 'files'}.`);
  }

  async function permanentlyDeleteFiles(fileIds, skipConfirm = false) {
    if (!fileIds.length) return;
    if (!skipConfirm) {
      const ok = await FF.confirm({
        title: 'Delete Permanently?',
        message: `Permanently delete ${fileIds.length} ${fileIds.length === 1 ? 'file' : 'files'} and all version history? This cannot be undone.`,
        confirmLabel: 'Delete Permanently',
        danger: true
      });
      if (!ok) return;
    }

    const state = FF.storage.getState();
    const idSet = new Set(fileIds);
    for (const id of fileIds) {
      await deleteFileBlobsAndVersions(id);
      explorerState.selectedIds.delete(`file:${id}`);
    }
    state.files = state.files.filter((f) => !idSet.has(f.id));
    FF.storage.saveState();
    if (FF.app) FF.app.refreshAll();
    FF.toast(`Permanently deleted ${fileIds.length} ${fileIds.length === 1 ? 'file' : 'files'}.`);
  }

  async function emptyTrash() {
    const state = FF.storage.getState();
    const trashedFiles = state.files.filter((f) => f.trashed).map((f) => f.id);
    const trashedFolders = state.folders.filter((f) => f.trashed).map((f) => f.id);
    if (!trashedFiles.length && !trashedFolders.length) {
      FF.toast('Trash is already empty.');
      return;
    }
    const ok = await FF.confirm({
      title: 'Empty Trash?',
      message: `Permanently delete ${trashedFiles.length} files and ${trashedFolders.length} folders in Trash?`,
      confirmLabel: 'Empty Trash',
      danger: true
    });
    if (!ok) return;

    for (const id of trashedFiles) {
      await deleteFileBlobsAndVersions(id);
    }
    state.files = state.files.filter((f) => !f.trashed);
    state.folders = state.folders.filter((f) => !f.trashed);
    explorerState.selectedIds.clear();
    FF.storage.saveState();
    if (FF.app) FF.app.refreshAll();
    FF.toast('Trash emptied.');
  }

  function moveFiles(fileIds, targetFolderId) {
    let moved = 0;
    fileIds.forEach((id) => {
      const file = getFile(id);
      if (file && !file.trashed) {
        file.folderId = targetFolderId || null;
        file.updatedAt = Date.now();
        moved += 1;
      }
    });
    if (!moved) return;
    const destName = targetFolderId ? (FF.folders.getFolder(targetFolderId)?.name || 'Folder') : 'Root Workspace';
    FF.storage.logActivity({
      type: 'modified',
      actionLabel: `Moved to ${destName}`,
      itemName: moved === 1 ? getFile(fileIds[0]).name : `${moved} files`,
      itemType: 'file'
    });
    FF.storage.saveState();
    explorerState.selectedIds.clear();
    if (FF.app) FF.app.refreshAll();
    FF.toast(`Moved ${moved} ${moved === 1 ? 'file' : 'files'} to ${destName}.`);
  }

  async function copyFiles(fileIds, targetFolderId = undefined) {
    const state = FF.storage.getState();
    let copied = 0;
    for (const id of fileIds) {
      const orig = getFile(id);
      if (!orig) continue;
      const blob = await FF.storage.getBlob(orig.blobId);
      if (!blob) continue;
      const newBlobId = FF.uid('blob');
      await FF.storage.saveBlob(newBlobId, blob);

      const dotIdx = orig.name.lastIndexOf('.');
      const copyName = dotIdx > 0
        ? `${orig.name.slice(0, dotIdx)} (Copy)${orig.name.slice(dotIdx)}`
        : `${orig.name} (Copy)`;
      const now = Date.now();
      const newFileId = FF.uid('file');
      const copyObj = {
        ...orig,
        id: newFileId,
        name: copyName,
        folderId: targetFolderId !== undefined ? (targetFolderId || null) : orig.folderId,
        blobId: newBlobId,
        tags: [...(orig.tags || [])],
        starred: false,
        trashed: false,
        trashedAt: null,
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: now,
        versionCount: 1
      };
      state.files.push(copyObj);
      state.versions.push({
        id: FF.uid('ver'),
        fileId: newFileId,
        versionNumber: 1,
        fileName: copyName,
        size: copyObj.size,
        updatedAt: now,
        owner: FF.auth.getCurrentUser().name,
        blobId: newBlobId,
        note: `Copied from "${orig.name}"`
      });
      copied += 1;
    }
    if (copied) {
      FF.storage.logActivity({
        type: 'uploaded',
        actionLabel: 'Copied',
        itemName: copied === 1 ? '1 file' : `${copied} files`,
        itemType: 'file'
      });
      FF.storage.saveState();
      if (FF.app) FF.app.refreshAll();
      FF.toast(`Copied ${copied} ${copied === 1 ? 'file' : 'files'}.`);
    }
  }

  /* ========================================================================
     Modals: Rename, Move, Tags, Bulk Rename, Version History, Metadata
     ======================================================================== */

  function openRenameFileModal(fileId) {
    const file = getFile(fileId);
    if (!file) return;
    FF.openModal({
      title: 'Rename File',
      bodyHtml: `
        <form id="renameFileForm" style="display:flex;flex-direction:column;gap:12px;">
          <div class="form-field">
            <label class="form-label" for="renameFileInput">File Name</label>
            <input class="input" id="renameFileInput" value="${FF.escapeHtml(file.name)}" required>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary btn-sm" data-modal-cancel>Cancel</button>
        <button type="submit" form="renameFileForm" class="btn btn-primary btn-sm">Rename</button>
      `,
      onMount: (dialog) => {
        dialog.querySelector('[data-modal-cancel]').addEventListener('click', FF.closeModal);
        dialog.querySelector('#renameFileForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const val = dialog.querySelector('#renameFileInput').value;
          if (await renameFile(fileId, val)) {
            FF.closeModal();
            if (FF.app) FF.app.refreshAll();
            FF.toast('File renamed.');
          }
        });
      }
    });
  }

  function openMoveFilesModal(fileIds) {
    if (!fileIds.length) return;
    FF.openModal({
      title: `Move ${fileIds.length} ${fileIds.length === 1 ? 'File' : 'Files'}`,
      bodyHtml: `
        <form id="moveFilesForm" style="display:flex;flex-direction:column;gap:12px;">
          <div class="form-field">
            <label class="form-label" for="moveTargetFolder">Destination Folder</label>
            <select class="select" id="moveTargetFolder">${FF.folders.buildFolderOptionsHtml(explorerState.currentFolderId)}</select>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary btn-sm" data-modal-cancel>Cancel</button>
        <button type="submit" form="moveFilesForm" class="btn btn-primary btn-sm">Move Here</button>
      `,
      onMount: (dialog) => {
        dialog.querySelector('[data-modal-cancel]').addEventListener('click', FF.closeModal);
        dialog.querySelector('#moveFilesForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const target = dialog.querySelector('#moveTargetFolder').value || null;
          moveFiles(fileIds, target);
          FF.closeModal();
        });
      }
    });
  }

  function openBulkRenameModal(fileIds) {
    const files = fileIds.map(getFile).filter(Boolean);
    if (!files.length) return;

    function computeNewName(file, index, mode, arg1, arg2) {
      const dot = file.name.lastIndexOf('.');
      const base = dot > 0 ? file.name.slice(0, dot) : file.name;
      const ext = dot > 0 ? file.name.slice(dot) : '';
      if (mode === 'prefix') return `${arg1}${base}${ext}`;
      if (mode === 'suffix') return `${base}${arg1}${ext}`;
      if (mode === 'replace') return `${arg1 ? base.split(arg1).join(arg2) : base}${ext}`;
      if (mode === 'sequence') {
        const pattern = arg1 || 'Item-{n}';
        return `${pattern.replace(/\{n\}/gi, String(index + 1))}${ext}`;
      }
      return file.name;
    }

    FF.openModal({
      title: `Bulk Rename (${files.length} files)`,
      size: 'lg',
      bodyHtml: `
        <div class="two-col-grid">
          <div class="form-field">
            <label class="form-label" for="bulkRenameMode">Pattern Mode</label>
            <select class="select" id="bulkRenameMode">
              <option value="prefix">Add Prefix</option>
              <option value="suffix">Add Suffix</option>
              <option value="replace">Find &amp; Replace</option>
              <option value="sequence">Sequential Numbering ({n})</option>
            </select>
          </div>
          <div class="form-field">
            <label class="form-label" for="bulkRenameArg1" id="bulkArg1Label">Prefix Text</label>
            <input class="input" id="bulkRenameArg1" value="2026-">
          </div>
        </div>
        <div class="form-field is-hidden" id="bulkArg2Wrap">
          <label class="form-label" for="bulkRenameArg2">Replace With</label>
          <input class="input" id="bulkRenameArg2" value="">
        </div>
        <div class="file-table-wrap" style="max-height:220px;overflow-y:auto;">
          <table class="file-table">
            <thead><tr><th>Original Name</th><th>New Name Preview</th></tr></thead>
            <tbody id="bulkRenamePreviewBody"></tbody>
          </table>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary btn-sm" data-modal-cancel>Cancel</button>
        <button type="button" class="btn btn-primary btn-sm" id="applyBulkRenameBtn">Apply Rename</button>
      `,
      onMount: (dialog) => {
        const modeEl = dialog.querySelector('#bulkRenameMode');
        const arg1El = dialog.querySelector('#bulkRenameArg1');
        const arg2El = dialog.querySelector('#bulkRenameArg2');
        const arg1Label = dialog.querySelector('#bulkArg1Label');
        const arg2Wrap = dialog.querySelector('#bulkArg2Wrap');
        const previewBody = dialog.querySelector('#bulkRenamePreviewBody');

        function refreshPreview() {
          const mode = modeEl.value;
          arg2Wrap.classList.toggle('is-hidden', mode !== 'replace');
          if (mode === 'prefix') arg1Label.textContent = 'Prefix Text';
          if (mode === 'suffix') arg1Label.textContent = 'Suffix Text';
          if (mode === 'replace') arg1Label.textContent = 'Find Text';
          if (mode === 'sequence') arg1Label.textContent = 'Pattern (use {n})';

          previewBody.innerHTML = files.map((f, idx) => {
            const next = computeNewName(f, idx, mode, arg1El.value, arg2El.value);
            return `<tr><td>${FF.escapeHtml(f.name)}</td><td><strong>${FF.escapeHtml(next)}</strong></td></tr>`;
          }).join('');
        }

        modeEl.addEventListener('change', () => {
          if (modeEl.value === 'sequence' && arg1El.value === '2026-') arg1El.value = 'Document-{n}';
          refreshPreview();
        });
        arg1El.addEventListener('input', refreshPreview);
        arg2El.addEventListener('input', refreshPreview);
        refreshPreview();

        dialog.querySelector('[data-modal-cancel]').addEventListener('click', FF.closeModal);
        dialog.querySelector('#applyBulkRenameBtn').addEventListener('click', async () => {
          const mode = modeEl.value;
          for (let i = 0; i < files.length; i += 1) {
            const next = computeNewName(files[i], i, mode, arg1El.value, arg2El.value);
            await renameFile(files[i].id, next);
          }
          FF.closeModal();
          if (FF.app) FF.app.refreshAll();
          FF.toast(`Bulk renamed ${files.length} files.`);
        });
      }
    });
  }

  function openTagsModal(fileIds) {
    const files = fileIds.map(getFile).filter(Boolean);
    if (!files.length) return;

    function renderModalContent(dialog) {
      const state = FF.storage.getState();
      const body = dialog.querySelector('#tagsModalMount');
      if (!body) return;
      body.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${state.tags.map((tag) => {
            const allHave = files.every((f) => (f.tags || []).includes(tag.id));
            return `
              <button type="button" class="tag-chip tag-shade-${tag.shade}" data-toggle-tag="${tag.id}" style="padding:5px 10px;border:1px solid ${allHave ? 'var(--ink-primary)' : 'transparent'};">
                <span>${allHave ? '✓ ' : '+ '}${FF.escapeHtml(tag.name)}</span>
              </button>
            `;
          }).join('')}
        </div>
        <div class="menu-divider"></div>
        <form id="newTagForm" style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;">
          <div class="form-field" style="flex:1;min-width:160px;">
            <label class="form-label" for="newTagNameInput">Create Custom Tag</label>
            <input class="input" id="newTagNameInput" placeholder="e.g., Legal, Q4, Tax" required>
          </div>
          <div class="form-field" style="width:130px;">
            <label class="form-label" for="newTagShadeSelect">Neutral Shade</label>
            <select class="select" id="newTagShadeSelect">
              <option value="1">Porcelain</option>
              <option value="2">Mist</option>
              <option value="3" selected>Stone</option>
              <option value="4">Graphite</option>
              <option value="5">Obsidian</option>
            </select>
          </div>
          <button type="submit" class="btn btn-primary btn-sm">Add Tag</button>
        </form>
      `;

      body.querySelectorAll('[data-toggle-tag]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tagId = btn.dataset.toggleTag;
          const allHave = files.every((f) => (f.tags || []).includes(tagId));
          files.forEach((f) => {
            f.tags = f.tags || [];
            if (allHave) {
              f.tags = f.tags.filter((id) => id !== tagId);
            } else if (!f.tags.includes(tagId)) {
              f.tags.push(tagId);
            }
          });
          FF.storage.saveState();
          renderModalContent(dialog);
          if (FF.app) FF.app.refreshAll();
        });
      });

      body.querySelector('#newTagForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = body.querySelector('#newTagNameInput').value.trim();
        const shade = Number(body.querySelector('#newTagShadeSelect').value) || 3;
        if (!name) return;
        const exists = state.tags.find((t) => t.name.toLowerCase() === name.toLowerCase());
        const tag = exists || { id: FF.uid('tag'), name, shade };
        if (!exists) state.tags.push(tag);
        files.forEach((f) => {
          f.tags = f.tags || [];
          if (!f.tags.includes(tag.id)) f.tags.push(tag.id);
        });
        FF.storage.saveState();
        renderModalContent(dialog);
        if (FF.app) FF.app.refreshAll();
        FF.toast(`Tag "${tag.name}" applied.`);
      });
    }

    FF.openModal({
      title: `Manage Tags (${files.length} ${files.length === 1 ? 'file' : 'files'})`,
      bodyHtml: `<div id="tagsModalMount" style="display:flex;flex-direction:column;gap:12px;"></div>`,
      footerHtml: `<button type="button" class="btn btn-primary btn-sm" data-modal-done>Done</button>`,
      onMount: (dialog) => {
        renderModalContent(dialog);
        dialog.querySelector('[data-modal-done]').addEventListener('click', FF.closeModal);
      }
    });
  }

  function openVersionHistoryModal(fileId) {
    const file = getFile(fileId);
    if (!file) return;
    const versions = FF.storage.getState().versions
      .filter((v) => v.fileId === fileId)
      .sort((a, b) => b.versionNumber - a.versionNumber);

    FF.openModal({
      title: `Version History — ${file.name}`,
      size: 'lg',
      bodyHtml: `
        <div class="auth-demo-notice">
          <span>Browser-stored snapshots in IndexedDB. Versions are recorded on initial upload, edits, renames, or file replacements.</span>
        </div>
        <div class="file-table-wrap">
          <table class="file-table">
            <thead>
              <tr>
                <th>Version</th>
                <th>File Name</th>
                <th>Updated</th>
                <th>Size</th>
                <th>Owner</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${versions.map((v, idx) => `
                <tr>
                  <td><strong>v${v.versionNumber}</strong> ${idx === 0 ? '<span class="mono-badge mono-badge-solid">Current</span>' : ''}</td>
                  <td>
                    <div>${FF.escapeHtml(v.fileName)}</div>
                    ${v.note ? `<div class="activity-meta">${FF.escapeHtml(v.note)}</div>` : ''}
                  </td>
                  <td>${FF.formatDateTime(v.updatedAt)}</td>
                  <td>${FF.formatBytes(v.size)}</td>
                  <td>${FF.escapeHtml(v.owner)}</td>
                  <td>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn btn-secondary btn-xs" data-ver-dl="${v.id}">Download</button>
                      ${idx > 0 ? `<button type="button" class="btn btn-primary btn-xs" data-ver-restore="${v.id}">Restore</button>` : ''}
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary btn-sm" data-modal-done>Close</button>`,
      onMount: (dialog) => {
        dialog.querySelector('[data-modal-done]').addEventListener('click', FF.closeModal);
        dialog.querySelectorAll('[data-ver-dl]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const ver = versions.find((x) => x.id === btn.dataset.verDl);
            const blob = ver ? await FF.storage.getBlob(ver.blobId) : null;
            if (!blob) {
              FF.toast('Version blob not found.');
              return;
            }
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `v${ver.versionNumber}_${ver.fileName}`;
            a.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          });
        });

        dialog.querySelectorAll('[data-ver-restore]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const ver = versions.find((x) => x.id === btn.dataset.verRestore);
            if (!ver) return;
            const blob = await FF.storage.getBlob(ver.blobId);
            if (!blob) {
              FF.toast('Version snapshot data missing.');
              return;
            }
            const newBlobId = FF.uid('blob');
            await FF.storage.saveBlob(newBlobId, blob);
            file.name = ver.fileName;
            file.ext = getExt(ver.fileName);
            file.category = classifyExt(file.ext).category;
            file.size = ver.size;
            file.blobId = newBlobId;
            file.updatedAt = Date.now();
            file.sha256 = await FF.storage.computeSha256(blob);
            recordFileVersion(file, newBlobId, `Restored from v${ver.versionNumber}`);
            FF.storage.logActivity({
              type: 'restored',
              actionLabel: `Restored v${ver.versionNumber} of`,
              itemName: file.name,
              itemType: 'file',
              targetId: file.id
            });
            FF.storage.saveState();
            FF.closeModal();
            if (FF.app) FF.app.refreshAll();
            FF.toast(`Restored ${file.name} to v${ver.versionNumber}.`);
          });
        });
      }
    });
  }

  function openFileInfoModal(fileId) {
    const file = getFile(fileId);
    if (!file) return;
    const tagNames = (file.tags || []).map((id) => getTag(id)?.name).filter(Boolean);
    FF.openModal({
      title: 'File Metadata',
      bodyHtml: `
        <div class="storage-summary-box">
          <div style="display:grid;grid-template-columns:130px 1fr;gap:8px;font-size:13px;">
            <span class="form-label">Name</span><span>${FF.escapeHtml(file.name)}</span>
            <span class="form-label">Type / Format</span><span>${FF.escapeHtml(classifyExt(file.ext).label)} (${FF.escapeHtml(file.mimeType || 'unknown')})</span>
            <span class="form-label">Size</span><span>${FF.formatBytes(file.size)} (${file.size.toLocaleString()} bytes)</span>
            <span class="form-label">Location</span><span>${FF.escapeHtml(FF.folders.getFolderPathString(file.folderId))}</span>
            <span class="form-label">Created</span><span>${FF.formatDateTime(file.createdAt)}</span>
            <span class="form-label">Modified</span><span>${FF.formatDateTime(file.updatedAt)}</span>
            <span class="form-label">Last Opened</span><span>${FF.formatDateTime(file.lastOpenedAt)}</span>
            <span class="form-label">Tags</span><span>${tagNames.length ? FF.escapeHtml(tagNames.join(', ')) : 'None'}</span>
            <span class="form-label">SHA-256</span><span style="font-family:var(--font-mono);font-size:11.5px;word-break:break-all;">${FF.escapeHtml(file.sha256 || 'Not hashed yet')}</span>
          </div>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-primary btn-sm" data-modal-done>Close</button>`,
      onMount: (dialog) => dialog.querySelector('[data-modal-done]').addEventListener('click', FF.closeModal)
    });
  }

  /* ========================================================================
     Shared File Explorer Component
     ======================================================================== */

  function getFilteredItems() {
    const state = FF.storage.getState();
    const scope = explorerState.scope;
    const query = explorerState.searchQuery.trim().toLowerCase();
    const hasFilter = query || explorerState.filterType !== 'all' || explorerState.filterDate !== 'all' || explorerState.filterSize !== 'all' || explorerState.filterTag !== 'all';

    let folders = [];
    let files = [];

    if (scope === 'trash') {
      folders = state.folders.filter((f) => f.trashed);
      files = state.files.filter((f) => f.trashed);
    } else if (scope === 'starred') {
      folders = state.folders.filter((f) => !f.trashed && f.starred);
      files = state.files.filter((f) => !f.trashed && f.starred);
    } else if (scope === 'recent') {
      folders = [];
      files = state.files
        .filter((f) => !f.trashed)
        .sort((a, b) => Math.max(b.lastOpenedAt || 0, b.updatedAt || 0) - Math.max(a.lastOpenedAt || 0, a.updatedAt || 0))
        .slice(0, 40);
    } else {
      // 'all' folder navigation
      if (hasFilter && explorerState.currentFolderId === null) {
        folders = state.folders.filter((f) => !f.trashed && (!query || f.name.toLowerCase().includes(query)));
        files = state.files.filter((f) => !f.trashed);
      } else {
        folders = state.folders.filter((f) => !f.trashed && (f.parentId || null) === explorerState.currentFolderId);
        files = state.files.filter((f) => !f.trashed && (f.folderId || null) === explorerState.currentFolderId);
      }
    }

    // Apply Filters to files (and query to folders)
    if (query) {
      folders = folders.filter((f) => f.name.toLowerCase().includes(query));
      files = files.filter((f) => {
        const folderName = (FF.folders.getFolder(f.folderId)?.name || '').toLowerCase();
        const tagNames = (f.tags || []).map((id) => (getTag(id)?.name || '').toLowerCase()).join(' ');
        const dateStr = FF.formatDate(f.updatedAt).toLowerCase();
        return f.name.toLowerCase().includes(query)
          || (f.ext || '').includes(query)
          || classifyExt(f.ext).label.toLowerCase().includes(query)
          || folderName.includes(query)
          || tagNames.includes(query)
          || dateStr.includes(query);
      });
    }

    if (explorerState.filterType !== 'all') {
      folders = [];
      files = files.filter((f) => classifyExt(f.ext).filterGroup === explorerState.filterType);
    }

    if (explorerState.filterTag !== 'all') {
      folders = [];
      files = files.filter((f) => (f.tags || []).includes(explorerState.filterTag));
    }

    if (explorerState.filterDate !== 'all') {
      folders = [];
      const now = Date.now();
      const dayMs = 86400000;
      files = files.filter((f) => {
        const age = now - (f.updatedAt || f.createdAt);
        if (explorerState.filterDate === 'today') return age <= dayMs;
        if (explorerState.filterDate === '7d') return age <= dayMs * 7;
        if (explorerState.filterDate === '30d') return age <= dayMs * 30;
        if (explorerState.filterDate === 'older') return age > dayMs * 30;
        return true;
      });
    }

    if (explorerState.filterSize !== 'all') {
      folders = [];
      files = files.filter((f) => {
        if (explorerState.filterSize === 'small') return f.size < 102400;
        if (explorerState.filterSize === 'medium') return f.size >= 102400 && f.size <= 5 * 1024 * 1024;
        if (explorerState.filterSize === 'large') return f.size > 5 * 1024 * 1024;
        return true;
      });
    }

    // Sort
    const sortBy = explorerState.sortBy;
    folders.sort((a, b) => sortBy === 'name-desc' ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name));
    if (scope !== 'recent' || sortBy !== 'updated-desc') {
      files.sort((a, b) => {
        if (sortBy === 'name-asc') return a.name.localeCompare(b.name);
        if (sortBy === 'name-desc') return b.name.localeCompare(a.name);
        if (sortBy === 'size-desc') return b.size - a.size;
        if (sortBy === 'size-asc') return a.size - b.size;
        if (sortBy === 'type-asc') return (a.ext || '').localeCompare(b.ext || '');
        if (sortBy === 'updated-asc') return a.updatedAt - b.updatedAt;
        return b.updatedAt - a.updatedAt;
      });
    }

    return { folders, files };
  }

  function getSelectedFileIds() {
    return Array.from(explorerState.selectedIds)
      .filter((k) => k.startsWith('file:'))
      .map((k) => k.slice(5));
  }

  function getSelectedFolderIds() {
    return Array.from(explorerState.selectedIds)
      .filter((k) => k.startsWith('folder:'))
      .map((k) => k.slice(7));
  }

  function hydrateVisibleThumbnails(rootEl) {
    const imgTargets = rootEl.querySelectorAll('img[data-blob-thumb]');
    if (!imgTargets.length) return;

    const loadThumb = async (imgEl) => {
      const blobId = imgEl.dataset.blobThumb;
      if (!blobId) return;
      if (thumbUrlCache.has(blobId)) {
        imgEl.src = thumbUrlCache.get(blobId);
        return;
      }
      const blob = await FF.storage.getBlob(blobId);
      if (!blob || !imgEl.isConnected) return;
      const url = URL.createObjectURL(blob);
      thumbUrlCache.set(blobId, url);
      imgEl.src = url;
    };

    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver((entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            loadThumb(entry.target);
            obs.unobserve(entry.target);
          }
        });
      }, { rootMargin: '80px' });
      imgTargets.forEach((img) => observer.observe(img));
    } else {
      imgTargets.forEach(loadThumb);
    }
  }

  function renderExplorer(mountEl) {
    if (!mountEl) return;
    const state = FF.storage.getState();
    const viewMode = state.viewMode || 'grid';
    const { folders, files } = getFilteredItems();
    const breadcrumbs = explorerState.scope === 'all' ? FF.folders.getFolderPath(explorerState.currentFolderId) : [];

    const selectedFileIds = getSelectedFileIds();
    const selectedFolderIds = getSelectedFolderIds();
    const selectedTotal = selectedFileIds.length + selectedFolderIds.length;
    const totalVisible = folders.length + files.length;
    const allVisibleSelected = totalVisible > 0
      && folders.every((f) => explorerState.selectedIds.has(`folder:${f.id}`))
      && files.every((f) => explorerState.selectedIds.has(`file:${f.id}`));

    const breadcrumbsHtml = explorerState.scope === 'all'
      ? `
        <div class="explorer-breadcrumbs" aria-label="Folder breadcrumbs">
          <button type="button" class="crumb-btn ${!explorerState.currentFolderId ? 'is-current' : ''}" data-crumb-folder="">Root</button>
          ${breadcrumbs.map((b, i) => `
            <span>/</span>
            <button type="button" class="crumb-btn ${i === breadcrumbs.length - 1 ? 'is-current' : ''}" data-crumb-folder="${b.id}">${FF.escapeHtml(b.name)}</button>
          `).join('')}
        </div>
      `
      : '';

    const bulkBarHtml = selectedTotal > 0
      ? `
        <div class="bulk-bar">
          <span style="font-size:12.5px;font-weight:600;">${selectedTotal} selected</span>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${explorerState.scope === 'trash'
              ? `
                <button type="button" class="btn btn-secondary btn-xs" id="bulkRestoreBtn">Restore</button>
                <button type="button" class="btn btn-secondary btn-xs" id="bulkPermDeleteBtn">Delete Forever</button>
              `
              : `
                ${selectedFileIds.length ? `
                  <button type="button" class="btn btn-secondary btn-xs" id="bulkMoveBtn">Move</button>
                  <button type="button" class="btn btn-secondary btn-xs" id="bulkCopyBtn">Copy</button>
                  <button type="button" class="btn btn-secondary btn-xs" id="bulkRenameBtn">Bulk Rename</button>
                  <button type="button" class="btn btn-secondary btn-xs" id="bulkTagBtn">Tags</button>
                ` : ''}
                <button type="button" class="btn btn-secondary btn-xs" id="bulkDeleteBtn">Delete</button>
              `
            }
            <button type="button" class="btn btn-secondary btn-xs" id="bulkClearBtn">Clear</button>
          </div>
        </div>
      `
      : '';

    let itemsHtml = '';
    if (totalVisible === 0) {
      const emptyMsg = explorerState.scope === 'trash'
        ? 'Trash is empty. Deleted items appear here for restoration.'
        : explorerState.scope === 'starred'
          ? 'No starred items yet. Click the star icon on any file or folder to pin it here.'
          : 'No files match this view. Drag and drop files here or click Upload.';
      itemsHtml = `
        <div class="empty-state">
          ${FF.svgIcon('folder', 28)}
          <h3>Nothing to display</h3>
          <p>${emptyMsg}</p>
          ${explorerState.scope === 'all' ? `
            <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px;">
              <button type="button" class="btn btn-primary btn-sm" id="explorerEmptyUploadBtn">Upload Files</button>
              <button type="button" class="btn btn-secondary btn-sm" id="explorerResetFiltersBtn">Reset Filters</button>
            </div>
          ` : ''}
        </div>
      `;
    } else if (viewMode === 'grid') {
      const folderCards = folders.map((folder) => {
        const key = `folder:${folder.id}`;
        const isSel = explorerState.selectedIds.has(key);
        const counts = FF.folders.getFolderItemCounts(folder.id);
        return `
          <div class="file-card ${isSel ? 'is-selected' : ''}" data-item-type="folder" data-item-id="${folder.id}" data-drop-folder="${folder.id}">
            <div class="file-card-top">
              <input type="checkbox" class="item-checkbox" aria-label="Select folder ${FF.escapeHtml(folder.name)}" data-select-key="${key}" ${isSel ? 'checked' : ''}>
              <div class="file-card-actions">
                <button type="button" class="star-btn ${folder.starred ? 'is-starred' : ''}" data-star-folder="${folder.id}" aria-label="Star folder">
                  ${FF.svgIcon(folder.starred ? 'starFilled' : 'star', 14)}
                </button>
                <button type="button" class="star-btn" data-menu-type="folder" data-menu-id="${folder.id}" aria-label="Folder actions">
                  ${FF.svgIcon('more', 14)}
                </button>
              </div>
            </div>
            <div class="file-thumb-box" data-open-folder="${folder.id}">
              ${FF.svgIcon('folder', 32)}
              <span class="file-ext-pill">FOLDER</span>
            </div>
            <div class="file-card-name" data-open-folder="${folder.id}" title="${FF.escapeHtml(folder.name)}">${FF.escapeHtml(folder.name)}</div>
            <div class="file-card-meta">
              <span>${counts.filesCount + counts.subfolders} items</span>
              <span>${FF.formatDate(folder.updatedAt)}</span>
            </div>
          </div>
        `;
      }).join('');

      const fileCards = files.map((file) => {
        const key = `file:${file.id}`;
        const isSel = explorerState.selectedIds.has(key);
        const info = classifyExt(file.ext);
        const isImg = info.category === 'image';
        const tagsHtml = (file.tags || []).slice(0, 2).map((tid) => {
          const t = getTag(tid);
          return t ? `<span class="tag-chip tag-shade-${t.shade}">${FF.escapeHtml(t.name)}</span>` : '';
        }).join('');
        return `
          <div class="file-card ${isSel ? 'is-selected' : ''}" draggable="true" data-item-type="file" data-item-id="${file.id}">
            <div class="file-card-top">
              <input type="checkbox" class="item-checkbox" aria-label="Select file ${FF.escapeHtml(file.name)}" data-select-key="${key}" ${isSel ? 'checked' : ''}>
              <div class="file-card-actions">
                <button type="button" class="star-btn ${file.starred ? 'is-starred' : ''}" data-star-file="${file.id}" aria-label="Star file">
                  ${FF.svgIcon(file.starred ? 'starFilled' : 'star', 14)}
                </button>
                <button type="button" class="star-btn" data-menu-type="file" data-menu-id="${file.id}" aria-label="File actions">
                  ${FF.svgIcon('more', 14)}
                </button>
              </div>
            </div>
            <div class="file-thumb-box" data-open-file="${file.id}">
              ${isImg
                ? `<img class="file-thumb-img" alt="${FF.escapeHtml(file.name)}" data-blob-thumb="${file.blobId}">`
                : FF.svgIcon(info.icon, 30)
              }
              <span class="file-ext-pill">${FF.escapeHtml(info.label)}</span>
            </div>
            <div class="file-card-name" data-open-file="${file.id}" title="${FF.escapeHtml(file.name)}">${FF.escapeHtml(file.name)}</div>
            <div class="file-card-meta">
              <span>${FF.formatBytes(file.size)}</span>
              <span>${FF.formatDate(file.updatedAt)}</span>
            </div>
            ${tagsHtml ? `<div class="file-card-tags">${tagsHtml}</div>` : ''}
          </div>
        `;
      }).join('');

      itemsHtml = `<div class="file-grid">${folderCards}${fileCards}</div>`;
    } else {
      const folderRows = folders.map((folder) => {
        const key = `folder:${folder.id}`;
        const isSel = explorerState.selectedIds.has(key);
        const counts = FF.folders.getFolderItemCounts(folder.id);
        return `
          <tr class="${isSel ? 'is-selected' : ''}" data-item-type="folder" data-item-id="${folder.id}" data-drop-folder="${folder.id}">
            <td><input type="checkbox" class="item-checkbox" data-select-key="${key}" ${isSel ? 'checked' : ''} aria-label="Select folder ${FF.escapeHtml(folder.name)}"></td>
            <td>
              <div class="file-row-name-cell">
                <span class="file-mini-thumb">${FF.svgIcon('folder', 15)}</span>
                <span class="file-row-title" data-open-folder="${folder.id}">${FF.escapeHtml(folder.name)}</span>
              </div>
            </td>
            <td><span class="mono-badge">Folder</span></td>
            <td>${counts.filesCount + counts.subfolders} items</td>
            <td>${FF.formatDate(folder.updatedAt)}</td>
            <td style="text-align:right;white-space:nowrap;">
              <button type="button" class="star-btn ${folder.starred ? 'is-starred' : ''}" data-star-folder="${folder.id}" aria-label="Star folder">${FF.svgIcon(folder.starred ? 'starFilled' : 'star', 14)}</button>
              <button type="button" class="star-btn" data-menu-type="folder" data-menu-id="${folder.id}" aria-label="More folder options">${FF.svgIcon('more', 14)}</button>
            </td>
          </tr>
        `;
      }).join('');

      const fileRows = files.map((file) => {
        const key = `file:${file.id}`;
        const isSel = explorerState.selectedIds.has(key);
        const info = classifyExt(file.ext);
        const isImg = info.category === 'image';
        return `
          <tr class="${isSel ? 'is-selected' : ''}" draggable="true" data-item-type="file" data-item-id="${file.id}">
            <td><input type="checkbox" class="item-checkbox" data-select-key="${key}" ${isSel ? 'checked' : ''} aria-label="Select file ${FF.escapeHtml(file.name)}"></td>
            <td>
              <div class="file-row-name-cell">
                <span class="file-mini-thumb">
                  ${isImg ? `<img alt="" data-blob-thumb="${file.blobId}">` : FF.svgIcon(info.icon, 15)}
                </span>
                <span class="file-row-title" data-open-file="${file.id}">${FF.escapeHtml(file.name)}</span>
              </div>
            </td>
            <td><span class="mono-badge">${FF.escapeHtml(info.label)}</span></td>
            <td>${FF.formatBytes(file.size)}</td>
            <td>${FF.formatDate(file.updatedAt)}</td>
            <td style="text-align:right;white-space:nowrap;">
              <button type="button" class="star-btn ${file.starred ? 'is-starred' : ''}" data-star-file="${file.id}" aria-label="Star file">${FF.svgIcon(file.starred ? 'starFilled' : 'star', 14)}</button>
              <button type="button" class="star-btn" data-menu-type="file" data-menu-id="${file.id}" aria-label="More file options">${FF.svgIcon('more', 14)}</button>
            </td>
          </tr>
        `;
      }).join('');

      itemsHtml = `
        <div class="file-table-wrap">
          <table class="file-table">
            <thead>
              <tr>
                <th style="width:32px;"><input type="checkbox" class="item-checkbox" id="explorerSelectAllTable" ${allVisibleSelected ? 'checked' : ''} aria-label="Select all"></th>
                <th>Name</th>
                <th>Type</th>
                <th>Size</th>
                <th>Modified</th>
                <th style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody>${folderRows}${fileRows}</tbody>
          </table>
        </div>
      `;
    }

    mountEl.innerHTML = `
      <div class="explorer-root">
        ${breadcrumbsHtml}
        <div class="explorer-toolbar">
          <div class="explorer-toolbar-left">
            <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--ink-secondary);cursor:pointer;">
              <input type="checkbox" class="item-checkbox" id="explorerSelectAllChk" ${allVisibleSelected ? 'checked' : ''}>
              <span>Select all</span>
            </label>
            <select class="filter-select" id="explorerTypeFilter" aria-label="Filter by file type">
              <option value="all" ${explorerState.filterType === 'all' ? 'selected' : ''}>All Types</option>
              <option value="pdf" ${explorerState.filterType === 'pdf' ? 'selected' : ''}>PDF</option>
              <option value="doc" ${explorerState.filterType === 'doc' ? 'selected' : ''}>DOC / TXT</option>
              <option value="sheet" ${explorerState.filterType === 'sheet' ? 'selected' : ''}>XLS / CSV</option>
              <option value="ppt" ${explorerState.filterType === 'ppt' ? 'selected' : ''}>PPT / PPTX</option>
              <option value="image" ${explorerState.filterType === 'image' ? 'selected' : ''}>Images</option>
              <option value="audio" ${explorerState.filterType === 'audio' ? 'selected' : ''}>Audio (MP3)</option>
              <option value="video" ${explorerState.filterType === 'video' ? 'selected' : ''}>Video (MP4)</option>
              <option value="archive" ${explorerState.filterType === 'archive' ? 'selected' : ''}>ZIP / RAR</option>
            </select>
            <select class="filter-select" id="explorerDateFilter" aria-label="Filter by date">
              <option value="all" ${explorerState.filterDate === 'all' ? 'selected' : ''}>Any Date</option>
              <option value="today" ${explorerState.filterDate === 'today' ? 'selected' : ''}>Today</option>
              <option value="7d" ${explorerState.filterDate === '7d' ? 'selected' : ''}>Last 7 Days</option>
              <option value="30d" ${explorerState.filterDate === '30d' ? 'selected' : ''}>Last 30 Days</option>
              <option value="older" ${explorerState.filterDate === 'older' ? 'selected' : ''}>Older</option>
            </select>
            <select class="filter-select" id="explorerSizeFilter" aria-label="Filter by size">
              <option value="all" ${explorerState.filterSize === 'all' ? 'selected' : ''}>Any Size</option>
              <option value="small" ${explorerState.filterSize === 'small' ? 'selected' : ''}>Small (&lt; 100 KB)</option>
              <option value="medium" ${explorerState.filterSize === 'medium' ? 'selected' : ''}>Medium (100 KB – 5 MB)</option>
              <option value="large" ${explorerState.filterSize === 'large' ? 'selected' : ''}>Large (&gt; 5 MB)</option>
            </select>
            <select class="filter-select" id="explorerTagFilter" aria-label="Filter by tag">
              <option value="all" ${explorerState.filterTag === 'all' ? 'selected' : ''}>All Tags</option>
              ${state.tags.map((t) => `<option value="${t.id}" ${explorerState.filterTag === t.id ? 'selected' : ''}>#${FF.escapeHtml(t.name)}</option>`).join('')}
            </select>
          </div>

          <div class="explorer-toolbar-right">
            <select class="filter-select" id="explorerSortSelect" aria-label="Sort files">
              <option value="updated-desc" ${explorerState.sortBy === 'updated-desc' ? 'selected' : ''}>Newest First</option>
              <option value="updated-asc" ${explorerState.sortBy === 'updated-asc' ? 'selected' : ''}>Oldest First</option>
              <option value="name-asc" ${explorerState.sortBy === 'name-asc' ? 'selected' : ''}>Name A–Z</option>
              <option value="name-desc" ${explorerState.sortBy === 'name-desc' ? 'selected' : ''}>Name Z–A</option>
              <option value="size-desc" ${explorerState.sortBy === 'size-desc' ? 'selected' : ''}>Largest First</option>
              <option value="size-asc" ${explorerState.sortBy === 'size-asc' ? 'selected' : ''}>Smallest First</option>
              <option value="type-asc" ${explorerState.sortBy === 'type-asc' ? 'selected' : ''}>By Type</option>
            </select>
            <div class="view-toggle-group" role="group" aria-label="View mode">
              <button type="button" class="view-toggle-btn ${viewMode === 'grid' ? 'is-active' : ''}" data-view-mode="grid" aria-label="Grid view" title="Grid View">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
              </button>
              <button type="button" class="view-toggle-btn ${viewMode === 'list' ? 'is-active' : ''}" data-view-mode="list" aria-label="List view" title="List View">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
              </button>
            </div>
          </div>
        </div>
        ${bulkBarHtml}
        <div class="explorer-drop-area" id="explorerDropArea">${itemsHtml}</div>
      </div>
    `;

    hydrateVisibleThumbnails(mountEl);
    bindExplorerEvents(mountEl, folders, files);
  }

  function bindExplorerEvents(mountEl, folders, files) {
    mountEl.querySelectorAll('[data-crumb-folder]').forEach((btn) => {
      btn.addEventListener('click', () => {
        explorerState.currentFolderId = btn.dataset.crumbFolder || null;
        explorerState.selectedIds.clear();
        FF.app.refreshAll();
      });
    });

    const toggleSelectAll = (checked) => {
      if (checked) {
        folders.forEach((f) => explorerState.selectedIds.add(`folder:${f.id}`));
        files.forEach((f) => explorerState.selectedIds.add(`file:${f.id}`));
      } else {
        explorerState.selectedIds.clear();
      }
      FF.app.refreshAll();
    };

    const chkAll = mountEl.querySelector('#explorerSelectAllChk');
    if (chkAll) chkAll.addEventListener('change', (e) => toggleSelectAll(e.target.checked));
    const chkTable = mountEl.querySelector('#explorerSelectAllTable');
    if (chkTable) chkTable.addEventListener('change', (e) => toggleSelectAll(e.target.checked));

    const bindFilter = (id, key) => {
      const el = mountEl.querySelector(id);
      if (el) {
        el.addEventListener('change', () => {
          explorerState[key] = el.value;
          explorerState.selectedIds.clear();
          FF.app.refreshAll();
        });
      }
    };
    bindFilter('#explorerTypeFilter', 'filterType');
    bindFilter('#explorerDateFilter', 'filterDate');
    bindFilter('#explorerSizeFilter', 'filterSize');
    bindFilter('#explorerTagFilter', 'filterTag');
    bindFilter('#explorerSortSelect', 'sortBy');

    mountEl.querySelectorAll('[data-view-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        FF.storage.getState().viewMode = btn.dataset.viewMode;
        FF.storage.saveState();
        FF.app.refreshAll();
      });
    });

    mountEl.querySelectorAll('[data-select-key]').forEach((chk) => {
      chk.addEventListener('change', () => {
        if (chk.checked) explorerState.selectedIds.add(chk.dataset.selectKey);
        else explorerState.selectedIds.delete(chk.dataset.selectKey);
        FF.app.refreshAll();
      });
    });

    mountEl.querySelectorAll('[data-open-folder]').forEach((el) => {
      el.addEventListener('click', () => {
        if (explorerState.scope !== 'all') explorerState.scope = 'all';
        explorerState.currentFolderId = el.dataset.openFolder;
        explorerState.selectedIds.clear();
        FF.app.refreshAll();
      });
    });

    mountEl.querySelectorAll('[data-open-file]').forEach((el) => {
      el.addEventListener('click', () => {
        const orderedIds = files.map((f) => f.id);
        FF.preview.openPreview(el.dataset.openFile, orderedIds);
      });
    });

    mountEl.querySelectorAll('[data-star-file]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleStarFile(btn.dataset.starFile);
      });
    });

    mountEl.querySelectorAll('[data-star-folder]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        FF.folders.toggleStarFolder(btn.dataset.starFolder);
      });
    });

    mountEl.querySelectorAll('[data-menu-type]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const rect = btn.getBoundingClientRect();
        openItemContextMenu(btn.dataset.menuType, btn.dataset.menuId, rect.left, rect.bottom + 4);
      });
    });

    mountEl.querySelectorAll('[data-item-type]').forEach((el) => {
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openItemContextMenu(el.dataset.itemType, el.dataset.itemId, e.clientX, e.clientY);
      });

      if (el.dataset.itemType === 'file') {
        el.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('application/x-fileflow-file', el.dataset.itemId);
          e.dataTransfer.effectAllowed = 'move';
        });
      }
    });

    mountEl.querySelectorAll('[data-drop-folder]').forEach((folderEl) => {
      folderEl.addEventListener('dragover', (e) => {
        if (e.dataTransfer.types.includes('application/x-fileflow-file')) {
          e.preventDefault();
          folderEl.classList.add('is-selected');
        }
      });
      folderEl.addEventListener('dragleave', () => folderEl.classList.remove('is-selected'));
      folderEl.addEventListener('drop', (e) => {
        const draggedId = e.dataTransfer.getData('application/x-fileflow-file');
        if (draggedId) {
          e.preventDefault();
          e.stopPropagation();
          folderEl.classList.remove('is-selected');
          moveFiles([draggedId], folderEl.dataset.dropFolder);
        }
      });
    });

    // Bulk action buttons
    const sFiles = getSelectedFileIds();
    const sFolders = getSelectedFolderIds();
    const on = (id, fn) => {
      const el = mountEl.querySelector(id);
      if (el) el.addEventListener('click', fn);
    };

    on('#bulkClearBtn', () => { explorerState.selectedIds.clear(); FF.app.refreshAll(); });
    on('#bulkMoveBtn', () => openMoveFilesModal(sFiles));
    on('#bulkCopyBtn', () => copyFiles(sFiles));
    on('#bulkRenameBtn', () => openBulkRenameModal(sFiles));
    on('#bulkTagBtn', () => openTagsModal(sFiles));
    on('#bulkDeleteBtn', async () => {
      const ok = await FF.confirm({
        title: 'Move Selected Items to Trash?',
        message: `Move ${sFiles.length + sFolders.length} selected item(s) to Trash?`,
        confirmLabel: 'Move to Trash'
      });
      if (!ok) return;
      if (sFiles.length) trashFiles(sFiles);
      sFolders.forEach((fid) => FF.folders.trashFolder(fid));
    });
    on('#bulkRestoreBtn', () => {
      if (sFiles.length) restoreFiles(sFiles);
      sFolders.forEach((fid) => FF.folders.restoreFolder(fid));
    });
    on('#bulkPermDeleteBtn', async () => {
      if (sFiles.length) await permanentlyDeleteFiles(sFiles);
      for (const fid of sFolders) await FF.folders.permanentlyDeleteFolder(fid);
    });
    on('#explorerEmptyUploadBtn', () => FF.upload.openUploadModal());
    on('#explorerResetFiltersBtn', () => {
      explorerState.filterType = 'all';
      explorerState.filterDate = 'all';
      explorerState.filterSize = 'all';
      explorerState.filterTag = 'all';
      explorerState.searchQuery = '';
      FF.app.refreshAll();
    });
  }

  /* Context Menu */
  function closeContextMenu() {
    const menu = document.getElementById('contextMenu');
    if (menu) {
      menu.classList.add('is-hidden');
      menu.innerHTML = '';
    }
  }

  function openItemContextMenu(type, id, clientX, clientY) {
    const menu = document.getElementById('contextMenu');
    if (!menu) return;

    const isTrash = explorerState.scope === 'trash';
    let actions = [];

    if (type === 'file') {
      const file = getFile(id);
      if (!file) return;
      actions = isTrash
        ? [
            { label: 'Restore File', icon: 'history', fn: () => restoreFiles([id]) },
            { label: 'Delete Permanently', icon: 'trash', fn: () => permanentlyDeleteFiles([id]) }
          ]
        : [
            { label: 'Preview', icon: 'eye', fn: () => FF.preview.openPreview(id, [id]) },
            { label: 'Download', icon: 'download', fn: () => downloadFile(id) },
            { label: 'Rename', icon: 'edit', fn: () => openRenameFileModal(id) },
            { label: file.starred ? 'Unstar' : 'Star File', icon: 'star', fn: () => toggleStarFile(id) },
            { label: 'Manage Tags', icon: 'tag', fn: () => openTagsModal([id]) },
            { label: 'Move to Folder', icon: 'folder', fn: () => openMoveFilesModal([id]) },
            { label: 'Make a Copy', icon: 'plus', fn: () => copyFiles([id]) },
            { label: 'Share Link', icon: 'share', fn: () => FF.sharing.openShareModal('file', id) },
            { label: 'Version History', icon: 'history', fn: () => openVersionHistoryModal(id) },
            { label: 'File Metadata', icon: 'file', fn: () => openFileInfoModal(id) },
            { divider: true },
            { label: 'Move to Trash', icon: 'trash', fn: () => trashFiles([id]) }
          ];
    } else {
      const folder = FF.folders.getFolder(id);
      if (!folder) return;
      actions = isTrash
        ? [
            { label: 'Restore Folder', icon: 'history', fn: () => FF.folders.restoreFolder(id) },
            { label: 'Delete Permanently', icon: 'trash', fn: () => FF.folders.permanentlyDeleteFolder(id) }
          ]
        : [
            { label: 'Open Folder', icon: 'folder', fn: () => { explorerState.scope = 'all'; explorerState.currentFolderId = id; FF.app.refreshAll(); } },
            { label: 'Rename Folder', icon: 'edit', fn: () => FF.folders.openRenameFolderModal(id) },
            { label: folder.starred ? 'Unstar' : 'Star Folder', icon: 'star', fn: () => FF.folders.toggleStarFolder(id) },
            { label: 'Share Folder', icon: 'share', fn: () => FF.sharing.openShareModal('folder', id) },
            { divider: true },
            { label: 'Move to Trash', icon: 'trash', fn: () => FF.folders.trashFolder(id) }
          ];
    }

    menu.innerHTML = actions.map((act, idx) => act.divider
      ? '<div class="menu-divider"></div>'
      : `<button type="button" class="menu-item-btn" data-ctx-idx="${idx}">${FF.svgIcon(act.icon, 14)}<span>${FF.escapeHtml(act.label)}</span></button>`
    ).join('');

    menu.classList.remove('is-hidden');
    const rect = menu.getBoundingClientRect();
    const x = Math.min(clientX, window.innerWidth - rect.width - 12);
    const y = Math.min(clientY, window.innerHeight - rect.height - 12);
    menu.style.left = `${Math.max(8, x)}px`;
    menu.style.top = `${Math.max(8, y)}px`;

    menu.querySelectorAll('[data-ctx-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = actions[Number(btn.dataset.ctxIdx)];
        closeContextMenu();
        if (act && act.fn) act.fn();
      });
    });
  }

  /* ========================================================================
     Duplicate File Finder (Name, Size & SHA-256 Hashing)
     ======================================================================== */

  async function findDuplicateGroups() {
    const activeFiles = getFiles(false);
    // Ensure SHA-256 hashes exist for all files
    let mutated = false;
    for (const file of activeFiles) {
      if (!file.sha256) {
        const blob = await FF.storage.getBlob(file.blobId);
        if (blob) {
          file.sha256 = await FF.storage.computeSha256(blob);
          mutated = true;
        }
      }
    }
    if (mutated) FF.storage.saveState();

    const groups = [];
    const groupedFileIds = new Set();

    // 1. Exact Content Match (SHA-256 + size)
    const byHash = new Map();
    activeFiles.forEach((f) => {
      if (!f.sha256) return;
      const key = `${f.sha256}_${f.size}`;
      if (!byHash.has(key)) byHash.set(key, []);
      byHash.get(key).push(f);
    });
    byHash.forEach((list, key) => {
      if (list.length > 1) {
        groups.push({ id: `hash_${key.slice(0, 10)}`, reason: 'Exact Content Match (SHA-256 + Size)', files: list });
        list.forEach((f) => groupedFileIds.add(f.id));
      }
    });

    // 2. Potential Name Collisions (same filename across folders, not already grouped)
    const byName = new Map();
    activeFiles.forEach((f) => {
      if (groupedFileIds.has(f.id)) return;
      const key = f.name.toLowerCase();
      if (!byName.has(key)) byName.set(key, []);
      byName.get(key).push(f);
    });
    byName.forEach((list, key) => {
      if (list.length > 1) {
        groups.push({ id: `name_${key}`, reason: 'Duplicate Filename Across Folders', files: list });
      }
    });

    return groups;
  }

  async function renderDuplicatesView(container) {
    container.innerHTML = `
      <div class="view-header-card">
        <div>
          <h2>Duplicate File Finder</h2>
          <p class="panel-subtitle">Scanning file names, sizes, and SHA-256 hashes...</p>
        </div>
      </div>
      <div class="view-panel"><p class="form-hint">Computing content digests in IndexedDB...</p></div>
    `;

    const groups = await findDuplicateGroups();
    if (!container.isConnected) return;

    const selectedDupIds = new Set();

    const renderBody = () => {
      const totalCopies = groups.reduce((acc, g) => acc + Math.max(0, g.files.length - 1), 0);
      const reclaimableBytes = groups.reduce((acc, g) => {
        const sorted = [...g.files].sort((a, b) => a.createdAt - b.createdAt);
        return acc + sorted.slice(1).reduce((s, f) => s + f.size, 0);
      }, 0);

      container.innerHTML = `
        <div class="view-header-card">
          <div>
            <h2>Duplicate File Finder</h2>
            <p class="panel-subtitle">${groups.length} duplicate group(s) found • ${totalCopies} extra copies (${FF.formatBytes(reclaimableBytes)} potential recovery)</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" class="btn btn-secondary btn-sm" id="dupSelectCopiesBtn" ${!groups.length ? 'disabled' : ''}>Select Copies (Keep Oldest)</button>
            <button type="button" class="btn btn-primary btn-sm" id="dupDeleteSelectedBtn" ${!selectedDupIds.size ? 'disabled' : ''}>Delete Selected (${selectedDupIds.size})</button>
          </div>
        </div>
        ${groups.length === 0 ? `
          <div class="view-panel">
            <div class="empty-state">
              ${FF.svgIcon('check', 28)}
              <h3>No duplicate files detected</h3>
              <p>All active workspace files have unique content digests and filenames.</p>
            </div>
          </div>
        ` : groups.map((group) => `
          <div class="view-panel" style="display:flex;flex-direction:column;gap:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
              <div>
                <h3 style="font-size:14.5px;">${FF.escapeHtml(group.reason)}</h3>
                <span class="activity-meta">${group.files.length} files • Hash: ${FF.escapeHtml((group.files[0].sha256 || '').slice(0, 16))}…</span>
              </div>
              <span class="mono-badge">${FF.formatBytes(group.files[0].size)} each</span>
            </div>
            <div class="file-table-wrap">
              <table class="file-table">
                <thead>
                  <tr><th style="width:34px;">Select</th><th>File Name</th><th>Folder</th><th>Modified</th><th>Size</th></tr>
                </thead>
                <tbody>
                  ${group.files.map((f, idx) => `
                    <tr>
                      <td><input type="checkbox" class="item-checkbox" data-dup-id="${f.id}" ${selectedDupIds.has(f.id) ? 'checked' : ''} aria-label="Select duplicate ${FF.escapeHtml(f.name)}"></td>
                      <td><strong>${FF.escapeHtml(f.name)}</strong> ${idx === 0 ? '<span class="mono-badge">Oldest</span>' : ''}</td>
                      <td>${FF.escapeHtml(FF.folders.getFolderPathString(f.folderId))}</td>
                      <td>${FF.formatDateTime(f.updatedAt)}</td>
                      <td>${FF.formatBytes(f.size)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `).join('')}
      `;

      container.querySelectorAll('[data-dup-id]').forEach((chk) => {
        chk.addEventListener('change', () => {
          if (chk.checked) selectedDupIds.add(chk.dataset.dupId);
          else selectedDupIds.delete(chk.dataset.dupId);
          renderBody();
        });
      });

      const autoBtn = container.querySelector('#dupSelectCopiesBtn');
      if (autoBtn) {
        autoBtn.addEventListener('click', () => {
          selectedDupIds.clear();
          groups.forEach((g) => {
            const sorted = [...g.files].sort((a, b) => a.createdAt - b.createdAt);
            sorted.slice(1).forEach((f) => selectedDupIds.add(f.id));
          });
          renderBody();
        });
      }

      const delBtn = container.querySelector('#dupDeleteSelectedBtn');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          const ids = Array.from(selectedDupIds);
          if (!ids.length) return;
          const ok = await FF.confirm({
            title: 'Delete Selected Duplicates?',
            message: `Move ${ids.length} selected duplicate file(s) to Trash? Files are never auto-deleted without confirmation.`,
            confirmLabel: 'Move to Trash'
          });
          if (!ok) return;
          trashFiles(ids);
          renderDuplicatesView(container);
        });
      }
    };

    renderBody();
  }

  /* ========================================================================
     Automatic Organization Rules + Preview + Undo
     ======================================================================== */

  function matchesRule(file, rule) {
    if (!rule.enabled) return false;
    const ext = (file.ext || '').toLowerCase();
    const name = (file.name || '').toLowerCase();
    const val = (rule.value || '').toLowerCase().trim();
    if (!val) return false;

    if (rule.field === 'extension') {
      if (rule.operator === 'equals') return ext === val.replace(/^\./, '');
      if (rule.operator === 'in') {
        const list = val.split(',').map((s) => s.trim().replace(/^\./, ''));
        return list.includes(ext);
      }
    }
    if (rule.field === 'filename') {
      if (rule.operator === 'contains') return name.includes(val);
      if (rule.operator === 'startsWith') return name.startsWith(val);
    }
    if (rule.field === 'size_kb_gt') {
      const kb = Number(val) || 0;
      return file.size > kb * 1024;
    }
    return false;
  }

  function simulateAutoSort() {
    const state = FF.storage.getState();
    const activeFiles = getFiles(false);
    const plan = [];

    activeFiles.forEach((file) => {
      for (const rule of state.rules) {
        if (!rule.enabled) continue;
        if (matchesRule(file, rule)) {
          const existingFolder = state.folders.find(
            (f) => !f.trashed && f.parentId === null && f.name.toLowerCase() === rule.targetFolderName.toLowerCase()
          );
          if (!existingFolder || file.folderId !== existingFolder.id) {
            plan.push({
              fileId: file.id,
              fileName: file.name,
              currentFolderName: FF.folders.getFolderPathString(file.folderId),
              previousFolderId: file.folderId,
              targetFolderName: rule.targetFolderName,
              ruleName: rule.name
            });
          }
          break;
        }
      }
    });
    return plan;
  }

  function executeAutoSort() {
    const plan = simulateAutoSort();
    if (!plan.length) {
      FF.toast('All matching files are already in their target folders.');
      return 0;
    }
    const state = FF.storage.getState();
    const undoRecords = [];

    plan.forEach((step) => {
      const target = FF.folders.ensureFolderByName(step.targetFolderName, null);
      const file = getFile(step.fileId);
      if (target && file) {
        undoRecords.push({ fileId: file.id, previousFolderId: file.folderId });
        file.folderId = target.id;
        file.updatedAt = Date.now();
      }
    });

    state.lastAutoSortUndo = undoRecords;
    FF.storage.logActivity({
      type: 'organized',
      actionLabel: 'Auto-organized',
      itemName: `${undoRecords.length} files via rules`,
      itemType: 'file'
    });
    FF.storage.saveState();
    if (FF.app) FF.app.refreshAll();
    FF.toast(`Auto-organized ${undoRecords.length} files.`, {
      actionLabel: 'Undo',
      onAction: undoLastAutoSort
    });
    return undoRecords.length;
  }

  function undoLastAutoSort() {
    const state = FF.storage.getState();
    if (!state.lastAutoSortUndo || !state.lastAutoSortUndo.length) {
      FF.toast('Nothing to undo.');
      return;
    }
    let restored = 0;
    state.lastAutoSortUndo.forEach((rec) => {
      const file = getFile(rec.fileId);
      if (file) {
        file.folderId = rec.previousFolderId || null;
        restored += 1;
      }
    });
    state.lastAutoSortUndo = null;
    FF.storage.saveState();
    if (FF.app) FF.app.refreshAll();
    FF.toast(`Reverted ${restored} auto-organized file(s).`);
  }

  function openRuleModal(existingRule = null, onSaved = null) {
    const rule = existingRule || {
      id: FF.uid('rule'),
      name: '',
      field: 'extension',
      operator: 'equals',
      value: '',
      targetFolderName: 'Documents',
      enabled: true
    };
    FF.openModal({
      title: existingRule ? 'Edit Auto-Sort Rule' : 'Create Auto-Sort Rule',
      bodyHtml: `
        <form id="ruleForm" style="display:flex;flex-direction:column;gap:12px;">
          <div class="form-field">
            <label class="form-label" for="ruleNameInput">Rule Name</label>
            <input class="input" id="ruleNameInput" value="${FF.escapeHtml(rule.name)}" placeholder="e.g., Spreadsheets to Finance" required>
          </div>
          <div class="two-col-grid">
            <div class="form-field">
              <label class="form-label" for="ruleFieldSelect">IF Condition</label>
              <select class="select" id="ruleFieldSelect">
                <option value="extension" ${rule.field === 'extension' ? 'selected' : ''}>File Extension</option>
                <option value="filename" ${rule.field === 'filename' ? 'selected' : ''}>Filename Contains</option>
                <option value="size_kb_gt" ${rule.field === 'size_kb_gt' ? 'selected' : ''}>File Size &gt; (KB)</option>
              </select>
            </div>
            <div class="form-field">
              <label class="form-label" for="ruleValueInput">Match Value (comma-separated for multiple)</label>
              <input class="input" id="ruleValueInput" value="${FF.escapeHtml(rule.value)}" placeholder="e.g., csv,xlsx or invoice" required>
            </div>
          </div>
          <div class="form-field">
            <label class="form-label" for="ruleTargetInput">THEN Move To Folder (auto-created if missing)</label>
            <input class="input" id="ruleTargetInput" value="${FF.escapeHtml(rule.targetFolderName)}" required>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary btn-sm" data-modal-cancel>Cancel</button>
        <button type="submit" form="ruleForm" class="btn btn-primary btn-sm">Save Rule</button>
      `,
      onMount: (dialog) => {
        dialog.querySelector('[data-modal-cancel]').addEventListener('click', FF.closeModal);
        dialog.querySelector('#ruleForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const state = FF.storage.getState();
          const field = dialog.querySelector('#ruleFieldSelect').value;
          const val = dialog.querySelector('#ruleValueInput').value.trim();
          const op = field === 'extension' ? (val.includes(',') ? 'in' : 'equals') : field === 'filename' ? 'contains' : 'gt';
          const updated = {
            ...rule,
            name: dialog.querySelector('#ruleNameInput').value.trim(),
            field,
            operator: op,
            value: val,
            targetFolderName: dialog.querySelector('#ruleTargetInput').value.trim()
          };
          const idx = state.rules.findIndex((r) => r.id === updated.id);
          if (idx >= 0) state.rules[idx] = updated;
          else state.rules.push(updated);
          FF.storage.saveState();
          FF.closeModal();
          if (onSaved) onSaved();
          FF.toast(`Saved rule "${updated.name}".`);
        });
      }
    });
  }

  function renderAutoOrganizeView(container) {
    const state = FF.storage.getState();
    const previewPlan = simulateAutoSort();

    container.innerHTML = `
      <div class="view-header-card">
        <div>
          <h2>Automatic Organization Rules</h2>
          <p class="panel-subtitle">Preview rule-based routing before applying, with one-click Undo.</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" class="btn btn-secondary btn-sm" id="addRuleBtn">+ New Rule</button>
          <button type="button" class="btn btn-secondary btn-sm" id="undoAutoSortBtn" ${!(state.lastAutoSortUndo && state.lastAutoSortUndo.length) ? 'disabled' : ''}>Undo Last Run</button>
          <button type="button" class="btn btn-primary btn-sm" id="runAutoSortBtn" ${!previewPlan.length ? 'disabled' : ''}>Apply Rules (${previewPlan.length})</button>
        </div>
      </div>

      <div class="two-col-grid">
        <div class="view-panel" style="display:flex;flex-direction:column;gap:10px;">
          <h3 style="font-size:15px;">Configured Rules (${state.rules.length})</h3>
          ${state.rules.map((r) => `
            <div class="activity-row" style="justify-content:space-between;align-items:center;">
              <div style="min-width:0;">
                <div style="font-weight:600;font-size:13px;">${FF.escapeHtml(r.name)}</div>
                <div class="activity-meta">IF ${FF.escapeHtml(r.field)} ${FF.escapeHtml(r.operator)} "${FF.escapeHtml(r.value)}" → Move to <strong>${FF.escapeHtml(r.targetFolderName)}</strong></div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;">
                <button type="button" class="chip-btn ${r.enabled ? 'is-active' : ''}" data-rule-toggle="${r.id}">${r.enabled ? 'Enabled' : 'Disabled'}</button>
                <button type="button" class="btn btn-ghost btn-xs" data-rule-edit="${r.id}">Edit</button>
                <button type="button" class="btn btn-ghost btn-xs" data-rule-del="${r.id}">Delete</button>
              </div>
            </div>
          `).join('')}
        </div>

        <div class="view-panel" style="display:flex;flex-direction:column;gap:10px;">
          <h3 style="font-size:15px;">Dry-Run Preview (${previewPlan.length} pending changes)</h3>
          ${previewPlan.length === 0 ? `
            <div class="empty-state" style="min-height:180px;">
              <h3>Workspace matches current rules</h3>
              <p>Upload new files like invoices, PDFs, images, or resumes to preview rule routing.</p>
            </div>
          ` : `
            <div class="file-table-wrap">
              <table class="file-table">
                <thead><tr><th>File</th><th>Current</th><th>Target Folder</th></tr></thead>
                <tbody>
                  ${previewPlan.map((p) => `
                    <tr>
                      <td><strong>${FF.escapeHtml(p.fileName)}</strong><div class="activity-meta">${FF.escapeHtml(p.ruleName)}</div></td>
                      <td>${FF.escapeHtml(p.currentFolderName)}</td>
                      <td><span class="mono-badge mono-badge-solid">${FF.escapeHtml(p.targetFolderName)}</span></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>
      </div>
    `;

    container.querySelector('#addRuleBtn').addEventListener('click', () => openRuleModal(null, () => renderAutoOrganizeView(container)));
    container.querySelector('#runAutoSortBtn').addEventListener('click', () => {
      executeAutoSort();
      renderAutoOrganizeView(container);
    });
    container.querySelector('#undoAutoSortBtn').addEventListener('click', () => {
      undoLastAutoSort();
      renderAutoOrganizeView(container);
    });
    container.querySelectorAll('[data-rule-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rule = state.rules.find((r) => r.id === btn.dataset.ruleToggle);
        if (rule) {
          rule.enabled = !rule.enabled;
          FF.storage.saveState();
          renderAutoOrganizeView(container);
        }
      });
    });
    container.querySelectorAll('[data-rule-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rule = state.rules.find((r) => r.id === btn.dataset.ruleEdit);
        if (rule) openRuleModal(rule, () => renderAutoOrganizeView(container));
      });
    });
    container.querySelectorAll('[data-rule-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.rules = state.rules.filter((r) => r.id !== btn.dataset.ruleDel);
        FF.storage.saveState();
        renderAutoOrganizeView(container);
      });
    });
  }

  FF.files = {
    explorerState,
    getExt,
    classifyExt,
    getFile,
    getFiles,
    getTag,
    deleteFileBlobsAndVersions,
    recordFileVersion,
    renameFile,
    toggleStarFile,
    downloadFile,
    trashFiles,
    restoreFiles,
    permanentlyDeleteFiles,
    emptyTrash,
    moveFiles,
    copyFiles,
    openRenameFileModal,
    openMoveFilesModal,
    openBulkRenameModal,
    openTagsModal,
    openVersionHistoryModal,
    openFileInfoModal,
    renderExplorer,
    closeContextMenu,
    getSelectedFileIds,
    getSelectedFolderIds,
    renderDuplicatesView,
    simulateAutoSort,
    executeAutoSort,
    undoLastAutoSort,
    renderAutoOrganizeView
  };
})(window.FileFlow = window.FileFlow || {});
