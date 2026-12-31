'use strict';

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const UPLOAD_BUCKET = process.env.SUPABASE_UPLOAD_BUCKET || 'uploads';

const SESSION_COOKIE = 'gaia_admin';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_JSON_BYTES = 1_500_000;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const VALID_TYPES = new Set(['noticia', 'reportagem']);
const VALID_STATUS = new Set(['published', 'draft']);

const ALLOWED_HTML_TAGS = new Set([
  'p', 'div', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del',
  'h2', 'h3', 'h4', 'blockquote', 'ul', 'ol', 'li', 'a', 'span', 'sub',
  'sup', 'code', 'pre', 'hr'
]);
const BLOCKED_HTML_TAGS = [
  'script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template',
  'noscript', 'head', 'title', 'meta', 'link', 'form', 'input', 'button',
  'textarea', 'select', 'option', 'canvas', 'audio', 'video', 'source'
];
const FONT_SIZE_KEYWORDS = new Set([
  'xx-small', 'x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large'
]);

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

const loginAttempts = new Map();
let supabaseClient = null;

function getSupabase() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw Object.assign(
      new Error('Faltam as variáveis de ambiente SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.'),
      { status: 500 }
    );
  }
  if (!supabaseClient) {
    supabaseClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
  }
  return supabaseClient;
}

function dbError(error) {
  console.error('Erro Supabase:', error);
  return Object.assign(new Error('Erro ao aceder à base de dados.'), { status: 500 });
}

function rowToArticle(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    summary: row.summary || '',
    content: row.content || '',
    type: row.type,
    category: row.category || '',
    author: row.author || 'Redação Raízes do Desporto',
    image: row.image || '',
    video: row.video || '',
    featured: Boolean(row.featured),
    status: row.status,
    publishedAt: row.published_at || null,
    views: row.views || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function articleToRow(data) {
  return {
    title: data.title,
    summary: data.summary || '',
    content: data.content,
    type: data.type,
    category: data.category || '',
    author: data.author || 'Redação Raízes do Desporto',
    image: data.image || '',
    video: data.video || '',
    featured: Boolean(data.featured),
    status: data.status,
    published_at: data.publishedAt || null
  };
}

function rowToUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    passwordSalt: row.password_salt,
    createdAt: row.created_at
  };
}

async function getSections() {
  const { data, error } = await getSupabase()
    .from('sections')
    .select('name')
    .order('created_at', { ascending: true });
  if (error) throw dbError(error);
  return (data || []).map((row) => row.name);
}

async function isEmailAllowed(email) {
  const envList = String(process.env.ALLOWED_EMAILS || '')
    .split(',')
    .map((item) => normalizeEmail(item))
    .filter(Boolean);
  if (envList.includes(email)) return true;
  const { data, error } = await getSupabase()
    .from('allowed_emails')
    .select('email')
    .eq('email', email)
    .maybeSingle();
  if (error) throw dbError(error);
  return Boolean(data);
}

/* ------------------------------------------------------------------ */
/* HTTP helpers                                                        */
/* ------------------------------------------------------------------ */

function baseHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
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

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { passwordSalt: salt, passwordHash: derived };
}

function verifyPassword(password, user) {
  if (!user || !user.passwordSalt || !user.passwordHash) return false;
  try {
    const expected = Buffer.from(user.passwordHash, 'hex');
    const actual = crypto.scryptSync(String(password), user.passwordSalt, 64);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function normalizeName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email };
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  const { error } = await getSupabase()
    .from('sessions')
    .insert({ token, user_id: userId, expires_at: expiresAt });
  if (error) throw dbError(error);
  return token;
}

async function getSessionUser(req) {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return null;
  const supabase = getSupabase();
  const { data: session, error } = await supabase
    .from('sessions')
    .select('token, user_id, expires_at')
    .eq('token', token)
    .maybeSingle();
  if (error) throw dbError(error);
  if (!session) return null;
  if (new Date(session.expires_at).getTime() < Date.now()) {
    await supabase.from('sessions').delete().eq('token', token);
    return null;
  }
  const { data: userRow, error: userError } = await supabase
    .from('users')
    .select('*')
    .eq('id', session.user_id)
    .maybeSingle();
  if (userError) throw dbError(userError);
  if (!userRow) {
    await supabase.from('sessions').delete().eq('token', token);
    return null;
  }
  return rowToUser(userRow);
}

async function isAuthenticated(req) {
  return Boolean(await getSessionUser(req));
}

async function requireAuth(req, res) {
  if (await isAuthenticated(req)) return true;
  sendError(res, 401, 'Sessão inválida ou expirada. Inicie sessão novamente.');
  return false;
}

function isSecureRequest(req) {
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') return true;
  return String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

function sessionCookie(token, maxAgeSeconds, secure) {
  const secureFlag = secure ? '; Secure' : '';
  return `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}${secureFlag}`;
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    const first = String(forwarded).split(',')[0].trim();
    if (first) return first;
  }
  const realIp = req.headers['x-real-ip'];
  if (realIp) return String(realIp).trim();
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

function decodeAttribute(value) {
  return String(value || '')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function escapeAttribute(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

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

function parseHtmlAttributes(raw) {
  const attrs = {};
  const regex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = regex.exec(raw))) {
    const name = match[1].toLowerCase();
    const value = decodeAttribute(match[2] ?? match[3] ?? match[4] ?? '');
    if (!(name in attrs)) attrs[name] = value;
  }
  return attrs;
}

function sanitizeHtml(html) {
  const blockedPattern = BLOCKED_HTML_TAGS.join('|');
  const blockedContent = new RegExp(`<(${blockedPattern})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`, 'gi');
  const blockedTag = new RegExp(`<\\/?(?:${blockedPattern})\\b[^>]*>`, 'gi');

  let output = String(html || '');
  let previous;
  let guard = 0;
  do {
    previous = output;
    output = output
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(blockedContent, '')
      .replace(blockedTag, '');
    guard += 1;
  } while (output !== previous && guard < 12);

  guard = 0;
  do {
    previous = output;
    output = output.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (match, rawTag, rawAttrs) => {
      const tag = rawTag.toLowerCase();
      const closing = /^<\//.test(match);
      if (!ALLOWED_HTML_TAGS.has(tag)) return '';
      if (closing) return `</${tag}>`;
      if (tag === 'br' || tag === 'hr') return `<${tag}>`;

      const attrs = parseHtmlAttributes(rawAttrs || '');
      let result = `<${tag}`;
      if (tag === 'a' && attrs.href) {
        const href = safeHref(attrs.href);
        if (href) {
          result += ` href="${escapeAttribute(href)}"`;
          if (/^https?:/i.test(href)) result += ' target="_blank" rel="noopener noreferrer"';
        }
      }

      let style = sanitizeInlineStyle(attrs.style || '');
      const align = String(attrs.align || '').toLowerCase();
      if (['left', 'center', 'right', 'justify'].includes(align) && !/text-align/i.test(style)) {
        style = style ? `text-align: ${align}; ${style}` : `text-align: ${align}`;
      }
      if (style) result += ` style="${escapeAttribute(style)}"`;
      result += '>';
      return result;
    });
    guard += 1;
  } while (output !== previous && guard < 12);

  return output;
}

function htmlToPlainText(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .trim();
}

function normalizeArticle(payload, existing) {
  const errors = [];
  const base = existing || {};

  const title = cleanString(payload.title, 200);
  if (title.length < 3) errors.push('O título deve ter pelo menos 3 caracteres.');

  const summary = cleanString(payload.summary, 600);
  const rawContent = cleanString(payload.content, 250000);
  const isHtml = /<\/?[a-z][a-z0-9]*\b[^>]*>/i.test(rawContent);
  const content = isHtml ? sanitizeHtml(rawContent) : rawContent;
  const plainContent = isHtml ? htmlToPlainText(content) : content;
  if (plainContent.length < 10) errors.push('O conteúdo deve ter pelo menos 10 caracteres.');

  const type = VALID_TYPES.has(payload.type) ? payload.type : base.type || 'noticia';
  const status = VALID_STATUS.has(payload.status) ? payload.status : base.status || 'draft';
  const category = cleanString(payload.category, 50) || base.category || '';
  const author = cleanString(payload.author, 80) || base.author || 'Redação Raízes do Desporto';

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
  // A lista não envia o texto completo, por isso o tempo de leitura é calculado aqui.
  const words = String(content || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return { ...rest, readingTime: Math.max(1, Math.round(words / 190)) };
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
  const supabase = getSupabase();

  /* --- Auth --- */
  if (pathname === '/api/auth/register' && method === 'POST') {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      return sendError(res, 429, 'Demasiadas tentativas. Tente novamente dentro de alguns minutos.');
    }
    const body = await readJson(req);
    const name = normalizeName(body.name).slice(0, 80);
    const email = normalizeEmail(body.email).slice(0, 120);
    const password = typeof body.password === 'string' ? body.password : '';

    if (name.length < 2) {
      return sendError(res, 400, 'Introduza um nome com pelo menos 2 caracteres.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendError(res, 400, 'Introduza um email válido.');
    }
    if (password.length < 6) {
      return sendError(res, 400, 'A palavra-passe deve ter pelo menos 6 caracteres.');
    }
    if (!(await isEmailAllowed(email))) {
      return sendError(res, 403, 'Este email não está autorizado a criar conta.');
    }

    const { data: existingEmail, error: existingEmailError } = await supabase
      .from('users')
      .select('id')
      .eq('email', email)
      .maybeSingle();
    if (existingEmailError) throw dbError(existingEmailError);
    if (existingEmail) {
      return sendError(res, 409, 'Já existe uma conta com este email.');
    }

    const { data: existingName, error: existingNameError } = await supabase
      .from('users')
      .select('id')
      .ilike('name', name)
      .maybeSingle();
    if (existingNameError) throw dbError(existingNameError);
    if (existingName) {
      return sendError(res, 409, 'Já existe uma conta com este nome.');
    }

    const hashed = hashPassword(password);
    const user = {
      id: crypto.randomUUID(),
      name,
      email,
      createdAt: new Date().toISOString()
    };
    const { error: insertError } = await supabase.from('users').insert({
      id: user.id,
      name: user.name,
      email: user.email,
      password_hash: hashed.passwordHash,
      password_salt: hashed.passwordSalt,
      created_at: user.createdAt
    });
    if (insertError) {
      if (insertError.code === '23505') {
        return sendError(res, 409, 'Já existe uma conta com este email ou nome.');
      }
      throw dbError(insertError);
    }

    loginAttempts.delete(ip);
    const token = await createSession(user.id);
    res.setHeader('Set-Cookie', sessionCookie(token, SESSION_TTL_MS / 1000, isSecureRequest(req)));
    return sendJson(res, 201, { authenticated: true, user: publicUser(user) });
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      return sendError(res, 429, 'Demasiadas tentativas. Tente novamente dentro de alguns minutos.');
    }
    const body = await readJson(req);
    const identifier = normalizeName(body.identifier || body.name || body.email).slice(0, 120);
    const password = typeof body.password === 'string' ? body.password : '';

    let userRow = null;
    if (identifier) {
      const query = supabase.from('users').select('*');
      const { data, error } = identifier.includes('@')
        ? await query.eq('email', normalizeEmail(identifier)).maybeSingle()
        : await query.ilike('name', identifier).maybeSingle();
      if (error) throw dbError(error);
      userRow = data;
    }
    const user = rowToUser(userRow);
    if (!identifier || !password || !user || !verifyPassword(password, user)) {
      registerFailedLogin(ip);
      return sendError(res, 401, 'Nome/email ou palavra-passe incorretos.');
    }
    loginAttempts.delete(ip);
    const token = await createSession(user.id);
    res.setHeader('Set-Cookie', sessionCookie(token, SESSION_TTL_MS / 1000, isSecureRequest(req)));
    return sendJson(res, 200, { authenticated: true, user: publicUser(user) });
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    const token = parseCookies(req)[SESSION_COOKIE];
    if (token) {
      const { error } = await supabase.from('sessions').delete().eq('token', token);
      if (error) throw dbError(error);
    }
    res.setHeader('Set-Cookie', sessionCookie('', 0, isSecureRequest(req)));
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    const user = await getSessionUser(req);
    return sendJson(res, 200, user
      ? { authenticated: true, user: publicUser(user) }
      : { authenticated: false, user: null });
  }

  /* --- Public articles --- */
  if (pathname === '/api/articles' && method === 'GET') {
    const type = url.searchParams.get('type');
    const category = url.searchParams.get('category');
    const query = (url.searchParams.get('q') || '').trim().toLowerCase();
    const featured = url.searchParams.get('featured');
    const limit = Number(url.searchParams.get('limit')) || 0;

    const { data: rows, error } = await supabase
      .from('articles')
      .select('*')
      .eq('status', 'published');
    if (error) throw dbError(error);

    let list = (rows || []).map(rowToArticle);
    if (type && VALID_TYPES.has(type)) list = list.filter((article) => article.type === type);
    if (category) list = list.filter((article) => article.category.toLowerCase() === category.toLowerCase());
    if (featured === 'true') list = list.filter((article) => article.featured);
    if (query) {
      list = list.filter((article) =>
        [article.title, article.summary, article.category, article.author, htmlToPlainText(article.content)]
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
    const { data: row, error } = await supabase
      .from('articles')
      .select('*')
      .eq('id', publicArticleMatch[1])
      .maybeSingle();
    if (error) throw dbError(error);
    const article = rowToArticle(row);
    if (!article) return sendError(res, 404, 'Conteúdo não encontrado.');
    const authenticated = await isAuthenticated(req);
    if (article.status !== 'published' && !authenticated) {
      return sendError(res, 404, 'Conteúdo não encontrado.');
    }
    if (article.status === 'published' && !authenticated) {
      article.views += 1;
      const { error: viewError } = await supabase
        .from('articles')
        .update({ views: article.views })
        .eq('id', article.id);
      if (viewError) throw dbError(viewError);
    }
    return sendJson(res, 200, article);
  }

  /* --- Sections --- */
  if (pathname === '/api/sections' && method === 'GET') {
    return sendJson(res, 200, await getSections());
  }

  if (pathname === '/api/admin/sections' && method === 'GET') {
    if (!(await requireAuth(req, res))) return;
    return sendJson(res, 200, await getSections());
  }

  if (pathname === '/api/admin/sections' && method === 'POST') {
    if (!(await requireAuth(req, res))) return;
    const body = await readJson(req);
    const name = cleanString(body.name, 50).replace(/\s+/g, ' ');
    if (name.length < 2) return sendError(res, 400, 'Introduza um nome de secção com pelo menos 2 caracteres.');
    const { error } = await supabase.from('sections').insert({ name });
    if (error) {
      if (error.code === '23505') return sendError(res, 409, 'Essa secção já existe.');
      throw dbError(error);
    }
    return sendJson(res, 201, { sections: await getSections() });
  }

  if (pathname === '/api/admin/sections' && method === 'DELETE') {
    if (!(await requireAuth(req, res))) return;
    const body = await readJson(req);
    const name = cleanString(body.name, 50).replace(/\s+/g, ' ');
    const { data: deleted, error } = await supabase
      .from('sections')
      .delete()
      .ilike('name', name)
      .select('name');
    if (error) throw dbError(error);
    if (!deleted || !deleted.length) return sendError(res, 404, 'Secção não encontrada.');
    return sendJson(res, 200, { sections: await getSections() });
  }

  /* --- Admin articles --- */
  if (pathname === '/api/admin/articles' && method === 'GET') {
    if (!(await requireAuth(req, res))) return;
    const { data: rows, error } = await supabase.from('articles').select('*');
    if (error) throw dbError(error);
    return sendJson(res, 200, sortByUpdated((rows || []).map(rowToArticle)));
  }

  if (pathname === '/api/admin/articles' && method === 'POST') {
    if (!(await requireAuth(req, res))) return;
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
    const { data: inserted, error } = await supabase
      .from('articles')
      .insert({
        id: article.id,
        ...articleToRow(article),
        views: 0,
        created_at: now,
        updated_at: now
      })
      .select('*')
      .single();
    if (error) throw dbError(error);
    return sendJson(res, 201, rowToArticle(inserted));
  }

  const adminArticleMatch = pathname.match(/^\/api\/admin\/articles\/([a-zA-Z0-9_-]+)$/);
  if (adminArticleMatch) {
    if (!(await requireAuth(req, res))) return;
    const id = adminArticleMatch[1];
    const { data: existingRow, error: existingError } = await supabase
      .from('articles')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (existingError) throw dbError(existingError);
    const existing = rowToArticle(existingRow);
    if (!existing) return sendError(res, 404, 'Conteúdo não encontrado.');

    if (method === 'PUT') {
      const payload = await readJson(req);
      const { errors, data } = normalizeArticle(payload, existing);
      if (errors.length) return sendError(res, 400, errors[0]);

      const updated = {
        ...existing,
        ...data,
        updatedAt: new Date().toISOString()
      };
      const { data: updatedRow, error } = await supabase
        .from('articles')
        .update({ ...articleToRow(updated), updated_at: updated.updatedAt })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw dbError(error);
      return sendJson(res, 200, rowToArticle(updatedRow));
    }

    if (method === 'PATCH') {
      const payload = await readJson(req);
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

      const { data: updatedRow, error } = await supabase
        .from('articles')
        .update({
          status: updated.status,
          featured: updated.featured,
          published_at: updated.publishedAt || null,
          updated_at: updated.updatedAt
        })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw dbError(error);
      return sendJson(res, 200, rowToArticle(updatedRow));
    }

    if (method === 'DELETE') {
      const { error } = await supabase.from('articles').delete().eq('id', id);
      if (error) throw dbError(error);
      return sendJson(res, 200, { ok: true });
    }
  }

  /* --- Upload --- */
  if (pathname === '/api/admin/upload' && method === 'POST') {
    if (!(await requireAuth(req, res))) return;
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
    const { error } = await supabase.storage
      .from(UPLOAD_BUCKET)
      .upload(filename, buffer, { contentType, cacheControl: '3600', upsert: false });
    if (error) {
      console.error('Erro no upload para o Supabase Storage:', error);
      return sendError(res, 500, 'Falha ao carregar a imagem para o armazenamento.');
    }
    const { data: publicUrlData } = supabase.storage.from(UPLOAD_BUCKET).getPublicUrl(filename);
    return sendJson(res, 201, { url: publicUrlData.publicUrl });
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

async function handleRequest(req, res) {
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
      sendError(res, status, status === 500 ? (error.message || 'Erro interno do servidor.') : error.message);
    } else {
      res.end();
    }
  }
}

if (require.main === module) {
  const server = http.createServer(handleRequest);
  server.listen(PORT, HOST, () => {
    console.log(`\n  Raízes do Desporto`);
    console.log(`  Site público:  http://localhost:${PORT}`);
    console.log(`  Administração: http://localhost:${PORT}/admin\n`);
  });
}

module.exports = handleRequest;
