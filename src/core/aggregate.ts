// Pure aggregations over normalised Steps.

import type { Step } from './types';

/** Context size after each step: running estimate, snapped to real usage when known. */
export function contextSeries(steps: Step[]): number[] {
  const out: number[] = new Array(steps.length);
  let running = 0;
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    running += s.tokens;
    if (s.contextTokens !== undefined) running = s.contextTokens;
    out[i] = running;
  }
  return out;
}

export interface ToolRow {
  name: string;
  calls: number;
  /** Tokens of the calls plus their results. */
  tokens: number;
  resultTokens: number;
  errors: number;
  durationMs: number;
}

export function toolTable(steps: Step[]): ToolRow[] {
  const rows = new Map<string, ToolRow>();
  const row = (name: string) => {
    let r = rows.get(name);
    if (!r) rows.set(name, (r = { name, calls: 0, tokens: 0, resultTokens: 0, errors: 0, durationMs: 0 }));
    return r;
  };
  for (const s of steps) {
    if (s.role === 'tool_call') {
      const r = row(s.toolName ?? 'tool');
      r.calls++;
      r.tokens += s.tokens;
    } else if (s.role === 'tool_result') {
      const r = row(s.toolName ?? 'unknown');
      r.tokens += s.tokens;
      r.resultTokens += s.tokens;
      if (s.isError) r.errors++;
      r.durationMs += s.durationMs ?? 0;
    }
  }
  return [...rows.values()].sort((a, b) => b.tokens - a.tokens || b.calls - a.calls);
}

export interface Totals {
  steps: number;
  tokens: number;
  anyEstimated: boolean;
  toolCalls: number;
  errors: number;
  durationMs: number;
  peakContext: number;
}

export function totals(steps: Step[], series = contextSeries(steps)): Totals {
  let tokens = 0;
  let anyEstimated = false;
  let toolCalls = 0;
  let errors = 0;
  let first: number | undefined;
  let last: number | undefined;
  for (const s of steps) {
    tokens += s.tokens;
    if (s.tokensEstimated && s.tokens > 0) anyEstimated = true;
    if (s.role === 'tool_call') toolCalls++;
    if (s.isError) errors++;
    if (s.timestamp !== undefined) {
      first ??= s.timestamp;
      last = s.timestamp;
    }
  }
  let peak = 0;
  for (const v of series) if (v > peak) peak = v;
  return {
    steps: steps.length,
    tokens,
    anyEstimated,
    toolCalls,
    errors,
    durationMs: first !== undefined && last !== undefined ? last - first : 0,
    peakContext: peak,
  };
}

export interface Span {
  start: number;
  width: number;
}

/**
 * Waterfall geometry. In token mode each bar starts where the previous one ended
 * (cumulative tokens). In time mode bars span from the previous event to this one.
 */
export function waterfall(steps: Step[], mode: 'tokens' | 'time'): { spans: Span[]; total: number } {
  const spans: Span[] = new Array(steps.length);
  if (mode === 'time') {
    const t0 = steps.find((s) => s.timestamp !== undefined)?.timestamp ?? 0;
    let lastEnd = 0;
    let total = 0;
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      if (s.timestamp === undefined) {
        spans[i] = { start: lastEnd, width: 0 };
        continue;
      }
      const end = s.timestamp - t0;
      const width = s.durationMs ?? 0;
      spans[i] = { start: Math.max(0, end - width), width };
      lastEnd = end;
      if (end > total) total = end;
    }
    return { spans, total };
  }
  let acc = 0;
  for (let i = 0; i < steps.length; i++) {
    spans[i] = { start: acc, width: steps[i].tokens };
    acc += steps[i].tokens;
  }
  return { spans, total: acc };
}

export function filterSteps(steps: Step[], query: string): number[] {
  const q = query.trim().toLowerCase();
  if (!q) return steps.map((s) => s.index);
  const terms = q.split(/\s+/);
  const out: number[] = [];
  for (const s of steps) if (terms.every((t) => s.search.includes(t))) out.push(s.index);
  return out;
}
