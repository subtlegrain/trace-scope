// Browser smoke test of the local helper: starts `bin/trace-scope.mjs` against a
// fixture CLAUDE_CONFIG_DIR and drives the app with puppeteer-core.
// Needs an existing Chrome (CHROME_PATH or /usr/bin/google-chrome); never downloads one.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { makeHome } from '../tests/fixtures/make-home.mjs';

const exe = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && existsSync(p));
if (!exe) {
  console.log('smoke-helper: no Chrome found, skipping');
  process.exit(0);
}

const tmp = mkdtempSync(join(tmpdir(), 'ts-smoke-'));
const fx = makeHome(tmp, Date.now());
const launchLog = join(tmp, 'launches.jsonl');
const env = { ...process.env, CLAUDE_CONFIG_DIR: fx.home, TRACE_SCOPE_FAKE_LAUNCH: launchLog, TRACE_SCOPE_NO_OPEN: '1', XDG_CACHE_HOME: join(tmp, 'cache') };
const child = spawn(process.execPath, ['bin/trace-scope.mjs', '--port', '0'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
child.stderr.on('data', (d) => process.stderr.write(d));
const url = await new Promise((res, rej) => {
  child.stdout.on('data', (d) => {
    out += d;
    const m = out.match(/http:\/\/127\.0\.0\.1:\d+\//);
    if (m) res(m[0]);
  });
  child.on('exit', (c) => rej(new Error(`helper exited ${c}: ${out}`)));
  setTimeout(() => rej(new Error('helper did not start: ' + out)), 10_000);
});
console.log('helper at', url);

const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const errors = [];
let ok = false;
const shots = process.env.SMOKE_SHOTS ?? 'docs';
mkdirSync(shots, { recursive: true });
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));

  await page.goto(url, { waitUntil: 'networkidle0' });
  // 1. Sessions sidebar lists the fixture sessions, newest first.
  await page.waitForSelector('#sb-list .sb-item', { timeout: 10_000 });
  const items = await page.$$eval('#sb-list .sb-item', (els) => els.map((e) => e.querySelector('.sb-proj')?.textContent));
  console.log('sidebar:', items);
  assert(items.length === 4, `expected 4 sessions (subagents hidden), got ${items.length}`);
  assert(items[0] === 'it\'s "q" $(touch pwned) dir', 'newest session first');
  // the newest session is open
  await page.waitForSelector('.tl-row');
  const opened = await page.evaluate(() => window.__traceScope.state.view.id);
  assert(opened.startsWith('cc:'), `newest local session should open on boot, got ${opened}`);

  // 2. Filter by project and open another session.
  await page.type('#sb-filter', 'payments');
  await new Promise((r) => setTimeout(r, 150));
  const filtered = await page.$$eval('#sb-list .sb-item', (els) => els.length);
  assert(filtered === 2, `filter by project: expected 2, got ${filtered}`);
  await page.click('#sb-list li:last-child .sb-item');
  await page.waitForFunction(() => document.querySelectorAll('.ins.kind-loop').length > 0, { timeout: 5000 });
  const sel = await page.$eval('#sb-list .sb-item.on .sb-proj', (e) => e.textContent);
  assert(sel === 'payments', 'clicked session is highlighted');
  await page.screenshot({ path: join(shots, 'helper-sessions.png') });

  // 3. API refuses requests without the token.
  const status = await page.evaluate(async () => (await fetch('/api/sessions')).status);
  assert(status === 401, `token-less API call should be 401, got ${status}`);
  errors.splice(0, errors.length, ...errors.filter((e) => !/401/.test(e)));

  if (existsSync(launchLog)) console.log('launches:', readFileSync(launchLog, 'utf8'));
  assert(!errors.length, 'console errors: ' + errors.join(' | '));
  ok = true;
  console.log('smoke-helper OK');
} catch (err) {
  console.error('smoke-helper FAIL:', err.message, errors.length ? `\nconsole: ${errors.join(' | ')}` : '');
} finally {
  await browser.close();
  child.kill();
  rmSync(tmp, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
}
