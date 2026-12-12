// The local helper: serves the built app and read-only session APIs on 127.0.0.1.
//
// Security model:
//  - binds 127.0.0.1 only;
//  - a random per-run token is injected into the served page (meta tag) and every
//    /api call must send it in the X-Trace-Scope-Token header;
//  - the Host header must be our own 127.0.0.1:<port> (defeats DNS rebinding);
//  - an Origin header, when present, must be our own origin (required for POST);
//  - Sec-Fetch-Site, when present, must be same-origin;
//  - session content is only served by id from the discovered list, so no
//    request path ever reaches the filesystem outside the sessions dir.

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { discoverSessions, isInside, projectsDir } from './discover.mjs';
import { SummaryCache } from './cache.mjs';
import { handleFix } from './fix.mjs';
import { findOnPath } from './launch.mjs';

export const TOKEN_HEADER = 'x-trace-scope-token';

export const newToken = () => randomBytes(24).toString('base64url');

function tokenEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Pure gate for every /api request. Returns null when allowed, otherwise
 * { status, error }. `headers` uses Node's lower-cased header names.
 */
export function checkApiRequest({ method, headers }, { token, port }) {
  const own = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!own.includes(String(headers.host ?? ''))) return { status: 421, error: 'bad host' };
  const origin = headers.origin;
  if (origin !== undefined && !own.map((h) => `http://${h}`).includes(origin)) return { status: 403, error: 'cross-origin request refused' };
  if (method !== 'GET' && method !== 'HEAD' && origin === undefined) return { status: 403, error: 'origin required' };
  const site = headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin') return { status: 403, error: 'cross-site request refused' };
  if (!tokenEquals(headers[TOKEN_HEADER], token)) return { status: 401, error: 'missing or invalid token' };
  return null;
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

/** Insert the per-run token into index.html. */
export function injectToken(html, token) {
  const tag = `<meta name="trace-scope-token" content="${token}" />`;
  return html.includes('</head>') ? html.replace('</head>', `    ${tag}\n  </head>`) : tag + html;
}

/**
 * @param {{ distDir: string, env?: NodeJS.ProcessEnv, token?: string, cache?: SummaryCache, launch?: typeof import('./launch.mjs').launchFix }} opts
 */
export function createHelper(opts) {
  const env = opts.env ?? process.env;
  const token = opts.token ?? newToken();
  const distDir = resolve(opts.distDir);
  const root = projectsDir(env);
  const cache = opts.cache ?? new SummaryCache(env);
  let port = 0;
  let indexHtml = null;

  /** Discover + summarise (cached per file by mtime/size). */
  async function sessions() {
    const found = await discoverSessions(root);
    return cache.summarize(found);
  }

  async function readBody(req, limit = 64 * 1024) {
    let size = 0;
    const chunks = [];
    for await (const c of req) {
      size += c.length;
      if (size > limit) throw Object.assign(new Error('body too large'), { status: 413 });
      chunks.push(c);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    } catch {
      throw Object.assign(new Error('invalid JSON'), { status: 400 });
    }
  }

  const send = (res, status, body, type = 'application/json; charset=utf-8', extra = {}) => {
    const buf = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...extra });
    res.end(buf);
  };

  async function api(req, res, path) {
    const denied = checkApiRequest(req, { token, port });
    if (denied) return send(res, denied.status, { error: denied.error });

    if (req.method === 'GET' && path === '/api/sessions') {
      const list = await sessions();
      const light = list
        .map(({ id, sessionId, file, project, projectName, title, start, end, messages, usage, model, size, mtimeMs, isSubagent, cwd }) => ({
          id, sessionId, file, project, projectName, title, start, end, messages, usage, model, size, mtimeMs, isSubagent, cwd,
        }))
        .sort((a, b) => (b.end ?? b.mtimeMs) - (a.end ?? a.mtimeMs));
      return send(res, 200, { root, sessions: light });
    }
    if (req.method === 'GET' && path.startsWith('/api/sessions/')) {
      let id;
      try {
        id = decodeURIComponent(path.slice('/api/sessions/'.length));
      } catch {
        return send(res, 400, { error: 'bad id' });
      }
      // Only ids from discovery are servable; the id is never joined onto a path.
      const entry = (await discoverSessions(root)).find((s) => s.id === id);
      if (!entry || !isInside(root, entry.file)) return send(res, 404, { error: 'unknown session' });
      const text = await readFile(entry.file, 'utf8');
      return send(res, 200, text, 'application/x-ndjson; charset=utf-8');
    }
    if (req.method === 'GET' && path === '/api/health') {
      return send(res, 200, { claude: !!findOnPath('claude', env), platform: process.platform });
    }
    if (req.method === 'POST' && path === '/api/fix') {
      if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return send(res, 415, { error: 'JSON required' });
      const r = await handleFix(await readBody(req), { sessions, env, launch: opts.launch });
      return send(res, r.status, r.body);
    }
    if (req.method === 'GET' && path === '/api/usage') {
      const list = await sessions();
      return send(res, 200, { root, generatedAt: Date.now(), summaries: list });
    }
    return send(res, 404, { error: 'not found' });
  }

  async function serveStatic(req, res, path) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed', 'text/plain');
    let rel;
    try {
      rel = decodeURIComponent(path);
    } catch {
      return send(res, 400, 'bad path', 'text/plain');
    }
    if (rel.includes('\0')) return send(res, 400, 'bad path', 'text/plain');
    if (rel === '/' || rel === '/index.html') {
      indexHtml ??= await readFile(join(distDir, 'index.html'), 'utf8');
      return send(res, 200, injectToken(indexHtml, token), TYPES['.html'], { 'Content-Security-Policy': CSP });
    }
    const file = normalize(join(distDir, rel));
    if (!isInside(distDir, file) || file === distDir) return send(res, 404, 'not found', 'text/plain');
    try {
      const buf = await readFile(file);
      const type = TYPES[extname(file)] ?? 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', ...SECURITY_HEADERS });
      res.end(req.method === 'HEAD' ? undefined : buf);
    } catch {
      send(res, 404, 'not found', 'text/plain');
    }
  }

  const server = createServer(async (req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    try {
      if (path.startsWith('/api/')) await api(req, res, path);
      else await serveStatic(req, res, path);
    } catch (err) {
      if (!res.headersSent) send(res, err.status ?? 500, { error: err.status ? err.message : 'internal error' });
      if (!err.status) console.error('[trace-scope]', err);
    }
  });

  return {
    server,
    token,
    root,
    get port() {
      return port;
    },
    /** Listen on 127.0.0.1, preferring `preferred`; falls back to a free port. */
    listen(preferred = 0) {
      const tryPort = (p) =>
        new Promise((res, rej) => {
          const onErr = (e) => {
            server.off('listening', onOk);
            rej(e);
          };
          const onOk = () => {
            server.off('error', onErr);
            res(server.address().port);
          };
          server.once('error', onErr);
          server.once('listening', onOk);
          server.listen(p, '127.0.0.1');
        });
      return tryPort(preferred)
        .catch((e) => {
          if (preferred && e.code === 'EADDRINUSE') return tryPort(0);
          throw e;
        })
        .then((p) => (port = p));
    },
    close: () => new Promise((r) => server.close(() => r())),
  };
}
