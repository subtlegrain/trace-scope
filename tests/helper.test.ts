import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configDir, decodeProjectDir, discoverSessions, isInside } from '../server/discover.mjs';
import { checkApiRequest, createHelper, injectToken, TOKEN_HEADER } from '../server/server.mjs';
import { SummaryCache } from '../server/cache.mjs';
import { makeHome } from './fixtures/make-home.mjs';

const NOW = Date.parse('2026-12-10T12:00:00Z');
let tmp: string;
let fx: ReturnType<typeof makeHome>;

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'ts-helper-'));
  fx = makeHome(tmp, NOW);
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('discovery', () => {
  it('respects CLAUDE_CONFIG_DIR and defaults to ~/.claude', () => {
    expect(configDir({ CLAUDE_CONFIG_DIR: fx.home })).toBe(fx.home);
    expect(configDir({})).toMatch(/\.claude$/);
  });

  it('finds every .jsonl (including subagents), skips symlinks and other files', async () => {
    const found = await discoverSessions(fx.projectsDir);
    const ids = found.map((f) => f.id).sort();
    expect(ids).toHaveLength(5);
    expect(ids.some((i) => i.endsWith('/subagents/agent-a1'))).toBe(true);
    expect(ids.some((i) => i.includes('escape'))).toBe(false);
    expect(found.every((f) => f.size > 0 && f.mtimeMs > 0 && isInside(fx.projectsDir, f.file))).toBe(true);
  });

  it('returns [] for a missing dir', async () => {
    expect(await discoverSessions(join(tmp, 'nope'))).toEqual([]);
  });

  it('isInside rejects traversal', () => {
    expect(isInside('/a/b', '/a/b/c')).toBe(true);
    expect(isInside('/a/b', '/a/bc')).toBe(false);
    expect(isInside('/a/b', '/a/b/../c')).toBe(false);
  });

  it('decodes project folder names as a fallback', () => {
    expect(decodeProjectDir('-Users-me-app')).toBe('/Users/me/app');
  });
});

describe('session summaries', () => {
  it('summarises a session with deduped usage, timestamps and counts', async () => {
    const cache = new SummaryCache({});
    const list = await cache.summarize(await discoverSessions(fx.projectsDir));
    const s1 = list.find((s) => s.sessionId === fx.sessions.s1 && !s.isSubagent)!;
    expect(s1.project).toBe(fx.payments);
    expect(s1.projectName).toBe('payments');
    expect(s1.skipped).toBe(1);
    expect(s1.messages).toBe(1 + 7); // 1 prompt + 7 assistant messages (tool results are not messages)
    expect(s1.usage).toEqual({ input: 70, output: 800, cacheRead: 244_000, cacheCreation: 106_000 });
    expect(s1.start).toBeLessThan(s1.end!);
    expect(s1.title).toBe(`Session ${fx.sessions.s1}`);
    const sub = list.find((s) => s.isSubagent)!;
    expect(sub.usage.cacheCreation).toBe(3000);
  });

  it('caches by mtime + size and re-parses only changed files', async () => {
    const cache = new SummaryCache({});
    const found = await discoverSessions(fx.projectsDir);
    await cache.summarize(found);
    expect(cache.parsed).toBe(5);
    await cache.summarize(found);
    expect(cache.parsed).toBe(5);
    const changed = found.map((f, i) => (i === 0 ? { ...f, mtimeMs: f.mtimeMs + 1 } : f));
    await cache.summarize(changed);
    expect(cache.parsed).toBe(6);
  });
});

describe('API gate (token + origin)', () => {
  const ctx = { token: 'secret-token', port: 4783 };
  const ok = { host: '127.0.0.1:4783', [TOKEN_HEADER]: 'secret-token' };

  it('allows same-origin requests with the token', () => {
    expect(checkApiRequest({ method: 'GET', headers: ok }, ctx)).toBeNull();
    expect(checkApiRequest({ method: 'GET', headers: { ...ok, origin: 'http://127.0.0.1:4783', 'sec-fetch-site': 'same-origin' } }, ctx)).toBeNull();
    expect(checkApiRequest({ method: 'POST', headers: { ...ok, origin: 'http://127.0.0.1:4783' } }, ctx)).toBeNull();
  });

  it('rejects a missing or wrong token', () => {
    expect(checkApiRequest({ method: 'GET', headers: { host: ok.host } }, ctx)?.status).toBe(401);
    expect(checkApiRequest({ method: 'GET', headers: { ...ok, [TOKEN_HEADER]: 'secret-tokeX' } }, ctx)?.status).toBe(401);
    expect(checkApiRequest({ method: 'GET', headers: { ...ok, [TOKEN_HEADER]: 'short' } }, ctx)?.status).toBe(401);
  });

  it('rejects foreign origins, cross-site fetches, POST without Origin and rebinding hosts', () => {
    expect(checkApiRequest({ method: 'GET', headers: { ...ok, origin: 'https://evil.example' } }, ctx)?.status).toBe(403);
    expect(checkApiRequest({ method: 'GET', headers: { ...ok, origin: 'http://127.0.0.1:9999' } }, ctx)?.status).toBe(403);
    expect(checkApiRequest({ method: 'GET', headers: { ...ok, origin: 'null' } }, ctx)?.status).toBe(403);
    expect(checkApiRequest({ method: 'GET', headers: { ...ok, 'sec-fetch-site': 'cross-site' } }, ctx)?.status).toBe(403);
    expect(checkApiRequest({ method: 'POST', headers: ok }, ctx)?.status).toBe(403);
    expect(checkApiRequest({ method: 'GET', headers: { ...ok, host: 'evil.example:4783' } }, ctx)?.status).toBe(421);
  });

  it('injects the token into the page', () => {
    expect(injectToken('<html><head></head></html>', 'abc')).toContain('<meta name="trace-scope-token" content="abc" />');
  });
});

describe('helper over HTTP', () => {
  let helper: ReturnType<typeof createHelper>;
  let base: string;
  let dist: string;
  beforeAll(async () => {
    dist = join(tmp, 'dist');
    mkdirSync(join(dist, 'assets'), { recursive: true });
    writeFileSync(join(dist, 'index.html'), '<html><head></head><body>app</body></html>');
    writeFileSync(join(dist, 'assets', 'a.js'), 'console.log(1)');
    writeFileSync(join(tmp, 'secret.txt'), 'top secret');
    helper = createHelper({ distDir: dist, env: { CLAUDE_CONFIG_DIR: fx.home }, token: 'tok' });
    await helper.listen(0);
    base = `http://127.0.0.1:${helper.port}`;
  });
  afterAll(() => helper.close());
  const H = { [TOKEN_HEADER]: 'tok' };

  it('binds to 127.0.0.1 only', () => {
    expect((helper.server.address() as { address: string }).address).toBe('127.0.0.1');
  });

  it('serves the app with the token and a CSP', async () => {
    const r = await fetch(base + '/');
    expect(await r.text()).toContain('content="tok"');
    expect(r.headers.get('content-security-policy')).toContain("connect-src 'self'");
    expect((await fetch(base + '/assets/a.js')).status).toBe(200);
  });

  it('never serves files outside dist', async () => {
    for (const p of ['/../secret.txt', '/%2e%2e/secret.txt', '/assets/%2e%2e/%2e%2e/secret.txt', '/..%5csecret.txt']) {
      const r = await fetch(base + p);
      expect(await r.text()).not.toContain('top secret');
    }
  });

  it('lists sessions newest first', async () => {
    const r = await fetch(base + '/api/sessions', { headers: H });
    expect(r.status).toBe(200);
    const { sessions } = await r.json();
    expect(sessions).toHaveLength(5);
    expect(sessions[0].sessionId).toBe(fx.sessions.s4);
    expect(sessions.at(-1).sessionId).toBe(fx.sessions.s3);
    expect(sessions[0]).toMatchObject({ project: fx.weird, messages: 3 });
  });

  it('serves session content by discovered id only', async () => {
    const { sessions } = await (await fetch(base + '/api/sessions', { headers: H })).json();
    const r = await fetch(`${base}/api/sessions/${encodeURIComponent(sessions[0].id)}`, { headers: H });
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('Add a CHANGELOG');
    for (const id of ['../../secret', '..%2F..%2Fsecret', encodeURIComponent('/etc/passwd'), 'escape']) {
      const bad = await fetch(`${base}/api/sessions/${id}`, { headers: H });
      expect(bad.status).toBe(404);
    }
  });

  it('rejects API calls without the token or from another origin', async () => {
    expect((await fetch(base + '/api/sessions')).status).toBe(401);
    expect((await fetch(base + '/api/sessions', { headers: { ...H, Origin: 'https://evil.example' } })).status).toBe(403);
  });
});
