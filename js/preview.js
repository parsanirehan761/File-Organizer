/**
 * FileFlow Preview Modal — Images, PDFs, Text (with Version Save), CSV Tables & Navigation
 */
(function (FF) {
  'use strict';

  let activeObjectUrl = null;
  let currentList = [];
  let currentIndex = -1;

  function revokeActiveUrl() {
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
    }
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      const next = text[i + 1];
      if (ch === '"' && inQuotes && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        row.push(cell);
        cell = '';
      } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
        if (ch === '\r' && next === '\n') i += 1;
        row.push(cell);
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
    if (cell !== '' || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return rows;
  }

  async function buildPreviewStageHtml(file, blob) {
    if (!blob) {
      return `
        <div class="empty-state" style="border:none;">
          <h3>Binary preview unavailable</h3>
          <p>The blob for this file could not be loaded from IndexedDB.</p>
        </div>
      `;
    }

    const ext = (file.ext || '').toLowerCase();

    if (['jpg', 'jpeg', 'png', 'svg', 'webp', 'gif'].includes(ext)) {
      activeObjectUrl = URL.createObjectURL(blob);
      return `<img src="${activeObjectUrl}" alt="${FF.escapeHtml(file.name)}">`;
    }

    if (ext === 'pdf') {
      activeObjectUrl = URL.createObjectURL(blob);
      return `<iframe src="${activeObjectUrl}" title="${FF.escapeHtml(file.name)}"></iframe>`;
    }

    if (ext === 'mp4' || ext === 'webm') {
      activeObjectUrl = URL.createObjectURL(blob);
      return `<video controls style="max-width:100%;max-height:56vh;border-radius:8px;" src="${activeObjectUrl}"></video>`;
    }

    if (ext === 'mp3' || ext === 'wav' || ext === 'ogg') {
      activeObjectUrl = URL.createObjectURL(blob);
      return `<audio controls style="width:100%;max-width:460px;" src="${activeObjectUrl}"></audio>`;
    }

    if (ext === 'csv') {
      const text = await blob.text();
      const rows = parseCsv(text).slice(0, 200);
      if (!rows.length) return `<pre class="preview-text">(Empty CSV file)</pre>`;
      const headers = rows[0];
      const bodyRows = rows.slice(1);
      return `
        <div class="file-table-wrap" style="width:100%;max-height:56vh;overflow:auto;background:var(--surface-elevated);">
          <table class="file-table">
            <thead><tr>${headers.map((h) => `<th>${FF.escapeHtml(h)}</th>`).join('')}</tr></thead>
            <tbody>
              ${bodyRows.map((r) => `<tr>${headers.map((_, i) => `<td>${FF.escapeHtml(r[i] || '')}</td>`).join('')}</tr>`).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    if (['txt', 'md', 'json', 'log'].includes(ext) || (file.mimeType || '').startsWith('text/')) {
      const text = await blob.text();
      return `<pre class="preview-text" id="previewTextReadout">${FF.escapeHtml(text)}</pre>`;
    }

    return `
      <div class="empty-state" style="border:none;">
        ${FF.svgIcon(FF.files.classifyExt(ext).icon, 36)}
        <h3>${FF.escapeHtml(file.name)}</h3>
        <p>${FF.escapeHtml(FF.files.classifyExt(ext).label)} preview is not natively rendered by the browser. Download the file to open it locally.</p>
        <button type="button" class="btn btn-primary btn-sm" id="previewFallbackDownloadBtn">Download File (${FF.formatBytes(file.size)})</button>
      </div>
    `;
  }

  async function openPreview(fileId, orderedFileIds = []) {
    const file = FF.files.getFile(fileId);
    if (!file) return;

    currentList = orderedFileIds.length ? orderedFileIds : [fileId];
    currentIndex = currentList.indexOf(fileId);

    file.lastOpenedAt = Date.now();
    FF.storage.logActivity({
      type: 'opened',
      actionLabel: 'Opened',
      itemName: file.name,
      itemType: 'file',
      targetId: file.id
    });
    FF.storage.saveState();
    if (FF.app) FF.app.refreshOverviewWidgets();

    revokeActiveUrl();
    const blob = await FF.storage.getBlob(file.blobId);
    const stageHtml = await buildPreviewStageHtml(file, blob);
    const hasPrev = currentIndex > 0;
    const hasNext = currentIndex >= 0 && currentIndex < currentList.length - 1;
    const isEditableText = ['txt', 'md', 'csv', 'json'].includes((file.ext || '').toLowerCase());

    FF.openModal({
      title: file.name,
      size: 'xl',
      bodyHtml: `
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
            <span class="mono-badge">${FF.escapeHtml(FF.files.classifyExt(file.ext).label)}</span>
            <span class="mono-badge">${FF.formatBytes(file.size)}</span>
            <span class="mono-badge">${FF.escapeHtml(FF.folders.getFolderPathString(file.folderId))}</span>
            <span class="mono-badge">v${file.versionCount || 1}</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            <button type="button" class="btn btn-secondary btn-xs" id="previewPrevBtn" ${hasPrev ? '' : 'disabled'}>← Prev</button>
            <button type="button" class="btn btn-secondary btn-xs" id="previewNextBtn" ${hasNext ? '' : 'disabled'}>Next →</button>
            <button type="button" class="btn btn-secondary btn-xs" id="previewStarBtn">${file.starred ? '★ Starred' : '☆ Star'}</button>
            <button type="button" class="btn btn-secondary btn-xs" id="previewRenameBtn">Rename</button>
            <button type="button" class="btn btn-secondary btn-xs" id="previewInfoBtn">Info</button>
            ${isEditableText ? '<button type="button" class="btn btn-secondary btn-xs" id="previewEditTextBtn">Edit &amp; Save Version</button>' : ''}
            <button type="button" class="btn btn-primary btn-xs" id="previewDownloadBtn">Download</button>
          </div>
        </div>
        <div class="preview-stage" id="previewStage">${stageHtml}</div>
        <div id="previewInfoDrawer" class="storage-summary-box is-hidden">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;font-size:12px;">
            <div><span class="form-label">MIME:</span> ${FF.escapeHtml(file.mimeType || 'unknown')}</div>
            <div><span class="form-label">Modified:</span> ${FF.formatDateTime(file.updatedAt)}</div>
            <div><span class="form-label">Owner:</span> ${FF.escapeHtml(file.owner || 'Demo User')}</div>
            <div style="grid-column:1 / -1;"><span class="form-label">SHA-256:</span> <code style="font-size:11px;word-break:break-all;">${FF.escapeHtml(file.sha256 || '—')}</code></div>
          </div>
        </div>
      `,
      onMount: (dialog) => {
        const dl = () => FF.files.downloadFile(file.id);
        dialog.querySelector('#previewDownloadBtn').addEventListener('click', dl);
        const fbDl = dialog.querySelector('#previewFallbackDownloadBtn');
        if (fbDl) fbDl.addEventListener('click', dl);

        dialog.querySelector('#previewStarBtn').addEventListener('click', () => {
          FF.files.toggleStarFile(file.id);
          openPreview(file.id, currentList);
        });

        dialog.querySelector('#previewRenameBtn').addEventListener('click', () => {
          FF.files.openRenameFileModal(file.id);
        });

        dialog.querySelector('#previewInfoBtn').addEventListener('click', () => {
          dialog.querySelector('#previewInfoDrawer').classList.toggle('is-hidden');
        });

        dialog.querySelector('#previewPrevBtn').addEventListener('click', () => {
          if (currentIndex > 0) openPreview(currentList[currentIndex - 1], currentList);
        });
        dialog.querySelector('#previewNextBtn').addEventListener('click', () => {
          if (currentIndex < currentList.length - 1) openPreview(currentList[currentIndex + 1], currentList);
        });

        const editBtn = dialog.querySelector('#previewEditTextBtn');
        if (editBtn && blob) {
          editBtn.addEventListener('click', async () => {
            const currentText = await blob.text();
            const stage = dialog.querySelector('#previewStage');
            stage.innerHTML = `
              <div style="width:100%;display:flex;flex-direction:column;gap:8px;">
                <textarea id="previewTextEditor" class="textarea" style="min-height:320px;font-family:var(--font-mono);">${FF.escapeHtml(currentText)}</textarea>
                <div style="display:flex;justify-content:flex-end;gap:8px;">
                  <button type="button" class="btn btn-secondary btn-sm" id="cancelTextEditBtn">Cancel</button>
                  <button type="button" class="btn btn-primary btn-sm" id="saveTextVersionBtn">Save New Version</button>
                </div>
              </div>
            `;
            stage.querySelector('#cancelTextEditBtn').addEventListener('click', () => openPreview(file.id, currentList));
            stage.querySelector('#saveTextVersionBtn').addEventListener('click', async () => {
              const nextContent = stage.querySelector('#previewTextEditor').value;
              const nextBlob = new Blob([nextContent], { type: file.mimeType || 'text/plain' });
              const nextBlobId = FF.uid('blob');
              await FF.storage.saveBlob(nextBlobId, nextBlob);
              file.blobId = nextBlobId;
              file.size = nextBlob.size;
              file.updatedAt = Date.now();
              file.sha256 = await FF.storage.computeSha256(nextBlob);
              FF.files.recordFileVersion(file, nextBlobId, 'Edited in browser preview');
              FF.storage.logActivity({
                type: 'modified',
                actionLabel: `Saved v${file.versionCount} of`,
                itemName: file.name,
                itemType: 'file',
                targetId: file.id
              });
              FF.storage.saveState();
              if (FF.app) FF.app.refreshAll();
              FF.toast(`Saved v${file.versionCount} of ${file.name}`);
              openPreview(file.id, currentList);
            });
          });
        }
      },
      onClose: revokeActiveUrl
    });
  }

  FF.preview = {
    openPreview
  };
})(window.FileFlow = window.FileFlow || {});
