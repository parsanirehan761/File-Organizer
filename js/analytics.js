/**
 * FileFlow Storage Analytics — Metrics, Type Breakdown & Dashboard Panel
 */
(function (FF) {
  'use strict';

  function computeMetrics() {
    const state = FF.storage.getState();
    const activeFiles = state.files.filter((f) => !f.trashed);
    const activeFolders = state.folders.filter((f) => !f.trashed);
    const allFilesBytes = state.files.reduce((sum, f) => sum + (f.size || 0), 0);
    const quotaBytes = state.quotaBytes || FF.storage.DEFAULT_QUOTA;
    const availableBytes = Math.max(0, quotaBytes - allFilesBytes);
    const usedPercent = Math.min(100, Math.round((allFilesBytes / quotaBytes) * 1000) / 10);

    const buckets = {
      pdf: { label: 'PDF Storage', bytes: 0, count: 0, cls: 'seg-pdf' },
      image: { label: 'Image Storage', bytes: 0, count: 0, cls: 'seg-image' },
      video: { label: 'Video Storage', bytes: 0, count: 0, cls: 'seg-video' },
      document: { label: 'Document Storage', bytes: 0, count: 0, cls: 'seg-document' },
      other: { label: 'Other File Storage', bytes: 0, count: 0, cls: 'seg-other' }
    };

    activeFiles.forEach((f) => {
      const cat = buckets[f.category] ? f.category : 'other';
      buckets[cat].bytes += f.size || 0;
      buckets[cat].count += 1;
    });

    const trashedBytes = state.files.filter((f) => f.trashed).reduce((s, f) => s + (f.size || 0), 0);
    const largestFiles = [...activeFiles].sort((a, b) => b.size - a.size).slice(0, 6);
    const recentUploads = [...activeFiles].sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);

    return {
      totalFiles: activeFiles.length,
      totalFolders: activeFolders.length,
      trashedCount: state.files.filter((f) => f.trashed).length,
      trashedBytes,
      quotaBytes,
      usedBytes: allFilesBytes,
      availableBytes,
      usedPercent,
      buckets,
      largestFiles,
      recentUploads
    };
  }

  function renderSidebarIndicator(metrics) {
    const m = metrics || computeMetrics();
    const pctEl = document.getElementById('sidebarStoragePercent');
    const barEl = document.getElementById('sidebarStorageBar');
    const textEl = document.getElementById('sidebarStorageText');
    const progEl = document.getElementById('sidebarStorageProgress');

    if (pctEl) pctEl.textContent = `${m.usedPercent}%`;
    if (barEl) barEl.style.width = `${Math.max(m.usedBytes > 0 ? 2 : 0, Math.min(100, m.usedPercent))}%`;
    if (textEl) textEl.textContent = `${FF.formatBytes(m.usedBytes)} of ${FF.formatBytes(m.quotaBytes)} used`;
    if (progEl) progEl.setAttribute('aria-valuenow', String(Math.round(m.usedPercent)));
  }

  function renderOverviewStoragePanel(mountEl, metrics) {
    if (!mountEl) return;
    const m = metrics || computeMetrics();
    const activeTotal = Math.max(1, Object.values(m.buckets).reduce((s, b) => s + b.bytes, 0));

    const segsHtml = Object.values(m.buckets)
      .filter((b) => b.bytes > 0)
      .map((b) => `<div class="${b.cls}" style="width:${Math.max(2, (b.bytes / m.quotaBytes) * 100)}%;" title="${b.label}: ${FF.formatBytes(b.bytes)}"></div>`)
      .join('');

    const breakdownHtml = Object.values(m.buckets).map((b) => {
      const pct = m.usedBytes > 0 ? Math.round((b.bytes / activeTotal) * 100) : 0;
      return `
        <div class="storage-type-row">
          <div class="storage-type-top">
            <span style="font-weight:600;">${b.label} <span class="activity-meta">(${b.count})</span></span>
            <span style="font-family:var(--font-mono);font-size:11.5px;">${FF.formatBytes(b.bytes)}</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%;"></div>
          </div>
        </div>
      `;
    }).join('');

    mountEl.innerHTML = `
      <div class="storage-summary-box">
        <div class="storage-numbers-row">
          <div class="storage-mini-stat">
            <span>Total</span>
            <strong>${FF.formatBytes(m.quotaBytes)}</strong>
          </div>
          <div class="storage-mini-stat">
            <span>Used</span>
            <strong>${FF.formatBytes(m.usedBytes)}</strong>
          </div>
          <div class="storage-mini-stat">
            <span>Available</span>
            <strong>${FF.formatBytes(m.availableBytes)}</strong>
          </div>
        </div>
        <div class="segmented-bar" aria-label="Storage distribution">${segsHtml}</div>
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--ink-muted);">
          <span>${m.usedPercent}% of browser demo quota</span>
          <span>${m.trashedCount ? `${FF.formatBytes(m.trashedBytes)} in Trash` : '0 B in Trash'}</span>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;">
        <span class="sidebar-heading" style="padding:0;">Storage by File Type</span>
        <div class="storage-type-list">${breakdownHtml}</div>
      </div>
    `;
  }

  function renderFullAnalyticsView(container) {
    const m = computeMetrics();
    const bucketValues = Object.values(m.buckets);
    const activeTotal = Math.max(1, bucketValues.reduce((s, b) => s + b.bytes, 0));

    // Build crisp SVG donut segments in monochrome shades
    const shades = ['#111113', '#52525b', '#71717a', '#a1a1aa', '#d4d4d8'];
    let cumulative = 0;
    const radius = 52;
    const circumference = 2 * Math.PI * radius;

    const svgSlices = bucketValues.map((b, idx) => {
      const fraction = m.usedBytes > 0 ? b.bytes / activeTotal : (idx === 0 ? 1 : 0);
      const dash = fraction * circumference;
      const offset = -cumulative * circumference;
      cumulative += fraction;
      return `<circle cx="70" cy="70" r="${radius}" fill="transparent" stroke="${m.usedBytes > 0 ? shades[idx] : 'var(--bg-subtle)'}" stroke-width="18" stroke-dasharray="${dash} ${circumference}" stroke-dashoffset="${offset}" />`;
    }).join('');

    container.innerHTML = `
      <div class="view-header-card">
        <div>
          <h2>Storage Analytics Dashboard</h2>
          <p class="panel-subtitle">Real-time browser IndexedDB usage breakdown across files, folders, and categories.</p>
        </div>
        <span class="mono-badge">${FF.formatBytes(m.usedBytes)} / ${FF.formatBytes(m.quotaBytes)} Used</span>
      </div>

      <div class="three-col-grid">
        <div class="view-panel">
          <span class="stat-label">Total Active Files</span>
          <div class="stat-value" style="font-size:28px;margin-top:4px;">${m.totalFiles}</div>
          <span class="activity-meta">${m.trashedCount} file(s) currently in Trash</span>
        </div>
        <div class="view-panel">
          <span class="stat-label">Total Folders</span>
          <div class="stat-value" style="font-size:28px;margin-top:4px;">${m.totalFolders}</div>
          <span class="activity-meta">Nested folder hierarchy</span>
        </div>
        <div class="view-panel">
          <span class="stat-label">Available Storage</span>
          <div class="stat-value" style="font-size:28px;margin-top:4px;">${FF.formatBytes(m.availableBytes)}</div>
          <span class="activity-meta">Out of ${FF.formatBytes(m.quotaBytes)} demo allowance</span>
        </div>
      </div>

      <div class="two-col-grid">
        <div class="view-panel" style="display:flex;flex-direction:column;gap:14px;">
          <h3 style="font-size:15px;">File Type Distribution</h3>
          <div style="display:flex;align-items:center;gap:22px;flex-wrap:wrap;">
            <svg width="140" height="140" viewBox="0 0 140 140" style="transform:rotate(-90deg);flex-shrink:0;" aria-label="Storage distribution chart">
              ${svgSlices}
            </svg>
            <div style="flex:1;min-width:190px;display:flex;flex-direction:column;gap:9px;">
              ${bucketValues.map((b, idx) => `
                <div style="display:flex;align-items:center;justify-content:space-between;font-size:12.5px;">
                  <span style="display:inline-flex;align-items:center;gap:8px;">
                    <span style="width:10px;height:10px;border-radius:3px;background:${shades[idx]};display:inline-block;"></span>
                    <span>${b.label} (${b.count})</span>
                  </span>
                  <strong style="font-family:var(--font-mono);">${FF.formatBytes(b.bytes)}</strong>
                </div>
              `).join('')}
            </div>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${m.usedPercent}%;"></div>
          </div>
        </div>

        <div class="view-panel" style="display:flex;flex-direction:column;gap:10px;">
          <h3 style="font-size:15px;">Largest Files</h3>
          ${m.largestFiles.length === 0 ? '<p class="form-hint">No files uploaded yet.</p>' : `
            <div class="file-table-wrap">
              <table class="file-table">
                <thead><tr><th>File</th><th>Format</th><th>Size</th></tr></thead>
                <tbody>
                  ${m.largestFiles.map((f) => `
                    <tr>
                      <td><button type="button" class="btn btn-ghost btn-xs" data-analytics-open="${f.id}" style="padding:0;height:auto;font-weight:600;">${FF.escapeHtml(f.name)}</button></td>
                      <td><span class="mono-badge">${FF.escapeHtml(FF.files.classifyExt(f.ext).label)}</span></td>
                      <td>${FF.formatBytes(f.size)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>
      </div>

      <div class="view-panel" style="display:flex;flex-direction:column;gap:10px;">
        <h3 style="font-size:15px;">Recently Uploaded Files</h3>
        ${m.recentUploads.length === 0 ? '<p class="form-hint">No recent uploads recorded.</p>' : `
          <div class="file-table-wrap">
            <table class="file-table">
              <thead><tr><th>File Name</th><th>Folder</th><th>Uploaded</th><th>Size</th></tr></thead>
              <tbody>
                ${m.recentUploads.map((f) => `
                  <tr>
                    <td><button type="button" class="btn btn-ghost btn-xs" data-analytics-open="${f.id}" style="padding:0;height:auto;font-weight:600;">${FF.escapeHtml(f.name)}</button></td>
                    <td>${FF.escapeHtml(FF.folders.getFolderPathString(f.folderId))}</td>
                    <td>${FF.formatDateTime(f.createdAt)}</td>
                    <td>${FF.formatBytes(f.size)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;

    container.querySelectorAll('[data-analytics-open]').forEach((btn) => {
      btn.addEventListener('click', () => FF.preview.openPreview(btn.dataset.analyticsOpen, m.largestFiles.map((f) => f.id)));
    });
  }

  FF.analytics = {
    computeMetrics,
    renderSidebarIndicator,
    renderOverviewStoragePanel,
    renderFullAnalyticsView
  };
})(window.FileFlow = window.FileFlow || {});
