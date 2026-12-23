'use strict';

(function () {
  const escape = window.Gaia.escapeHtml;

  function getArticleId() {
    const match = window.location.pathname.match(/^\/noticia\/([^/]+)\/?$/);
    if (match) return decodeURIComponent(match[1]);
    return new URLSearchParams(window.location.search).get('id');
  }

  function renderContent(text) {
    const raw = String(text || '');
    if (/<\/?[a-z][a-z0-9]*\b[^>]*>/i.test(raw)) {
      return `<div class="article-rich">${window.Gaia.sanitizeHtml(raw)}</div>`;
    }

    const blocks = raw
      .replace(/\r\n/g, '\n')
      .split(/\n{2,}/)
      .map((block) => block.trim())
      .filter(Boolean);

    return blocks.map((block) => {
      if (block.startsWith('## ')) {
        return `<h2>${escape(block.slice(3).trim())}</h2>`;
      }
      if (block.startsWith('### ')) {
        return `<h2>${escape(block.slice(4).trim())}</h2>`;
      }
      if (block.startsWith('> ')) {
        return `<blockquote>${escape(block.replace(/^> ?/gm, ''))}</blockquote>`;
      }
      return `<p>${escape(block).replace(/\n/g, '<br>')}</p>`;
    }).join('');
  }

  function renderError(root, title, message) {
    root.innerHTML = `
      <div class="article-shell">
        <div class="article-error">
          <span class="kicker">Erro 404</span>
          <h1>${escape(title)}</h1>
          <p>${escape(message)}</p>
          <a class="btn btn-dark" href="/">Voltar à página inicial</a>
        </div>
      </div>`;
  }

  function videoExtensionType(pathname) {
    const clean = String(pathname || '').toLowerCase();
    if (/\.(mp4|m4v|mov)$/.test(clean)) return 'video/mp4';
    if (/\.webm$/.test(clean)) return 'video/webm';
    if (/\.(ogv|ogg)$/.test(clean)) return 'video/ogg';
    return '';
  }

  function youtubeEmbed(id) {
    return `<div class="video-frame"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}" title="Vídeo" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>`;
  }

  function buildVideoMarkup(url, poster) {
    const value = String(url || '').trim();
    if (!value) return '';

    let parsed;
    try {
      parsed = new URL(value, window.location.origin);
    } catch {
      return '';
    }

    const directType = videoExtensionType(parsed.pathname);
    if (directType) {
      const posterAttr = poster ? ` poster="${escape(poster)}"` : '';
      return `<div class="video-frame"><video controls preload="metadata" playsinline${posterAttr}><source src="${escape(value)}" type="${directType}">O seu navegador não suporta a reprodução de vídeo.</video></div>`;
    }

    const host = parsed.hostname.replace(/^www\./i, '').replace(/^m\./i, '');

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      if (id && /^[\w-]{6,}$/.test(id)) return youtubeEmbed(id);
    }

    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      let id = '';
      if (parsed.pathname === '/watch') {
        id = parsed.searchParams.get('v') || '';
      } else {
        const match = parsed.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)/);
        if (match) id = match[1];
      }
      if (id && /^[\w-]{6,}$/.test(id)) return youtubeEmbed(id);
    }

    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const match = parsed.pathname.match(/\/(?:video\/)?(\d+)/);
      if (match) {
        return `<div class="video-frame"><iframe src="https://player.vimeo.com/video/${match[1]}" title="Vídeo" loading="lazy" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe></div>`;
      }
    }

    return `<div class="video-frame video-fallback"><a class="btn btn-outline" href="${escape(value)}" target="_blank" rel="noopener noreferrer">▶ Abrir vídeo</a></div>`;
  }

  function renderArticle(root, article) {
    const url = window.Gaia.articleUrl(article.id);
    const dateIso = article.publishedAt || article.createdAt;
    const dateLabel = window.Gaia.formatDate(dateIso);
    const reading = window.Gaia.readingTime(article.content);
    const typePath = article.type === 'reportagem' ? 'reportagem' : 'noticia';
    const typeLabel = article.type === 'reportagem' ? 'Reportagens' : 'Notícias';
    const shareUrl = window.location.href;
    const shareText = encodeURIComponent(article.title);
    const encodedUrl = encodeURIComponent(shareUrl);
    const videoMarkup = article.video ? buildVideoMarkup(article.video, article.image) : '';
    const heroMarkup = (article.image || !videoMarkup)
      ? `<figure class="article-hero">${window.Gaia.cover(article)}</figure>`
      : '';

    root.innerHTML = `
      <article class="article">
        <div class="article-shell">
          <nav class="breadcrumb" aria-label="Caminho">
            <a href="/">Início</a>
            <span class="sep">/</span>
            <a href="/?tipo=${typePath}#ultimas">${typeLabel}</a>
${article.category ? `
            <span class="sep">/</span>
            <span>${escape(article.category)}</span>` : ''}
          </nav>

          <header class="article-header">
            <div class="article-badges">
              ${window.Gaia.badge(article.type)}
              ${article.featured ? '<span class="badge" style="background: rgba(11,22,40,.08); color: var(--ink);">Destaque</span>' : ''}
              ${article.category ? `<span class="article-category">${escape(article.category)}</span>` : ''}
            </div>
            <h1 class="article-title">${escape(article.title)}</h1>
            ${article.summary ? `<p class="article-summary">${escape(article.summary)}</p>` : ''}
            <div class="article-meta">
              <span class="article-author">
                <span class="author-avatar">${escape(window.Gaia.initials(article.author))}</span>
                ${escape(article.author || 'Redação Raízes do Desporto')}
              </span>
              <span class="dot"></span>
              <time datetime="${escape(dateIso || '')}">${dateLabel}</time>
              <span class="dot"></span>
              <span>${reading} min de leitura</span>
              ${article.views ? `<span class="dot"></span><span>${article.views} visualizações</span>` : ''}
            </div>
          </header>
        </div>

        ${heroMarkup}

        <div class="article-shell">
          ${videoMarkup ? `<div class="article-video"><span class="video-label">Vídeo${article.type === 'reportagem' ? ' · Reportagem' : ''}</span>${videoMarkup}</div>` : ''}
          <div class="article-content">
            ${renderContent(article.content)}
          </div>

          <div class="article-share">
            <span class="article-share-label">Partilhar este conteúdo</span>
            <div class="share-buttons">
              <button class="share-btn" type="button" id="copy-link">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                Copiar link
              </button>
              <a class="share-btn" href="https://wa.me/?text=${shareText}%20${encodedUrl}" target="_blank" rel="noopener noreferrer">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20Zm4.4-5.9c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.5 6.5 0 0 1-3.2-2.8c-.2-.4.2-.4.6-1.3.1-.2 0-.4 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.8 11.8 0 0 0 4.5 4 5 5 0 0 0 3.1.7 2.6 2.6 0 0 0 1.7-1.2 2.1 2.1 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3Z"/></svg>
                WhatsApp
              </a>
              <a class="share-btn" href="https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}" target="_blank" rel="noopener noreferrer">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14 9h3V6h-3c-2.2 0-4 1.8-4 4v2H8v3h2v7h3v-7h2.6l.4-3H13v-2c0-.6.4-1 1-1Z"/></svg>
                Facebook
              </a>
              <a class="share-btn" href="https://twitter.com/intent/tweet?text=${shareText}&url=${encodedUrl}" target="_blank" rel="noopener noreferrer">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 3h3.2l-7 8 8.2 10h-6.4l-5-6.1L4.7 21H1.5l7.5-8.6L1.1 3h6.6l4.5 5.6L17.5 3Zm-1.1 16h1.8L6.7 4.9H4.8L16.4 19Z"/></svg>
                X
              </a>
              <a class="share-btn" href="mailto:?subject=${shareText}&body=${encodedUrl}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>
                Email
              </a>
            </div>
          </div>
        </div>
      </article>`;

    const copyButton = document.getElementById('copy-link');
    if (copyButton) {
      copyButton.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(shareUrl);
          window.Gaia.toast('Link copiado para a área de transferência.');
        } catch {
          const input = document.createElement('textarea');
          input.value = shareUrl;
          input.style.position = 'fixed';
          input.style.opacity = '0';
          document.body.appendChild(input);
          input.select();
          document.execCommand('copy');
          input.remove();
          window.Gaia.toast('Link copiado.');
        }
      });
    }
  }

  async function renderRelated(article) {
    try {
      const list = await window.Gaia.api('/api/articles');
      const related = list
        .filter((item) => item.id !== article.id)
        .sort((a, b) => {
          const scoreA = (a.category === article.category ? 2 : 0) + (a.type === article.type ? 1 : 0);
          const scoreB = (b.category === article.category ? 2 : 0) + (b.type === article.type ? 1 : 0);
          return scoreB - scoreA;
        })
        .slice(0, 3);

      if (!related.length) return;
      const root = document.getElementById('article-root');
      const section = document.createElement('section');
      section.className = 'related-section';
      section.innerHTML = `
        <div class="container">
          <div class="section-head">
            <div>
              <span class="kicker">Continue a ler</span>
              <h2 class="section-title">Também pode gostar</h2>
            </div>
          </div>
          <div class="related-grid">
            ${related.map(window.Gaia.renderCard).join('')}
          </div>
        </div>`;
      root.appendChild(section);
    } catch {
      /* Relacionados são opcionais. */
    }
  }

  function setupReadingProgress() {
    const bar = document.getElementById('reading-progress');
    if (!bar) return;
    const update = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const progress = scrollable > 0 ? Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100)) : 0;
      bar.style.width = `${progress}%`;
    };
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  async function init() {
    const root = document.getElementById('article-root');
    if (!root) return;
    setupReadingProgress();

    const id = getArticleId();
    if (!id) {
      renderError(root, 'Conteúdo não encontrado', 'O endereço indicado não corresponde a nenhum conteúdo publicado.');
      return;
    }

    try {
      const article = await window.Gaia.api(`/api/articles/${encodeURIComponent(id)}`);
      renderArticle(root, article);
      document.title = `${article.title} — Raízes do Desporto`;
      const meta = document.querySelector('meta[name="description"]');
      if (meta) meta.content = article.summary || article.title;
      renderRelated(article);
    } catch (error) {
      const notFound = error.status === 404;
      renderError(
        root,
        notFound ? 'Notícia não encontrada' : 'Não foi possível carregar o conteúdo',
        notFound
          ? 'Este conteúdo pode ter sido removido ou ainda não está publicado.'
          : error.message
      );
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
