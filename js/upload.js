/**
 * FileFlow Upload Engine — Drag & Drop, Multi-File Uploads, Progress Queue & Versioning
 */
(function (FF) {
  'use strict';

  const queueItems = [];
  let dragCounter = 0;
  let trayAutoHideTimer = null;

  function renderQueueTray() {
    const tray = document.getElementById('uploadQueueTray');
    if (!tray) return;
    if (!queueItems.length) {
      tray.classList.add('is-hidden');
      tray.innerHTML = '';
      return;
    }

    const doneCount = queueItems.filter((q) => q.status === 'done' || q.status === 'error').length;
    const hasError = queueItems.some((q) => q.status === 'error');
    window.clearTimeout(trayAutoHideTimer);
    if (doneCount === queueItems.length && !hasError) {
      trayAutoHideTimer = window.setTimeout(() => {
        queueItems.length = 0;
        renderQueueTray();
      }, 3200);
    }
    tray.classList.remove('is-hidden');
    tray.innerHTML = `
      <div class="popover-header">
        <span>Uploads (${doneCount}/${queueItems.length})</span>
        <button type="button" class="btn btn-ghost btn-xs" id="clearUploadTrayBtn">Dismiss</button>
      </div>
      <div class="popover-list" style="max-height:240px;">
        ${queueItems.map((item) => `
          <div style="display:flex;flex-direction:column;gap:5px;padding:8px;border:1px solid var(--border-subtle);border-radius:8px;background:var(--surface-muted);">
            <div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;">
              <strong style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${FF.escapeHtml(item.name)}</strong>
              <span class="activity-meta">${FF.escapeHtml(item.statusText)}</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${item.progress}%;"></div>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    tray.querySelector('#clearUploadTrayBtn').addEventListener('click', () => {
      queueItems.length = 0;
      renderQueueTray();
    });
  }

  function readFileWithProgress(file, onProgress) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onprogress = (e) => {
        if (e.lengthComputable && typeof onProgress === 'function') {
          onProgress(Math.min(75, Math.round((e.loaded / e.total) * 75)));
        }
      };
      reader.onload = () => {
        const blob = new Blob([reader.result], { type: file.type || 'application/octet-stream' });
        resolve(blob);
      };
      reader.onerror = () => reject(reader.error || new Error('Failed to read file.'));
      reader.readAsArrayBuffer(file);
    });
  }

  async function processFiles(fileList, targetFolderId = undefined, createVersionOnDuplicate = true) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const destFolderId = targetFolderId !== undefined
      ? (targetFolderId || null)
      : (FF.files.explorerState.currentFolderId || null);

    const state = FF.storage.getState();
    let uploadedCount = 0;

    for (const rawFile of files) {
      const qItem = {
        id: FF.uid('up'),
        name: rawFile.name,
        progress: 8,
        status: 'uploading',
        statusText: 'Reading...'
      };
      queueItems.unshift(qItem);
      renderQueueTray();

      try {
        const usedBytes = state.files.reduce((sum, f) => sum + (f.size || 0), 0);
        if (usedBytes + rawFile.size > state.quotaBytes) {
          qItem.progress = 100;
          qItem.status = 'error';
          qItem.statusText = 'Quota exceeded';
          renderQueueTray();
          FF.toast(`Cannot upload "${rawFile.name}": exceeds local demo quota.`);
          continue;
        }

        const blob = await readFileWithProgress(rawFile, (pct) => {
          qItem.progress = pct;
          renderQueueTray();
        });

        qItem.progress = 85;
        qItem.statusText = 'Hashing & saving...';
        renderQueueTray();

        const sha256 = await FF.storage.computeSha256(blob);
        const blobId = FF.uid('blob');
        await FF.storage.saveBlob(blobId, blob);

        const existingSameName = state.files.find(
          (f) => !f.trashed && (f.folderId || null) === destFolderId && f.name.toLowerCase() === rawFile.name.toLowerCase()
        );

        const ext = FF.files.getExt(rawFile.name);
        const info = FF.files.classifyExt(ext);
        const now = Date.now();
        const owner = FF.auth.getCurrentUser().name;

        if (existingSameName && createVersionOnDuplicate) {
          existingSameName.size = rawFile.size;
          existingSameName.mimeType = rawFile.type || existingSameName.mimeType;
          existingSameName.blobId = blobId;
          existingSameName.sha256 = sha256;
          existingSameName.updatedAt = now;
          existingSameName.lastOpenedAt = now;
          FF.files.recordFileVersion(existingSameName, blobId, 'Uploaded new file version');
          FF.storage.logActivity({
            type: 'uploaded',
            actionLabel: `Uploaded v${existingSameName.versionCount} of`,
            itemName: existingSameName.name,
            itemType: 'file',
            targetId: existingSameName.id
          });
        } else {
          const fileId = FF.uid('file');
          const fileRecord = {
            id: fileId,
            name: rawFile.name,
            ext,
            mimeType: rawFile.type || 'application/octet-stream',
            size: rawFile.size,
            category: info.category,
            folderId: destFolderId,
            blobId,
            sha256,
            tags: [],
            starred: false,
            trashed: false,
            trashedAt: null,
            originalFolderId: destFolderId,
            createdAt: now,
            updatedAt: now,
            lastOpenedAt: now,
            owner,
            versionCount: 1
          };
          state.files.push(fileRecord);
          state.versions.push({
            id: FF.uid('ver'),
            fileId,
            versionNumber: 1,
            fileName: rawFile.name,
            size: rawFile.size,
            updatedAt: now,
            owner,
            blobId,
            note: 'Initial upload'
          });
          FF.storage.logActivity({
            type: 'uploaded',
            actionLabel: 'Uploaded',
            itemName: rawFile.name,
            itemType: 'file',
            targetId: fileId
          });
        }

        qItem.progress = 100;
        qItem.status = 'done';
        qItem.statusText = 'Complete';
        uploadedCount += 1;
        FF.storage.saveState();
        renderQueueTray();
      } catch (err) {
        console.error('Upload error:', err);
        qItem.progress = 100;
        qItem.status = 'error';
        qItem.statusText = 'Failed';
        renderQueueTray();
      }
    }

    if (uploadedCount > 0) {
      FF.notifications.add('Upload Complete', `Added ${uploadedCount} ${uploadedCount === 1 ? 'file' : 'files'} to ${FF.folders.getFolderPathString(destFolderId)}.`, 'upload');
      if (FF.app) FF.app.refreshAll();
      FF.toast(`Uploaded ${uploadedCount} ${uploadedCount === 1 ? 'file' : 'files'}.`);
    }
  }

  function openUploadModal() {
    const currentFolder = FF.files.explorerState.currentFolderId;
    FF.openModal({
      title: 'Upload Files',
      bodyHtml: `
        <div class="form-field">
          <label class="form-label" for="uploadDestFolder">Destination Folder</label>
          <select class="select" id="uploadDestFolder">${FF.folders.buildFolderOptionsHtml(currentFolder)}</select>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--ink-secondary);cursor:pointer;">
          <input type="checkbox" id="uploadVersionChk" checked class="item-checkbox">
          <span>Save as a new version if a file with the same name exists in this folder</span>
        </label>
        <div id="modalDropZone" class="empty-state" style="cursor:pointer;min-height:190px;">
          ${FF.svgIcon('upload', 28)}
          <h3>Drop files here or click to browse</h3>
          <p>Supports PDF, DOCX, XLSX, PPTX, TXT, CSV, PNG, JPG, SVG, WEBP, GIF, MP3, MP4, ZIP, RAR.</p>
          <input type="file" id="modalFilePicker" multiple class="sr-only">
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary btn-sm" data-modal-cancel>Close</button>`,
      onMount: (dialog) => {
        dialog.querySelector('[data-modal-cancel]').addEventListener('click', FF.closeModal);
        const dropZone = dialog.querySelector('#modalDropZone');
        const picker = dialog.querySelector('#modalFilePicker');
        const destSel = dialog.querySelector('#uploadDestFolder');
        const verChk = dialog.querySelector('#uploadVersionChk');

        dropZone.addEventListener('click', () => picker.click());
        picker.addEventListener('change', async () => {
          if (picker.files.length) {
            const files = picker.files;
            const dest = destSel.value || null;
            const ver = verChk.checked;
            FF.closeModal();
            await processFiles(files, dest, ver);
          }
        });
        dropZone.addEventListener('dragover', (e) => {
          e.preventDefault();
          dropZone.style.borderColor = 'var(--ink-primary)';
        });
        dropZone.addEventListener('dragleave', () => {
          dropZone.style.borderColor = '';
        });
        dropZone.addEventListener('drop', async (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.dataTransfer.files && e.dataTransfer.files.length) {
            const files = e.dataTransfer.files;
            const dest = destSel.value || null;
            const ver = verChk.checked;
            FF.closeModal();
            await processFiles(files, dest, ver);
          }
        });
      }
    });
  }

  function triggerQuickUpload() {
    const input = document.getElementById('globalFileInput');
    if (input) {
      input.value = '';
      input.click();
    } else {
      openUploadModal();
    }
  }

  function init() {
    const globalInput = document.getElementById('globalFileInput');
    if (globalInput) {
      globalInput.addEventListener('change', () => {
        if (globalInput.files && globalInput.files.length) {
          processFiles(globalInput.files);
          globalInput.value = '';
        }
      });
    }

    const overlay = document.getElementById('dropOverlay');
    const targetLabel = document.getElementById('dropOverlayTarget');

    window.addEventListener('dragenter', (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        dragCounter += 1;
        if (targetLabel) {
          targetLabel.textContent = `Target folder: ${FF.folders.getFolderPathString(FF.files.explorerState.currentFolderId)}`;
        }
        if (overlay) overlay.classList.remove('is-hidden');
      }
    });

    window.addEventListener('dragover', (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        e.preventDefault();
      }
    });

    window.addEventListener('dragleave', (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        dragCounter = Math.max(0, dragCounter - 1);
        if (dragCounter === 0 && overlay) overlay.classList.add('is-hidden');
      }
    });

    window.addEventListener('drop', (e) => {
      if (overlay) overlay.classList.add('is-hidden');
      dragCounter = 0;
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        e.preventDefault();
        processFiles(e.dataTransfer.files);
      }
    });
  }

  FF.upload = {
    init,
    processFiles,
    openUploadModal,
    triggerQuickUpload
  };
})(window.FileFlow = window.FileFlow || {});
