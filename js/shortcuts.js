/**
 * FileFlow Keyboard Shortcuts & Shortcuts Reference Modal
 */
(function (FF) {
  'use strict';

  const SHORTCUTS = [
    { keys: 'Ctrl + K', desc: 'Focus Global Search' },
    { keys: 'Ctrl + U', desc: 'Upload Files' },
    { keys: 'Ctrl + N', desc: 'Create New Folder' },
    { keys: 'Ctrl + A', desc: 'Select All Items in Explorer' },
    { keys: 'Delete', desc: 'Move Selected Items to Trash' },
    { keys: 'Enter', desc: 'Open / Preview Selected Item' },
    { keys: 'Escape', desc: 'Close Modal, Popover, or Clear Selection' },
    { keys: '?', desc: 'Open Keyboard Shortcuts Help' }
  ];

  function isTypingTarget(el) {
    if (!el) return false;
    const tag = (el.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
  }

  function openShortcutsModal() {
    FF.openModal({
      title: 'Keyboard Shortcuts',
      bodyHtml: `
        <div class="file-table-wrap">
          <table class="file-table">
            <thead><tr><th>Shortcut</th><th>Action</th></tr></thead>
            <tbody>
              ${SHORTCUTS.map((s) => `
                <tr>
                  <td><kbd class="kbd-hint">${FF.escapeHtml(s.keys)}</kbd></td>
                  <td>${FF.escapeHtml(s.desc)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-primary btn-sm" data-modal-done>Got It</button>`,
      onMount: (dialog) => dialog.querySelector('[data-modal-done]').addEventListener('click', FF.closeModal)
    });
  }

  function init() {
    document.addEventListener('keydown', async (e) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const typing = isTypingTarget(e.target);

      // Escape closes modal -> context menu -> popovers -> selection
      if (e.key === 'Escape') {
        if (FF.isModalOpen()) {
          FF.closeModal();
          return;
        }
        FF.files.closeContextMenu();
        FF.search.closePopover();
        if (FF.app) FF.app.closeAllDropdowns();
        if (FF.files.explorerState.selectedIds.size > 0) {
          FF.files.explorerState.selectedIds.clear();
          if (FF.app) FF.app.refreshAll();
        }
        return;
      }

      if (FF.isModalOpen()) return;

      if (mod && key === 'k') {
        e.preventDefault();
        FF.search.focusGlobalSearch();
        return;
      }

      if (mod && key === 'u') {
        e.preventDefault();
        FF.upload.openUploadModal();
        return;
      }

      if (mod && key === 'n') {
        e.preventDefault();
        FF.folders.openCreateFolderModal();
        return;
      }

      if (typing) return;

      if (e.key === '?') {
        e.preventDefault();
        openShortcutsModal();
        return;
      }

      if (mod && key === 'a') {
        const hasExplorer = document.getElementById('explorerDropArea');
        if (!hasExplorer) return;
        e.preventDefault();
        const chkAll = document.getElementById('explorerSelectAllChk');
        if (chkAll) {
          chkAll.checked = true;
          chkAll.dispatchEvent(new Event('change'));
        }
        return;
      }

      if (e.key === 'Delete') {
        const sFiles = FF.files.getSelectedFileIds();
        const sFolders = FF.files.getSelectedFolderIds();
        if (!sFiles.length && !sFolders.length) return;
        e.preventDefault();
        if (FF.files.explorerState.scope === 'trash') {
          if (sFiles.length) await FF.files.permanentlyDeleteFiles(sFiles);
          for (const fid of sFolders) await FF.folders.permanentlyDeleteFolder(fid);
        } else {
          const ok = await FF.confirm({
            title: 'Move Selected Items to Trash?',
            message: `Move ${sFiles.length + sFolders.length} selected item(s) to Trash?`,
            confirmLabel: 'Move to Trash'
          });
          if (!ok) return;
          if (sFiles.length) FF.files.trashFiles(sFiles);
          sFolders.forEach((fid) => FF.folders.trashFolder(fid));
        }
        return;
      }

      if (e.key === 'Enter' && !e.target.closest('button, a')) {
        const sFiles = FF.files.getSelectedFileIds();
        const sFolders = FF.files.getSelectedFolderIds();
        if (sFiles.length === 1 && sFolders.length === 0) {
          e.preventDefault();
          FF.preview.openPreview(sFiles[0], [sFiles[0]]);
        } else if (sFolders.length === 1 && sFiles.length === 0) {
          e.preventDefault();
          FF.files.explorerState.scope = 'all';
          FF.files.explorerState.currentFolderId = sFolders[0];
          FF.files.explorerState.selectedIds.clear();
          if (FF.app) FF.app.refreshAll();
        }
      }
    });
  }

  FF.shortcuts = {
    init,
    openShortcutsModal
  };
})(window.FileFlow = window.FileFlow || {});
