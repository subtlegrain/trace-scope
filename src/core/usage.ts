// Pure aggregation of per-session summaries (computed by the helper) into the
// Usage dashboard: tokens per day, per project, costliest sessions, cache and
// context health, tool burn, and findings that recur across sessions.

import type { Usage } from './types';

export interface ToolStat {
  calls: number;
  tokens: number;
  resultTokens: number;
  errors: number;
}
export interface LoopStat {
  sig: string;
  tool: string;
  count: number;
  label: string;
}
export interface ErrorStat {
  tool: string;
  key: string;
  count: number;
}
export interface OversizedStat {
  count: number;
  tokens: number;
  paths: string[];
}

export interface SessionSummary {
  id: string;
  sessionId?: string;
  file: string;
  project: string;
  projectName: string;
  cwd?: string;
  title?: string;
  model?: string;
  start?: number;
  end?: number;
  mtimeMs: number;
  messages: number;
  isSubagent: boolean;
  usage: Usage;
  byDay: Record<string, Usage>;
  peakContext: number;
  tools: Record<string, ToolStat>;
  loops: LoopStat[];
  errors: ErrorStat[];
  oversized: Record<string, OversizedStat>;
}

/**
 * Relative cost in input-token equivalents, using the ratios shared by current
 * Claude models: cache read 0.1x, 5-minute cache write 1.25x, output 5x input.
 * Model-independent on purpose, so it ranks sessions without a price table.
 */
export function costUnits(u: Usage): number {
  return u.input + u.cacheCreation * 1.25 + u.cacheRead * 0.1 + u.output * 5;
}

export const billed = (u: Usage) => u.input + u.output + u.cacheRead + u.cacheCreation;

/** Share of prompt tokens served from cache. */
export function cacheHitRate(u: Usage): number {
  const prompt = u.input + u.cacheRead + u.cacheCreation;
  return prompt ? u.cacheRead / prompt : 0;
}

/** Window a session ran in: the configured limit, or 1M when it demonstrably went past it. */
export const windowFor = (peak: number, limit: number) => (peak > limit ? Math.max(limit, 1_000_000) : limit);

const zero = (): Usage => ({ input: 0, output: 0, cacheRead: 0, cacheCreation: 0 });
function add(a: Usage, b: Usage): Usage {
  a.input += b.input;
  a.output += b.output;
  a.cacheRead += b.cacheRead;
  a.cacheCreation += b.cacheCreation;
  return a;
}

export function localDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The last `n` local days ending today, oldest first. */
export function lastDays(now: number, n: number): string[] {
  const out: string[] = [];
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date(d);
    x.setDate(d.getDate() - i);
    out.push(localDay(x.getTime()));
  }
  return out;
}

export type FindingKind = 'loop' | 'error' | 'oversized' | 'context' | 'cache';

/** A cross-session finding. Holds only metadata, never transcript text, except `label` (display only). */
export interface Finding {
  kind: FindingKind;
  severity: 'critical' | 'warning';
  project: string;
  projectName: string;
  tool?: string;
  /** Display-only summary (e.g. the looping command). Never used in prompts. */
  label?: string;
  /** Sessions involved, most recent first. */
  sessions: { id: string; file: string }[];
  /** Total occurrences across those sessions (repeats, errors, results…). */
  count: number;
  tokens?: number;
  paths?: string[];
  /** For context: worst peak as a fraction of its window. For cache: hit rate. */
  ratio?: number;
  windowLimit?: number;
}

export interface UsageReport {
  days: { date: string; usage: Usage }[];
  totals: Usage;
  cost: number;
  sessions: number;
  projects: { project: string; projectName: string; sessions: number; usage: Usage; cost: number; last: number; newestId: string }[];
  topSessions: { id: string; project: string; projectName: string; title?: string; usage: Usage; cost: number; peak: number; when: number }[];
  cacheHitRate: number;
  avgPeak: number;
  overLimit: number;
  tools: { name: string; calls: number; tokens: number; errors: number; sessions: number; topSessionId: string }[];
  findings: Finding[];
}

export interface UsageOptions {
  now: number;
  days?: number;
  windowLimit?: number;
  /** Fraction of the window that counts as "near the limit". */
  nearLimit?: number;
  /** Project hit rate below this (with enough traffic) is a finding. */
  lowCache?: number;
}

const when = (s: SessionSummary) => s.end ?? s.mtimeMs;

export function aggregateUsage(all: SessionSummary[], opts: UsageOptions): UsageReport {
  const nDays = opts.days ?? 30;
  const limit = opts.windowLimit ?? 200_000;
  const near = opts.nearLimit ?? 0.8;
  const lowCache = opts.lowCache ?? 0.5;
  const dayKeys = lastDays(opts.now, nDays);
  const inRange = new Set(dayKeys);
  const first = dayKeys[0];

  // A session belongs to the window if it has usage on a day inside it (or, with no usage, ended inside it).
  const list = all.filter((s) => Object.keys(s.byDay).some((d) => inRange.has(d)) || (!Object.keys(s.byDay).length && localDay(when(s)) >= first));
  const usageInRange = (s: SessionSummary) => {
    const u = zero();
    for (const [d, v] of Object.entries(s.byDay)) if (inRange.has(d)) add(u, v);
    return u;
  };

  const perDay = new Map(dayKeys.map((d) => [d, zero()]));
  const totals = zero();
  const projects = new Map<string, UsageReport['projects'][number]>();
  const tools = new Map<string, UsageReport['tools'][number] & { top: number }>();
  const top: UsageReport['topSessions'] = [];
  let peakSum = 0;
  let peakN = 0;
  let overLimit = 0;

  for (const s of list) {
    for (const [d, v] of Object.entries(s.byDay)) if (perDay.has(d)) add(perDay.get(d)!, v);
    const u = usageInRange(s);
    add(totals, u);
    const cost = costUnits(u);
    let p = projects.get(s.project);
    if (!p) projects.set(s.project, (p = { project: s.project, projectName: s.projectName, sessions: 0, usage: zero(), cost: 0, last: 0, newestId: s.id }));
    add(p.usage, u);
    p.cost += cost;
    if (!s.isSubagent) p.sessions++;
    if (when(s) > p.last && !s.isSubagent) {
      p.last = when(s);
      p.newestId = s.id;
    }
    if (!s.isSubagent) {
      top.push({ id: s.id, project: s.project, projectName: s.projectName, title: s.title, usage: u, cost, peak: s.peakContext, when: when(s) });
      if (s.peakContext > 0) {
        peakSum += s.peakContext;
        peakN++;
        if (s.peakContext >= near * windowFor(s.peakContext, limit)) overLimit++;
      }
    }
    for (const [name, t] of Object.entries(s.tools)) {
      let r = tools.get(name);
      if (!r) tools.set(name, (r = { name, calls: 0, tokens: 0, errors: 0, sessions: 0, topSessionId: s.id, top: -1 }));
      r.calls += t.calls;
      r.tokens += t.tokens;
      r.errors += t.errors;
      r.sessions++;
      if (t.tokens > r.top) {
        r.top = t.tokens;
        r.topSessionId = s.id;
      }
    }
  }

  return {
    days: dayKeys.map((date) => ({ date, usage: perDay.get(date)! })),
    totals,
    cost: costUnits(totals),
    sessions: list.filter((s) => !s.isSubagent).length,
    projects: [...projects.values()].sort((a, b) => b.cost - a.cost),
    topSessions: top.sort((a, b) => b.cost - a.cost).slice(0, 10),
    cacheHitRate: cacheHitRate(totals),
    avgPeak: peakN ? Math.round(peakSum / peakN) : 0,
    overLimit,
    tools: [...tools.values()].map(({ top: _t, ...r }) => r).sort((a, b) => b.tokens - a.tokens),
    findings: crossFindings(list, { limit, near, lowCache }),
  };
}

const SEV_RANK = { critical: 0, warning: 1 } as const;

/** Patterns that recur within a project, so a fix (CLAUDE.md, a script) pays off. */
export function crossFindings(list: SessionSummary[], o: { limit: number; near: number; lowCache: number }): Finding[] {
  const out: Finding[] = [];
  const byProject = new Map<string, SessionSummary[]>();
  for (const s of [...list].sort((a, b) => when(b) - when(a))) {
    const arr = byProject.get(s.project);
    if (arr) arr.push(s);
    else byProject.set(s.project, [s]);
  }
  const ref = (s: SessionSummary) => ({ id: s.id, file: s.file });

  for (const [project, ss] of byProject) {
    const projectName = ss[0].projectName;
    // Loops: same tool + identical args looping in 2+ sessions.
    const loops = new Map<string, { l: LoopStat; s: SessionSummary[]; count: number }>();
    for (const s of ss)
      for (const l of s.loops) {
        const g = loops.get(l.sig);
        if (g) {
          g.s.push(s);
          g.count += l.count;
        } else loops.set(l.sig, { l, s: [s], count: l.count });
      }
    for (const g of loops.values())
      if (g.s.length >= 2)
        out.push({ kind: 'loop', severity: 'critical', project, projectName, tool: g.l.tool, label: g.l.label, sessions: g.s.map(ref), count: g.count });

    // Errors: same tool + same normalised first line in 2+ sessions.
    const errs = new Map<string, { e: ErrorStat; s: SessionSummary[]; count: number }>();
    for (const s of ss)
      for (const e of s.errors) {
        const k = `${e.tool}\u0000${e.key}`;
        const g = errs.get(k);
        if (g) {
          g.s.push(s);
          g.count += e.count;
        } else errs.set(k, { e, s: [s], count: e.count });
      }
    for (const g of errs.values())
      if (g.s.length >= 2)
        out.push({ kind: 'error', severity: 'critical', project, projectName, tool: g.e.tool, label: g.e.key, sessions: g.s.map(ref), count: g.count });

    // Oversized results from the same tool, across the project.
    const over = new Map<string, { s: SessionSummary[]; count: number; tokens: number; paths: string[] }>();
    for (const s of ss)
      for (const [tool, v] of Object.entries(s.oversized)) {
        let g = over.get(tool);
        if (!g) over.set(tool, (g = { s: [], count: 0, tokens: 0, paths: [] }));
        g.s.push(s);
        g.count += v.count;
        g.tokens += v.tokens;
        for (const p of v.paths) if (!g.paths.includes(p) && g.paths.length < 10) g.paths.push(p);
      }
    for (const [tool, g] of over)
      if (g.count >= 2)
        out.push({ kind: 'oversized', severity: 'warning', project, projectName, tool, sessions: g.s.map(ref), count: g.count, tokens: g.tokens, paths: g.paths });

    // Context pressure: sessions that reached `near` of their window.
    const hot = ss.filter((s) => !s.isSubagent && s.peakContext >= o.near * windowFor(s.peakContext, o.limit));
    if (hot.length) {
      const worst = Math.max(...hot.map((s) => s.peakContext / windowFor(s.peakContext, o.limit)));
      out.push({ kind: 'context', severity: worst >= 1 ? 'critical' : 'warning', project, projectName, sessions: hot.map(ref), count: hot.length, ratio: worst, windowLimit: o.limit });
    }

    // Poor prompt caching across the project (needs enough traffic to matter).
    const u = ss.reduce((a, s) => add(a, s.usage), zero());
    const prompt = u.input + u.cacheRead + u.cacheCreation;
    const rate = cacheHitRate(u);
    if (prompt >= 50_000 && rate < o.lowCache)
      out.push({ kind: 'cache', severity: 'warning', project, projectName, sessions: ss.filter((s) => !s.isSubagent).map(ref), count: ss.length, ratio: rate, tokens: prompt });
  }
  return out.sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity] || b.sessions.length - a.sessions.length || b.count - a.count);
}
