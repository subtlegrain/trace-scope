// Browser smoke test of the local helper: starts `bin/trace-scope.mjs` against a
// fixture CLAUDE_CONFIG_DIR and drives the app with puppeteer-core.
// Needs an existing Chrome (CHROME_PATH or /usr/bin/google-chrome); never downloads one.
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
// A stub `claude` on PATH, so the helper's "is claude installed?" check is deterministic.
mkdirSync(join(tmp, 'bin'));
writeFileSync(join(tmp, 'bin', 'claude'), '#!/bin/sh\nexit 0\n');
chmodSync(join(tmp, 'bin', 'claude'), 0o755);
const env = { ...process.env, PATH: `${join(tmp, 'bin')}:${process.env.PATH}`, CLAUDE_CONFIG_DIR: fx.home, TRACE_SCOPE_FAKE_LAUNCH: launchLog, TRACE_SCOPE_NO_OPEN: '1', XDG_CACHE_HOME: join(tmp, 'cache') };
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
  await browser.defaultBrowserContext().overridePermissions(url.replace(/\/$/, ''), ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
  const fixPosts = [];
  page.on('request', (r) => r.url().endsWith('/api/fix') && fixPosts.push({ body: JSON.parse(r.postData() ?? '{}'), headers: r.headers() }));
  // Wait until visible, then click in the page (robust against re-renders between lookup and click).
  const tap = async (sel) => {
    await page.waitForSelector(sel, { visible: true, timeout: 10_000 });
    await page.$eval(sel, (e) => e.click());
  };
  const launches = () => (existsSync(launchLog) ? readFileSync(launchLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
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
  await tap('#sb-list li:last-child .sb-item');
  await page.waitForFunction(() => document.querySelectorAll('.ins.kind-loop').length > 0, { timeout: 5000 });
  const sel = await page.$eval('#sb-list .sb-item.on .sb-proj', (e) => e.textContent);
  assert(sel === 'payments', 'clicked session is highlighted');
  await page.screenshot({ path: join(shots, 'helper-sessions.png') });

  // 3. API refuses requests without the token.
  const status = await page.evaluate(async () => (await fetch('/api/sessions')).status);
  assert(status === 401, `token-less API call should be 401, got ${status}`);
  errors.splice(0, errors.length, ...errors.filter((e) => !/401/.test(e)));

  // 4. Usage view renders real numbers from the fixture sessions.
  await tap('#views [data-view="usage"]');
  await page.waitForSelector('#usage .u-stats .tile', { timeout: 10_000 });
  const tilesText = await page.$$eval('#usage .u-stats .tile', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ')));
  console.log('usage tiles:', tilesText);
  const billed = tilesText.find((t) => t.startsWith('Billed tokens'));
  assert(billed && /468k/.test(billed), `billed tokens should be 468k (61,190 + 1,600 + 292,000 + 113,000 = 467,790), got ${billed}`);
  assert(tilesText.some((t) => /Cache hit rate 63%/.test(t)), "cache hit rate 292k / 466k = 63%");
  assert(tilesText.some((t) => /80% of window 1 \/ 3/.test(t)), '1 of 3 sessions near the window');
  const bars = await page.$$eval('#u-chart svg path, #u-chart svg rect:not(.hit)', (els) => els.length);
  assert(bars >= 3, `daily chart should draw bars, got ${bars}`);
  const findings = await page.$$eval('#usage .u-findings .ins', (els) => els.map((e) => e.querySelector('.ins-title')?.textContent));
  console.log('findings:', findings);
  assert(findings.length === 5 && /Bash loops on the same call in 2 sessions/.test(findings[0]), 'recurring loop finding');
  const projRows = await page.$$eval('#usage .u-table tbody tr[data-drill-project]', (els) => els.length);
  assert(projRows === 2, 'two projects');
  await page.screenshot({ path: join(shots, 'usage.png') });
  // drill into the most expensive session
  await tap('#usage .u-grid section:nth-child(2) tbody tr');
  await page.waitForFunction(() => !document.body.classList.contains('view-usage') && window.__traceScope.state.view.id.includes('000000000001'), { timeout: 5000 });
  await page.waitForSelector('.tl-row');

  // 5. Fix on a session insight: confirm dialog shows dir + command, confirm POSTs and the helper "launches".
  await page.waitForSelector('.ins.kind-loop .btn.fix');
  assert((await page.$eval('.ins.kind-loop .btn.fix', (b) => b.textContent.trim())) === 'Fix with Claude Code', 'helper mode shows "Fix with Claude Code"');
  await tap('.ins.kind-loop .btn.fix');
  await page.waitForSelector('#fix-dialog[open]');
  const dlg = await page.evaluate(() => ({ cwd: document.querySelector('#fx-cwd').textContent, cmd: document.querySelector('#fx-cmd').textContent }));
  console.log('dialog:', dlg.cwd, '|', dlg.cmd.slice(0, 120) + '…');
  assert(dlg.cwd === fx.payments, 'dialog shows the project dir');
  assert(dlg.cmd.startsWith(`cd '${fx.payments}' && claude '`) && dlg.cmd.includes('same Bash command 4 times'), 'dialog shows the full command');
  await page.screenshot({ path: join(shots, 'fix-dialog.png') });
  await tap('#fx-run');
  await page.waitForFunction(() => !document.querySelector('#fix-dialog').open, { timeout: 5000 });
  assert(fixPosts.length === 1, 'one POST /api/fix');
  const post = fixPosts[0];
  assert(post.body.projectDir === fx.payments && post.body.sessionIds.length === 1 && post.body.finding.kind === 'loop' && post.body.finding.tool === 'Bash' && post.body.finding.count === 4, 'request carries finding metadata, session and dir');
  assert(post.headers['x-trace-scope-token'], 'request carries the token');
  let l = launches();
  assert(l.length === 1 && l[0].cwd === fx.payments, 'helper launched in the project dir');
  assert(dlg.cmd.endsWith(`'${l[0].prompt.replace(/'/g, "'\\''")}'`), 'launched prompt is exactly the one shown');
  assert(l[0].command.cmd === 'x-terminal-emulator', 'first Linux terminal candidate');
  await page.waitForSelector('.ins.kind-loop .fix-last');

  // 6. Fix on a recurring finding in a directory full of shell metacharacters.
  await tap('#views [data-view="usage"]');
  await page.waitForSelector('#usage .u-findings .kind-cache .btn.fix');
  await tap('#usage .u-findings .kind-cache .btn.fix');
  await page.waitForSelector('#fix-dialog[open]');
  assert((await page.$eval('#fx-cwd', (e) => e.textContent)) === fx.weird, 'weird dir shown verbatim');
  await tap('#fx-run');
  await page.waitForFunction(() => !document.querySelector('#fix-dialog').open, { timeout: 5000 });
  l = launches();
  assert(l.length === 2 && l[1].cwd === fx.weird, 'launched in the weird dir');
  assert(l[1].script.includes(`cd -- '${fx.weird.replace(/'/g, "'\\''")}'`), 'launcher quotes the dir');
  assert(!existsSync(join(fx.weird, 'pwned')) && !existsSync('pwned'), 'nothing was executed from the dir name');
  assert(!/["`$]/.test(l[1].prompt), 'prompt has no shell-special characters');

  // 7. Fixes history lists both launches.
  await tap('#views [data-view="fixes"]');
  const hist = await page.$$eval('#fixes .fx-item', (els) => els.map((e) => e.querySelector('.fx-top').textContent.trim()));
  console.log('history:', hist);
  assert(hist.length === 2 && hist.every((h) => h.startsWith('launched')), 'history has the two launches');
  await page.screenshot({ path: join(shots, 'fixes.png') });

  // 8. A trace without a helper session (a bundled sample) gets "Copy command" instead.
  await tap('#views [data-view="session"]');
  await page.select('#session', 'sample:claude-code');
  await page.waitForFunction(() => window.__traceScope.state.view.id === 'sample:claude-code');
  await page.waitForSelector('.ins.kind-loop .btn.fix');
  assert((await page.$eval('.ins.kind-loop .btn.fix', (b) => b.textContent.trim())) === 'Copy command', 'non-helper trace offers Copy command');
  await tap('.ins.kind-loop .btn.fix');
  await page.waitForFunction(() => document.querySelector('#toast').classList.contains('show'));
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  console.log('clipboard:', clip.slice(0, 90) + '…');
  assert(clip.startsWith("cd '/Users/dev/acme/payments' && claude '"), 'copied cd <dir> && claude <prompt>');
  assert(fixPosts.length === 2, 'copy does not call the helper');

  console.log('launches:', l.map((x) => `${x.command.cmd} in ${x.cwd}`));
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
