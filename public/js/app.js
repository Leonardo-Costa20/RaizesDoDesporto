'use strict';

(function () {
  const state = {
    articles: [],
    type: '',
    category: '',
    query: ''
  };

  function readInitialFilters() {
    const params = new URLSearchParams(window.location.search);
    const tipo = params.get('tipo');
    if (tipo === 'noticia' || tipo === 'reportagem') state.type = tipo;
    state.category = params.get('category') || '';
    state.query = params.get('q') || '';
  }

  function syncUrl() {
    const params = new URLSearchParams();
    if (state.type) params.set('tipo', state.type);
    if (state.category) params.set('category', state.category);
    if (state.query) params.set('q', state.query);
    const queryString = params.toString();
    const next = `${window.location.pathname}${queryString ? `?${queryString}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', next);
  }

  function heroBadge(type) {
    return window.Gaia.badge(type);
  }

  function renderHero() {
    const grid = document.getElementById('hero-grid');
    if (!grid) return;

    if (!state.articles.length) {
      grid.classList.add('single');
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <h3>Ainda não há conteúdos publicados</h3>
          <p>Assim que a redação publicar a primeira notícia, ela aparecerá aqui.</p>
        </div>`;
      return;
    }

    const featured = state.articles.filter((article) => article.featured);
    const selected = [...featured];
    for (const article of state.articles) {
      if (selected.length >= 3) break;
      if (!selected.includes(article)) selected.push(article);
    }

    const main = selected[0];
    const side = selected.slice(1, 3);
    const mainUrl = window.Gaia.articleUrl(main.id);
    const mainDate = window.Gaia.formatDate(main.publishedAt || main.createdAt);
    const reading = window.Gaia.readingTime(main.summary);

    grid.classList.toggle('single', side.length === 0);
    grid.innerHTML = `
      <article class="hero-main">
        ${window.Gaia.cover(main)}
        ${window.Gaia.videoFlag(main)}
        <div class="hero-main-content">
          <div class="hero-badges">
            ${heroBadge(main.type)}
            <span class="badge badge-ghost">${window.Gaia.escapeHtml(main.category || 'Geral')}</span>
          </div>
          <h1><a href="${mainUrl}">${window.Gaia.escapeHtml(main.title)}</a></h1>
          ${main.summary ? `<p>${window.Gaia.escapeHtml(main.summary)}</p>` : ''}
          <div class="hero-meta">
            <strong>${window.Gaia.escapeHtml(main.author || 'Redação GaiaCity')}</strong>
            <span class="dot"></span>
            <time datetime="${window.Gaia.escapeHtml(main.publishedAt || main.createdAt || '')}">${mainDate}</time>
            <span class="dot"></span>
            <span>${reading} min de leitura</span>
            <a class="hero-read" href="${mainUrl}">Ler história →</a>
          </div>
        </div>
      </article>
      <div class="hero-side">
        ${side.map((article) => {
          const url = window.Gaia.articleUrl(article.id);
          return `
            <article class="hero-card">
              ${window.Gaia.cover(article)}
              ${window.Gaia.videoFlag(article)}
              <div class="hero-card-content">
                <div class="hero-badges">
                  ${heroBadge(article.type)}
                </div>
                <h2><a href="${url}">${window.Gaia.escapeHtml(article.title)}</a></h2>
                <div class="hero-meta">
                  <strong>${window.Gaia.escapeHtml(article.author || 'Redação GaiaCity')}</strong>
                  <span class="dot"></span>
                  <time datetime="${window.Gaia.escapeHtml(article.publishedAt || article.createdAt || '')}">${window.Gaia.formatDate(article.publishedAt || article.createdAt, 'short')}</time>
                </div>
              </div>
            </article>`;
        }).join('')}
      </div>`;
  }

  function renderTicker() {
    const ticker = document.getElementById('ticker');
    if (!ticker) return;
    if (!state.articles.length) {
      ticker.hidden = true;
      return;
    }

    const items = state.articles.slice(0, 6).map((article) => {
      const url = window.Gaia.articleUrl(article.id);
      return `<a class="ticker-item" href="${url}">${window.Gaia.escapeHtml(article.title)}</a>`;
    }).join('');

    ticker.hidden = false;
    ticker.innerHTML = `
      <span class="ticker-label">Última hora</span>
      <div class="ticker-viewport">
        <div class="ticker-track">
          <div class="ticker-group">${items}</div>
          <div class="ticker-group" aria-hidden="true">${items}</div>
        </div>
      </div>`;
  }

  function renderCategoryChips() {
    const container = document.getElementById('category-chips');
    if (!container) return;

    const categories = [...new Set(state.articles.map((article) => article.category).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'pt'));

    if (state.category && !categories.includes(state.category)) {
      categories.unshift(state.category);
    }

    const all = [{ label: 'Todas', value: '' }, ...categories.map((category) => ({ label: category, value: category }))];
    container.innerHTML = all.map((item) => `
      <button class="chip ${state.category === item.value ? 'active' : ''}" type="button" data-category="${window.Gaia.escapeHtml(item.value)}">
        ${window.Gaia.escapeHtml(item.label)}
      </button>`).join('');

    container.querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        state.category = chip.dataset.category || '';
        renderCategoryChips();
        renderLatest();
        syncUrl();
      });
    });
  }

  function filteredArticles() {
    const query = state.query.trim().toLowerCase();
    return state.articles.filter((article) => {
      if (state.type && article.type !== state.type) return false;
      if (state.category && article.category !== state.category) return false;
      if (query) {
        const haystack = [article.title, article.summary, article.category, article.author]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }

  function renderLatest() {
    const grid = document.getElementById('articles-grid');
    const empty = document.getElementById('empty-state');
    const count = document.getElementById('result-count');
    if (!grid || !empty) return;

    const list = filteredArticles();
    grid.innerHTML = list.map(window.Gaia.renderCard).join('');

    if (count) {
      const total = state.articles.length;
      count.textContent = list.length === total
        ? `${total} ${total === 1 ? 'conteúdo publicado' : 'conteúdos publicados'}`
        : `A mostrar ${list.length} de ${total} ${total === 1 ? 'conteúdo' : 'conteúdos'}`;
    }

    if (!list.length) {
      grid.innerHTML = '';
      empty.hidden = false;
      empty.innerHTML = `
        <h3>Nenhum conteúdo encontrado</h3>
        <p>Não há resultados para os filtros selecionados. Experimente outra pesquisa ou limpe os filtros.</p>
        <button class="btn btn-dark btn-sm" type="button" id="clear-filters" style="margin-top:18px;">Limpar filtros</button>`;
      const clear = document.getElementById('clear-filters');
      clear.addEventListener('click', () => {
        state.type = '';
        state.category = '';
        state.query = '';
        const search = document.getElementById('filter-search');
        if (search) search.value = '';
        syncTabs();
        renderCategoryChips();
        renderLatest();
        syncUrl();
      });
    } else {
      empty.hidden = true;
      empty.innerHTML = '';
    }
  }

  function renderReports() {
    const section = document.getElementById('reportagens');
    const grid = document.getElementById('reports-grid');
    if (!section || !grid) return;

    const reports = state.articles.filter((article) => article.type === 'reportagem');
    if (!reports.length) {
      section.hidden = true;
      return;
    }

    section.hidden = false;
    grid.classList.toggle('single', reports.length === 1);
    grid.innerHTML = reports.slice(0, 2).map((article) => {
      const url = window.Gaia.articleUrl(article.id);
      const date = window.Gaia.formatDate(article.publishedAt || article.createdAt, 'short');
      return `
        <article class="report-card">
          <a class="report-card-media" href="${url}" aria-label="${window.Gaia.escapeHtml(article.title)}">
            ${window.Gaia.cover(article)}
            ${window.Gaia.videoFlag(article)}
          </a>
          <div class="report-card-body">
            <span class="badge badge-reportagem">Reportagem</span>
            <h3><a href="${url}">${window.Gaia.escapeHtml(article.title)}</a></h3>
            ${article.summary ? `<p>${window.Gaia.escapeHtml(article.summary)}</p>` : ''}
            <div class="card-meta">
              <span>${window.Gaia.escapeHtml(article.author || 'Redação GaiaCity')}</span>
              <span class="sep"></span>
              <time datetime="${window.Gaia.escapeHtml(article.publishedAt || article.createdAt || '')}">${date}</time>
            </div>
          </div>
        </article>`;
    }).join('');
  }

  function updateStats() {
    const total = document.getElementById('stat-articles');
    const reports = document.getElementById('stat-reports');
    if (total) total.textContent = String(state.articles.length);
    if (reports) reports.textContent = String(state.articles.filter((article) => article.type === 'reportagem').length);
  }

  function syncTabs() {
    document.querySelectorAll('.tabs .tab').forEach((tab) => {
      const active = (tab.dataset.type || '') === state.type;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });
  }

  function setupEvents() {
    document.querySelectorAll('.tabs .tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.type = tab.dataset.type || '';
        syncTabs();
        renderLatest();
        syncUrl();
      });
    });

    const search = document.getElementById('filter-search');
    if (search) {
      search.value = state.query;
      let timer = null;
      search.addEventListener('input', () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          state.query = search.value.trim();
          renderLatest();
          syncUrl();
        }, 140);
      });
    }

    const newsletter = document.getElementById('newsletter-form');
    if (newsletter) {
      newsletter.addEventListener('submit', (event) => {
        event.preventDefault();
        const email = newsletter.querySelector('input').value.trim();
        if (!email) return;
        newsletter.reset();
        window.Gaia.toast('Subscrição registada. Obrigado!');
      });
    }
  }

  function showLoadError(message) {
    const grid = document.getElementById('hero-grid');
    if (grid) {
      grid.classList.add('single');
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <h3>Não foi possível carregar as notícias</h3>
          <p>${window.Gaia.escapeHtml(message)}</p>
          <button class="btn btn-dark btn-sm" type="button" id="retry-load" style="margin-top:18px;">Tentar novamente</button>
        </div>`;
      const retry = document.getElementById('retry-load');
      if (retry) retry.addEventListener('click', load);
    }
  }

  async function load() {
    try {
      const articles = await window.Gaia.api('/api/articles');
      state.articles = Array.isArray(articles) ? articles : [];
      renderHero();
      renderTicker();
      renderCategoryChips();
      renderLatest();
      renderReports();
      updateStats();
    } catch (error) {
      showLoadError(error.message);
    }
  }

  function init() {
    readInitialFilters();
    syncTabs();
    setupEvents();
    load();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
