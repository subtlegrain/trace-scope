// Heuristic detectors that turn a list of Steps into human-facing Insights.

import type { Step, Usage } from './types';

export type Severity = 'critical' | 'warning' | 'info';
export type InsightKind = 'loop' | 'oversized' | 'error' | 'expensive' | 'context' | 'cache' | 'parse';

/** Structured, content-free facts about an insight (used to build fix prompts). */
export interface InsightMeta {
  tool?: string;
  count?: number;
  tokens?: number;
  /** File paths from tool arguments (e.g. Read file_path). */
  paths?: string[];
  ratio?: number;
  windowLimit?: number;
}

export interface Insight {
  kind: InsightKind;
  severity: Severity;
  title: string;
  detail: string;
  steps: number[];
  meta?: InsightMeta;
}

export interface DetectorOptions {
  /** Identical calls needed to call it a loop (back-to-back duplicates always count). */
  loopMinRepeats: number;
  /** Tool results above this many tokens are flagged as oversized. */
  oversizedTokens: number;
  /** Context window limit used for the "near limit" insight. */
  windowLimit: number;
  /** Real usage totals, when known, for the cache hit-rate insight. */
  usage?: Usage | null;
}

export const DEFAULT_DETECTOR_OPTIONS: DetectorOptions = {
  loopMinRepeats: 3,
  oversizedTokens: 4000,
  windowLimit: 200_000,
};

/** Deterministic JSON with sorted keys so {a,b} and {b,a} match. */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'undefined';
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`)
    .join(',')}}`;
}

export function detectLoops(steps: Step[], minRepeats = DEFAULT_DETECTOR_OPTIONS.loopMinRepeats): Insight[] {
  const groups = new Map<string, number[]>();
  const order: string[] = [];
  let prevSig: string | null = null;
  const backToBack = new Set<string>();
  for (const s of steps) {
    if (s.role !== 'tool_call') continue;
    const sig = `${s.toolName}\u0000${stableStringify(s.args ?? s.text)}`;
    const g = groups.get(sig);
    if (g) g.push(s.index);
    else {
      groups.set(sig, [s.index]);
      order.push(sig);
    }
    if (sig === prevSig) backToBack.add(sig);
    prevSig = sig;
  }
  const out: Insight[] = [];
  for (const sig of order) {
    const idx = groups.get(sig)!;
    if (idx.length < 2) continue;
    if (idx.length < minRepeats && !backToBack.has(sig)) continue;
    const first = steps[idx[0]];
    out.push({
      kind: 'loop',
      severity: idx.length >= minRepeats ? 'critical' : 'warning',
      title: `Loop: ${first.toolName} called ${idx.length}× with identical arguments`,
      detail: first.label,
      steps: idx,
      meta: { tool: first.toolName, count: idx.length },
    });
  }
  return out;
}

export function detectErrors(steps: Step[]): Insight[] {
  const errs = steps.filter((s) => s.isError);
  const perTool = new Map<string, number>();
  for (const s of errs) if (s.toolName) perTool.set(s.toolName, (perTool.get(s.toolName) ?? 0) + 1);
  return errs.map((s) => ({
    kind: 'error' as const,
    severity: 'critical' as const,
    title: s.role === 'tool_result' ? `Error from ${s.toolName ?? 'tool'}` : `Error in ${s.role} step`,
    detail: s.label,
    steps: s.pairIndex !== undefined ? [s.index, s.pairIndex] : [s.index],
    meta: s.toolName ? { tool: s.toolName, count: perTool.get(s.toolName) } : undefined,
  }));
}

function argPath(s: Step | undefined): string | undefined {
  const a = s?.args as Record<string, unknown> | undefined;
  const p = a && typeof a === 'object' ? (a.file_path ?? a.path ?? a.notebook_path) : undefined;
  return typeof p === 'string' ? p : undefined;
}

export function detectOversized(steps: Step[], threshold = DEFAULT_DETECTOR_OPTIONS.oversizedTokens): Insight[] {
  // One insight per tool so a chatty tool doesn't flood the list.
  const byTool = new Map<string, Step[]>();
  for (const s of steps) {
    if (s.role !== 'tool_result' || s.tokens <= threshold) continue;
    const k = s.toolName ?? 'tool';
    const arr = byTool.get(k);
    if (arr) arr.push(s);
    else byTool.set(k, [s]);
  }
  const fmt = (n: number) => n.toLocaleString('en-US');
  return [...byTool].map(([tool, list]) => {
    const sum = list.reduce((a, s) => a + s.tokens, 0);
    const biggest = list.reduce((a, s) => (s.tokens > a.tokens ? s : a));
    const est = list.some((s) => s.tokensEstimated) ? ' est.' : '';
    return {
      kind: 'oversized' as const,
      severity: 'warning' as const,
      title:
        list.length === 1
          ? `Oversized result from ${tool}: ${fmt(sum)} tokens${est}`
          : `${list.length} oversized results from ${tool}: ${fmt(sum)} tokens${est}`,
      detail: `Largest #${biggest.index + 1}: ${biggest.label}`,
      steps: list.map((s) => s.index),
      meta: {
        tool,
        count: list.length,
        tokens: sum,
        paths: [...new Set(list.map((s) => argPath(s.pairIndex !== undefined ? steps[s.pairIndex] : undefined)).filter((p): p is string => !!p))].slice(0, 5),
      },
    };
  });
}

/** Index of the costliest step by tokens (or by duration when `by` = 'time'). */
export function mostExpensiveStep(steps: Step[], by: 'tokens' | 'time' = 'tokens'): number {
  let best = -1;
  let bestVal = -1;
  for (const s of steps) {
    const v = by === 'time' ? (s.durationMs ?? 0) : s.tokens;
    if (v > bestVal) {
      bestVal = v;
      best = s.index;
    }
  }
  return best;
}

export function runDetectors(
  steps: Step[],
  peakContext: number,
  opts: Partial<DetectorOptions> = {},
): Insight[] {
  const o = { ...DEFAULT_DETECTOR_OPTIONS, ...opts };
  const out: Insight[] = [
    ...detectLoops(steps, o.loopMinRepeats),
    ...detectErrors(steps),
    ...detectOversized(steps, o.oversizedTokens),
  ];
  if (peakContext > 0 && o.windowLimit > 0) {
    const pct = peakContext / o.windowLimit;
    if (pct >= 0.8) {
      out.push({
        kind: 'context',
        severity: pct >= 1 ? 'critical' : 'warning',
        title: `Context peaked at ${Math.round(pct * 100)}% of the ${Math.round(o.windowLimit / 1000)}k window`,
        detail: `${peakContext.toLocaleString('en-US')} tokens`,
        steps: [],
        meta: { ratio: pct, windowLimit: o.windowLimit },
      });
    }
  }
  const u = o.usage;
  if (u) {
    const prompt = u.input + u.cacheRead + u.cacheCreation;
    const rate = prompt ? u.cacheRead / prompt : 0;
    if (prompt >= 50_000 && rate < 0.5) {
      out.push({
        kind: 'cache',
        severity: 'warning',
        title: `Low cache hit rate: ${Math.round(rate * 100)}% of prompt tokens read from cache`,
        detail: `${prompt.toLocaleString('en-US')} prompt tokens, ${u.cacheRead.toLocaleString('en-US')} from cache`,
        steps: [],
        meta: { ratio: rate },
      });
    }
  }
  const exp = mostExpensiveStep(steps);
  if (exp >= 0 && steps[exp].tokens > 0) {
    const s = steps[exp];
    out.push({
      kind: 'expensive',
      severity: 'info',
      title: `Most expensive step: #${exp + 1} (${s.tokens.toLocaleString('en-US')} tokens${s.tokensEstimated ? ' est.' : ''})`,
      detail: s.label,
      steps: [exp],
    });
  }
  const rank: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}
