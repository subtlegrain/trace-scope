// Browser smoke test. Runs only if a Chromium/Chrome binary already exists
// (set CHROME_PATH or have google-chrome / chromium on PATH). Never downloads one.
import { spawn, execSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const candidates = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean);
const exe = candidates.find((p) => existsSync(p));
if (!exe) {
  console.log('smoke: no Chromium binary found, skipping');
  process.exit(0);
}

const port = Number(process.env.SMOKE_PORT ?? 47391);
const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(port), '--strictPort'], { stdio: 'pipe' });
const fail = (msg) => { console.error('smoke FAIL:', msg); server.kill(); process.exit(1); };
await new Promise((res) => { server.stdout.on('data', (d) => d.toString().includes(String(port)) && res()); setTimeout(res, 8000); });

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`http://localhost:${port}/`);
if (!(await page.title()).includes('trace-scope')) fail('port ' + port + ' is serving something else');
await page.waitForSelector('.tl-row', { timeout: 10000, state: 'attached' }).catch((e) => fail(e.message + ' errors: ' + errors.join(' | ')));
await page.waitForTimeout(400);

const rows = await page.locator('.tl-row').count();
const maxRows = await page.locator('.tl-row.max').count();
const insights = await page.locator('.ins').count();
const svgPath = await page.locator('#chart svg path').count();
const toolsRows = await page.locator('#tools tbody tr').count();
console.log({ rows, maxRows, insights, svgPath, toolsRows });
if (rows < 10 || insights < 3 || svgPath < 2 || toolsRows < 3) fail('UI did not render expected elements');

mkdirSync('docs', { recursive: true });
await page.screenshot({ path: 'docs/screenshot.png' });

// keyboard stepping
const before = await page.evaluate(() => window.__traceScope.state.selected);
await page.keyboard.press('j');
await page.keyboard.press('j');
const after = await page.evaluate(() => window.__traceScope.state.selected);
if (after === before) fail('j did not move selection');
await page.keyboard.press('k');
const back = await page.evaluate(() => window.__traceScope.state.selected);
if (back >= after) fail('k did not move selection back');

// filter
await page.keyboard.press('/');
await page.keyboard.type('Bash');
await page.waitForTimeout(200);
const filtered = await page.locator('.tl-row').count();
console.log({ filtered });
if (filtered < 1 || filtered >= rows) fail('filter did not narrow rows');
await page.keyboard.press('Escape');

// other samples
for (const id of ['sample:openai', 'sample:anthropic']) {
  await page.selectOption('#session', id);
  await page.waitForTimeout(300);
  const fmt = await page.locator('#format').innerText();
  const n = await page.locator('.tl-row').count();
  console.log(id, fmt, n);
  if (n < 10) fail(`${id} did not render`);
  await page.screenshot({ path: `docs/${id.split(':')[1]}.png` });
}

// drop a file with a malformed line via the file input
writeFileSync('/tmp/ts-smoke.jsonl', '{"role":"user","content":"hi"}\nnot json\n{"role":"assistant","content":[{"type":"text","text":"hello"}]}\n');
await page.setInputFiles('#file', '/tmp/ts-smoke.jsonl');
await page.waitForTimeout(500);
const parseNote = await page.locator('.kind-parse').count();
const opts = await page.locator('#session option').allInnerTexts();
console.log({ parseNote, opts });
if (!parseNote) fail('malformed-line warning not shown');

// persistence across reload
await page.reload();
await page.waitForSelector('.tl-row', { state: 'attached' });
const persisted = await page.locator('#session option', { hasText: 'ts-smoke.jsonl' }).count();
console.log({ persisted });
if (!persisted) fail('session not persisted in IndexedDB');

await browser.close();
server.kill();
if (errors.length) fail('console errors: ' + errors.join(' | '));
console.log('smoke OK');
process.exit(0);
