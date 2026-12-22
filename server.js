'use strict';

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { seedArticles } = require('./seed');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'ADMIN';

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const ARTICLES_FILE = path.join(DATA_DIR, 'articles.json');
const UPLOAD_DIR = path.join(PUBLIC_DIR, 'uploads');

const SESSION_COOKIE = 'gaia_admin';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_JSON_BYTES = 1_500_000;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const VALID_TYPES = new Set(['noticia', 'reportagem']);
const VALID_STATUS = new Set(['published', 'draft']);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

const UPLOAD_TYPES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif'
};

let articles = [];
let writeQueue = Promise.resolve();
const sessions = new Map();
const loginAttempts = new Map();

/* ------------------------------------------------------------------ */
/* Data persistence                                                    */
/* ------------------------------------------------------------------ */

async function initData() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.mkdir(UPLOAD_DIR, { recursive: true });

  try {
    const raw = await fsp.readFile(ARTICLES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Formato inválido');
    articles = parsed;
  } catch {
    articles = seedArticles();
    await persist();
  }
}

function persist() {
  const snapshot = JSON.stringify(articles, null, 2);
  writeQueue = writeQueue
    .then(async () => {
      const tmp = `${ARTICLES_FILE}.tmp`;
      await fsp.writeFile(tmp, snapshot, 'utf8');
      await fsp.rename(tmp, ARTICLES_FILE);
    })
    .catch((error) => {
      console.error('Erro ao guardar dados:', error);
    });
  return writeQueue;
}

/* ------------------------------------------------------------------ */
/* HTTP helpers                                                        */
/* ------------------------------------------------------------------ */

function baseHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
}

function sendJson(res, status, data) {
  baseHeaders(res);
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(value);
      } catch {
        cookies[key] = value;
      }
    }
  }
  return cookies;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let finished = false;

    req.on('data', (chunk) => {
      if (finished) return;
      size += chunk.length;
      if (size > limit) {
        finished = true;
        reject(Object.assign(new Error('Ficheiro demasiado grande.'), { status: 413 }));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (!finished) resolve(Buffer.concat(chunks));
    });

    req.on('error', (error) => {
      if (!finished) reject(error);
    });
  });
}

async function readJson(req) {
  const buffer = await readBody(req, MAX_JSON_BYTES);
  if (!buffer.length) return {};
  try {
    const parsed = JSON.parse(buffer.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('JSON inválido');
    }
    return parsed;
  } catch {
    throw Object.assign(new Error('Pedido inválido.'), { status: 400 });
  }
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

function passwordDigest(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function checkPassword(password) {
  const expected = passwordDigest(ADMIN_PASSWORD);
  const actual = passwordDigest(password);
  return crypto.timingSafeEqual(expected, actual);
}

function createSession() {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

function isAuthenticated(req) {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return false;
  const session = sessions.get(token);
  if (!session) return false;
  if (session.expiresAt < Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function requireAuth(req, res) {
  if (isAuthenticated(req)) return true;
  sendError(res, 401, 'Sessão inválida ou expirada. Inicie sessão novamente.');
  return false;
}

function sessionCookie(token, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function getClientIp(req) {
  return req.socket.remoteAddress || 'desconhecido';
}

function isRateLimited(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(ip, { count: 0, resetAt: now + 15 * 60 * 1000 });
    return false;
  }
  return entry.count >= 12;
}

function registerFailedLogin(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [token, session] of sessions) {
    if (session.expiresAt < now) sessions.delete(token);
  }
  for (const [ip, entry] of loginAttempts) {
    if (entry.resetAt < now) loginAttempts.delete(ip);
  }
}, 10 * 60 * 1000).unref();

/* ------------------------------------------------------------------ */
/* Article validation                                                  */
/* ------------------------------------------------------------------ */

function cleanString(value, maxLength) {
  if (value === undefined || value === null) return '';
  return String(value).trim().slice(0, maxLength);
}

function normalizeArticle(payload, existing) {
  const errors = [];
  const base = existing || {};

  const title = cleanString(payload.title, 200);
  if (title.length < 3) errors.push('O título deve ter pelo menos 3 caracteres.');

  const summary = cleanString(payload.summary, 600);
  const content = cleanString(payload.content, 120000);
  if (content.length < 10) errors.push('O conteúdo deve ter pelo menos 10 caracteres.');

  const type = VALID_TYPES.has(payload.type) ? payload.type : base.type || 'noticia';
  const status = VALID_STATUS.has(payload.status) ? payload.status : base.status || 'draft';
  const category = cleanString(payload.category, 50) || base.category || 'Geral';
  const author = cleanString(payload.author, 80) || base.author || 'Redação GaiaCity';

  let image = payload.image !== undefined ? cleanString(payload.image, 2000) : base.image || '';
  if (image && !/^https?:\/\//i.test(image) && !/^\/(?!\/)/.test(image)) {
    errors.push('A imagem deve ser um URL válido ou um ficheiro carregado.');
    image = '';
  }

  let video = payload.video !== undefined ? cleanString(payload.video, 2000) : base.video || '';
  if (video && !/^https?:\/\//i.test(video) && !/^\/(?!\/)/.test(video)) {
    errors.push('O vídeo deve ser um URL válido (YouTube, Vimeo ou ficheiro MP4/WebM/OGG).');
    video = '';
  }

  const featured = payload.featured !== undefined ? Boolean(payload.featured) : Boolean(base.featured);

  let publishedAt = base.publishedAt || null;
  if (payload.publishedAt !== undefined && payload.publishedAt !== null && payload.publishedAt !== '') {
    const parsed = new Date(payload.publishedAt);
    if (Number.isNaN(parsed.getTime())) {
      errors.push('A data de publicação é inválida.');
    } else {
      publishedAt = parsed.toISOString();
    }
  }
  if (status === 'published' && !publishedAt) {
    publishedAt = new Date().toISOString();
  }

  return {
    errors,
    data: { title, summary, content, type, category, author, image, video, featured, status, publishedAt }
  };
}

function listItem(article) {
  const { content, ...rest } = article;
  return rest;
}

function sortByPublished(list) {
  return [...list].sort((a, b) => {
    const dateA = new Date(a.publishedAt || a.createdAt || 0).getTime();
    const dateB = new Date(b.publishedAt || b.createdAt || 0).getTime();
    return dateB - dateA;
  });
}

function sortByUpdated(list) {
  return [...list].sort((a, b) => {
    const dateA = new Date(a.updatedAt || a.createdAt || 0).getTime();
    const dateB = new Date(b.updatedAt || b.createdAt || 0).getTime();
    return dateB - dateA;
  });
}

/* ------------------------------------------------------------------ */
/* API routes                                                          */
/* ------------------------------------------------------------------ */

async function handleApi(req, res, url) {
  const { pathname } = url;
  const method = req.method || 'GET';

  /* --- Auth --- */
  if (pathname === '/api/auth/login' && method === 'POST') {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      return sendError(res, 429, 'Demasiadas tentativas. Tente novamente dentro de alguns minutos.');
    }
    const body = await readJson(req);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password || !checkPassword(password)) {
      registerFailedLogin(ip);
      return sendError(res, 401, 'Palavra-passe incorreta.');
    }
    loginAttempts.delete(ip);
    const token = createSession();
    res.setHeader('Set-Cookie', sessionCookie(token, SESSION_TTL_MS / 1000));
    return sendJson(res, 200, { authenticated: true });
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    const token = parseCookies(req)[SESSION_COOKIE];
    if (token) sessions.delete(token);
    res.setHeader('Set-Cookie', sessionCookie('', 0));
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    return sendJson(res, 200, { authenticated: isAuthenticated(req) });
  }

  /* --- Public articles --- */
  if (pathname === '/api/articles' && method === 'GET') {
    const type = url.searchParams.get('type');
    const category = url.searchParams.get('category');
    const query = (url.searchParams.get('q') || '').trim().toLowerCase();
    const featured = url.searchParams.get('featured');
    const limit = Number(url.searchParams.get('limit')) || 0;

    let list = articles.filter((article) => article.status === 'published');
    if (type && VALID_TYPES.has(type)) list = list.filter((article) => article.type === type);
    if (category) list = list.filter((article) => article.category.toLowerCase() === category.toLowerCase());
    if (featured === 'true') list = list.filter((article) => article.featured);
    if (query) {
      list = list.filter((article) =>
        [article.title, article.summary, article.category, article.author, article.content]
          .join(' ')
          .toLowerCase()
          .includes(query)
      );
    }
    list = sortByPublished(list).map(listItem);
    if (limit > 0) list = list.slice(0, limit);
    return sendJson(res, 200, list);
  }

  const publicArticleMatch = pathname.match(/^\/api\/articles\/([a-zA-Z0-9_-]+)$/);
  if (publicArticleMatch && method === 'GET') {
    const article = articles.find((item) => item.id === publicArticleMatch[1]);
    if (!article) return sendError(res, 404, 'Conteúdo não encontrado.');
    if (article.status !== 'published' && !isAuthenticated(req)) {
      return sendError(res, 404, 'Conteúdo não encontrado.');
    }
    if (article.status === 'published' && !isAuthenticated(req)) {
      article.views = (article.views || 0) + 1;
      persist();
    }
    return sendJson(res, 200, article);
  }

  /* --- Admin articles --- */
  if (pathname === '/api/admin/articles' && method === 'GET') {
    if (!requireAuth(req, res)) return;
    return sendJson(res, 200, sortByUpdated(articles));
  }

  if (pathname === '/api/admin/articles' && method === 'POST') {
    if (!requireAuth(req, res)) return;
    const payload = await readJson(req);
    const { errors, data } = normalizeArticle(payload, null);
    if (errors.length) return sendError(res, 400, errors[0]);

    const now = new Date().toISOString();
    const article = {
      id: crypto.randomBytes(6).toString('hex'),
      ...data,
      views: 0,
      createdAt: now,
      updatedAt: now
    };
    articles.unshift(article);
    await persist();
    return sendJson(res, 201, article);
  }

  const adminArticleMatch = pathname.match(/^\/api\/admin\/articles\/([a-zA-Z0-9_-]+)$/);
  if (adminArticleMatch) {
    if (!requireAuth(req, res)) return;
    const index = articles.findIndex((item) => item.id === adminArticleMatch[1]);
    if (index === -1) return sendError(res, 404, 'Conteúdo não encontrado.');

    if (method === 'PUT') {
      const payload = await readJson(req);
      const existing = articles[index];
      const { errors, data } = normalizeArticle(payload, existing);
      if (errors.length) return sendError(res, 400, errors[0]);

      const updated = {
        ...existing,
        ...data,
        updatedAt: new Date().toISOString()
      };
      articles[index] = updated;
      await persist();
      return sendJson(res, 200, updated);
    }

    if (method === 'PATCH') {
      const payload = await readJson(req);
      const existing = articles[index];
      const updated = { ...existing };

      if (payload.status !== undefined) {
        if (!VALID_STATUS.has(payload.status)) return sendError(res, 400, 'Estado inválido.');
        updated.status = payload.status;
        if (payload.status === 'published' && !updated.publishedAt) {
          updated.publishedAt = new Date().toISOString();
        }
      }
      if (payload.featured !== undefined) updated.featured = Boolean(payload.featured);
      updated.updatedAt = new Date().toISOString();

      articles[index] = updated;
      await persist();
      return sendJson(res, 200, updated);
    }

    if (method === 'DELETE') {
      articles.splice(index, 1);
      await persist();
      return sendJson(res, 200, { ok: true });
    }
  }

  /* --- Upload --- */
  if (pathname === '/api/admin/upload' && method === 'POST') {
    if (!requireAuth(req, res)) return;
    const contentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const extension = UPLOAD_TYPES[contentType];
    if (!extension) {
      return sendError(res, 400, 'Formato não suportado. Utilize JPG, PNG, WEBP ou GIF.');
    }
    const buffer = await readBody(req, MAX_UPLOAD_BYTES);
    if (!buffer.length) return sendError(res, 400, 'Ficheiro vazio.');
    if (!looksLikeImage(contentType, buffer)) {
      return sendError(res, 400, 'O ficheiro não parece ser uma imagem válida.');
    }
    const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${extension}`;
    await fsp.writeFile(path.join(UPLOAD_DIR, filename), buffer);
    return sendJson(res, 201, { url: `/uploads/${filename}` });
  }

  return sendError(res, 404, 'Rota não encontrada.');
}

function looksLikeImage(contentType, buffer) {
  if (contentType === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8;
  if (contentType === 'image/png') {
    return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (contentType === 'image/gif') {
    return buffer.subarray(0, 6).toString('ascii') === 'GIF87a' || buffer.subarray(0, 6).toString('ascii') === 'GIF89a';
  }
  if (contentType === 'image/webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Static files                                                        */
/* ------------------------------------------------------------------ */

async function serveFile(res, filePath, method, status = 200) {
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;

  const ext = path.extname(filePath).toLowerCase();
  baseHeaders(res);
  res.writeHead(status, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': ext === '.html' || ext === '.css' || ext === '.js' ? 'no-cache' : 'public, max-age=3600'
  });
  if (method === 'HEAD') {
    res.end();
    return true;
  }
  fs.createReadStream(filePath).pipe(res);
  return true;
}

async function handleStatic(req, res, url) {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    return sendError(res, 405, 'Método não permitido.');
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return sendError(res, 400, 'Pedido inválido.');
  }

  if (pathname === '/' || pathname === '/index.html') {
    return serveFile(res, path.join(PUBLIC_DIR, 'index.html'), method);
  }
  if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html') {
    return serveFile(res, path.join(PUBLIC_DIR, 'admin.html'), method);
  }
  if (/^\/noticia\/[a-zA-Z0-9_-]+\/?$/.test(pathname) || pathname === '/noticia.html') {
    return serveFile(res, path.join(PUBLIC_DIR, 'noticia.html'), method);
  }

  const resolved = path.resolve(PUBLIC_DIR, `.${pathname}`);
  const publicPrefix = PUBLIC_DIR + path.sep;
  if (!resolved.startsWith(publicPrefix)) {
    return sendError(res, 403, 'Acesso negado.');
  }

  const served = await serveFile(res, resolved, method);
  if (served) return;

  if (pathname.startsWith('/api/')) return sendError(res, 404, 'Rota não encontrada.');
  const notFound = path.join(PUBLIC_DIR, '404.html');
  try {
    await fsp.access(notFound);
    return serveFile(res, notFound, method, 404);
  } catch {
    return sendError(res, 404, 'Página não encontrada.');
  }
}

/* ------------------------------------------------------------------ */
/* Server                                                              */
/* ------------------------------------------------------------------ */

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      await handleStatic(req, res, url);
    }
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error(error);
    if (!res.headersSent) {
      sendError(res, status, status === 500 ? 'Erro interno do servidor.' : error.message);
    } else {
      res.end();
    }
  }
});

initData()
  .then(() => {
    server.listen(PORT, HOST, () => {
      console.log(`\n  GaiaCity Notícias`);
      console.log(`  Site público:  http://localhost:${PORT}`);
      console.log(`  Administração: http://localhost:${PORT}/admin`);
      console.log(`  Palavra-passe admin: ${process.env.ADMIN_PASSWORD ? '(definida em ADMIN_PASSWORD)' : ADMIN_PASSWORD}\n`);
    });
  })
  .catch((error) => {
    console.error('Falha ao iniciar:', error);
    process.exit(1);
  });
