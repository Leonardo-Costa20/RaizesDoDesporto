'use strict';

(function () {
  const Gaia = (window.Gaia = window.Gaia || {});

  const MONTHS_LONG = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
  ];
  const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

  Gaia.escapeHtml = function (value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  };

  const ALLOWED_TAGS = new Set([
    'p', 'div', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del',
    'h2', 'h3', 'h4', 'blockquote', 'ul', 'ol', 'li', 'a', 'span', 'sub',
    'sup', 'code', 'pre', 'hr'
  ]);
  const BLOCKED_TAGS = new Set([
    'script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template',
    'noscript', 'head', 'title', 'meta', 'link', 'form', 'input', 'button',
    'textarea', 'select', 'option', 'canvas', 'audio', 'video', 'source'
  ]);
  const FONT_SIZE_KEYWORDS = new Set([
    'xx-small', 'x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large'
  ]);

  function sanitizeInlineStyle(value) {
    const kept = [];
    String(value || '').split(';').forEach((declaration) => {
      const index = declaration.indexOf(':');
      if (index === -1) return;
      const property = declaration.slice(0, index).trim().toLowerCase();
      const propertyValue = declaration.slice(index + 1).trim().toLowerCase();
      if (property === 'text-align' && ['left', 'center', 'right', 'justify'].includes(propertyValue)) {
        kept.push(`text-align: ${propertyValue}`);
      } else if (property === 'font-size') {
        const match = propertyValue.match(/^(\d{1,2}(?:\.\d+)?)px$/);
        if (match && Number(match[1]) >= 10 && Number(match[1]) <= 72) {
          kept.push(`font-size: ${match[1]}px`);
        } else if (FONT_SIZE_KEYWORDS.has(propertyValue)) {
          kept.push(`font-size: ${propertyValue}`);
        }
      }
    });
    return kept.join('; ');
  }

  function safeHref(value) {
    const href = String(value || '').trim().replace(/[\u0000-\u001f\u007f]+/g, '');
    if (!href) return '';
    if (/^(https?:|mailto:)/i.test(href)) return href;
    if (/^(\/(?!\/)|#|\?)/.test(href)) return href;
    return '';
  }

  Gaia.sanitizeHtml = function (html) {
    const template = document.createElement('template');
    template.innerHTML = String(html || '');

    const walk = (parent) => {
      Array.from(parent.childNodes).forEach((node) => {
        if (node.nodeType === 8) {
          node.remove();
          return;
        }
        if (node.nodeType !== 1) return;
        const tag = node.tagName.toLowerCase();

        if (BLOCKED_TAGS.has(tag)) {
          node.remove();
          return;
        }

        if (!ALLOWED_TAGS.has(tag)) {
          walk(node);
          const fragment = document.createDocumentFragment();
          while (node.firstChild) fragment.appendChild(node.firstChild);
          node.replaceWith(fragment);
          return;
        }

        const href = tag === 'a' ? safeHref(node.getAttribute('href')) : '';
        let style = sanitizeInlineStyle(node.getAttribute('style'));
        const align = (node.getAttribute('align') || '').toLowerCase();
        if (['left', 'center', 'right', 'justify'].includes(align) && !/text-align/i.test(style)) {
          style = style ? `text-align: ${align}; ${style}` : `text-align: ${align}`;
        }

        Array.from(node.attributes).forEach((attribute) => node.removeAttribute(attribute.name));

        if (tag === 'a' && href) {
          node.setAttribute('href', href);
          if (/^https?:/i.test(href)) {
            node.setAttribute('target', '_blank');
            node.setAttribute('rel', 'noopener noreferrer');
          }
        }
        if (style) node.setAttribute('style', style);

        walk(node);
      });
    };

    walk(template.content);
    return template.innerHTML;
  };

  Gaia.formatDate = function (iso, style = 'long') {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const day = date.getDate();
    const month = date.getMonth();
    const year = date.getFullYear();
    if (style === 'short') {
      return `${String(day).padStart(2, '0')} ${MONTHS_SHORT[month]} ${year}`;
    }
    return `${day} de ${MONTHS_LONG[month]} de ${year}`;
  };

  Gaia.formatToday = function () {
    const now = new Date();
    const weekday = WEEKDAYS[now.getDay()];
    return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${now.getDate()} de ${MONTHS_LONG[now.getMonth()]} de ${now.getFullYear()}`;
  };

  Gaia.typeLabel = function (type) {
    return type === 'reportagem' ? 'Reportagem' : 'Notícia';
  };

  Gaia.articleUrl = function (id) {
    return `/noticia/${encodeURIComponent(id)}`;
  };

  Gaia.readingTime = function (content) {
    const text = String(content || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ');
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words / 190));
  };

  Gaia.initials = function (name) {
    const parts = String(name || 'R').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'R';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  Gaia.api = async function (url, options = {}) {
    const config = { ...options, headers: { ...(options.headers || {}) } };
    if (config.body && typeof config.body === 'string' && !config.headers['Content-Type']) {
      config.headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(url, config);
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      const error = new Error((data && data.error) || 'Ocorreu um erro. Tente novamente.');
      error.status = response.status;
      throw error;
    }
    return data;
  };

  Gaia.toast = function (message) {
    let toast = document.querySelector('.toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('visible');
    window.clearTimeout(toast._timer);
    toast._timer = window.setTimeout(() => toast.classList.remove('visible'), 3200);
  };

  Gaia.cover = function (article) {
    const fallback = '/images/fallback.svg';
    const src = article && article.image ? article.image : fallback;
    return `<img src="${Gaia.escapeHtml(src)}" alt="${Gaia.escapeHtml(article ? article.title : '')}" loading="lazy" onerror="this.onerror=null;this.src='${fallback}'">`;
  };

  Gaia.badge = function (type) {
    const safe = type === 'reportagem' ? 'reportagem' : 'noticia';
    return `<span class="badge badge-${safe}">${Gaia.typeLabel(safe)}</span>`;
  };

  Gaia.videoFlag = function (article) {
    return article && article.video ? '<span class="video-flag">▶ Vídeo</span>' : '';
  };

  Gaia.renderCard = function (article) {
    const url = Gaia.articleUrl(article.id);
    const title = Gaia.escapeHtml(article.title);
    const summary = Gaia.escapeHtml(article.summary || '');
    const author = Gaia.escapeHtml(article.author || 'Redação Raízes do Desporto');
    const category = article.category ? Gaia.escapeHtml(article.category) : '';
    const dateIso = article.publishedAt || article.createdAt;
    const dateLabel = Gaia.formatDate(dateIso, 'short');

    return `
      <article class="card">
        <a class="card-media" href="${url}" aria-label="${title}">
          ${Gaia.cover(article)}
          ${Gaia.badge(article.type)}
          ${Gaia.videoFlag(article)}
        </a>
        <div class="card-body">
          <div class="card-meta">
            ${category ? `<span class="card-category">${category}</span>` : ''}
            <span class="sep"></span>
            <time datetime="${Gaia.escapeHtml(dateIso || '')}">${dateLabel}</time>
            <span class="sep"></span>
            <span>${article.readingTime || Gaia.readingTime(article.content)} min</span>
          </div>
          <h3><a href="${url}">${title}</a></h3>
          ${summary ? `<p>${summary}</p>` : ''}
          <div class="card-footer">
            <span>Por ${author}</span>
            <a class="read-more" href="${url}">
              Ler mais
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
            </a>
          </div>
        </div>
      </article>`;
  };

  const icons = {
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
  };

  Gaia.renderHeader = function () {
    const mount = document.getElementById('site-header');
    if (!mount) return;

    const page = document.body.dataset.page || 'home';
    const params = new URLSearchParams(window.location.search);
    const tipo = params.get('tipo');
    let active = 'inicio';
    if (page === 'article') active = 'article';
    else if (tipo === 'noticia') active = 'noticias';
    else if (tipo === 'reportagem') active = 'reportagens';

    mount.innerHTML = `
      <div class="topbar">
        <div class="container topbar-inner">
          <span>${Gaia.formatToday()}</span>
          <span class="topbar-tag">Edição digital · Raízes do Desporto</span>
        </div>
      </div>
      <header class="site-header" id="site-header-el">
        <div class="container header-inner">
          <a href="/" class="brand" aria-label="Raízes do Desporto — Página inicial">
            <img src="/images/logo.png" alt="Raízes do Desporto" class="brand-logo">
            <span class="brand-text">
              <span class="brand-tag">Notícias &amp; Reportagens</span>
            </span>
          </a>
          <nav class="main-nav" id="main-nav" aria-label="Navegação principal">
            <a href="/" class="nav-link ${active === 'inicio' ? 'active' : ''}">Início</a>
            <a href="/?tipo=noticia#ultimas" class="nav-link ${active === 'noticias' ? 'active' : ''}">Notícias</a>
            <a href="/?tipo=reportagem#ultimas" class="nav-link ${active === 'reportagens' ? 'active' : ''}">Reportagens</a>
            <a href="/#sobre" class="nav-link">Sobre</a>
            <a href="/admin" class="nav-link nav-admin">Admin</a>
          </nav>
          <div class="header-actions">
            <button class="icon-btn" id="search-toggle" type="button" aria-label="Pesquisar" aria-expanded="false">${icons.search}</button>
            <button class="icon-btn menu-toggle" id="menu-toggle" type="button" aria-label="Abrir menu" aria-expanded="false">${icons.menu}</button>
          </div>
        </div>
        <div class="search-panel" id="search-panel" hidden>
          <form class="container search-form" id="search-form" role="search">
            ${icons.search}
            <input type="search" id="search-input" name="q" placeholder="Pesquisar notícias e reportagens..." autocomplete="off" aria-label="Pesquisar">
            <button type="submit" class="btn btn-dark btn-sm">Pesquisar</button>
          </form>
        </div>
      </header>`;

    const header = document.getElementById('site-header-el');
    const nav = document.getElementById('main-nav');
    const menuToggle = document.getElementById('menu-toggle');
    const searchToggle = document.getElementById('search-toggle');
    const searchPanel = document.getElementById('search-panel');
    const searchInput = document.getElementById('search-input');
    const searchForm = document.getElementById('search-form');

    menuToggle.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      menuToggle.setAttribute('aria-expanded', String(open));
      menuToggle.innerHTML = open ? icons.close : icons.menu;
    });

    nav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        nav.classList.remove('open');
        menuToggle.setAttribute('aria-expanded', 'false');
        menuToggle.innerHTML = icons.menu;
      });
    });

    searchToggle.addEventListener('click', () => {
      const opening = searchPanel.hidden;
      searchPanel.hidden = !opening;
      searchToggle.setAttribute('aria-expanded', String(opening));
      if (opening) {
        window.setTimeout(() => searchInput.focus(), 30);
      }
    });

    searchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const query = searchInput.value.trim();
      const destination = query ? `/?q=${encodeURIComponent(query)}#ultimas` : '/#ultimas';
      window.location.href = destination;
    });

    const onScroll = () => {
      header.classList.toggle('scrolled', window.scrollY > 12);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    window.addEventListener('resize', () => {
      if (window.innerWidth > 900 && nav.classList.contains('open')) {
        nav.classList.remove('open');
        menuToggle.setAttribute('aria-expanded', 'false');
        menuToggle.innerHTML = icons.menu;
      }
    });
  };

  Gaia.renderFooter = function () {
    const mount = document.getElementById('site-footer');
    if (!mount) return;
    const year = new Date().getFullYear();

    mount.innerHTML = `
      <footer class="site-footer">
        <div class="container footer-grid">
          <div class="footer-brand">
            <a href="/" class="brand" aria-label="Raízes do Desporto — Página inicial">
              <img src="/images/logo-white.png" alt="Raízes do Desporto" class="brand-logo">
            </a>
            <p>Notícias, reportagens e histórias do desporto. Toda a atualidade desportiva, todos os dias.</p>
          </div>
          <div class="footer-col" id="footer-sections-col" hidden>
            <h4>Secções</h4>
            <ul id="footer-sections"></ul>
          </div>
          <div class="footer-col">
            <h4>Portal</h4>
            <ul>
              <li><a href="/">Início</a></li>
              <li><a href="/?tipo=noticia#ultimas">Notícias</a></li>
              <li><a href="/?tipo=reportagem#ultimas">Reportagens</a></li>
              <li><a href="/#sobre">Sobre nós</a></li>
            </ul>
          </div>
          <div class="footer-col">
            <h4>Contactos</h4>
            <ul>
              <li><a href="mailto:redacao@raizesdodesporto.pt">redacao@raizesdodesporto.pt</a></li>
              <li><a href="mailto:publicidade@raizesdodesporto.pt">publicidade@raizesdodesporto.pt</a></li>
              <li><a href="/admin">Área de Administração</a></li>
            </ul>
          </div>
        </div>
        <div class="container footer-bottom">
          <span>© ${year} Raízes do Desporto. Todos os direitos reservados.</span>
          <span>Projeto editorial independente</span>
          <a class="footer-admin-link" href="/admin">Acesso reservado à redação</a>
        </div>
      </footer>`;

    const sectionsCol = document.getElementById('footer-sections-col');
    const sectionsList = document.getElementById('footer-sections');
    if (sectionsCol && sectionsList) {
      Gaia.api('/api/sections').then((sections) => {
        const list = Array.isArray(sections) ? sections : [];
        if (!list.length) return;
        sectionsList.innerHTML = list.map((name) => `
          <li><a href="/?category=${encodeURIComponent(name)}#ultimas">${Gaia.escapeHtml(name)}</a></li>`).join('');
        sectionsCol.hidden = false;
      }).catch(() => {});
    }
  };

  Gaia.initLayout = function () {
    Gaia.renderHeader();
    Gaia.renderFooter();
  };

  document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('site-header') || document.getElementById('site-footer')) {
      Gaia.initLayout();
    }
  });
})();
