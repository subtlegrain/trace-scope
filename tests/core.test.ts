import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contextSeries, filterSteps, toolTable, totals, waterfall } from '../src/core/aggregate';
import { detectFormat } from '../src/core/detect';
import { detectLoops, runDetectors, stableStringify } from '../src/core/detectors';
import { readInput } from '../src/core/input';
import { parseTrace } from '../src/core/normalize';
import type { Step } from '../src/core/types';

const fx = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');
const sample = (name: string) => readFileSync(join(__dirname, '..', 'src', 'samples', name), 'utf8');
const roles = (steps: Step[]) => steps.map((s) => s.role);

describe('OpenAI chat messages', () => {
  const t = parseTrace(fx('openai.json'), 'openai');

  it('detects the format', () => expect(t.format).toBe('openai'));

  it('produces the right steps', () => {
    expect(t.steps).toHaveLength(7);
    expect(roles(t.steps)).toEqual(['system', 'user', 'tool_call', 'tool_call', 'tool_result', 'tool_result', 'assistant']);
  });

  it('pairs tool calls with results by id (even out of order)', () => {
    const [paris, berlin, rBerlin, rParis] = t.steps.slice(2, 6);
    expect(paris.toolName).toBe('get_weather');
    expect(paris.args).toEqual({ city: 'Paris' });
    expect(paris.pairIndex).toBe(rParis.index);
    expect(rParis.pairIndex).toBe(paris.index);
    expect(berlin.pairIndex).toBe(rBerlin.index);
    expect(rBerlin.toolName).toBe('get_weather');
  });

  it('sums real usage', () => {
    expect(t.usage).toEqual({ input: 200, output: 50, cacheRead: 80, cacheCreation: 0 });
    // Output tokens attributed to the assistant steps, marked as real.
    const produced = t.steps.filter((s) => s.role === 'tool_call' || s.role === 'assistant');
    expect(produced.reduce((a, s) => a + s.tokens, 0)).toBe(50);
    expect(produced.every((s) => !s.tokensEstimated)).toBe(true);
    // User / tool steps are estimates.
    expect(t.steps[1].tokensEstimated).toBe(true);
  });

  it('snaps the context series to real usage', () => {
    const series = contextSeries(t.steps);
    expect(series[3]).toBe(130); // prompt 100 + completion 30 after the tool-call message
    expect(series[6]).toBe(200); // 120 + 80 cached + 20 completion... = 200
  });
});

describe('Anthropic messages (JSONL)', () => {
  const t = parseTrace(fx('anthropic.jsonl'), 'anthropic');

  it('detects the format', () => expect(t.format).toBe('anthropic'));

  it('produces the right steps', () => {
    expect(roles(t.steps)).toEqual(['user', 'assistant', 'tool_call', 'tool_call', 'tool_result', 'tool_result', 'assistant']);
  });

  it('pairs tool_use with tool_result and flags is_error', () => {
    const ls = t.steps[2];
    const read = t.steps[3];
    expect(ls.pairIndex).toBe(4);
    expect(read.pairIndex).toBe(5);
    expect(t.steps[5].isError).toBe(true);
    expect(t.steps[5].toolName).toBe('read_file');
    expect(t.steps[4].isError).toBe(false);
  });

  it('sums real usage', () => {
    expect(t.usage).toEqual({ input: 170, output: 55, cacheRead: 10, cacheCreation: 5 });
    expect(t.model).toBe('claude-sonnet-4-5');
  });

  it('accepts a request body object with system + messages', () => {
    const body = JSON.stringify({ system: 'Be brief.', messages: fx('anthropic.jsonl').trim().split('\n').map((l) => JSON.parse(l)) });
    const t2 = parseTrace(body);
    expect(t2.format).toBe('anthropic');
    expect(t2.steps[0].role).toBe('system');
    expect(t2.steps).toHaveLength(8);
  });
});

describe('Claude Code session JSONL', () => {
  const t = parseTrace(fx('claude-code.jsonl'), 'cc');

  it('detects the format', () => expect(t.format).toBe('claude-code'));

  it('produces the right steps (ignoring summary / snapshot lines)', () => {
    expect(roles(t.steps)).toEqual(['user', 'assistant', 'tool_call', 'tool_result', 'tool_call', 'tool_result', 'assistant']);
    expect(t.skipped).toBe(0);
  });

  it('pairs tool calls with results', () => {
    expect(t.steps[2].pairIndex).toBe(3);
    expect(t.steps[4].pairIndex).toBe(5);
    expect(t.steps[5].isError).toBe(true);
    expect(t.steps[5].toolName).toBe('Bash');
  });

  it('deduplicates usage repeated across streamed lines of one message', () => {
    expect(t.usage).toEqual({ input: 6, output: 100, cacheRead: 2200, cacheCreation: 1300 });
    expect(t.steps[1].tokens + t.steps[2].tokens).toBe(50);
  });

  it('derives durations from timestamps (tool latency measured from its call)', () => {
    expect(t.hasTimestamps).toBe(true);
    expect(t.steps[3].durationMs).toBe(250);
    expect(t.steps[5].durationMs).toBe(10_000);
    const tot = totals(t.steps);
    expect(tot.durationMs).toBe(18_000);
    const wf = waterfall(t.steps, 'time');
    expect(wf.total).toBe(18_000);
    expect(wf.spans[5]).toEqual({ start: 5_000, width: 10_000 });
  });

  it('context series follows real usage', () => {
    const series = contextSeries(t.steps);
    expect(series[2]).toBe(1053);
    expect(series[6]).toBe(1321);
  });
});

describe('format detection', () => {
  it('distinguishes the three formats', () => {
    expect(detectFormat(readInput(fx('openai.json')).records)).toBe('openai');
    expect(detectFormat(readInput(fx('anthropic.jsonl')).records)).toBe('anthropic');
    expect(detectFormat(readInput(fx('claude-code.jsonl')).records)).toBe('claude-code');
  });

  it('accepts a JSON array of Anthropic messages', () => {
    const arr = JSON.stringify(fx('anthropic.jsonl').trim().split('\n').map((l) => JSON.parse(l)));
    expect(parseTrace(arr).format).toBe('anthropic');
  });

  it('accepts OpenAI messages as JSONL', () => {
    const jsonl = (JSON.parse(fx('openai.json')) as unknown[]).map((m) => JSON.stringify(m)).join('\n');
    const t = parseTrace(jsonl);
    expect(t.format).toBe('openai');
    expect(t.steps).toHaveLength(7);
  });
});

describe('detectors', () => {
  it('loop detector fires on repeated identical tool calls (key order ignored)', () => {
    const t = parseTrace(fx('loop.json'));
    const loops = detectLoops(t.steps);
    expect(loops).toHaveLength(1);
    expect(loops[0].kind).toBe('loop');
    expect(loops[0].severity).toBe('critical');
    expect(loops[0].steps).toEqual([1, 3, 5]);
    expect(loops[0].title).toContain('search called 3×');
  });

  it('does not fire on distinct calls', () => {
    const t = parseTrace(fx('openai.json'));
    expect(detectLoops(t.steps)).toHaveLength(0);
  });

  it('stableStringify ignores key order', () => {
    expect(stableStringify({ a: 1, b: [1, { d: 2, c: 3 }] })).toBe(stableStringify({ b: [1, { c: 3, d: 2 }], a: 1 }));
  });

  it('surfaces errors, oversized results and the most expensive step', () => {
    const t = parseTrace(fx('anthropic.jsonl'));
    const ins = runDetectors(t.steps, 0, { oversizedTokens: 2 });
    expect(ins.some((i) => i.kind === 'error' && i.steps.includes(5))).toBe(true);
    expect(ins.some((i) => i.kind === 'oversized')).toBe(true);
    expect(ins.some((i) => i.kind === 'expensive')).toBe(true);
    expect(ins[0].severity).toBe('critical');
  });

  it('flags context near the window limit', () => {
    const t = parseTrace(fx('claude-code.jsonl'));
    const ins = runDetectors(t.steps, 1900, { windowLimit: 2000 });
    expect(ins.find((i) => i.kind === 'context')?.title).toContain('95%');
  });
});

describe('robustness', () => {
  it('skips malformed lines with a counted warning instead of crashing', () => {
    const t = parseTrace(fx('malformed.jsonl'));
    expect(t.skipped).toBe(2);
    expect(t.warnings.filter((w) => w.includes('malformed'))).toHaveLength(2);
    expect(roles(t.steps)).toEqual(['user', 'assistant', 'tool_call', 'tool_result', 'assistant']);
    expect(t.steps[2].pairIndex).toBe(3);
  });

  it('handles empty and garbage input', () => {
    expect(parseTrace('').steps).toHaveLength(0);
    const g = parseTrace('lorem\nipsum');
    expect(g.steps).toHaveLength(0);
    expect(g.skipped).toBe(2);
  });

  it('estimates tokens as chars/4 when no usage exists', () => {
    const t = parseTrace(JSON.stringify([{ role: 'user', content: 'x'.repeat(41) }]));
    expect(t.steps[0].tokens).toBe(11);
    expect(t.steps[0].tokensEstimated).toBe(true);
    expect(t.usage).toBeNull();
  });
});

describe('aggregations', () => {
  const t = parseTrace(fx('claude-code.jsonl'));
  it('builds a per-tool table', () => {
    const rows = toolTable(t.steps);
    const bash = rows.find((r) => r.name === 'Bash')!;
    expect(bash).toMatchObject({ calls: 1, errors: 1, durationMs: 10_000 });
    expect(rows.find((r) => r.name === 'Read')).toMatchObject({ calls: 1, errors: 0 });
  });

  it('filters by full text with AND semantics', () => {
    expect(filterSteps(t.steps, 'npm test')).toEqual([4]);
    expect(filterSteps(t.steps, 'BASH')).toEqual([4, 5]);
    expect(filterSteps(t.steps, '')).toHaveLength(7);
  });

  it('lays out a token waterfall cumulatively', () => {
    const wf = waterfall(t.steps, 'tokens');
    expect(wf.spans[1].start).toBe(t.steps[0].tokens);
    expect(wf.total).toBe(t.steps.reduce((a, s) => a + s.tokens, 0));
  });
});

describe('bundled samples', () => {
  it.each([
    ['openai-rag-agent.json', 'openai'],
    ['anthropic-etl-fix.json', 'anthropic'],
    ['claude-code-session.jsonl', 'claude-code'],
  ])('%s parses as %s with a loop or error insight', (file, format) => {
    const t = parseTrace(sample(file), file);
    expect(t.format).toBe(format);
    expect(t.skipped).toBe(0);
    expect(t.steps.length).toBeGreaterThan(15);
    const ins = runDetectors(t.steps, totals(t.steps).peakContext);
    expect(ins.some((i) => i.kind === 'error')).toBe(true);
    const orphanResults = t.steps.filter((s) => s.role === 'tool_result' && s.pairIndex === undefined);
    expect(orphanResults).toHaveLength(0);
  });

  it('samples include a loop', () => {
    const loops = ['openai-rag-agent.json', 'claude-code-session.jsonl'].map((f) => detectLoops(parseTrace(sample(f)).steps).length);
    expect(loops.every((n) => n > 0)).toBe(true);
  });
});
