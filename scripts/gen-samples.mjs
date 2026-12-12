// Generates the three bundled sample traces deterministically.
// Run: npm run gen:samples
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'samples');

// ---------- deterministic helpers ----------
let seed = 1337;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = (a) => a[Math.floor(rand() * a.length)];
const between = (lo, hi) => Math.round(lo + rand() * (hi - lo));
const est = (s) => Math.ceil(s.length / 4);
const hex = (n) => Array.from({ length: n }, () => '0123456789abcdef'[Math.floor(rand() * 16)]).join('');
const id = (p, n = 24) => `${p}${Array.from({ length: n }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz0123456789'[Math.floor(rand() * 58)]).join('')}`;
const uuid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;

const NOUNS = ['delivery', 'attempt', 'payload', 'endpoint', 'signature', 'event', 'queue', 'backoff', 'subscriber', 'receipt', 'ledger', 'invoice', 'cursor', 'batch'];
const VERBS = ['resolve', 'schedule', 'verify', 'enqueue', 'persist', 'compute', 'dispatch', 'hydrate', 'normalize', 'reconcile', 'flush', 'acquire'];
const cap = (s) => s[0].toUpperCase() + s.slice(1);

function genCode(approxChars, header) {
  const lines = header ? [...header] : [];
  let size = lines.join('\n').length;
  while (size < approxChars) {
    const v = pick(VERBS);
    const n = pick(NOUNS);
    const m = pick(NOUNS);
    const fn = `${v}${cap(n)}${cap(m)}`;
    const block = [
      '',
      `/**`,
      ` * ${cap(v)}s the ${n} for a given ${m}. Retries are handled by the caller.`,
      ` */`,
      `export async function ${fn}(ctx: WebhookContext, ${m}: ${cap(m)}Ref): Promise<${cap(n)}Result> {`,
      `  const ${n} = await ctx.store.load${cap(n)}(${m}.id);`,
      `  if (!${n}) {`,
      `    ctx.log.warn({ ${m}Id: ${m}.id }, '${n} not found while trying to ${v}');`,
      `    return { ok: false, reason: '${n.toUpperCase()}_MISSING' };`,
      `  }`,
      `  const started = ctx.clock.now();`,
      `  const result = await ctx.${pick(VERBS)}(${n}, { timeoutMs: ${between(2, 30) * 500} });`,
      `  ctx.metrics.histogram('webhook.${v}_${n}.ms', ctx.clock.now() - started);`,
      `  return { ok: result.status < 400, status: result.status, ${n} };`,
      `}`,
    ];
    lines.push(...block);
    size += block.join('\n').length + 1;
  }
  return lines;
}

const numbered = (lines) => lines.map((l, i) => `${String(i + 1).padStart(6)}\t${l}`).join('\n');

/* =====================================================================
 * 1. Claude Code session JSONL
 * ===================================================================*/
function claudeCode() {
  const sessionId = uuid();
  const cwd = '/Users/dev/acme/payments';
  let t = Date.parse('2026-12-10T14:02:11.000Z');
  const out = [];
  let parent = null;
  const OVERHEAD = 34_200; // system prompt + tool schemas + CLAUDE.md
  let visible = 0; // est. tokens of transcript content so far
  let prevCtx = 0;
  const base = () => ({ parentUuid: parent, isSidechain: false, userType: 'external', cwd, sessionId, version: '2.1.4', gitBranch: 'fix/webhook-retry-flake' });
  const push = (obj) => {
    out.push(obj);
    if (obj.uuid) parent = obj.uuid;
  };

  push({ type: 'file-history-snapshot', messageId: uuid(), snapshot: { trackedFileBackups: {}, timestamp: new Date(t).toISOString() }, isSnapshotUpdate: false });

  const user = (text) => {
    t += between(1500, 4000);
    visible += est(text);
    push({ ...base(), type: 'user', message: { role: 'user', content: text }, uuid: uuid(), timestamp: new Date(t).toISOString() });
  };

  // assistant turn: blocks streamed as separate lines sharing message id & usage
  const assistant = (blocks) => {
    const outText = blocks.map((b) => (b.type === 'text' ? b.text : b.type === 'thinking' ? b.thinking : JSON.stringify(b.input))).join('');
    const outputTokens = Math.max(12, Math.round(est(outText) * 1.05) + between(4, 30));
    t += between(1800, 3500) + outputTokens * between(18, 30);
    const ctxIn = OVERHEAD + visible;
    const usage = {
      input_tokens: between(3, 12),
      cache_creation_input_tokens: Math.max(0, ctxIn - prevCtx),
      cache_read_input_tokens: prevCtx,
      output_tokens: outputTokens,
      service_tier: 'standard',
    };
    usage.cache_creation_input_tokens = Math.max(0, ctxIn - usage.cache_read_input_tokens - usage.input_tokens);
    prevCtx = ctxIn + outputTokens;
    visible += est(outText);
    const msgId = id('msg_01');
    const reqId = id('req_011C');
    const ids = [];
    for (const b of blocks) {
      const block = b.type === 'tool_use' ? { ...b, id: id('toolu_01') } : b;
      if (b.type === 'tool_use') ids.push(block.id);
      push({
        ...base(), type: 'assistant', requestId: reqId,
        message: { id: msgId, type: 'message', role: 'assistant', model: 'claude-sonnet-4-5-20250929', content: [block], stop_reason: b.type === 'tool_use' ? 'tool_use' : null, stop_sequence: null, usage },
        uuid: uuid(), timestamp: new Date(t).toISOString(),
      });
      t += between(20, 120);
    }
    return ids;
  };

  const result = (toolId, content, { isError = false, ms = 80, extra } = {}) => {
    t += ms;
    visible += est(content);
    const block = { tool_use_id: toolId, type: 'tool_result', content };
    if (isError) block.is_error = true;
    push({ ...base(), type: 'user', message: { role: 'user', content: [block] }, uuid: uuid(), timestamp: new Date(t).toISOString(), toolUseResult: extra ?? (isError ? `Error: ${content.split('\n')[0]}` : { type: 'text' }) });
  };

  const call = (name, input, text) => assistant([...(text ? [{ type: 'text', text }] : []), { type: 'tool_use', name, input }])[0];

  user('The webhook retry test is flaky: `retries failed deliveries with backoff` fails maybe 1 in 5 runs on CI. Can you figure out why and fix it? Please don\'t just bump the timeout.');

  let ids = assistant([
    { type: 'thinking', thinking: 'Flaky backoff tests usually mean real timers or unseeded jitter. Find the test first, then the retry implementation.', signature: hex(64) },
    { type: 'text', text: 'I\'ll start by locating the failing test and the retry implementation it exercises.' },
    { type: 'tool_use', name: 'Grep', input: { pattern: 'retries failed deliveries', path: 'src', output_mode: 'content', '-n': true } },
  ]);
  result(ids[0], 'src/webhooks/__tests__/retry.test.ts:42:  it(\'retries failed deliveries with backoff\', async () => {', { ms: 240 });

  const testFile = genCode(9_000, ["import { describe, it, expect, vi } from 'vitest';", "import { createRetrier } from '../retry';", "import { fakeContext } from './helpers';"]);
  let tid = call('Read', { file_path: `${cwd}/src/webhooks/__tests__/retry.test.ts` });
  result(tid, numbered(testFile), { ms: 45 });

  const retryFile = genCode(22_000, ["import type { WebhookContext } from './types';", "import { jitter } from '../lib/backoff';", '', 'const MAX_ATTEMPTS = 5;', 'const BASE_DELAY_MS = 250;']);
  tid = call('Read', { file_path: `${cwd}/src/webhooks/retry.ts` });
  result(tid, numbered(retryFile), { ms: 38 });

  const dispatcherFile = genCode(31_000, ["import { createRetrier } from './retry';", "import { signPayload } from './signing';"]);
  tid = call('Read', { file_path: `${cwd}/src/webhooks/dispatcher.ts` }, 'The retrier delegates scheduling to the dispatcher, so let me read that too.');
  result(tid, numbered(dispatcherFile), { ms: 51 });

  tid = call('Grep', { pattern: 'setTimeout|Math\\.random', path: 'src/webhooks', output_mode: 'content', '-n': true });
  result(tid, ['src/webhooks/retry.ts:88:    const delay = BASE_DELAY_MS * 2 ** attempt + Math.random() * 100;', 'src/webhooks/retry.ts:91:    await new Promise((r) => setTimeout(r, delay));', 'src/webhooks/dispatcher.ts:212:  setTimeout(() => this.flush(), FLUSH_INTERVAL_MS);'].join('\n'), { ms: 310 });

  const testCmd = { command: 'npm test -- src/webhooks/__tests__/retry.test.ts', description: 'Run the retry test file' };
  const passOut = '\n> payments@3.14.0 test\n> vitest run src/webhooks/__tests__/retry.test.ts\n\n ✓ src/webhooks/__tests__/retry.test.ts (6 tests) 4127ms\n\n Test Files  1 passed (1)\n      Tests  6 passed (6)\n   Duration  5.84s';
  tid = call('Bash', testCmd, 'Found it: line 88 adds unseeded `Math.random()` jitter and line 91 uses a real `setTimeout`. Let me try to reproduce the flake.');
  result(tid, passOut, { ms: 6_900 });
  tid = call('Bash', testCmd);
  result(tid, passOut, { ms: 7_120 });
  tid = call('Bash', testCmd);
  const failOut = ' FAIL  src/webhooks/__tests__/retry.test.ts > retry > retries failed deliveries with backoff\nAssertionError: expected 3 to be 4 // Object.is equality\n\n- Expected\n+ Received\n\n- 4\n+ 3\n\n ❯ src/webhooks/__tests__/retry.test.ts:57:36\n\n Test Files  1 failed (1)\n      Tests  1 failed | 5 passed (6)\n\nExit code 1';
  result(tid, failOut, { isError: true, ms: 7_480 });

  const clockFile = genCode(6_000, ["export interface Clock { now(): number; sleep(ms: number): Promise<void> }"]);
  tid = call('Read', { file_path: `${cwd}/src/lib/clock.ts` }, 'Reproduced on the third run. The test advances fake time by a fixed 1.4s, but the jitter can push the 4th attempt past that window. There is an injectable clock already; checking it.');
  result(tid, numbered(clockFile), { ms: 33 });

  tid = call('Edit', { file_path: `${cwd}/src/webhooks/retry.ts`, old_string: '    const delay = BASE_DELAY_MS * 2 ** attempt + Math.random() * 100;\n    await new Promise((r) => setTimeout(r, delay));', new_string: '    const delay = BASE_DELAY_MS * 2 ** attempt + ctx.random() * 100;\n    await ctx.clock.sleep(delay);' });
  result(tid, 'String to replace not found in file.\nString:     const delay = BASE_DELAY_MS * 2 ** attempt + Math.random() * 100;', { isError: true, ms: 12, extra: 'Error: String to replace not found in file.' });

  tid = call('Read', { file_path: `${cwd}/src/webhooks/retry.ts`, offset: 80, limit: 20 }, 'The indentation must differ; re-reading the exact lines.');
  result(tid, numbered(retryFile.slice(79, 99)), { ms: 21 });

  tid = call('Edit', { file_path: `${cwd}/src/webhooks/retry.ts`, old_string: '      const delay = BASE_DELAY_MS * 2 ** attempt + Math.random() * 100;\n      await new Promise((r) => setTimeout(r, delay));', new_string: '      const delay = BASE_DELAY_MS * 2 ** attempt + ctx.random() * 100;\n      await ctx.clock.sleep(delay);' });
  result(tid, `The file ${cwd}/src/webhooks/retry.ts has been updated.`, { ms: 14 });

  tid = call('Edit', { file_path: `${cwd}/src/webhooks/__tests__/retry.test.ts`, old_string: '    const ctx = fakeContext();', new_string: '    const ctx = fakeContext({ random: () => 0.5 });' });
  result(tid, `The file ${cwd}/src/webhooks/__tests__/retry.test.ts has been updated.`, { ms: 11 });

  tid = call('Bash', { command: 'for i in $(seq 1 25); do npx vitest run src/webhooks/__tests__/retry.test.ts --reporter=dot || exit 1; done', description: 'Run the retry test 25 times' });
  result(tid, Array.from({ length: 25 }, () => '······').join('\n') + '\n\n 25/25 runs passed', { ms: 61_300 });

  assistant([{ type: 'text', text: 'Fixed. The flake came from unseeded jitter plus a real `setTimeout` in `retry.ts`. Both now go through the injected `ctx.random()` and `ctx.clock`, and the test pins jitter to 0.5. 25/25 consecutive runs pass.' }]);

  user('Nice. Can you check whether the other webhook consumers have the same pattern? Look at the whole src/consumers tree and the fixtures they use.');

  ids = assistant([
    { type: 'text', text: 'Scanning the consumers for the same jitter/timer pattern.' },
    { type: 'tool_use', name: 'Glob', input: { pattern: 'src/consumers/**/*.ts' } },
  ]);
  const consumers = ['billing', 'refunds', 'disputes', 'payouts', 'subscriptions', 'ledger-sync'];
  result(ids[0], consumers.flatMap((c) => [`${cwd}/src/consumers/${c}/handler.ts`, `${cwd}/src/consumers/${c}/retry.ts`]).join('\n'), { ms: 95 });

  for (const c of consumers) {
    const f = genCode(between(38_000, 56_000), [`// consumer: ${c}`, "import { createRetrier } from '../../webhooks/retry';"]);
    tid = call('Read', { file_path: `${cwd}/src/consumers/${c}/handler.ts` });
    result(tid, numbered(f), { ms: between(30, 70) });
  }

  const fixtureEvents = JSON.stringify(Array.from({ length: 260 }, (_, i) => ({ id: `evt_${hex(20)}`, type: pick(['invoice.paid', 'charge.refunded', 'payout.failed', 'customer.subscription.updated']), created: 1765370000 + i * 37, data: { object: { id: `obj_${hex(14)}`, amount: between(100, 99_000), currency: 'usd', status: pick(['succeeded', 'pending', 'failed']), metadata: { tenant: `t_${hex(6)}` } } }, livemode: false })), null, 2);
  tid = call('Read', { file_path: `${cwd}/src/consumers/__fixtures__/events.json` }, 'The handlers look fine; reading the shared fixtures to check for time-dependent data.');
  result(tid, fixtureEvents, { ms: 88 });

  tid = call('Grep', { pattern: 'Math\\.random|setTimeout', path: 'src/consumers', output_mode: 'content', '-n': true });
  result(tid, 'src/consumers/payouts/retry.ts:41:    await new Promise((r) => setTimeout(r, 200 * 2 ** n + Math.random() * 50));', { ms: 270 });

  assistant([{ type: 'text', text: 'Only `src/consumers/payouts/retry.ts:41` has the same pattern (real `setTimeout` + unseeded `Math.random`). The other five consumers already use `createRetrier` from the fixed module, so they inherit the fix. Want me to migrate payouts to `createRetrier` as well?' }]);
  return out.map((o) => JSON.stringify(o)).join('\n') + '\n';
}

/* =====================================================================
 * 2. OpenAI chat messages (RAG support agent, JSON array)
 * ===================================================================*/
function openai() {
  const msgs = [];
  let ctx = 1_150; // tool schemas
  const add = (m) => {
    msgs.push(m);
    ctx += est(typeof m.content === 'string' ? m.content : '') + (m.tool_calls ? est(JSON.stringify(m.tool_calls)) : 0);
  };
  const assistant = (content, calls) => {
    const tool_calls = calls?.map(([name, args]) => ({ id: id('call_', 24), type: 'function', function: { name, arguments: JSON.stringify(args) } }));
    const completion = est((content ?? '') + JSON.stringify(tool_calls ?? '')) + between(3, 18);
    const m = { role: 'assistant', content, ...(tool_calls ? { tool_calls } : {}), usage: { prompt_tokens: ctx, completion_tokens: completion, total_tokens: ctx + completion } };
    add(m);
    return tool_calls?.map((c) => c.id) ?? [];
  };
  const tool = (tool_call_id, name, content) => add({ role: 'tool', tool_call_id, name, content: typeof content === 'string' ? content : JSON.stringify(content) });

  add({ role: 'system', content: 'You are Acme Cloud\'s support assistant. Answer only from retrieved documentation and account data. Cite doc ids like [doc:123]. If the docs do not contain the answer, say so and offer to escalate. Never promise refunds; quote policy.' });
  add({ role: 'user', content: 'Hi, we\'re on the Enterprise annual plan (account ACME-88213). We over-provisioned seats in October. Can we get a prorated refund for the unused seats, and how long does it take?' });

  let [c] = assistant(null, [['search_docs', { query: 'enterprise annual plan prorated refund unused seats', top_k: 5 }]]);
  const hits = (q) => ({ query: q, results: [
    { id: 'doc:4410', title: 'Changing seat counts on annual plans', score: 0.71, snippet: 'Seats can be added at any time and are prorated to the end of the term. Seat reductions take effect at renewal…' },
    { id: 'doc:3172', title: 'Billing FAQ', score: 0.64, snippet: 'Invoices are issued on the 1st of each month for monthly plans and at the start of term for annual plans…' },
    { id: 'doc:5021', title: 'Credits vs refunds', score: 0.58, snippet: 'Account credits are applied automatically to the next invoice. See the refund policy for exceptions…' },
  ] });
  tool(c, 'search_docs', hits('enterprise annual plan prorated refund unused seats'));

  [c] = assistant(null, [['search_docs', { query: 'refund policy enterprise', top_k: 5 }]]);
  tool(c, 'search_docs', hits('refund policy enterprise'));
  [c] = assistant(null, [['search_docs', { query: 'refund policy enterprise', top_k: 5 }]]);
  tool(c, 'search_docs', hits('refund policy enterprise'));
  [c] = assistant(null, [['search_docs', { query: 'refund policy enterprise', top_k: 5 }]]);
  tool(c, 'search_docs', hits('refund policy enterprise'));

  [c] = assistant('The search index keeps returning the same three documents. Let me check the account directly.', [['get_account', { account_id: 'ACME88213' }]]);
  tool(c, 'get_account', { error: { code: 'ACCOUNT_NOT_FOUND', message: 'No account with id ACME88213. Account ids are of the form ACME-NNNNN.' } });

  [c] = assistant(null, [['get_account', { account_id: 'ACME-88213' }]]);
  tool(c, 'get_account', { id: 'ACME-88213', name: 'Acme Robotics GmbH', plan: 'enterprise_annual', term_start: '2026-04-01', term_end: '2027-03-31', seats: { purchased: 420, active: 351 }, billing_contact: 'finance@acme-robotics.example', csm: 'J. Okafor' });

  const policyPage = '<!doctype html><html><head><title>Refund Policy | Acme Cloud</title>' + Array.from({ length: 70 }, (_, i) => `<script src="/_next/static/chunks/${hex(16)}.js" defer></script><link rel="preload" href="/fonts/inter-${i}.woff2" as="font"/>`).join('') + '</head><body><nav class="nav">' + Array.from({ length: 120 }, (_, i) => `<a class="nav-link nav-link--${i}" href="/docs/${hex(6)}">Docs section ${i}</a>`).join('') + '</nav><main><h1>Refund policy</h1><p>Annual Enterprise plans: unused seats are not refunded mid-term. On request, the prorated value of seats removed within 90 days of purchase can be issued as account credit. Exceptions require approval from your Customer Success Manager. Approved refunds are processed within 5–10 business days to the original payment method.</p></main><footer>' + Array.from({ length: 90 }, (_, i) => `<div class="footer-col" data-i="${i}"><span>© Acme Cloud</span><a href="/legal/${hex(5)}">Legal ${i}</a></div>`).join('') + '</footer></body></html>';
  [c] = assistant(null, [['fetch_url', { url: 'https://acme.example/legal/refund-policy' }]]);
  tool(c, 'fetch_url', policyPage);

  assistant('Thanks for your patience. Here\'s what the policy says for account ACME-88213 (Enterprise annual, term Apr 1 2026 – Mar 31 2027):\n\n- **Mid-term seat reductions aren\'t refunded.** Seat reductions take effect at renewal [doc:4410].\n- **Exception:** seats removed within 90 days of purchase can be credited at their prorated value. Your October seats qualify if they were added on or after ~Aug 2026 [Refund policy].\n- **Cash refunds** need approval from your CSM (J. Okafor). Once approved they take **5–10 business days** to reach the original payment method.\n\nWant me to open a request with your CSM for the 69 unused seats?');
  add({ role: 'user', content: 'Yes please, go ahead.' });
  [c] = assistant(null, [['create_ticket', { account_id: 'ACME-88213', queue: 'csm', subject: 'Prorated credit/refund request: 69 unused Enterprise seats', priority: 'normal' }]]);
  tool(c, 'create_ticket', { ticket_id: 'CS-20931', status: 'open', assignee: 'J. Okafor', sla_hours: 24 });
  assistant('Done: ticket **CS-20931** is open with J. Okafor, who should reply within 24 hours. Anything else I can help with?');
  return JSON.stringify(msgs, null, 2) + '\n';
}

/* =====================================================================
 * 3. Anthropic Messages API request body (coding agent, JSON object)
 * ===================================================================*/
function anthropic() {
  const messages = [];
  const tu = (name, input) => ({ type: 'tool_use', id: id('toolu_01'), name, input });
  const tr = (use, content, is_error) => ({ type: 'tool_result', tool_use_id: use.id, content, ...(is_error ? { is_error: true } : {}) });
  const ask = (...blocks) => messages.push({ role: 'assistant', content: blocks });
  const reply = (...blocks) => messages.push({ role: 'user', content: blocks });

  messages.push({ role: 'user', content: 'Our nightly ETL job `load_orders.py` crashed last night. Here\'s the alert: "KeyError: \'shipping_address\'". Please find the cause and patch it so missing addresses don\'t kill the whole batch.' });

  let a = tu('list_files', { path: 'etl/' });
  ask({ type: 'text', text: 'Let me look at the ETL directory first.' }, a);
  reply(tr(a, 'etl/__init__.py\netl/load_orders.py\netl/transform.py\netl/schema.py\netl/tests/test_transform.py\netl/tests/fixtures/orders_sample.jsonl'));

  const transformSrc = ['import logging', 'from .schema import Order, Address', '', 'log = logging.getLogger(__name__)', '', '', 'def to_order(row: dict) -> Order:', '    addr = row["shipping_address"]', '    return Order(', '        id=row["id"],', '        total_cents=int(round(float(row["total"]) * 100)),', '        currency=row.get("currency", "USD"),', '        shipping=Address(', '            line1=addr["line1"],', '            city=addr["city"],', '            postal_code=addr["postal_code"],', '            country=addr["country"],', '        ),', '    )', '', '', 'def transform_batch(rows):', '    return [to_order(r) for r in rows]', ''];
  a = tu('read_file', { path: 'etl/transform.py' });
  ask(a);
  reply(tr(a, transformSrc.join('\n')));

  const fixture = Array.from({ length: 180 }, (_, i) => JSON.stringify({ id: `ord_${100000 + i}`, total: (between(500, 90000) / 100).toFixed(2), currency: 'EUR', created_at: `2026-12-09T${String(i % 24).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00Z`, ...(i % 37 === 11 ? { pickup_location: 'store_berlin_02' } : { shipping_address: { line1: `${between(1, 200)} ${pick(['Hauptstr.', 'Ringstr.', 'Bahnhofstr.'])}`, city: pick(['Berlin', 'Hamburg', 'Köln', 'München']), postal_code: String(between(10000, 99999)), country: 'DE' } }) })).join('\n');
  a = tu('read_file', { path: 'etl/tests/fixtures/orders_sample.jsonl' });
  ask({ type: 'text', text: 'Line 8 indexes `row["shipping_address"]` directly. Checking whether real data has rows without it.' }, a);
  reply(tr(a, fixture));

  a = tu('run_command', { cmd: 'python -m pytest etl/tests -q' });
  ask({ type: 'text', text: 'Some rows are store pickups with `pickup_location` and no `shipping_address`. Let me confirm the tests reproduce it.' }, a);
  reply(tr(a, 'F.\n=================================== FAILURES ===================================\n__________________________ test_transform_fixture_batch __________________________\n\n    def test_transform_fixture_batch():\n        rows = load_fixture("orders_sample.jsonl")\n>       orders = transform_batch(rows)\n\netl/tests/test_transform.py:14:\n_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _\netl/transform.py:23: in transform_batch\n    return [to_order(r) for r in rows]\netl/transform.py:8: in to_order\n    addr = row["shipping_address"]\nE   KeyError: \'shipping_address\'\n\nTraceback (most recent call last):\n  ...\n1 failed, 1 passed in 0.41s\nexit code 1', true));

  a = tu('read_file', { path: 'etl/schema.py' });
  ask(a);
  reply(tr(a, 'from dataclasses import dataclass\nfrom typing import Optional\n\n\n@dataclass(frozen=True)\nclass Address:\n    line1: str\n    city: str\n    postal_code: str\n    country: str\n\n\n@dataclass(frozen=True)\nclass Order:\n    id: str\n    total_cents: int\n    currency: str\n    shipping: Address\n'));

  a = tu('write_file', { path: 'etl/schema.py', content: 'from dataclasses import dataclass\nfrom typing import Optional\n\n\n@dataclass(frozen=True)\nclass Address:\n    line1: str\n    city: str\n    postal_code: str\n    country: str\n\n\n@dataclass(frozen=True)\nclass Order:\n    id: str\n    total_cents: int\n    currency: str\n    shipping: Optional[Address]\n    pickup_location: Optional[str] = None\n' });
  ask({ type: 'text', text: 'Pickup orders are legitimate, so I\'ll make `shipping` optional and keep `pickup_location` instead of dropping those rows.' }, a);
  reply(tr(a, 'Wrote 19 lines to etl/schema.py'));

  const patched = transformSrc.slice(0, 6).concat(['', 'def to_order(row: dict) -> Order:', '    addr = row.get("shipping_address")', '    shipping = Address(**{k: addr[k] for k in ("line1", "city", "postal_code", "country")}) if addr else None', '    if shipping is None and not row.get("pickup_location"):', '        raise ValueError(f"order {row.get(\'id\')} has neither shipping_address nor pickup_location")', '    return Order(', '        id=row["id"],', '        total_cents=int(round(float(row["total"]) * 100)),', '        currency=row.get("currency", "USD"),', '        shipping=shipping,', '        pickup_location=row.get("pickup_location"),', '    )', '', '', 'def transform_batch(rows):', '    out, bad = [], 0', '    for r in rows:', '        try:', '            out.append(to_order(r))', '        except (KeyError, ValueError) as e:', '            bad += 1', '            log.warning("skipping order %s: %s", r.get("id"), e)', '    if bad:', '        log.warning("skipped %d/%d orders", bad, len(rows))', '    return out', '']);
  a = tu('write_file', { path: 'etl/transform.py', content: patched.join('\n') });
  ask(a);
  reply(tr(a, 'Wrote 33 lines to etl/transform.py'));

  a = tu('run_command', { cmd: 'python -m pytest etl/tests -q' });
  ask(a);
  reply(tr(a, '..\n2 passed in 0.38s'));

  ask({ type: 'text', text: 'Fixed. **Cause:** 5 of 180 orders in the sample (every 37th, store pickups) have `pickup_location` and no `shipping_address`, and `to_order` indexed the key directly.\n\n**Patch:**\n- `schema.py`: `Order.shipping` is now `Optional[Address]` and there\'s a new `pickup_location` field.\n- `transform.py`: pickups map to `shipping=None`. Rows with neither field are logged and skipped instead of aborting the batch.\n\nTests pass (2/2). Consider adding an alert on the "skipped N orders" log line so silent drops stay visible.' });

  return JSON.stringify({ model: 'claude-sonnet-4-5', max_tokens: 8192, system: 'You are a careful senior data engineer working in a Python monorepo. Use the tools to inspect files and run commands. Make minimal, well-tested changes and explain the root cause.', tools: [{ name: 'list_files' }, { name: 'read_file' }, { name: 'write_file' }, { name: 'run_command' }], messages }, null, 2) + '\n';
}

writeFileSync(join(outDir, 'claude-code-session.jsonl'), claudeCode());
writeFileSync(join(outDir, 'openai-rag-agent.json'), openai());
writeFileSync(join(outDir, 'anthropic-etl-fix.json'), anthropic());
console.log('samples written to', outDir);
