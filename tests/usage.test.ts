import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defaultCachePath, SummaryCache } from '../server/cache.mjs';
import { discoverSessions } from '../server/discover.mjs';
import { errorKey } from '../server/summarize.mjs';
import { aggregateUsage, cacheHitRate, costUnits, crossFindings, lastDays, windowFor, type SessionSummary } from '../src/core/usage';
import { makeHome } from './fixtures/make-home.mjs';

const NOW = Date.parse('2026-12-10T12:00:00Z');
let tmp: string;
let fx: ReturnType<typeof makeHome>;
let all: SessionSummary[];

beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'ts-usage-'));
  fx = makeHome(tmp, NOW);
  all = (await new SummaryCache({}).summarize(await discoverSessions(fx.projectsDir))) as SessionSummary[];
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const byId = (sid: string) => all.find((s) => s.sessionId === sid && !s.isSubagent)!;

describe('per-session summary details', () => {
  it('records peak context, per-day usage, tools, loops, errors and oversized reads', () => {
    const s1 = byId(fx.sessions.s1);
    expect(s1.peakContext).toBe(170_410);
    expect(Object.values(s1.byDay).reduce((a, u) => a + u.cacheRead, 0)).toBe(244_000);
    expect(s1.tools.Bash).toEqual({ calls: 4, tokens: 80, resultTokens: 40, errors: 4 });
    expect(s1.tools.Read.resultTokens).toBe(12_000);
    expect(s1.loops).toEqual([expect.objectContaining({ tool: 'Bash', count: 4, label: 'npm test -- --run webhook' })]);
    expect(s1.errors).toEqual([{ tool: 'Bash', key: 'Error: N test failed', count: 4 }]);
    expect(s1.oversized.Read).toMatchObject({ count: 2, tokens: 12_000 });
    expect(s1.oversized.Read.paths).toEqual([`${fx.payments}/src/webhooks/retry.ts`, `${fx.payments}/src/generated/schema.ts`]);
  });

  it('normalises error lines so the same failure groups', () => {
    expect(errorKey('<tool_use_error>Exit code 2\nfoo</tool_use_error>')).toBe('Exit code N');
    expect(errorKey('Error at 0xdeadbeef line 12')).toBe(errorKey('Error at 0x1234 line 99'));
  });
});

describe('aggregateUsage', () => {
  let r: ReturnType<typeof aggregateUsage>;
  beforeAll(() => {
    r = aggregateUsage(all, { now: NOW, days: 30, windowLimit: 200_000 });
  });

  it('builds 30 local days ending today', () => {
    expect(r.days).toHaveLength(30);
    expect(r.days.at(-1)!.date).toBe('2026-12-10');
    expect(r.days[0].date).toBe('2026-11-11');
    expect(lastDays(NOW, 3)).toEqual(['2026-12-08', '2026-12-09', '2026-12-10']);
    const d8 = r.days.find((d) => d.date === '2026-12-08')!.usage;
    expect(d8).toEqual({ input: 70, output: 800, cacheRead: 244_000, cacheCreation: 106_000 });
    expect(r.days.find((d) => d.date === '2026-12-01')!.usage.input).toBe(0);
  });

  it('sums only sessions inside the window (subagents count toward tokens)', () => {
    expect(r.totals).toEqual({ input: 61_190, output: 1_600, cacheRead: 292_000, cacheCreation: 113_000 });
    expect(r.sessions).toBe(3); // s1, s2, s4; s3 is 40 days old, the subagent is not a session
    expect(r.cost).toBeCloseTo(costUnits(r.totals));
  });

  it('computes cache hit rate, average peak and sessions near the window', () => {
    expect(r.cacheHitRate).toBeCloseTo(292_000 / 466_190, 6);
    expect(r.avgPeak).toBe(Math.round((170_410 + 14_065 + 32_100) / 3));
    expect(r.overLimit).toBe(1);
  });

  it('ranks projects and sessions by cost', () => {
    expect(r.projects.map((p) => p.projectName)).toEqual(['payments', `it's "q" $(touch pwned) dir`]);
    expect(r.projects[0].sessions).toBe(2);
    expect(r.projects[0].cost).toBeCloseTo(160_970 + 10_520 + 3_950);
    expect(r.projects[0].newestId).toContain(fx.sessions.s2);
    expect(r.topSessions[0]).toMatchObject({ id: expect.stringContaining(fx.sessions.s1), cost: 160_970, peak: 170_410 });
  });

  it('ranks tools by tokens burned across sessions', () => {
    expect(r.tools[0]).toMatchObject({ name: 'Read', calls: 2, sessions: 1 });
    expect(r.tools[0].tokens).toBeGreaterThan(12_000); // results + chars/4 of the call args (path length varies)
    expect(r.tools.find((t) => t.name === 'Bash')).toMatchObject({ calls: 7, errors: 7, sessions: 2 });
  });

  it('finds loops and errors that recur across sessions, plus oversized/context findings', () => {
    const kinds = r.findings.map((f) => `${f.kind}:${f.projectName}`);
    expect(kinds).toEqual(['loop:payments', 'error:payments', 'oversized:payments', `cache:it's "q" $(touch pwned) dir`, 'context:payments']);
    const loop = r.findings[0];
    expect(loop).toMatchObject({ tool: 'Bash', count: 7, label: 'npm test -- --run webhook', project: fx.payments });
    expect(loop.sessions.map((s) => s.id)).toEqual([expect.stringContaining(fx.sessions.s2), expect.stringContaining(fx.sessions.s1)]);
    expect(r.findings.find((f) => f.kind === 'context')!.ratio).toBeCloseTo(170_410 / 200_000);
  });

  it('flags poor caching per project when there is enough traffic', () => {
    const f = crossFindings(all, { limit: 200_000, near: 0.8, lowCache: 0.5 }).find((x) => x.kind === 'cache')!;
    expect(f.project).toBe(fx.weird);
    expect(f.ratio).toBeCloseTo(2_000 / 124_000, 6);
  });

  it('helpers', () => {
    expect(cacheHitRate({ input: 10, output: 5, cacheRead: 90, cacheCreation: 0 })).toBe(0.9);
    expect(costUnits({ input: 100, output: 10, cacheRead: 1000, cacheCreation: 100 })).toBe(100 + 50 + 100 + 125);
    expect(windowFor(150_000, 200_000)).toBe(200_000);
    expect(windowFor(450_000, 200_000)).toBe(1_000_000);
  });
});

describe('disk cache', () => {
  it('persists summaries and reloads them without re-parsing', async () => {
    const path = join(tmp, 'cache', 'summaries.json');
    const found = await discoverSessions(fx.projectsDir);
    const a = new SummaryCache({}, { persistPath: path });
    await a.summarize(found);
    expect(a.parsed).toBe(5);
    const b = new SummaryCache({}, { persistPath: path });
    const again = await b.summarize(found);
    expect(b.parsed).toBe(0);
    expect(again).toHaveLength(5);
    expect(defaultCachePath({ XDG_CACHE_HOME: '/x' })).toBe(join('/x', 'trace-scope', 'summaries.json'));
  });
});
