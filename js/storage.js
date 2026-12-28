/**
 * FileFlow Storage Layer — LocalStorage Metadata + IndexedDB File Blobs & Version Snapshots
 */
(function (FF) {
  'use strict';

  const STATE_KEY = 'fileflow_state_v1';
  const DB_NAME = 'FileFlowDB';
  const DB_VERSION = 1;
  const BLOB_STORE = 'blobs';
  const DEFAULT_QUOTA = 500 * 1024 * 1024; // 500 MB local demo allowance

  let dbInstance = null;

  function openDatabase() {
    if (dbInstance) return Promise.resolve(dbInstance);
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('IndexedDB is not supported in this browser.'));
        return;
      }
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(BLOB_STORE)) {
          db.createObjectStore(BLOB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = (event) => {
        dbInstance = event.target.result;
        resolve(dbInstance);
      };
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
    });
  }

  async function saveBlob(id, blob) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).put({ id, blob, savedAt: Date.now() });
      tx.oncomplete = () => resolve(id);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getBlob(id) {
    if (!id) return null;
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readonly');
      const req = tx.objectStore(BLOB_STORE).get(id);
      req.onsuccess = () => resolve(req.result ? req.result.blob : null);
      req.onerror = () => reject(req.error);
    });
  }

  async function deleteBlob(id) {
    if (!id) return;
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearAllBlobs() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function computeSha256(blob) {
    try {
      if (window.crypto && window.crypto.subtle && blob) {
        const buffer = await blob.arrayBuffer();
        const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
        const bytes = Array.from(new Uint8Array(hashBuffer));
        return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
      }
    } catch {
      // Fallback hash for non-secure contexts
    }
    if (!blob) return '';
    const text = await blob.text();
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return `fnv_${(hash >>> 0).toString(16)}_${blob.size}`;
  }

  function createDefaultState() {
    return {
      initialized: false,
      theme: 'light',
      viewMode: 'grid',
      quotaBytes: DEFAULT_QUOTA,
      folders: [],
      files: [],
      versions: [],
      tags: [
        { id: 'tag_priority', name: 'Priority', shade: 5 },
        { id: 'tag_finance', name: 'Finance', shade: 4 },
        { id: 'tag_design', name: 'Design', shade: 3 },
        { id: 'tag_archive', name: 'Reference', shade: 2 },
        { id: 'tag_draft', name: 'Draft', shade: 1 }
      ],
      rules: [
        { id: 'rule_pdf', name: 'PDFs to Documents', field: 'extension', operator: 'equals', value: 'pdf', targetFolderName: 'Documents', enabled: true },
        { id: 'rule_invoice', name: 'Invoices to Finance', field: 'filename', operator: 'contains', value: 'invoice', targetFolderName: 'Finance', enabled: true },
        { id: 'rule_images', name: 'JPG/PNG to Images', field: 'extension', operator: 'in', value: 'jpg,jpeg,png', targetFolderName: 'Images', enabled: true },
        { id: 'rule_resume', name: 'Resumes to Career', field: 'filename', operator: 'contains', value: 'resume', targetFolderName: 'Career', enabled: true }
      ],
      lastAutoSortUndo: null,
      activities: [],
      searchHistory: [],
      notes: [],
      shares: [],
      team: {
        members: [
          { id: 'tm_1', name: 'Alex Morgan', email: 'alex@workspace.demo', role: 'Admin', status: 'Simulated' },
          { id: 'tm_2', name: 'Samira Chen', email: 'samira@workspace.demo', role: 'Editor', status: 'Simulated' },
          { id: 'tm_3', name: 'Jordan Lee', email: 'jordan@workspace.demo', role: 'Viewer', status: 'Simulated' }
        ],
        folders: [
          { id: 'tf_1', name: 'Shared Engineering Specs', members: 3, permission: 'Editor' },
          { id: 'tf_2', name: 'Quarterly Operations', members: 2, permission: 'Viewer' }
        ],
        activity: [
          { id: 'ta_1', actor: 'Alex Morgan', action: 'Updated role permissions for Shared Engineering Specs', timestamp: Date.now() - 7200000 },
          { id: 'ta_2', actor: 'Samira Chen', action: 'Previewed simulated team workspace layout', timestamp: Date.now() - 18000000 }
        ]
      },
      security: {
        twoFactorPreview: false,
        encryptionArchitectureReady: true,
        ocrReady: false,
        integrations: {
          googleDrive: { configured: false, label: 'Google Drive' },
          dropbox: { configured: false, label: 'Dropbox' },
          oneDrive: { configured: false, label: 'OneDrive' },
          zapier: { configured: false, label: 'Zapier' }
        }
      }
    };
  }

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      return { ...createDefaultState(), ...parsed };
    } catch {
      return createDefaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('Failed to save workspace state:', err);
      FF.toast('Browser storage limit reached while saving metadata.');
    }
  }

  function getState() {
    return state;
  }

  function logActivity({ type = 'modified', actionLabel, itemName, itemType = 'file', targetId = null, actor = null }) {
    const user = actor || (FF.auth && FF.auth.getCurrentUser ? FF.auth.getCurrentUser().name : 'Demo User');
    state.activities.unshift({
      id: FF.uid('act'),
      type,
      actionLabel,
      itemName,
      itemType,
      targetId,
      actor: user,
      timestamp: Date.now()
    });
    state.activities = state.activities.slice(0, 80);
    saveState();
  }

  /* Generate valid binary minimal PDF and Canvas PNG blobs so initial workspace previews are 100% real */
  function buildSamplePdfBlob(titleText, bodyText) {
    const safeTitle = titleText.replace(/[()\\]/g, '');
    const safeBody = bodyText.replace(/[()\\]/g, '');
    const stream = `BT /F1 18 Tf 54 740 Td (${safeTitle}) Tj 0 -28 Td /F1 11 Tf (${safeBody}) Tj ET`;
    const objs = [
      '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
      '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
      '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
      `4 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj\n`,
      '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n'
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objs.forEach((obj) => {
      offsets.push(pdf.length);
      pdf += obj;
    });
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i < offsets.length; i += 1) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
    return new Blob([pdf], { type: 'application/pdf' });
  }

  function buildSamplePngBlob() {
    return new Promise((resolve) => {
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 420;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(new Blob(['PNG placeholder'], { type: 'image/png' }));
        return;
      }
      ctx.fillStyle = '#141416';
      ctx.fillRect(0, 0, 720, 420);
      ctx.strokeStyle = '#323238';
      ctx.lineWidth = 1;
      for (let x = 36; x < 720; x += 36) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 420);
        ctx.stroke();
      }
      for (let y = 36; y < 420; y += 36) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(720, y);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('FileFlow Monochrome Grid', 54, 185);
      ctx.fillStyle = '#a1a1aa';
      ctx.font = '18px sans-serif';
      ctx.fillText('Sample Canvas PNG Asset Stored in IndexedDB', 54, 224);
      canvas.toBlob((blob) => resolve(blob || new Blob([''], { type: 'image/png' })), 'image/png');
    });
  }

  async function seedStarterWorkspace() {
    if (state.initialized) return;

    const now = Date.now();
    const folderDocsId = 'fld_documents';
    const folderImagesId = 'fld_images';
    const folderFinanceId = 'fld_finance';
    const folderCareerId = 'fld_career';

    state.folders = [
      { id: folderDocsId, name: 'Documents', parentId: null, createdAt: now - 86400000 * 4, updatedAt: now - 86400000 * 4, starred: true },
      { id: folderImagesId, name: 'Images', parentId: null, createdAt: now - 86400000 * 3, updatedAt: now - 86400000 * 3, starred: false },
      { id: folderFinanceId, name: 'Finance', parentId: null, createdAt: now - 86400000 * 2, updatedAt: now - 86400000 * 2, starred: false },
      { id: folderCareerId, name: 'Career', parentId: null, createdAt: now - 86400000, updatedAt: now - 86400000, starred: false }
    ];

    const svgText = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 280"><rect width="480" height="280" fill="#f4f4f1"/><rect x="32" y="32" width="416" height="216" rx="16" fill="#ffffff" stroke="#111113" stroke-width="2"/><text x="56" y="96" font-family="sans-serif" font-size="22" font-weight="700" fill="#111113">FileFlow Architecture Diagram</text><rect x="56" y="130" width="110" height="58" rx="8" fill="#111113"/><text x="78" y="164" font-family="sans-serif" font-size="13" fill="#ffffff">UI Shell</text><rect x="190" y="130" width="110" height="58" rx="8" fill="#ecece8" stroke="#111113"/><text x="210" y="164" font-family="sans-serif" font-size="13" fill="#111113">IndexedDB</text><rect x="324" y="130" width="100" height="58" rx="8" fill="#ecece8" stroke="#111113"/><text x="342" y="164" font-family="sans-serif" font-size="13" fill="#111113">Rules</text></svg>`;
    const csvText = 'Category,Item,SizeKB,Status\nDocuments,Workspace Guide,1.2,Indexed\nFinance,Invoice Template,0.6,Auto-Sort Ready\nCareer,Resume Outline,0.5,Reviewed\nImages,System Diagram,0.9,Archived\n';
    const guidePdf = buildSamplePdfBlob('FileFlow Workspace Guide', 'Stored locally in IndexedDB. Supports search, tags, versions, and auto-sort.');
    const samplePng = await buildSamplePngBlob();
    const invoiceTxt = new Blob(['INVOICE TEMPLATE #001\nVendor: Studio Supply Co.\nAmount: $420.00\nStatus: Sample Demo File\n'], { type: 'text/plain' });
    const resumeTxt = new Blob(['RESUME TEMPLATE\nRole: Senior Product Engineer\nSummary: Modular frontend systems and UX architecture.\n'], { type: 'text/plain' });
    const notesTxt = new Blob(['Meeting Checklist:\n1. Review auto-sort rules\n2. Check duplicate files\n3. Export analytics report\n'], { type: 'text/plain' });

    const starters = [
      { name: 'Workspace-Guide.pdf', ext: 'pdf', mime: 'application/pdf', category: 'pdf', folderId: folderDocsId, blob: guidePdf, tags: ['tag_priority'], starred: true, offsetMs: 3600000 * 18 },
      { name: 'Workspace-Metrics.csv', ext: 'csv', mime: 'text/csv', category: 'document', folderId: folderDocsId, blob: new Blob([csvText], { type: 'text/csv' }), tags: ['tag_archive'], starred: false, offsetMs: 3600000 * 12 },
      { name: 'System-Architecture.svg', ext: 'svg', mime: 'image/svg+xml', category: 'image', folderId: folderImagesId, blob: new Blob([svgText], { type: 'image/svg+xml' }), tags: ['tag_design'], starred: true, offsetMs: 3600000 * 8 },
      { name: 'Monochrome-Preview.png', ext: 'png', mime: 'image/png', category: 'image', folderId: folderImagesId, blob: samplePng, tags: ['tag_design'], starred: false, offsetMs: 3600000 * 5 },
      { name: 'Invoice-Template-001.txt', ext: 'txt', mime: 'text/plain', category: 'document', folderId: null, blob: invoiceTxt, tags: ['tag_finance'], starred: false, offsetMs: 3600000 * 3 },
      { name: 'Resume-Template.txt', ext: 'txt', mime: 'text/plain', category: 'document', folderId: null, blob: resumeTxt, tags: ['tag_draft'], starred: false, offsetMs: 3600000 * 2 },
      { name: 'Workspace-Checklist.txt', ext: 'txt', mime: 'text/plain', category: 'document', folderId: null, blob: notesTxt, tags: [], starred: false, offsetMs: 3600000 },
      // Real exact duplicate pair in two folders so Duplicate Finder works immediately
      { name: 'Workspace-Checklist-Copy.txt', ext: 'txt', mime: 'text/plain', category: 'document', folderId: folderDocsId, blob: notesTxt, tags: [], starred: false, offsetMs: 1800000 }
    ];

    state.files = [];
    state.versions = [];

    for (const item of starters) {
      const fileId = FF.uid('file');
      const blobId = FF.uid('blob');
      const sha256 = await computeSha256(item.blob);
      await saveBlob(blobId, item.blob);
      const ts = now - item.offsetMs;
      state.files.push({
        id: fileId,
        name: item.name,
        ext: item.ext,
        mimeType: item.mime,
        size: item.blob.size,
        category: item.category,
        folderId: item.folderId,
        blobId,
        sha256,
        tags: item.tags,
        starred: item.starred,
        trashed: false,
        trashedAt: null,
        originalFolderId: item.folderId,
        createdAt: ts,
        updatedAt: ts,
        lastOpenedAt: ts,
        owner: 'Demo User',
        versionCount: 1
      });
      state.versions.push({
        id: FF.uid('ver'),
        fileId,
        versionNumber: 1,
        fileName: item.name,
        size: item.blob.size,
        updatedAt: ts,
        owner: 'Demo User',
        blobId,
        note: 'Initial workspace snapshot'
      });
    }

    state.notes = [
      {
        id: 'note_welcome',
        title: 'FileFlow Organization Playbook',
        content: 'Use Auto-Sort Rules to route invoices to Finance, resumes to Career, and PDFs to Documents. Press Ctrl+K anytime for instant global search.',
        folderId: folderDocsId,
        pinned: true,
        createdAt: now - 3600000 * 6,
        updatedAt: now - 3600000 * 6
      }
    ];

    state.activities = [
      { id: 'act_1', type: 'uploaded', actionLabel: 'Uploaded', itemName: 'Workspace-Guide.pdf', itemType: 'file', timestamp: now - 3600000 * 4, actor: 'Demo User' },
      { id: 'act_2', type: 'modified', actionLabel: 'Created folder', itemName: 'Documents', itemType: 'folder', timestamp: now - 3600000 * 3, actor: 'Demo User' },
      { id: 'act_3', type: 'opened', actionLabel: 'Opened', itemName: 'System-Architecture.svg', itemType: 'file', timestamp: now - 3600000 * 2, actor: 'Demo User' }
    ];

    state.initialized = true;
    saveState();
  }

  async function resetWorkspaceToDemo() {
    await clearAllBlobs();
    state = createDefaultState();
    saveState();
    await seedStarterWorkspace();
  }

  async function clearAllWorkspaceData() {
    await clearAllBlobs();
    state = createDefaultState();
    state.initialized = true;
    saveState();
  }

  FF.storage = {
    DEFAULT_QUOTA,
    openDatabase,
    saveBlob,
    getBlob,
    deleteBlob,
    clearAllBlobs,
    computeSha256,
    getState,
    saveState,
    logActivity,
    seedStarterWorkspace,
    resetWorkspaceToDemo,
    clearAllWorkspaceData
  };
})(window.FileFlow = window.FileFlow || {});
