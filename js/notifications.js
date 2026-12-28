/**
 * FileFlow Notifications, Modals, Formatting & Shared UI Utilities
 */
(function (FF) {
  'use strict';

  const NOTIF_STORAGE_KEY = 'fileflow_notifications_v1';

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(prefix = 'id') {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return `${prefix}_${window.crypto.randomUUID().slice(0, 12)}`;
    }
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function formatBytes(bytes) {
    const num = Number(bytes) || 0;
    if (num === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(num) / Math.log(1024)));
    const val = num / Math.pow(1024, i);
    return `${val >= 100 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
  }

  function formatDate(timestamp) {
    if (!timestamp) return '—';
    const d = new Date(timestamp);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  }

  function formatDateTime(timestamp) {
    if (!timestamp) return '—';
    const d = new Date(timestamp);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatRelativeTime(timestamp) {
    if (!timestamp) return '';
    const diff = Date.now() - timestamp;
    const sec = Math.floor(diff / 1000);
    if (sec < 45) return 'Just now';
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    const day = Math.floor(hr / 24);
    if (day < 7) return `${day}d ago`;
    return formatDate(timestamp);
  }

  function svgIcon(name, size = 18) {
    const attrs = `viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;
    const paths = {
      folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
      file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
      pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 15h6M9 11h3"/>',
      image: '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
      video: '<rect x="2" y="5" width="15" height="14" rx="2"/><polygon points="23 7 17 12 23 17 23 7"/>',
      audio: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
      archive: '<path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/>',
      sheet: '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="9" x2="9" y2="21"/>',
      code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
      star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
      starFilled: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="currentColor"/>',
      more: '<circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/>',
      upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
      edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
      trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
      eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
      share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>',
      history: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
      tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
      close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
      check: '<polyline points="20 6 9 17 4 12"/>',
      plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'
    };
    return `<svg ${attrs}>${paths[name] || paths.file}</svg>`;
  }

  /* Toast Notification System */
  function toast(message, options = {}) {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const { actionLabel = '', onAction = null, duration = 3200 } = options;
    while (container.children.length >= 2) {
      container.firstElementChild.remove();
    }
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span>${escapeHtml(message)}</span>`;

    if (actionLabel && typeof onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-action';
      btn.textContent = actionLabel;
      btn.addEventListener('click', () => {
        onAction();
        el.remove();
      });
      el.appendChild(btn);
    }

    container.appendChild(el);
    window.setTimeout(() => {
      if (el.isConnected) el.remove();
    }, duration);
  }

  /* Modal Manager */
  let activeModalClose = null;
  let previousFocusedElement = null;

  function closeModal() {
    const root = document.getElementById('modalRoot');
    if (!root) return;
    if (typeof activeModalClose === 'function') {
      try {
        activeModalClose();
      } catch (err) {
        console.error('Modal close hook error:', err);
      }
    }
    activeModalClose = null;
    root.innerHTML = '';
    root.classList.add('is-hidden');
    root.setAttribute('aria-hidden', 'true');
    if (previousFocusedElement && typeof previousFocusedElement.focus === 'function') {
      previousFocusedElement.focus();
      previousFocusedElement = null;
    }
  }

  function openModal({ title = '', bodyHtml = '', footerHtml = '', size = 'md', onMount = null, onClose = null }) {
    const root = document.getElementById('modalRoot');
    if (!root) return;

    if (!root.classList.contains('is-hidden')) {
      closeModal();
    }

    previousFocusedElement = document.activeElement;
    activeModalClose = onClose;

    const sizeClass = size === 'lg' ? 'modal-lg' : size === 'xl' ? 'modal-xl' : '';
    root.innerHTML = `
      <div class="modal-dialog ${sizeClass}" role="dialog" aria-modal="true" aria-labelledby="modalTitleText">
        <div class="modal-header">
          <h3 id="modalTitleText" class="modal-title">${escapeHtml(title)}</h3>
          <button type="button" class="icon-btn icon-btn-sm" data-modal-close aria-label="Close modal">
            ${svgIcon('close', 16)}
          </button>
        </div>
        <div class="modal-body" id="modalBodyContainer">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer" id="modalFooterContainer">${footerHtml}</div>` : ''}
      </div>
    `;
    root.classList.remove('is-hidden');
    root.setAttribute('aria-hidden', 'false');

    const closeBtn = root.querySelector('[data-modal-close]');
    if (closeBtn) {
      closeBtn.addEventListener('click', closeModal);
    }

    root.onclick = (e) => {
      if (e.target === root) {
        closeModal();
      }
    };

    const dialog = root.querySelector('.modal-dialog');
    if (typeof onMount === 'function') {
      onMount(dialog);
    }

    const firstInput = dialog.querySelector('input:not([type="hidden"]), select, textarea, button[data-autofocus]');
    if (firstInput) {
      firstInput.focus();
    } else if (closeBtn) {
      closeBtn.focus();
    }
  }

  function isModalOpen() {
    const root = document.getElementById('modalRoot');
    return Boolean(root && !root.classList.contains('is-hidden'));
  }

  function confirm({ title = 'Confirm Action', message = 'Are you sure?', confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false }) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        closeModal();
        resolve(result);
      };

      openModal({
        title,
        bodyHtml: `<p style="color: var(--ink-secondary); font-size: 13.5px;">${escapeHtml(message)}</p>`,
        footerHtml: `
          <button type="button" class="btn btn-secondary btn-sm" id="confirmCancelBtn">${escapeHtml(cancelLabel)}</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'} btn-sm" id="confirmOkBtn" data-autofocus>${escapeHtml(confirmLabel)}</button>
        `,
        onMount: (dialog) => {
          dialog.querySelector('#confirmCancelBtn').addEventListener('click', () => finish(false));
          dialog.querySelector('#confirmOkBtn').addEventListener('click', () => finish(true));
        },
        onClose: () => {
          if (!settled) {
            settled = true;
            resolve(false);
          }
        }
      });
    });
  }

  /* Notification Center */
  function loadNotifications() {
    try {
      const raw = localStorage.getItem(NOTIF_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveNotifications(list) {
    try {
      localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(list.slice(0, 30)));
    } catch (err) {
      console.warn('Could not persist notifications:', err);
    }
  }

  const notifications = {
    items: loadNotifications(),

    add(title, detail = '', category = 'info') {
      this.items.unshift({
        id: uid('notif'),
        title,
        detail,
        category,
        read: false,
        timestamp: Date.now()
      });
      this.items = this.items.slice(0, 30);
      saveNotifications(this.items);
      this.updateBadge();
    },

    markAllRead() {
      this.items = this.items.map((n) => ({ ...n, read: true }));
      saveNotifications(this.items);
      this.updateBadge();
      this.renderDropdown();
    },

    clearAll() {
      this.items = [];
      saveNotifications(this.items);
      this.updateBadge();
      this.renderDropdown();
    },

    unreadCount() {
      return this.items.filter((n) => !n.read).length;
    },

    updateBadge() {
      const badge = document.getElementById('notificationBadge');
      if (!badge) return;
      const count = this.unreadCount();
      badge.textContent = count > 9 ? '9+' : String(count);
      badge.classList.toggle('is-hidden', count === 0);
    },

    renderDropdown() {
      const dropdown = document.getElementById('notificationsDropdown');
      if (!dropdown) return;

      const listHtml = this.items.length === 0
        ? '<div class="empty-state" style="min-height:130px;padding:18px;"><p>No notifications yet. Activity alerts and share reminders appear here.</p></div>'
        : this.items.map((item) => `
            <div class="activity-row" style="${item.read ? 'opacity:0.74;' : ''}">
              <div class="activity-icon">${svgIcon(item.category === 'share' ? 'share' : item.category === 'upload' ? 'upload' : 'history', 14)}</div>
              <div class="activity-copy">
                <div class="activity-title">${escapeHtml(item.title)}</div>
                ${item.detail ? `<div class="activity-meta">${escapeHtml(item.detail)}</div>` : ''}
                <div class="activity-meta">${formatRelativeTime(item.timestamp)}</div>
              </div>
            </div>
          `).join('');

      dropdown.innerHTML = `
        <div class="popover-header">
          <span>Notifications</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-ghost btn-xs" id="notifMarkReadBtn">Mark read</button>
            <button type="button" class="btn btn-ghost btn-xs" id="notifClearBtn">Clear</button>
          </div>
        </div>
        <div class="popover-list">${listHtml}</div>
      `;

      dropdown.querySelector('#notifMarkReadBtn').addEventListener('click', () => this.markAllRead());
      dropdown.querySelector('#notifClearBtn').addEventListener('click', () => this.clearAll());
    }
  };

  FF.escapeHtml = escapeHtml;
  FF.uid = uid;
  FF.formatBytes = formatBytes;
  FF.formatDate = formatDate;
  FF.formatDateTime = formatDateTime;
  FF.formatRelativeTime = formatRelativeTime;
  FF.svgIcon = svgIcon;
  FF.toast = toast;
  FF.openModal = openModal;
  FF.closeModal = closeModal;
  FF.isModalOpen = isModalOpen;
  FF.confirm = confirm;
  FF.notifications = notifications;
})(window.FileFlow = window.FileFlow || {});
