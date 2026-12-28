/**
 * FileFlow AI File Assistant — Honest Local Heuristic Engine & API-Ready Adapter
 */
(function (FF) {
  'use strict';

  const aiConfig = {
    endpoint: '',
    model: '',
    isExternalConfigured: false
  };

  const messages = [
    {
      role: 'assistant',
      text: 'Hello! I am running in Local Heuristic Assistant Mode (no external AI API is configured). I can search your metadata with natural-language intent, suggest folders and neutral tags, inspect readable text/CSV files, and recommend auto-sort rules.',
      matches: []
    }
  ];

  function configureEndpoint({ endpoint = '', model = '' }) {
    aiConfig.endpoint = endpoint.trim();
    aiConfig.model = model.trim();
    aiConfig.isExternalConfigured = Boolean(aiConfig.endpoint);
  }

  function suggestFolderForFile(file) {
    const name = (file.name || '').toLowerCase();
    const ext = (file.ext || '').toLowerCase();
    if (name.includes('invoice') || name.includes('bill') || name.includes('receipt') || name.includes('tax')) return 'Finance';
    if (name.includes('resume') || name.includes('cv') || name.includes('cover')) return 'Career';
    if (['jpg', 'jpeg', 'png', 'svg', 'webp', 'gif'].includes(ext) || name.includes('screenshot')) return 'Images';
    if (['pdf', 'doc', 'docx', 'txt', 'md', 'csv', 'xlsx', 'xls', 'ppt', 'pptx'].includes(ext)) return 'Documents';
    return 'Root Workspace';
  }

  function suggestTagsForFile(file) {
    const name = (file.name || '').toLowerCase();
    const ext = (file.ext || '').toLowerCase();
    const out = [];
    if (name.includes('invoice') || name.includes('bill')) out.push('Finance');
    if (name.includes('template') || name.includes('draft')) out.push('Draft');
    if (['svg', 'png', 'jpg', 'jpeg', 'webp'].includes(ext)) out.push('Design');
    if (ext === 'pdf') out.push('Priority');
    if (!out.length) out.push('Reference');
    return out;
  }

  async function processPrompt(rawPrompt) {
    const prompt = String(rawPrompt || '').trim();
    if (!prompt) return;
    messages.push({ role: 'user', text: prompt, matches: [] });

    const q = prompt.toLowerCase();
    const files = FF.files.getFiles(false);

    // 1. Summarize / Explain metadata prompt
    if (q.includes('summarize') || q.includes('summary') || q.includes('explain') || q.includes('metadata')) {
      const target = files.find((f) => q.includes(f.name.toLowerCase()) || q.includes(f.name.split('.')[0].toLowerCase()))
        || files.find((f) => q.includes('pdf') && f.ext === 'pdf')
        || files[0];

      if (!target) {
        messages.push({
          role: 'assistant',
          text: 'Your workspace currently has no active files to summarize or inspect.',
          matches: []
        });
        return;
      }

      const folderPath = FF.folders.getFolderPathString(target.folderId);
      const suggestedFolder = suggestFolderForFile(target);
      const suggestedTags = suggestTagsForFile(target);
      let excerpt = '';

      if (['txt', 'csv', 'md', 'json'].includes(target.ext)) {
        const blob = await FF.storage.getBlob(target.blobId);
        if (blob) {
          const text = await blob.text();
          excerpt = text.slice(0, 260).replace(/\s+/g, ' ').trim();
        }
      }

      const note = target.ext === 'pdf'
        ? 'Note: Client-side heuristic mode does not perform full PDF OCR or external LLM summarization without a configured AI API.'
        : 'Metadata extracted directly from local IndexedDB records.';

      messages.push({
        role: 'assistant',
        text: `Inspecting "${target.name}" (${FF.files.classifyExt(target.ext).label}, ${FF.formatBytes(target.size)}, located in ${folderPath}, modified ${FF.formatDate(target.updatedAt)}). Suggested folder: ${suggestedFolder}. Suggested tags: ${suggestedTags.join(', ')}.${excerpt ? ` Text preview: "${excerpt}"` : ''} ${note}`,
        matches: [target]
      });
      return;
    }

    // 2. Organize / Rule suggestion prompt
    if (q.includes('organize') || q.includes('rule') || q.includes('screenshot') || q.includes('suggest')) {
      const rootUnsorted = files.filter((f) => f.folderId === null);
      const recommendations = rootUnsorted.map((f) => ({
        file: f,
        suggestedFolder: suggestFolderForFile(f),
        suggestedTags: suggestTagsForFile(f)
      }));

      if (!recommendations.length) {
        messages.push({
          role: 'assistant',
          text: `All ${files.length} active files are already placed inside folders. You can preview or customize Auto-Sort Rules under Workspace Tools → Auto-Sort Rules.`,
          matches: []
        });
      } else {
        const lines = recommendations.map((r) => `• ${r.file.name} → ${r.suggestedFolder} (tags: ${r.suggestedTags.join(', ')})`).join('\n');
        messages.push({
          role: 'assistant',
          text: `Found ${recommendations.length} file(s) in Root Workspace that can be organized:\n${lines}`,
          matches: recommendations.map((r) => r.file),
          canApplyAutoSort: true
        });
      }
      return;
    }

    // 3. Natural language search intent
    const stopWords = new Set(['find', 'my', 'show', 'all', 'files', 'documents', 'related', 'to', 'from', 'the', 'a', 'an', 'in', 'with', 'get', 'me', 'last', 'month']);
    const tokens = q.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t && !stopWords.has(t));
    const wantsLastMonth = q.includes('last month');

    const matches = files.filter((f) => {
      const haystack = [
        f.name,
        f.ext,
        FF.files.classifyExt(f.ext).label,
        FF.folders.getFolder(f.folderId)?.name || '',
        ...(f.tags || []).map((tid) => FF.files.getTag(tid)?.name || '')
      ].join(' ').toLowerCase();

      const tokenHit = !tokens.length || tokens.some((tok) => {
        if (tok === 'career') return haystack.includes('career') || haystack.includes('resume');
        if (tok === 'bills' || tok === 'bill' || tok === 'electricity') return haystack.includes('invoice') || haystack.includes('bill') || haystack.includes('finance');
        if (tok === 'invoices') return haystack.includes('invoice') || haystack.includes('finance');
        if (tok === 'screenshots' || tok === 'photos') return ['png', 'jpg', 'jpeg', 'webp'].includes(f.ext) || haystack.includes('screenshot');
        return haystack.includes(tok);
      });

      if (!tokenHit) return false;
      if (wantsLastMonth) {
        return Date.now() - f.updatedAt <= 86400000 * 45;
      }
      return true;
    });

    messages.push({
      role: 'assistant',
      text: matches.length
        ? `Matched ${matches.length} file(s) using local metadata heuristics:`
        : `No files matched "${prompt}". Try uploading relevant files or searching by extension (e.g., "pdf", "csv", "invoice", "resume").`,
      matches
    });
  }

  function renderAIAssistantView(container) {
    const files = FF.files.getFiles(false);
    const categories = {};
    files.forEach((f) => {
      const label = FF.files.classifyExt(f.ext).label;
      categories[label] = (categories[label] || 0) + 1;
    });

    const examplePrompts = [
      'Show all PDF invoices',
      'Find documents related to my career',
      'Organize my screenshots and unsorted files',
      'Find my electricity bill from last month',
      'Summarize this PDF'
    ];

    container.innerHTML = `
      <div class="view-header-card">
        <div>
          <h2>AI File Assistant</h2>
          <p class="panel-subtitle">Smart natural-language search, folder/tag suggestions, and integration-ready architecture.</p>
        </div>
        <span class="mono-badge ${aiConfig.isExternalConfigured ? 'mono-badge-solid' : ''}">
          ${aiConfig.isExternalConfigured ? 'External AI Endpoint Configured' : 'Local Heuristic Mode (No AI API Configured)'}
        </span>
      </div>

      <div class="auth-demo-notice">
        <span>Honest AI Status: No external LLM API key is connected. Responses are generated deterministically by inspecting local file metadata, folders, tags, and readable text blobs.</span>
      </div>

      <div class="ai-chat-shell">
        <div class="view-panel" style="display:flex;flex-direction:column;gap:12px;">
          <div id="aiMessagesList" class="ai-messages">
            ${messages.map((msg) => `
              <div class="ai-bubble ${msg.role === 'user' ? 'is-user' : ''}">
                <div style="white-space:pre-line;font-size:13px;">${FF.escapeHtml(msg.text)}</div>
                ${msg.matches && msg.matches.length ? `
                  <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">
                    ${msg.matches.map((f) => `
                      <button type="button" class="btn btn-secondary btn-xs" data-ai-open-file="${f.id}">
                        ${FF.svgIcon(FF.files.classifyExt(f.ext).icon, 13)}
                        <span>${FF.escapeHtml(f.name)}</span>
                      </button>
                    `).join('')}
                  </div>
                ` : ''}
                ${msg.canApplyAutoSort ? `
                  <div>
                    <button type="button" class="btn btn-primary btn-xs" id="aiApplyAutoSortBtn">Run Auto-Sort Rules Now</button>
                  </div>
                ` : ''}
              </div>
            `).join('')}
          </div>

          <form id="aiPromptForm" style="display:flex;gap:8px;margin-top:auto;">
            <input class="input" id="aiPromptInput" placeholder="Ask about files, folders, tags, or organization..." required>
            <button type="submit" class="btn btn-primary btn-sm">Ask</button>
          </form>
        </div>

        <div class="view-panel" style="display:flex;flex-direction:column;gap:12px;">
          <h3 style="font-size:14.5px;">Try Example Prompts</h3>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${examplePrompts.map((p) => `
              <button type="button" class="btn btn-secondary btn-xs" data-ai-example="${FF.escapeHtml(p)}" style="justify-content:flex-start;height:auto;padding:7px 10px;white-space:normal;text-align:left;">
                "${FF.escapeHtml(p)}"
              </button>
            `).join('')}
          </div>

          <div class="menu-divider"></div>
          <h3 style="font-size:14.5px;">Detected Categories</h3>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${Object.entries(categories).length
              ? Object.entries(categories).map(([label, cnt]) => `<span class="mono-badge">${FF.escapeHtml(label)}: ${cnt}</span>`).join('')
              : '<span class="form-hint">No active files indexed yet.</span>'}
          </div>

          <div class="menu-divider"></div>
          <form id="aiEndpointForm" style="display:flex;flex-direction:column;gap:8px;">
            <span class="form-label">Integration Endpoint (Optional)</span>
            <input class="input" id="aiEndpointInput" placeholder="https://api.example.com/v1/chat" value="${FF.escapeHtml(aiConfig.endpoint)}">
            <button type="submit" class="btn btn-secondary btn-xs">Save Adapter Endpoint</button>
          </form>
        </div>
      </div>
    `;

    const msgBox = container.querySelector('#aiMessagesList');
    if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;

    container.querySelector('#aiPromptForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = container.querySelector('#aiPromptInput');
      const val = input.value;
      if (!val.trim()) return;
      input.value = '';
      await processPrompt(val);
      renderAIAssistantView(container);
    });

    container.querySelectorAll('[data-ai-example]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await processPrompt(btn.dataset.aiExample);
        renderAIAssistantView(container);
      });
    });

    container.querySelectorAll('[data-ai-open-file]').forEach((btn) => {
      btn.addEventListener('click', () => FF.preview.openPreview(btn.dataset.aiOpenFile, [btn.dataset.aiOpenFile]));
    });

    const applySortBtn = container.querySelector('#aiApplyAutoSortBtn');
    if (applySortBtn) {
      applySortBtn.addEventListener('click', () => {
        FF.files.executeAutoSort();
        renderAIAssistantView(container);
      });
    }

    container.querySelector('#aiEndpointForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const ep = container.querySelector('#aiEndpointInput').value;
      configureEndpoint({ endpoint: ep });
      FF.toast(ep.trim() ? 'Saved endpoint configuration (requests remain disabled in frontend-only demo).' : 'Cleared external endpoint.');
      renderAIAssistantView(container);
    });
  }

  FF.ai = {
    configureEndpoint,
    suggestFolderForFile,
    suggestTagsForFile,
    processPrompt,
    renderAIAssistantView
  };
})(window.FileFlow = window.FileFlow || {});
