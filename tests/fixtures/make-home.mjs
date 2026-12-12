// Builds a fake CLAUDE_CONFIG_DIR with a few Claude Code sessions, relative to
// `now`, plus the real project directories they point at. Used by the unit
// tests (fixed `now`) and the browser smoke test (current time).

import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DAY = 86_400_000;

/** Folder name Claude Code uses for a project path. */
export const encodeProject = (p) => p.replace(/[^A-Za-z0-9]/g, '-');

function session({ sessionId, cwd, t0, turns }) {
  const lines = [];
  let t = t0;
  let n = 0;
  const ts = () => new Date((t += 2000)).toISOString();
  const base = () => ({ sessionId, cwd, version: '2.1.4', uuid: `${sessionId}-${n++}` });
  lines.push(JSON.stringify({ type: 'summary', summary: `Session ${sessionId}`, leafUuid: 'x' }));
  for (const turn of turns) {
    if (turn.user) lines.push(JSON.stringify({ ...base(), type: 'user', timestamp: ts(), message: { role: 'user', content: turn.user } }));
    if (turn.tool) {
      const id = `toolu_${n}`;
      const msgId = `msg_${sessionId}_${n}`;
      const usage = turn.usage;
      lines.push(JSON.stringify({ ...base(), type: 'assistant', timestamp: ts(), message: { id: msgId, role: 'assistant', model: 'claude-sonnet-4-5', content: [{ type: 'tool_use', id, name: turn.tool, input: turn.input }], usage } }));
      lines.push(JSON.stringify({ ...base(), type: 'user', timestamp: ts(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: turn.result, is_error: !!turn.error }] } }));
    }
    if (turn.say) {
      lines.push(JSON.stringify({ ...base(), type: 'assistant', timestamp: ts(), message: { id: `msg_${sessionId}_${n}`, role: 'assistant', model: 'claude-sonnet-4-5', content: [{ type: 'text', text: turn.say }], usage: turn.usage } }));
    }
  }
  return lines.join('\n') + '\n';
}

const u = (input, cacheRead, cacheCreation, output) => ({ input_tokens: input, cache_read_input_tokens: cacheRead, cache_creation_input_tokens: cacheCreation, output_tokens: output });

/**
 * @returns {{ home: string, projectsDir: string, payments: string, weird: string, sessions: Record<string,string> }}
 */
export function makeHome(root, now = Date.now()) {
  const home = join(root, 'claude-home');
  const work = join(root, 'work');
  const payments = join(work, 'payments');
  // A project dir designed to break naive shell quoting.
  const weird = join(work, `it's "q" $(touch pwned) dir`);
  mkdirSync(payments, { recursive: true });
  mkdirSync(weird, { recursive: true });
  const pdir = join(home, 'projects');
  const pA = join(pdir, encodeProject(payments));
  const pB = join(pdir, encodeProject(weird));
  mkdirSync(pA, { recursive: true });
  mkdirSync(pB, { recursive: true });

  const big = 'x'.repeat(24_000); // ~6k tokens
  const loopTurn = { tool: 'Bash', input: { command: 'npm test -- --run webhook' }, result: 'Error: 1 test failed\n  retries failed', error: true };

  // Session 1: payments, 2 days ago: loop of 4 identical Bash calls (all failing), 2 oversized Reads, near the window.
  const s1 = 'aaaaaaaa-0000-4000-8000-000000000001';
  writeFileSync(join(pA, `${s1}.jsonl`), session({
    sessionId: s1, cwd: payments, t0: now - 2 * DAY,
    turns: [
      { user: 'Fix the flaky webhook retry test' },
      { tool: 'Read', input: { file_path: `${payments}/src/webhooks/retry.ts` }, result: big, usage: u(10, 0, 20_000, 100) },
      { tool: 'Read', input: { file_path: `${payments}/src/generated/schema.ts` }, result: big, usage: u(10, 20_000, 8_000, 100) },
      { ...loopTurn, usage: u(10, 28_000, 2_000, 50) },
      { ...loopTurn, usage: u(10, 30_000, 2_000, 50) },
      { ...loopTurn, usage: u(10, 32_000, 2_000, 50) },
      { ...loopTurn, usage: u(10, 34_000, 2_000, 50) },
      { say: 'Done.', usage: u(10, 100_000, 70_000, 400) }, // peak 170,410 = 85% of 200k
    ],
  }));
  // malformed line + an unrelated event type
  writeFileSync(join(pA, `${s1}.jsonl`), '{not json\n{"type":"file-history-snapshot","messageId":"x"}\n', { flag: 'a' });

  // Session 2: payments, 1 day ago: the same loop again (recurring across sessions).
  const s2 = 'aaaaaaaa-0000-4000-8000-000000000002';
  writeFileSync(join(pA, `${s2}.jsonl`), session({
    sessionId: s2, cwd: payments, t0: now - 1 * DAY,
    turns: [
      { user: 'Webhook test still flaky' },
      { ...loopTurn, usage: u(5, 10_000, 1_000, 40) },
      { ...loopTurn, usage: u(5, 11_000, 1_000, 40) },
      { ...loopTurn, usage: u(5, 12_000, 1_000, 40) },
      { say: 'Retried.', usage: u(5, 13_000, 1_000, 60) },
    ],
  }));

  // Subagent transcript inside session 2's folder.
  mkdirSync(join(pA, s2, 'subagents'), { recursive: true });
  writeFileSync(join(pA, s2, 'subagents', 'agent-a1.jsonl'), session({
    sessionId: s2, cwd: payments, t0: now - 1 * DAY + 60_000,
    turns: [{ tool: 'Grep', input: { pattern: 'retry' }, result: 'src/webhooks/retry.ts:12', usage: u(100, 0, 3_000, 20) }],
  }));

  // Session 3: weird dir, 40 days ago (outside the 30-day window), poor caching.
  const s3 = 'bbbbbbbb-0000-4000-8000-000000000003';
  writeFileSync(join(pB, `${s3}.jsonl`), session({
    sessionId: s3, cwd: weird, t0: now - 40 * DAY,
    turns: [
      { user: 'Summarise the repo' },
      { tool: 'Glob', input: { pattern: '**/*.md' }, result: 'README.md', usage: u(30_000, 0, 0, 200) },
      { say: 'It is a repo.', usage: u(31_000, 0, 0, 300) },
    ],
  }));

  // Session 4: weird dir, today: also poor caching (so it is a recurring project-level finding).
  const s4 = 'bbbbbbbb-0000-4000-8000-000000000004';
  writeFileSync(join(pB, `${s4}.jsonl`), session({
    sessionId: s4, cwd: weird, t0: now - 3 * 3_600_000,
    turns: [
      { user: 'Add a CHANGELOG' },
      { tool: 'Write', input: { file_path: `${weird}/CHANGELOG.md`, content: '# Changelog' }, result: 'File created', usage: u(20_000, 1_000, 0, 500) },
      { say: 'Added.', usage: u(21_000, 1_000, 0, 100) },
    ],
  }));

  // Things discovery must ignore.
  writeFileSync(join(pA, 'notes.txt'), 'not a session');
  try {
    symlinkSync('/etc/hostname', join(pA, 'escape.jsonl'));
  } catch {
    /* symlinks unsupported: nothing to test */
  }

  return { home, projectsDir: pdir, payments, weird, sessions: { s1, s2, s3, s4 } };
}
