# FileFlow — Smart File Organizer SaaS

> *"Minimal interface. Maximum organization. Intelligent file management."*

FileFlow is a modular, production-oriented **Smart File Organizer SaaS Web Application** built with semantic **HTML5**, responsive **CSS3** (Grid & Flexbox, strict monochrome design system), and modular **Vanilla JavaScript**, backed by **IndexedDB** (binary file blobs & version snapshots) and **LocalStorage** (metadata, folders, rules, notes, tags, preferences, and local demo session).

---

## Project Structure

```text
fileflow/
├── index.html
├── css/
│   ├── style.css          # Design tokens, monochrome light/dark theme, topnav, sidebar, 3-panel layout
│   ├── components.css     # Reusable explorer, modals, popovers, progress bars, tables, toasts
│   └── responsive.css     # Desktop, tablet drawer, and mobile stacked breakpoints
├── js/
│   ├── notifications.js   # Toasts, confirmation modals, shared formatters, SVG icon helper, notification bell
│   ├── storage.js         # IndexedDB blob store + LocalStorage workspace state + starter demo seeder
│   ├── auth.js            # Local demo Login / Sign Up / Forgot / Reset / Profile management
│   ├── folders.js         # Nested folder tree CRUD, breadcrumbs, recursive trash/restore, My Folders view
│   ├── files.js           # File Explorer (Grid/List), bulk operations, tags, duplicates, auto-sort, versions
│   ├── search.js          # Ctrl+K global multi-field search, search history, XSS-safe highlighting
│   ├── upload.js          # Drag-and-drop, multi-file upload queue with progress & duplicate versioning
│   ├── preview.js         # In-app modal preview for Images, PDFs, Text (editable versions), CSV, Audio/Video
│   ├── analytics.js       # Overview storage breakdown widget & full Storage Analytics dashboard
│   ├── ai-assistant.js    # Honest Local Heuristic Assistant & integration-ready adapter stub
│   ├── notes.js           # Auto-saving folder-linked workspace notes
│   ├── sharing.js         # Simulated link sharing modal, expiry/permissions & simulated Team Workspace
│   ├── shortcuts.js       # Global keyboard shortcuts & help reference modal
│   └── app.js             # Main application controller, navigation router & Security/Integrations view
└── README.md
```

---

## Setup Instructions

1. Serve the `fileflow/` folder over any local static HTTP server (recommended for consistent IndexedDB origin storage across browser reloads):
   - **VS Code Live Server**: Right-click `index.html` → *Open with Live Server*.
   - **Node.js**:
     ```bash
     npx serve fileflow
     ```
2. Open the local URL (e.g., `http://localhost:3000`) in Chrome, Edge, or Firefox.
3. On first boot, FileFlow initializes a clean starter workspace inside **IndexedDB** and **LocalStorage** (all starter assets are real dynamically constructed `Blob` objects). You can wipe or reset the demo dataset anytime from **Profile Dropdown → Profile & Demo Data**.

---

## Implemented Client-Side Features

- **Top Navigation & Left Sidebar**: Full-width rounded top bar, global search (`Ctrl+K`), upload trigger, notification center, light/dark monochrome theme switcher, user account dropdown, collapsible/off-canvas sidebar with numbered 01–10 Index + Workspace Tools + Quick Actions + Storage meter.
- **Main Three-Panel Dashboard**: Welcome banner (`"Your Files. Organized Smarter."`) with live metrics (`Total files`, `Total folders`, `Storage used`, `Recent activity`) above **File Explorer**, **Recent Activity**, and **Storage Analytics**.
- **Core File Management**: Multi-file upload & drag-and-drop (window-wide or onto specific folders), nested folders, breadcrumb navigation, Grid/List toggle, sort & filter (type, date, size, tag), inline/bulk rename (prefix, suffix, replace, sequential `{n}`), soft delete to Trash, restore, permanent delete, move, copy, download, star/unstar, metadata inspector, and context menus.
- **Smart Search**: Searches file names, extensions, format labels, folder names, tags, and modified dates with instant highlighted popover suggestions and persistent search history.
- **Tagging System**: Create custom neutral-shade tags, attach/remove multiple tags per file or in bulk, and filter by tags.
- **Duplicate File Finder**: Computes real **SHA-256** content hashes via Web Crypto (`crypto.subtle.digest`), groups exact matches and same-name collisions, and requires user confirmation before moving selected duplicates to Trash.
- **Automatic Organization Rules**: Preloaded rules (PDFs → Documents, `"invoice"` → Finance, JPG/PNG → Images, `"resume"` → Career), full rule CRUD, enable/disable, dry-run preview, manual execution, and **Undo Last Run**.
- **File Preview & Version History**: Renders images, PDFs (`blob:` iframe), CSV tables, editable text/markdown/JSON files (saving new versions directly to IndexedDB), audio/video, and metadata fallback downloads, with Previous/Next item navigation.
- **Notes System**: Create, search, pin/unpin, auto-save with debounce, and link notes to folders.
- **Keyboard Shortcuts**: `Ctrl+K`, `Ctrl+U`, `Ctrl+N`, `Ctrl+A`, `Delete`, `Enter`, `Escape`, and `?` help modal.

---

## Backend-Dependent Features (Clearly Marked in UI)

The following capabilities are architected in UI and state adapters as clearly labeled **Local Demo / Simulated / Not Configured** views because real security and external sync require a backend server:

1. **Production Authentication & Account Isolation** (`js/auth.js`): Login, Sign Up, Forgot/Reset Password currently store local demo records in `LocalStorage` and do not provide cryptographic multi-user isolation.
2. **External Share Links & Access Control** (`js/sharing.js`): Share URLs, Viewer/Editor tokens, expiry enforcement, and inbound collaborator items are simulated client-side.
3. **Team Workspace** (`js/sharing.js`): Team members, role changes, and team folder feeds use local simulated data.
4. **External AI LLM Summarization** (`js/ai-assistant.js`): Runs in **Local Heuristic Mode** over local metadata and plain-text files; no external AI API key is configured.
5. **Cloud Connectors & Enterprise Security** (`js/app.js` → Security & Integrations): Google Drive, Dropbox, OneDrive, Zapier, 2FA verification, KMS encryption, and OCR indexing are marked *Not Configured — Backend Required*.

---

## Verification Checklist

- [x] Verify all 10 Index items + 4 Workspace Tools views render cleanly without errors.
- [x] Upload single & multiple files via modal picker and drag-and-drop; verify IndexedDB persistence after page reload.
- [x] Create nested folders, navigate via breadcrumbs, rename, move files between folders, copy, and download.
- [x] Test `Ctrl+K` global search across names, extensions, tags, folders, and dates, plus search history and clear.
- [x] Preview Image, PDF, CSV, and TXT (including editing TXT and restoring prior version in Version History).
- [x] Test soft delete to Trash, Undo toast, Restore, and Permanent Delete.
- [x] Test Bulk Selection (`Ctrl+A`), Bulk Rename, Bulk Move, Bulk Tag, and Bulk Delete.
- [x] Test Duplicate Finder SHA-256 detection and selective deletion with confirmation.
- [x] Test Auto-Sort Rules dry-run preview, Apply Rules, and Undo Last Run.
- [x] Verify Responsive Layouts at Desktop (`1440px`), Tablet (`900px`), and Mobile (`390px`) with zero horizontal overflow and zero console errors.
