/**
 * FileFlow Notes System — Auto-Saving Workspace & Folder-Linked Notes
 */
(function (FF) {
  'use strict';

  let selectedNoteId = null;
  let searchQuery = '';
  let autoSaveTimer = null;

  function createNote(defaultFolderId = null) {
    const state = FF.storage.getState();
    const now = Date.now();
    const note = {
      id: FF.uid('note'),
      title: 'Untitled Note',
      content: '',
      folderId: defaultFolderId || null,
      pinned: false,
      createdAt: now,
      updatedAt: now
    };
    state.notes.unshift(note);
    selectedNoteId = note.id;
    FF.storage.logActivity({
      type: 'modified',
      actionLabel: 'Created note',
      itemName: note.title,
      itemType: 'note',
      targetId: note.id
    });
    FF.storage.saveState();
    return note;
  }

  function renderNotesView(container) {
    const state = FF.storage.getState();
    const q = searchQuery.trim().toLowerCase();
    const notes = [...state.notes]
      .filter((n) => {
        if (!q) return true;
        const folderName = (FF.folders.getFolder(n.folderId)?.name || '').toLowerCase();
        return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q) || folderName.includes(q);
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);

    if (!selectedNoteId || !notes.some((n) => n.id === selectedNoteId)) {
      selectedNoteId = notes[0] ? notes[0].id : null;
    }
    const activeNote = state.notes.find((n) => n.id === selectedNoteId) || null;

    container.innerHTML = `
      <div class="view-header-card">
        <div>
          <h2>Workspace Notes</h2>
          <p class="panel-subtitle">Auto-saved notes linked to your folders, persisted locally in browser storage.</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="notesCreateBtn">+ New Note</button>
      </div>

      <div class="notes-layout">
        <div class="view-panel" style="display:flex;flex-direction:column;gap:10px;">
          <input class="input" id="notesSearchInput" type="search" placeholder="Search notes..." value="${FF.escapeHtml(searchQuery)}" aria-label="Search notes">
          <div style="display:flex;flex-direction:column;gap:6px;overflow-y:auto;max-height:460px;">
            ${notes.length === 0 ? '<p class="form-hint">No notes match your search.</p>' : notes.map((n) => `
              <button type="button" class="note-list-item ${n.id === selectedNoteId ? 'is-active' : ''}" data-select-note="${n.id}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong style="font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${FF.escapeHtml(n.title || 'Untitled Note')}</strong>
                  ${n.pinned ? '<span class="mono-badge">Pinned</span>' : ''}
                </div>
                <span class="activity-meta">${FF.escapeHtml(FF.folders.getFolderPathString(n.folderId))} • ${FF.formatRelativeTime(n.updatedAt)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="view-panel" style="display:flex;flex-direction:column;gap:12px;">
          ${activeNote ? `
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
              <span id="noteSaveStatus" class="mono-badge">Saved • ${FF.formatRelativeTime(activeNote.updatedAt)}</span>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-secondary btn-xs" id="notePinBtn">${activeNote.pinned ? 'Unpin' : 'Pin Note'}</button>
                <button type="button" class="btn btn-secondary btn-xs" id="noteDeleteBtn">Delete</button>
              </div>
            </div>
            <div class="two-col-grid">
              <div class="form-field">
                <label class="form-label" for="noteTitleInput">Title</label>
                <input class="input" id="noteTitleInput" value="${FF.escapeHtml(activeNote.title)}">
              </div>
              <div class="form-field">
                <label class="form-label" for="noteFolderSelect">Associated Folder</label>
                <select class="select" id="noteFolderSelect">${FF.folders.buildFolderOptionsHtml(activeNote.folderId)}</select>
              </div>
            </div>
            <div class="form-field" style="flex:1;display:flex;flex-direction:column;">
              <label class="form-label" for="noteContentTextarea">Content (Auto-saves as you type)</label>
              <textarea class="textarea" id="noteContentTextarea" style="flex:1;min-height:280px;">${FF.escapeHtml(activeNote.content)}</textarea>
            </div>
          ` : `
            <div class="empty-state">
              <h3>Select or create a note</h3>
              <p>Keep project checklists, meeting summaries, and folder documentation right beside your files.</p>
              <button type="button" class="btn btn-primary btn-sm" id="notesEmptyCreateBtn">Create Note</button>
            </div>
          `}
        </div>
      </div>
    `;

    const createHandler = () => {
      createNote(FF.files.explorerState.currentFolderId);
      renderNotesView(container);
    };
    container.querySelector('#notesCreateBtn').addEventListener('click', createHandler);
    const emptyBtn = container.querySelector('#notesEmptyCreateBtn');
    if (emptyBtn) emptyBtn.addEventListener('click', createHandler);

    const searchInput = container.querySelector('#notesSearchInput');
    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value;
      renderNotesView(container);
      const nextInput = container.querySelector('#notesSearchInput');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
      }
    });

    container.querySelectorAll('[data-select-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedNoteId = btn.dataset.selectNote;
        renderNotesView(container);
      });
    });

    if (activeNote) {
      const titleEl = container.querySelector('#noteTitleInput');
      const folderEl = container.querySelector('#noteFolderSelect');
      const contentEl = container.querySelector('#noteContentTextarea');
      const statusEl = container.querySelector('#noteSaveStatus');

      const scheduleAutoSave = () => {
        if (statusEl) statusEl.textContent = 'Saving...';
        window.clearTimeout(autoSaveTimer);
        autoSaveTimer = window.setTimeout(() => {
          activeNote.title = titleEl.value.trim() || 'Untitled Note';
          activeNote.folderId = folderEl.value || null;
          activeNote.content = contentEl.value;
          activeNote.updatedAt = Date.now();
          FF.storage.saveState();
          if (statusEl) statusEl.textContent = 'Saved just now';
          const listItem = container.querySelector(`[data-select-note="${activeNote.id}"] strong`);
          if (listItem) listItem.textContent = activeNote.title;
        }, 280);
      };

      titleEl.addEventListener('input', scheduleAutoSave);
      contentEl.addEventListener('input', scheduleAutoSave);
      folderEl.addEventListener('change', scheduleAutoSave);

      container.querySelector('#notePinBtn').addEventListener('click', () => {
        activeNote.pinned = !activeNote.pinned;
        activeNote.updatedAt = Date.now();
        FF.storage.saveState();
        renderNotesView(container);
      });

      container.querySelector('#noteDeleteBtn').addEventListener('click', async () => {
        const ok = await FF.confirm({
          title: 'Delete Note?',
          message: `Delete "${activeNote.title}" permanently?`,
          confirmLabel: 'Delete Note',
          danger: true
        });
        if (!ok) return;
        state.notes = state.notes.filter((n) => n.id !== activeNote.id);
        selectedNoteId = null;
        FF.storage.saveState();
        renderNotesView(container);
        FF.toast('Note deleted.');
      });
    }
  }

  FF.notes = {
    createNote,
    renderNotesView
  };
})(window.FileFlow = window.FileFlow || {});
