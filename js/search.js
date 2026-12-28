/**
 * FileFlow Smart Search Engine — Multi-Field Search, History & Highlighting
 */
(function (FF) {
  'use strict';

  function highlightMatch(text, query) {
    const raw = String(text || '');
    const q = String(query || '').trim();
    if (!q) return FF.escapeHtml(raw);
    const lower = raw.toLowerCase();
    const qLower = q.toLowerCase();
    let out = '';
    let idx = 0;
    let pos = lower.indexOf(qLower, idx);
    while (pos !== -1) {
      out += FF.escapeHtml(raw.slice(idx, pos));
      out += `<mark class="search-highlight">${FF.escapeHtml(raw.slice(pos, pos + q.length))}</mark>`;
      idx = pos + q.length;
      pos = lower.indexOf(qLower, idx);
    }
    out += FF.escapeHtml(raw.slice(idx));
    return out;
  }

  function searchWorkspace(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return { files: [], folders: [], tags: [] };

    const state = FF.storage.getState();
    const activeFolders = state.folders.filter((f) => !f.trashed);
    const activeFiles = state.files.filter((f) => !f.trashed);

    const matchingFolders = activeFolders.filter((f) => f.name.toLowerCase().includes(q));
    const matchingTags = state.tags.filter((t) => t.name.toLowerCase().includes(q));

    const matchingFiles = activeFiles.filter((file) => {
      const folderName = (FF.folders.getFolder(file.folderId)?.name || '').toLowerCase();
      const typeLabel = FF.files.classifyExt(file.ext).label.toLowerCase();
      const tagNames = (file.tags || [])
        .map((id) => (FF.files.getTag(id)?.name || '').toLowerCase())
        .join(' ');
      const dateStr = FF.formatDate(file.updatedAt).toLowerCase();
      return (
        file.name.toLowerCase().includes(q)
        || (file.ext || '').toLowerCase().includes(q)
        || typeLabel.includes(q)
        || folderName.includes(q)
        || tagNames.includes(q)
        || dateStr.includes(q)
      );
    });

    return {
      files: matchingFiles.slice(0, 12),
      folders: matchingFolders.slice(0, 6),
      tags: matchingTags.slice(0, 6)
    };
  }

  function addSearchHistory(term) {
    const q = String(term || '').trim();
    if (!q) return;
    const state = FF.storage.getState();
    state.searchHistory = [q, ...state.searchHistory.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 8);
    FF.storage.saveState();
  }

  function clearSearchHistory() {
    FF.storage.getState().searchHistory = [];
    FF.storage.saveState();
    renderPopover();
  }

  function openPopover() {
    const popover = document.getElementById('searchPopover');
    const input = document.getElementById('globalSearchInput');
    if (!popover || !input) return;
    popover.classList.remove('is-hidden');
    input.setAttribute('aria-expanded', 'true');
    renderPopover();
  }

  function closePopover() {
    const popover = document.getElementById('searchPopover');
    const input = document.getElementById('globalSearchInput');
    if (!popover || !input) return;
    popover.classList.add('is-hidden');
    input.setAttribute('aria-expanded', 'false');
  }

  function renderPopover() {
    const popover = document.getElementById('searchPopover');
    const input = document.getElementById('globalSearchInput');
    if (!popover || !input) return;

    const query = input.value.trim();
    const state = FF.storage.getState();

    if (!query) {
      const history = state.searchHistory || [];
      popover.innerHTML = `
        <div class="search-group-title">
          <span>Recent Searches</span>
          ${history.length ? '<button type="button" class="btn btn-ghost btn-xs" id="clearSearchHistBtn">Clear</button>' : ''}
        </div>
        ${history.length === 0
          ? '<div style="padding:12px 10px;font-size:12.5px;color:var(--ink-muted);">Type to search by file name, extension, type, folder, tag, or date.</div>'
          : history.map((term) => `
              <button type="button" class="search-result-item" data-history-term="${FF.escapeHtml(term)}">
                ${FF.svgIcon('history', 14)}
                <span style="flex:1;">${FF.escapeHtml(term)}</span>
                <span class="activity-meta">Search again</span>
              </button>
            `).join('')
        }
      `;
      const clrBtn = popover.querySelector('#clearSearchHistBtn');
      if (clrBtn) clrBtn.addEventListener('click', clearSearchHistory);
      popover.querySelectorAll('[data-history-term]').forEach((btn) => {
        btn.addEventListener('click', () => {
          input.value = btn.dataset.historyTerm;
          handleSearchInput(true);
        });
      });
      return;
    }

    const { files, folders, tags } = searchWorkspace(query);
    if (!files.length && !folders.length && !tags.length) {
      popover.innerHTML = `
        <div class="empty-state" style="min-height:140px;padding:18px;border:none;">
          <h3>No matching results</h3>
          <p>No files, folders, or tags matched "${FF.escapeHtml(query)}".</p>
          <button type="button" class="btn btn-secondary btn-xs" id="searchPopoverResetBtn">Clear Search</button>
        </div>
      `;
      popover.querySelector('#searchPopoverResetBtn').addEventListener('click', clearGlobalSearch);
      return;
    }

    let html = '';

    if (folders.length) {
      html += `<div class="search-group-title"><span>Folders</span></div>`;
      html += folders.map((f) => `
        <button type="button" class="search-result-item" data-search-folder="${f.id}">
          ${FF.svgIcon('folder', 15)}
          <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${highlightMatch(f.name, query)}</span>
          <span class="mono-badge">Folder</span>
        </button>
      `).join('');
    }

    if (tags.length) {
      html += `<div class="search-group-title"><span>Tags</span></div>`;
      html += tags.map((t) => `
        <button type="button" class="search-result-item" data-search-tag="${t.id}">
          ${FF.svgIcon('tag', 15)}
          <span style="flex:1;">#${highlightMatch(t.name, query)}</span>
          <span class="mono-badge">Filter Tag</span>
        </button>
      `).join('');
    }

    if (files.length) {
      html += `<div class="search-group-title"><span>Files (${files.length})</span></div>`;
      html += files.map((file) => {
        const folderName = FF.folders.getFolder(file.folderId)?.name || 'Root';
        const label = FF.files.classifyExt(file.ext).label;
        return `
          <button type="button" class="search-result-item" data-search-file="${file.id}">
            ${FF.svgIcon(FF.files.classifyExt(file.ext).icon, 15)}
            <div style="flex:1;min-width:0;">
              <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${highlightMatch(file.name, query)}</div>
              <div class="activity-meta">${highlightMatch(folderName, query)} • ${highlightMatch(FF.formatDate(file.updatedAt), query)} • ${FF.formatBytes(file.size)}</div>
            </div>
            <span class="mono-badge">${highlightMatch(label, query)}</span>
          </button>
        `;
      }).join('');
    }

    html += `
      <div class="menu-divider"></div>
      <button type="button" class="btn btn-secondary btn-xs btn-full" id="applySearchToExplorerBtn">
        Show all matches for "${FF.escapeHtml(query)}" in Explorer
      </button>
    `;

    popover.innerHTML = html;

    popover.querySelectorAll('[data-search-file]').forEach((btn) => {
      btn.addEventListener('click', () => {
        addSearchHistory(query);
        closePopover();
        FF.preview.openPreview(btn.dataset.searchFile, files.map((f) => f.id));
      });
    });

    popover.querySelectorAll('[data-search-folder]').forEach((btn) => {
      btn.addEventListener('click', () => {
        addSearchHistory(query);
        closePopover();
        FF.files.explorerState.searchQuery = '';
        FF.files.explorerState.currentFolderId = btn.dataset.searchFolder;
        FF.app.navigate('all-files');
      });
    });

    popover.querySelectorAll('[data-search-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        addSearchHistory(query);
        closePopover();
        FF.files.explorerState.searchQuery = '';
        FF.files.explorerState.filterTag = btn.dataset.searchTag;
        FF.app.navigate('all-files');
      });
    });

    const applyBtn = popover.querySelector('#applySearchToExplorerBtn');
    if (applyBtn) {
      applyBtn.addEventListener('click', () => {
        addSearchHistory(query);
        closePopover();
        FF.files.explorerState.searchQuery = query;
        FF.files.explorerState.currentFolderId = null;
        FF.app.navigate('all-files');
      });
    }
  }

  function clearGlobalSearch() {
    const input = document.getElementById('globalSearchInput');
    const clearBtn = document.getElementById('clearSearchBtn');
    if (input) input.value = '';
    if (clearBtn) clearBtn.classList.add('is-hidden');
    FF.files.explorerState.searchQuery = '';
    renderPopover();
    if (FF.app) FF.app.refreshAll();
  }

  function handleSearchInput(applyFilter = false) {
    const input = document.getElementById('globalSearchInput');
    const clearBtn = document.getElementById('clearSearchBtn');
    if (!input) return;
    const val = input.value;
    if (clearBtn) clearBtn.classList.toggle('is-hidden', !val.trim());
    FF.files.explorerState.searchQuery = val.trim();
    openPopover();
    if (applyFilter && FF.app) {
      FF.app.refreshAll();
    }
  }

  function focusGlobalSearch() {
    const input = document.getElementById('globalSearchInput');
    if (!input) return;
    input.focus();
    input.select();
    openPopover();
  }

  function init() {
    const input = document.getElementById('globalSearchInput');
    const clearBtn = document.getElementById('clearSearchBtn');
    if (!input) return;

    input.addEventListener('focus', openPopover);
    input.addEventListener('input', () => handleSearchInput(true));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const q = input.value.trim();
        if (q) {
          addSearchHistory(q);
          closePopover();
          FF.files.explorerState.searchQuery = q;
          FF.app.navigate('all-files');
        }
      } else if (e.key === 'Escape') {
        closePopover();
        input.blur();
      }
    });

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        clearGlobalSearch();
        input.focus();
      });
    }

    document.addEventListener('click', (e) => {
      const searchBoxWrap = input.closest('.topbar-search');
      if (searchBoxWrap && !searchBoxWrap.contains(e.target)) {
        closePopover();
      }
    });
  }

  FF.search = {
    init,
    highlightMatch,
    searchWorkspace,
    focusGlobalSearch,
    clearGlobalSearch,
    closePopover
  };
})(window.FileFlow = window.FileFlow || {});
