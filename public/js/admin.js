'use strict';

(function () {
  const Gaia = window.Gaia;
  const escape = Gaia.escapeHtml;
  const $ = (id) => document.getElementById(id);

  const state = {
    articles: [],
    sections: [],
    view: 'dashboard',
    editingId: null,
    filters: { q: '', type: '', status: '' },
    pendingDelete: null
  };

  const ICONS = {
    total: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>',
    published: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></svg>',
    draft: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9Z"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.3 6.3A17.4 17.4 0 0 0 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
  };

  const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.3 6.3A17.4 17.4 0 0 0 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1"/></svg>';

  /* ------------------------------------------------------------------ */
  /* Editor de conteúdo rico                                             */
  /* ------------------------------------------------------------------ */

  function getEditor() {
    return $('f-content-editor');
  }

  function isHtmlContent(value) {
    return /<\/?[a-z][a-z0-9]*\b[^>]*>/i.test(String(value || ''));
  }

  function legacyContentToHtml(text) {
    const blocks = String(text || '')
      .replace(/\r\n/g, '\n')
      .split(/\n{2,}/)
      .map((block) => block.trim())
      .filter(Boolean);

    return blocks.map((block) => {
      if (block.startsWith('## ')) return `<h2>${escape(block.slice(3).trim())}</h2>`;
      if (block.startsWith('### ')) return `<h3>${escape(block.slice(4).trim())}</h3>`;
      if (block.startsWith('> ')) {
        return `<blockquote>${escape(block.replace(/^> ?/gm, '')).replace(/\n/g, '<br>')}</blockquote>`;
      }
      return `<p>${escape(block).replace(/\n/g, '<br>')}</p>`;
    }).join('');
  }

  function updateEditorEmptyState() {
    const editor = getEditor();
    if (!editor) return;
    const empty = !editor.textContent.replace(/\u00a0/g, ' ').trim();
    editor.classList.toggle('is-empty', empty);
  }

  function setEditorContent(content) {
    const editor = getEditor();
    if (!editor) return;
    const raw = String(content || '');
    if (!raw.trim()) {
      editor.innerHTML = '';
    } else if (isHtmlContent(raw)) {
      editor.innerHTML = Gaia.sanitizeHtml(raw);
    } else {
      editor.innerHTML = legacyContentToHtml(raw);
    }
    updateEditorEmptyState();
    updateToolbarState();
  }

  function getEditorHtml() {
    const editor = getEditor();
    if (!editor) return '';
    if (!editor.textContent.replace(/\u00a0/g, ' ').trim()) return '';
    return Gaia.sanitizeHtml(editor.innerHTML);
  }

  function selectionInsideEditor() {
    const editor = getEditor();
    const selection = window.getSelection();
    if (!editor || !selection || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return null;
    return { selection, range };
  }

  function focusEditor() {
    const editor = getEditor();
    if (editor) editor.focus();
  }

  function findFontSizeNode(node) {
    const editor = getEditor();
    if (!node) return null;
    if (node.nodeType === 3) node = node.parentElement;
    while (node && node !== editor) {
      if (node.nodeType === 1 && node.style && node.style.fontSize) return node;
      node = node.parentElement;
    }
    return null;
  }

  function applyFontSize(px) {
    const editor = getEditor();
    if (!editor) return;
    focusEditor();
    const current = selectionInsideEditor();
    if (!current) return;
    const { selection, range } = current;
    const collapsed = range.collapsed;

    document.execCommand('fontSize', false, '7');
    const fonts = Array.from(editor.querySelectorAll('font[size="7"]'));
    if (!fonts.length) return;

    const spans = fonts.map((font) => {
      const span = document.createElement('span');
      span.style.fontSize = `${px}px`;
      while (font.firstChild) span.appendChild(font.firstChild);
      font.replaceWith(span);
      return span;
    });

    const nextRange = document.createRange();
    if (collapsed) {
      const target = spans[spans.length - 1];
      nextRange.setStart(target, target.childNodes.length);
      nextRange.collapse(true);
    } else {
      nextRange.setStartBefore(spans[0]);
      nextRange.setEndAfter(spans[spans.length - 1]);
    }
    selection.removeAllRanges();
    selection.addRange(nextRange);
    updateToolbarState();
  }

  function setBlock(tag) {
    focusEditor();
    const current = selectionInsideEditor();
    if (!current) return;
    const editor = getEditor();
    const selection = window.getSelection();
    const anchor = selection.anchorNode;
    const element = anchor && (anchor.nodeType === 1 ? anchor : anchor.parentElement);
    const found = element && editor.contains(element)
      ? element.closest('p, div, h2, h3, blockquote')
      : null;
    const existing = found && editor.contains(found) ? found.tagName.toLowerCase() : '';
    const nextTag = tag === 'blockquote' && existing === 'blockquote' ? 'p' : tag;
    document.execCommand('formatBlock', false, nextTag);
    updateToolbarState();
  }

  function insertLink() {
    const current = selectionInsideEditor();
    if (!current || current.range.collapsed) {
      Gaia.toast('Selecione primeiro o texto que quer transformar em link.');
      return;
    }
    const input = window.prompt('Endereço do link:', 'https://');
    if (input === null) return;
    let url = input.trim();
    if (!url) return;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('/') && !url.startsWith('#')) {
      url = `https://${url}`;
    }
    if (!/^(https?:|mailto:|\/(?!\/)|#)/i.test(url)) {
      Gaia.toast('Endereço inválido. Use http://, https:// ou mailto:.');
      return;
    }
    focusEditor();
    document.execCommand('createLink', false, url);
    updateToolbarState();
  }

  function updateToolbarState() {
    const toolbar = $('rich-toolbar');
    if (!toolbar) return;
    const active = selectionInsideEditor() !== null;
    const editor = getEditor();

    toolbar.querySelectorAll('[data-command]').forEach((button) => {
      const command = button.dataset.command;
      if (['undo', 'redo', 'removeFormat', 'unlink'].includes(command)) {
        button.classList.remove('active');
        return;
      }
      let state = false;
      try {
        if (command === 'formatBlock') {
          state = active && document.queryCommandValue('formatBlock').toLowerCase() === (button.dataset.value || 'blockquote');
        } else {
          state = active && document.queryCommandState(command);
        }
      } catch {
        state = false;
      }
      button.classList.toggle('active', state);
    });

    const blockSelect = $('rich-block');
    if (blockSelect) {
      let block = 'p';
      if (active) {
        try {
          const value = document.queryCommandValue('formatBlock').toLowerCase();
          if (['h2', 'h3', 'blockquote'].includes(value)) block = value;
        } catch {
          block = 'p';
        }
      }
      blockSelect.value = block;
    }

    const sizeSelect = $('rich-size');
    if (sizeSelect) {
      let size = '';
      if (active && editor) {
        const selection = window.getSelection();
        const range = selection.getRangeAt(0);
        let startNode = range.startContainer;
        if (startNode.nodeType === 1) {
          const child = startNode.childNodes[range.startOffset] || startNode.childNodes[range.startOffset - 1];
          if (child) {
            if (child.nodeType === 1) startNode = child;
            else if (child.nodeType === 3) startNode = child.parentElement;
          }
        }
        const sizeNode = findFontSizeNode(startNode);
        if (sizeNode) {
          const px = parseInt(sizeNode.style.fontSize, 10);
          if (px) size = String(px);
        }
      }
      sizeSelect.value = size;
    }
  }

  function setupRichEditor() {
    const editor = getEditor();
    const toolbar = $('rich-toolbar');
    if (!editor || !toolbar) return;

    try {
      document.execCommand('styleWithCSS', false, false);
      document.execCommand('defaultParagraphSeparator', false, 'p');
    } catch {
      /* Comandos opcionais. */
    }
    editor.classList.add('is-empty');

    const run = (command, value = null) => {
      focusEditor();
      try {
        document.execCommand(command, false, value);
      } catch {
        /* Comando não suportado pelo navegador. */
      }
      updateEditorEmptyState();
      updateToolbarState();
    };

    editor.addEventListener('input', () => {
      updateEditorEmptyState();
      updateToolbarState();
    });
    editor.addEventListener('keyup', updateToolbarState);
    editor.addEventListener('mouseup', updateToolbarState);
    editor.addEventListener('focus', updateToolbarState);
    editor.addEventListener('paste', (event) => {
      const data = event.clipboardData;
      if (!data) return;
      event.preventDefault();
      const html = data.getData('text/html');
      const text = data.getData('text/plain');
      if (html) {
        run('insertHTML', Gaia.sanitizeHtml(html));
      } else if (text) {
        const safeText = escape(text).replace(/\r\n/g, '\n').replace(/\n/g, '<br>');
        run('insertHTML', safeText);
      }
    });

    toolbar.addEventListener('mousedown', (event) => {
      if (event.target.closest('button')) event.preventDefault();
    });

    toolbar.querySelectorAll('button').forEach((button) => {
      button.addEventListener('click', () => {
        const { command, action, value } = button.dataset;
        if (action === 'link') {
          insertLink();
          return;
        }
        if (!command) return;
        if (command === 'formatBlock') {
          setBlock(value || 'blockquote');
          return;
        }
        run(command);
      });
    });

    const blockSelect = $('rich-block');
    if (blockSelect) {
      blockSelect.addEventListener('change', (event) => {
        setBlock(event.target.value);
        focusEditor();
      });
    }

    const sizeSelect = $('rich-size');
    if (sizeSelect) {
      sizeSelect.addEventListener('change', (event) => {
        const size = Number(event.target.value);
        if (!size) return;
        applyFontSize(size);
        focusEditor();
      });
    }

    document.addEventListener('selectionchange', updateToolbarState);
  }

  function handleError(error) {
    if (error && error.status === 401) {
      closeModal();
      closeSidebar();
      showLogin();
      Gaia.toast('A sessão expirou. Inicie sessão novamente.');
      return;
    }
    Gaia.toast((error && error.message) || 'Ocorreu um erro.');
  }

  /* ------------------------------------------------------------------ */
  /* Login / sessão                                                      */
  /* ------------------------------------------------------------------ */

  function clearAuthErrors() {
    ['login-error', 'register-error'].forEach((id) => {
      const error = $(id);
      if (error) {
        error.hidden = true;
        error.textContent = '';
      }
    });
  }

  function switchAuthMode(mode) {
    const isRegister = mode === 'register';
    $('login-form').hidden = isRegister;
    $('register-form').hidden = !isRegister;
    $('tab-login').classList.toggle('active', !isRegister);
    $('tab-register').classList.toggle('active', isRegister);
    $('tab-login').setAttribute('aria-selected', String(!isRegister));
    $('tab-register').setAttribute('aria-selected', String(isRegister));
    clearAuthErrors();
    window.setTimeout(() => {
      const input = $(isRegister ? 'register-name' : 'login-identifier');
      if (input) input.focus();
    }, 40);
  }

  function renderCurrentUser(user) {
    const mount = $('sidebar-user');
    const welcome = $('welcome-title');
    if (!user) {
      if (mount) {
        mount.hidden = true;
        mount.innerHTML = '';
      }
      if (welcome) welcome.textContent = 'BEM-VINDO';
      return;
    }
    const firstName = String(user.name || '').trim().split(/\s+/)[0] || '';
    if (welcome) welcome.textContent = firstName ? `BEM-VINDO, ${firstName}` : 'BEM-VINDO';
    if (!mount) return;
    mount.hidden = false;
    mount.innerHTML = `<strong>${escape(user.name || '')}</strong><small>${escape(user.email || '')}</small>`;
  }

  function showLogin() {
    $('app-view').hidden = true;
    $('login-view').hidden = false;
    clearAuthErrors();
    const loginForm = $('login-form');
    const registerForm = $('register-form');
    if (loginForm) loginForm.reset();
    if (registerForm) registerForm.reset();
    renderCurrentUser(null);
    switchAuthMode('login');
  }

  async function enterApp(user) {
    renderCurrentUser(user);
    $('login-view').hidden = true;
    $('app-view').hidden = false;
    await Promise.all([loadArticles(), loadSections()]);
    showView('dashboard');
  }

  async function handleLogin(event) {
    event.preventDefault();
    const identifierInput = $('login-identifier');
    const passwordInput = $('login-password');
    const errorEl = $('login-error');
    const button = $('login-submit');
    const identifier = identifierInput.value.trim();
    const password = passwordInput.value;
    errorEl.hidden = true;

    if (!identifier) {
      errorEl.textContent = 'Introduza o seu nome ou email.';
      errorEl.hidden = false;
      identifierInput.focus();
      return;
    }
    if (!password) {
      errorEl.textContent = 'Introduza a palavra-passe.';
      errorEl.hidden = false;
      passwordInput.focus();
      return;
    }

    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'A entrar...';
    try {
      const result = await Gaia.api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password })
      });
      $('login-form').reset();
      await enterApp(result && result.user);
    } catch (error) {
      errorEl.textContent = error.message;
      errorEl.hidden = false;
      passwordInput.select();
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  }

  async function handleRegister(event) {
    event.preventDefault();
    const nameInput = $('register-name');
    const emailInput = $('register-email');
    const passwordInput = $('register-password');
    const errorEl = $('register-error');
    const button = $('register-submit');
    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    errorEl.hidden = true;

    if (name.length < 2) {
      errorEl.textContent = 'Introduza um nome com pelo menos 2 caracteres.';
      errorEl.hidden = false;
      nameInput.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errorEl.textContent = 'Introduza um email válido.';
      errorEl.hidden = false;
      emailInput.focus();
      return;
    }
    if (password.length < 6) {
      errorEl.textContent = 'A palavra-passe deve ter pelo menos 6 caracteres.';
      errorEl.hidden = false;
      passwordInput.focus();
      return;
    }

    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'A criar conta...';
    try {
      const result = await Gaia.api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password })
      });
      $('register-form').reset();
      await enterApp(result && result.user);
      Gaia.toast('Conta criada com sucesso.');
    } catch (error) {
      errorEl.textContent = error.message;
      errorEl.hidden = false;
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  }

  async function handleLogout() {
    try {
      await Gaia.api('/api/auth/logout', { method: 'POST' });
    } catch {
      /* Ignora erros de rede ao terminar sessão. */
    }
    state.articles = [];
    state.sections = [];
    state.editingId = null;
    closeModal();
    closeSidebar();
    showLogin();
    Gaia.toast('Sessão terminada.');
  }

  function togglePasswordVisibility() {
    const input = $('login-password');
    const toggle = $('password-toggle');
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    toggle.innerHTML = showing ? EYE : EYE_OFF;
    const label = showing ? 'Mostrar palavra-passe' : 'Ocultar palavra-passe';
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    input.focus();
  }

  /* ------------------------------------------------------------------ */
  /* Dados                                                               */
  /* ------------------------------------------------------------------ */

  async function loadArticles() {
    try {
      const list = await Gaia.api('/api/admin/articles');
      state.articles = Array.isArray(list) ? list : [];
      renderAll();
    } catch (error) {
      handleError(error);
    }
  }

  async function loadSections() {
    try {
      const list = await Gaia.api('/api/admin/sections');
      state.sections = Array.isArray(list) ? list : [];
      renderSections();
    } catch (error) {
      handleError(error);
    }
  }

  function renderSections() {
    const list = $('sections-list');
    const empty = $('sections-empty');
    const datalist = $('category-list');
    if (datalist) {
      datalist.innerHTML = state.sections
        .map((name) => `<option value="${escape(name)}"></option>`)
        .join('');
    }
    if (!list || !empty) return;

    if (!state.sections.length) {
      list.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    list.innerHTML = state.sections.map((name) => `
      <div class="section-item">
        <span>${escape(name)}</span>
        <button type="button" class="btn btn-outline btn-sm" data-remove-section="${escape(name)}">Remover</button>
      </div>`).join('');
  }

  async function handleAddSection(event) {
    event.preventDefault();
    const input = $('section-name');
    const errorEl = $('section-error');
    const button = $('section-add-btn');
    const name = input.value.trim();
    errorEl.hidden = true;

    if (name.length < 2) {
      errorEl.textContent = 'Introduza um nome de secção com pelo menos 2 caracteres.';
      errorEl.hidden = false;
      input.focus();
      return;
    }

    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'A adicionar...';
    try {
      const result = await Gaia.api('/api/admin/sections', {
        method: 'POST',
        body: JSON.stringify({ name })
      });
      state.sections = Array.isArray(result.sections) ? result.sections : state.sections;
      input.value = '';
      renderSections();
      Gaia.toast('Secção adicionada.');
      input.focus();
    } catch (error) {
      handleError(error);
      errorEl.textContent = error.message;
      errorEl.hidden = false;
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  }

  async function handleRemoveSection(name) {
    try {
      const result = await Gaia.api('/api/admin/sections', {
        method: 'DELETE',
        body: JSON.stringify({ name })
      });
      state.sections = Array.isArray(result.sections) ? result.sections : state.sections;
      renderSections();
      Gaia.toast('Secção removida.');
    } catch (error) {
      handleError(error);
    }
  }

  function sortByUpdated(list) {
    return [...list].sort((a, b) => {
      const dateA = new Date(a.updatedAt || a.createdAt || 0).getTime();
      const dateB = new Date(b.updatedAt || b.createdAt || 0).getTime();
      return dateB - dateA;
    });
  }

  function renderAll() {
    const count = $('side-count');
    if (count) count.textContent = String(state.articles.length);
    renderStats();
    renderRecent();
    renderArticlesTable();
    updateActiveSideLink();
  }

  /* ------------------------------------------------------------------ */
  /* Visão geral                                                         */
  /* ------------------------------------------------------------------ */

  function renderStats() {
    const container = $('stats-grid');
    if (!container) return;

    const total = state.articles.length;
    const published = state.articles.filter((article) => article.status === 'published').length;
    const drafts = state.articles.filter((article) => article.status === 'draft').length;
    const reports = state.articles.filter((article) => article.type === 'reportagem').length;
    const news = total - reports;
    const featured = state.articles.filter((article) => article.featured).length;

    const cards = [
      {
        label: 'Total de conteúdos',
        value: total,
        sub: `${news} ${news === 1 ? 'notícia' : 'notícias'} · ${reports} ${reports === 1 ? 'reportagem' : 'reportagens'}`,
        icon: ICONS.total,
        tone: 'ink'
      },
      {
        label: 'Publicados',
        value: published,
        sub: 'Visíveis no site público',
        icon: ICONS.published,
        tone: 'green'
      },
      {
        label: 'Rascunhos',
        value: drafts,
        sub: 'Ainda não publicados',
        icon: ICONS.draft,
        tone: 'amber'
      },
      {
        label: 'Destaques',
        value: featured,
        sub: 'Em destaque na página inicial',
        icon: ICONS.star,
        tone: 'gold'
      }
    ];

    container.innerHTML = cards.map((card) => `
      <div class="stat-card">
        <span class="stat-icon ${card.tone}">${card.icon}</span>
        <div>
          <span class="stat-label">${card.label}</span>
          <strong>${card.value}</strong>
          <small>${card.sub}</small>
        </div>
      </div>`).join('');
  }

  function rowHtml(article, mode) {
    const id = escape(article.id);
    const title = escape(article.title);
    const author = escape(article.author || 'Redação Raízes do Desporto');
    const category = escape(article.category || '—');
    const type = article.type === 'reportagem' ? 'reportagem' : 'noticia';
    const typeLabel = type === 'reportagem' ? 'Reportagem' : 'Notícia';
    const published = article.status === 'published';
    const statusLabel = published ? 'Publicado' : 'Rascunho';
    const image = escape(article.image || '/images/fallback.svg');
    const dateIso = mode === 'recent'
      ? (article.updatedAt || article.createdAt)
      : (article.publishedAt || article.createdAt || article.updatedAt);
    const dateLabel = Gaia.formatDate(dateIso, 'short');
    const url = Gaia.articleUrl(article.id);
    const videoMeta = article.video ? ' · ▶ vídeo' : '';

    const categoryCell = mode === 'articles' ? `<td>${category}</td>` : '';

    return `
      <tr>
        <td>
          <div class="cell-content">
            <a class="thumb" href="${url}" target="_blank" rel="noopener" aria-label="Abrir ${title}">
              <img src="${image}" alt="" loading="lazy" onerror="this.onerror=null;this.src='/images/fallback.svg'">
            </a>
            <div>
              <a class="row-title" href="${url}" target="_blank" rel="noopener">${title}</a>
              <span class="row-meta">${author} · ${Number(article.views) || 0} visualizações${videoMeta}</span>
            </div>
          </div>
        </td>
        <td><span class="badge badge-${type}">${typeLabel}</span></td>
        ${categoryCell}
        <td><span class="status-pill ${published ? 'status-published' : 'status-draft'}"><i></i>${statusLabel}</span></td>
        <td>${dateLabel}</td>
        <td class="align-right">
          <div class="row-actions">
            <button class="action-btn" type="button" data-action="toggle" data-id="${id}" title="${published ? 'Despublicar' : 'Publicar'}" aria-label="${published ? 'Despublicar' : 'Publicar'}">
              ${published ? ICONS.eyeOff : ICONS.eye}
            </button>
            <button class="action-btn" type="button" data-action="edit" data-id="${id}" title="Editar" aria-label="Editar">
              ${ICONS.edit}
            </button>
            <button class="action-btn action-danger" type="button" data-action="delete" data-id="${id}" title="Eliminar" aria-label="Eliminar">
              ${ICONS.trash}
            </button>
          </div>
        </td>
      </tr>`;
  }

  function renderRecent() {
    const tbody = $('recent-body');
    if (!tbody) return;
    const recent = sortByUpdated(state.articles).slice(0, 5);
    if (!recent.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5">
            <div class="empty-admin">
              <h3>Ainda não há conteúdos</h3>
              <p>Crie a primeira notícia ou reportagem para começar.</p>
            </div>
          </td>
        </tr>`;
      return;
    }
    tbody.innerHTML = recent.map((article) => rowHtml(article, 'recent')).join('');
  }

  /* ------------------------------------------------------------------ */
  /* Lista de conteúdos                                                  */
  /* ------------------------------------------------------------------ */

  function filteredArticles() {
    const query = state.filters.q.trim().toLowerCase();
    return sortByUpdated(state.articles).filter((article) => {
      if (state.filters.type && article.type !== state.filters.type) return false;
      if (state.filters.status && article.status !== state.filters.status) return false;
      if (query) {
        const haystack = [article.title, article.summary, article.author, article.category]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }

  function renderArticlesTable() {
    const tbody = $('articles-body');
    const empty = $('articles-empty');
    const summary = $('articles-summary');
    if (!tbody || !empty) return;

    const list = filteredArticles();
    const total = state.articles.length;
    if (summary) {
      summary.textContent = total
        ? `${list.length} de ${total} ${total === 1 ? 'conteúdo' : 'conteúdos'}`
        : 'Ainda não existem conteúdos criados.';
    }

    if (!list.length) {
      tbody.innerHTML = '';
      empty.hidden = false;
      const emptyTitle = empty.querySelector('h3');
      const emptyText = empty.querySelector('p');
      if (!total) {
        if (emptyTitle) emptyTitle.textContent = 'Ainda não há conteúdos';
        if (emptyText) emptyText.textContent = 'Clique em “Novo conteúdo” para criar a primeira notícia ou reportagem.';
      } else {
        if (emptyTitle) emptyTitle.textContent = 'Nenhum conteúdo encontrado';
        if (emptyText) emptyText.textContent = 'Não há conteúdos que correspondam aos filtros selecionados.';
      }
      return;
    }

    empty.hidden = true;
    tbody.innerHTML = list.map((article) => rowHtml(article, 'articles')).join('');
  }

  async function toggleStatus(id) {
    const article = state.articles.find((item) => item.id === id);
    if (!article) return;
    const nextStatus = article.status === 'published' ? 'draft' : 'published';
    try {
      const updated = await Gaia.api(`/api/admin/articles/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus })
      });
      const index = state.articles.findIndex((item) => item.id === id);
      if (index !== -1) state.articles[index] = updated;
      renderAll();
      Gaia.toast(nextStatus === 'published' ? 'Conteúdo publicado.' : 'Conteúdo despublicado.');
    } catch (error) {
      handleError(error);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Modal de eliminação                                                 */
  /* ------------------------------------------------------------------ */

  function askDelete(id) {
    const article = state.articles.find((item) => item.id === id);
    if (!article) return;
    state.pendingDelete = id;
    $('confirm-title').textContent = 'Eliminar conteúdo?';
    $('confirm-message').textContent = `“${article.title}” será eliminado definitivamente. Esta ação não pode ser revertida.`;
    $('confirm-modal').hidden = false;
    $('confirm-ok').focus();
  }

  function closeModal() {
    const modal = $('confirm-modal');
    if (modal) modal.hidden = true;
    state.pendingDelete = null;
  }

  async function confirmDelete() {
    const id = state.pendingDelete;
    if (!id) return;
    const button = $('confirm-ok');
    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'A eliminar...';
    try {
      await Gaia.api(`/api/admin/articles/${encodeURIComponent(id)}`, { method: 'DELETE' });
      state.articles = state.articles.filter((item) => item.id !== id);
      closeModal();
      renderAll();
      if (state.view === 'editor' && state.editingId === id) {
        state.editingId = null;
        showView('articles');
      }
      Gaia.toast('Conteúdo eliminado.');
    } catch (error) {
      handleError(error);
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Editor                                                              */
  /* ------------------------------------------------------------------ */

  function toDatetimeLocal(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function updateVideoStatus() {
    const status = $('video-status');
    const input = $('f-video');
    if (!status || !input) return;
    const value = input.value.trim();
    if (!value) {
      status.hidden = true;
      status.textContent = '';
      status.classList.remove('warn');
      return;
    }

    let parsed;
    try {
      parsed = new URL(value, window.location.origin);
    } catch {
      parsed = null;
    }

    const host = parsed ? parsed.hostname.replace(/^www\./i, '').replace(/^m\./i, '') : '';
    const pathname = parsed ? parsed.pathname.toLowerCase() : '';
    let label = '';
    let recognized = true;

    if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
      label = 'Vídeo do YouTube detetado.';
    } else if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      label = 'Vídeo do Vimeo detetado.';
    } else if (/\.(mp4|m4v|mov|webm|ogv|ogg)$/.test(pathname)) {
      label = 'Ficheiro de vídeo direto detetado.';
    } else {
      label = 'Link não reconhecido. Use YouTube, Vimeo ou um ficheiro MP4/WebM/OGG.';
      recognized = false;
    }

    status.textContent = label;
    status.classList.toggle('warn', !recognized);
    status.hidden = false;
  }

  function updateCoverPreview() {
    const preview = $('cover-preview');
    const input = $('f-image');
    const removeButton = $('remove-image-btn');
    if (!preview || !input) return;
    const value = input.value.trim();
    if (value) {
      preview.innerHTML = `<img src="${escape(value)}" alt="Pré-visualização da imagem de capa" onerror="this.onerror=null;this.src='/images/fallback.svg'">`;
    } else {
      preview.innerHTML = '<span>Sem imagem selecionada</span>';
    }
    if (removeButton) removeButton.hidden = !value;
  }

  function showEditorError(message) {
    const box = $('editor-error');
    if (!box) return;
    box.textContent = message;
    box.hidden = false;
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function resetEditorForm() {
    $('editor-form').reset();
    $('f-author').value = 'Redação Raízes do Desporto';
    $('f-type').value = 'noticia';
    $('f-status').value = 'draft';
    $('f-published').value = '';
    $('f-featured').checked = false;
    $('f-image').value = '';
    $('f-video').value = '';
    setEditorContent('');
    $('title-count').textContent = '0';
    $('upload-status').textContent = '';
    $('editor-error').hidden = true;
    $('editor-error').textContent = '';
    $('delete-edit-btn').hidden = true;
    $('live-link').hidden = true;
    updateCoverPreview();
    updateVideoStatus();
  }

  function openEditor(id) {
    resetEditorForm();
    state.editingId = id || null;

    if (id) {
      const article = state.articles.find((item) => item.id === id);
      if (!article) {
        Gaia.toast('Conteúdo não encontrado.');
        return;
      }
      $('f-title').value = article.title || '';
      $('f-summary').value = article.summary || '';
      setEditorContent(article.content || '');
      $('f-type').value = article.type || 'noticia';
      $('f-category').value = article.category || '';
      $('f-status').value = article.status || 'draft';
      $('f-published').value = toDatetimeLocal(article.publishedAt);
      $('f-featured').checked = Boolean(article.featured);
      $('f-image').value = article.image || '';
      $('f-video').value = article.video || '';
      $('f-author').value = article.author || 'Redação Raízes do Desporto';
      $('title-count').textContent = String((article.title || '').length);
      $('editor-heading').textContent = 'Editar conteúdo';
      $('editor-subheading').textContent = article.status === 'published'
        ? 'Este conteúdo está publicado no site.'
        : 'Este conteúdo está guardado como rascunho.';
      $('save-btn').textContent = 'Guardar alterações';
      $('delete-edit-btn').hidden = false;
      $('live-link').hidden = false;
      $('live-link').href = Gaia.articleUrl(article.id);
      updateCoverPreview();
      updateVideoStatus();
    } else {
      $('editor-heading').textContent = 'Novo conteúdo';
      $('editor-subheading').textContent = 'Preencha os dados e publique quando estiver pronto.';
      $('save-btn').textContent = 'Guardar conteúdo';
    }

    showView('editor');
    if (!id && window.innerWidth > 860) {
      window.setTimeout(() => $('f-title').focus(), 60);
    }
  }

  async function uploadCover(file) {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      Gaia.toast('Formato não suportado. Utilize JPG, PNG, WEBP ou GIF.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      Gaia.toast('A imagem excede o limite de 4 MB.');
      return;
    }

    const status = $('upload-status');
    const button = $('upload-btn');
    status.textContent = 'A carregar imagem...';
    button.disabled = true;
    try {
      const result = await Gaia.api('/api/admin/upload', {
        method: 'POST',
        headers: { 'Content-Type': file.type },
        body: file
      });
      $('f-image').value = result.url;
      updateCoverPreview();
      status.textContent = 'Imagem carregada.';
      Gaia.toast('Imagem carregada com sucesso.');
      window.setTimeout(() => {
        if (status.textContent === 'Imagem carregada.') status.textContent = '';
      }, 2600);
    } catch (error) {
      status.textContent = '';
      handleError(error);
    } finally {
      button.disabled = false;
      $('cover-file').value = '';
    }
  }

  async function saveEditor(event) {
    if (event) event.preventDefault();
    const errorBox = $('editor-error');
    errorBox.hidden = true;

    const title = $('f-title').value.trim();
    const editor = getEditor();
    const content = getEditorHtml();
    const plainContent = editor ? editor.textContent.replace(/\u00a0/g, ' ').trim() : '';
    if (title.length < 3) {
      showEditorError('O título deve ter pelo menos 3 caracteres.');
      $('f-title').focus();
      return;
    }
    if (plainContent.length < 10) {
      showEditorError('O conteúdo deve ter pelo menos 10 caracteres.');
      if (editor) editor.focus();
      return;
    }

    const publishedInput = $('f-published').value;
    const payload = {
      title,
      summary: $('f-summary').value.trim(),
      content,
      type: $('f-type').value,
      category: $('f-category').value.trim(),
      author: $('f-author').value.trim() || 'Redação Raízes do Desporto',
      status: $('f-status').value,
      featured: $('f-featured').checked,
      image: $('f-image').value.trim(),
      video: $('f-video').value.trim(),
      publishedAt: publishedInput ? new Date(publishedInput).toISOString() : null
    };

    const button = $('save-btn');
    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'A guardar...';

    try {
      const saved = state.editingId
        ? await Gaia.api(`/api/admin/articles/${encodeURIComponent(state.editingId)}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
          })
        : await Gaia.api('/api/admin/articles', {
            method: 'POST',
            body: JSON.stringify(payload)
          });

      const index = state.articles.findIndex((item) => item.id === saved.id);
      if (index === -1) state.articles.unshift(saved);
      else state.articles[index] = saved;

      state.editingId = null;
      renderAll();
      Gaia.toast(saved.status === 'published' ? 'Conteúdo publicado com sucesso.' : 'Rascunho guardado com sucesso.');
      showView('articles');
    } catch (error) {
      if (error.status === 401) {
        handleError(error);
        return;
      }
      showEditorError(error.message);
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Navegação                                                           */
  /* ------------------------------------------------------------------ */

  function updateActiveSideLink() {
    document.querySelectorAll('.sidebar-nav .side-link').forEach((link) => {
      link.classList.remove('active');
      if (state.view === 'dashboard' && link.dataset.view === 'dashboard') {
        link.classList.add('active');
      } else if (state.view === 'editor' && link.dataset.view === 'new') {
        link.classList.add('active');
      } else if (state.view === 'sections' && link.dataset.view === 'sections') {
        link.classList.add('active');
      } else if (state.view === 'articles' && link.dataset.view === 'articles') {
        const linkType = link.dataset.filterType || '';
        if (linkType === (state.filters.type || '')) link.classList.add('active');
      }
    });
  }

  function showView(view) {
    state.view = view;
    document.querySelectorAll('.view').forEach((section) => {
      section.hidden = true;
    });
    if (view === 'dashboard') {
      $('view-dashboard').hidden = false;
      $('topbar-title').textContent = 'Visão geral';
      $('topbar-eyebrow').textContent = 'Painel Editorial';
    } else if (view === 'articles') {
      $('view-articles').hidden = false;
      renderArticlesTable();
      $('topbar-title').textContent = 'Conteúdos';
      $('topbar-eyebrow').textContent = 'Gestão editorial';
    } else if (view === 'sections') {
      $('view-sections').hidden = false;
      renderSections();
      $('topbar-title').textContent = 'Secções';
      $('topbar-eyebrow').textContent = 'Organização';
    } else if (view === 'editor') {
      $('view-editor').hidden = false;
      $('topbar-title').textContent = state.editingId ? 'Editar conteúdo' : 'Novo conteúdo';
      $('topbar-eyebrow').textContent = 'Editor';
    }
    updateActiveSideLink();
    closeSidebar();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function openSidebar() {
    $('sidebar').classList.add('open');
    $('sidebar-backdrop').classList.add('open');
  }

  function closeSidebar() {
    $('sidebar').classList.remove('open');
    $('sidebar-backdrop').classList.remove('open');
  }

  /* ------------------------------------------------------------------ */
  /* Eventos                                                             */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    setupRichEditor();

    $('login-form').addEventListener('submit', handleLogin);
    $('register-form').addEventListener('submit', handleRegister);
    document.querySelectorAll('.auth-tab').forEach((tab) => {
      tab.addEventListener('click', () => switchAuthMode(tab.dataset.authMode));
    });
    $('password-toggle').addEventListener('click', togglePasswordVisibility);
    $('logout-btn').addEventListener('click', handleLogout);

    $('mobile-menu-btn').addEventListener('click', openSidebar);
    $('sidebar-close').addEventListener('click', closeSidebar);
    $('sidebar-backdrop').addEventListener('click', closeSidebar);

    document.querySelectorAll('.sidebar-nav .side-link[data-view]').forEach((link) => {
      link.addEventListener('click', () => {
        const view = link.dataset.view;
        if (view === 'articles') {
          const filterType = link.dataset.filterType;
          if (filterType !== undefined) {
            state.filters.type = filterType;
            $('admin-filter-type').value = filterType;
          } else {
            state.filters.type = '';
            $('admin-filter-type').value = '';
          }
          renderArticlesTable();
          showView('articles');
        } else if (view === 'new') {
          openEditor(null);
        } else {
          showView(view);
        }
      });
    });

    document.querySelectorAll('[data-goto]').forEach((button) => {
      button.addEventListener('click', () => {
        const target = button.dataset.goto;
        if (target === 'new') openEditor(null);
        else showView(target);
      });
    });

    $('new-article-btn').addEventListener('click', () => openEditor(null));
    $('articles-new-btn').addEventListener('click', () => openEditor(null));

    const handleRowClick = (event) => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      const { action, id } = button.dataset;
      if (action === 'edit') openEditor(id);
      else if (action === 'delete') askDelete(id);
      else if (action === 'toggle') toggleStatus(id);
    };
    $('recent-body').addEventListener('click', handleRowClick);
    $('articles-body').addEventListener('click', handleRowClick);

    $('admin-search').addEventListener('input', (event) => {
      state.filters.q = event.target.value;
      renderArticlesTable();
    });
    $('admin-filter-type').addEventListener('change', (event) => {
      state.filters.type = event.target.value;
      renderArticlesTable();
      updateActiveSideLink();
    });
    $('admin-filter-status').addEventListener('change', (event) => {
      state.filters.status = event.target.value;
      renderArticlesTable();
    });

    $('editor-form').addEventListener('submit', saveEditor);
    $('cancel-edit-btn').addEventListener('click', () => {
      state.editingId = null;
      showView('articles');
    });
    $('delete-edit-btn').addEventListener('click', () => {
      if (state.editingId) askDelete(state.editingId);
    });

    $('section-form').addEventListener('submit', handleAddSection);
    $('sections-list').addEventListener('click', (event) => {
      const button = event.target.closest('[data-remove-section]');
      if (button) handleRemoveSection(button.dataset.removeSection);
    });

    $('f-title').addEventListener('input', (event) => {
      $('title-count').textContent = String(event.target.value.length);
    });
    $('f-image').addEventListener('input', updateCoverPreview);
    $('f-video').addEventListener('input', updateVideoStatus);
    $('remove-image-btn').addEventListener('click', () => {
      $('f-image').value = '';
      $('cover-file').value = '';
      updateCoverPreview();
    });
    $('upload-btn').addEventListener('click', () => $('cover-file').click());
    $('cover-file').addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      if (file) uploadCover(file);
    });

    $('confirm-cancel').addEventListener('click', closeModal);
    $('confirm-ok').addEventListener('click', confirmDelete);
    $('confirm-modal').addEventListener('click', (event) => {
      if (event.target === $('confirm-modal')) closeModal();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (!$('confirm-modal').hidden) closeModal();
        closeSidebar();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        if (!$('app-view').hidden && state.view === 'editor') {
          event.preventDefault();
          $('editor-form').requestSubmit();
        }
      }
    });
  }

  async function init() {
    bindEvents();
    try {
      const session = await Gaia.api('/api/auth/me');
      if (session.authenticated) {
        renderCurrentUser(session.user);
        $('login-view').hidden = true;
        $('app-view').hidden = false;
        await Promise.all([loadArticles(), loadSections()]);
        showView('dashboard');
      } else {
        showLogin();
      }
    } catch {
      showLogin();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
