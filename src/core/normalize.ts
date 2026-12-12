// Entry point for pure parsing: text -> Trace (normalised Steps).

import { detectFormat } from './detect';
import { estimateTokens, type Draft, type ParseOutput } from './draft';
import { readInput } from './input';
import { parseAnthropic, parseClaudeCode, parseOpenAI } from './parsers';
import type { Format, Step, Trace, Usage } from './types';

function firstLine(s: string, max = 96): string {
  const line = s.replace(/^\s+/, '').split('\n', 1)[0] ?? '';
  return line.length > max ? line.slice(0, max - 1) + '…' : line;
}

function argSummary(args: unknown): string {
  if (args && typeof args === 'object' && !Array.isArray(args)) {
    const entries = Object.entries(args as Record<string, unknown>);
    const parts = entries.slice(0, 3).map(([k, v]) => {
      const val = typeof v === 'string' ? JSON.stringify(v.length > 40 ? v.slice(0, 39) + '…' : v) : JSON.stringify(v) ?? '';
      return `${k}: ${val.length > 48 ? val.slice(0, 47) + '…' : val}`;
    });
    return parts.join(', ') + (entries.length > 3 ? ', …' : '');
  }
  return firstLine(typeof args === 'string' ? args : JSON.stringify(args) ?? '', 60);
}

function makeLabel(d: Draft): string {
  switch (d.role) {
    case 'tool_call':
      return `${d.toolName ?? 'tool'}(${argSummary(d.args)})`;
    case 'tool_result':
      return firstLine(d.text) || '(empty result)';
    default:
      return firstLine(d.text) || '(empty)';
  }
}

function mergeUsage(a: Usage, b: Usage): Usage {
  // Streaming logs repeat a message's usage on every content-block line; the
  // values only ever grow, so per-field max deduplicates safely.
  return {
    input: Math.max(a.input, b.input),
    output: Math.max(a.output, b.output),
    cacheRead: Math.max(a.cacheRead, b.cacheRead),
    cacheCreation: Math.max(a.cacheCreation, b.cacheCreation),
  };
}

export function buildSteps(out: ParseOutput): { steps: Step[]; usage: Usage | null } {
  const steps: Step[] = out.drafts.map((d, index) => {
    const label = makeLabel(d);
    return {
      index,
      role: d.role,
      label,
      text: d.text,
      search: `${d.role} ${d.toolName ?? ''} ${d.text}`.toLowerCase(),
      toolName: d.toolName,
      toolCallId: d.toolCallId,
      args: d.args,
      isError: d.isError,
      tokens: estimateTokens(d.text),
      tokensEstimated: true,
      timestamp: d.timestamp,
      messageKey: d.messageKey,
      raw: d.raw,
    };
  });

  // --- real usage, deduplicated per message ---
  const perMsg = new Map<string, Usage>();
  for (const { messageKey, usage } of out.usage) {
    const prev = perMsg.get(messageKey);
    perMsg.set(messageKey, prev ? mergeUsage(prev, usage) : usage);
  }
  let total: Usage | null = null;
  if (perMsg.size) {
    total = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
    const byKey = new Map<string, Step[]>();
    for (const s of steps) {
      const arr = byKey.get(s.messageKey);
      if (arr) arr.push(s);
      else byKey.set(s.messageKey, [s]);
    }
    for (const [key, u] of perMsg) {
      total.input += u.input;
      total.output += u.output;
      total.cacheRead += u.cacheRead;
      total.cacheCreation += u.cacheCreation;
      const group = byKey.get(key);
      if (!group) continue;
      const produced = group.filter((s) => s.role === 'assistant' || s.role === 'tool_call');
      if (produced.length && u.output > 0) {
        const weights = produced.map((s) => Math.max(1, s.text.length));
        const sum = weights.reduce((a, b) => a + b, 0);
        let assigned = 0;
        produced.forEach((s, i) => {
          const t = i === produced.length - 1 ? u.output - assigned : Math.round((u.output * weights[i]) / sum);
          s.tokens = Math.max(0, t);
          s.tokensEstimated = false;
          assigned += s.tokens;
        });
      }
      group[group.length - 1].contextTokens = u.input + u.cacheRead + u.cacheCreation + u.output;
    }
  }

  // --- pair tool calls with results ---
  const callById = new Map<string, Step>();
  for (const s of steps) {
    if (s.role === 'tool_call' && s.toolCallId) callById.set(s.toolCallId, s);
    else if (s.role === 'tool_result' && s.toolCallId) {
      const call = callById.get(s.toolCallId);
      if (call && call.pairIndex === undefined) {
        call.pairIndex = s.index;
        s.pairIndex = call.index;
        s.toolName ??= call.toolName;
        if (s.label === '(empty result)') s.label = `${call.toolName}: (empty result)`;
      }
    }
  }

  // --- durations from timestamps ---
  let prevTs: number | undefined;
  for (const s of steps) {
    if (s.timestamp === undefined) continue;
    let from = prevTs;
    if (s.role === 'tool_result' && s.pairIndex !== undefined) from = steps[s.pairIndex].timestamp ?? from;
    s.durationMs = from === undefined ? 0 : Math.max(0, s.timestamp - from);
    prevTs = s.timestamp;
  }
  return { steps, usage: total };
}

export function parseTrace(text: string, name = 'trace', forceFormat?: Format): Trace {
  const input = readInput(text);
  const format = forceFormat ?? detectFormat(input.records);
  const out =
    format === 'claude-code'
      ? parseClaudeCode(input.records)
      : format === 'anthropic'
        ? parseAnthropic(input.records, input.system)
        : parseOpenAI(input.records, input.system);
  const { steps, usage } = buildSteps(out);
  const warnings = [...input.warnings, ...out.warnings];
  const orphans = steps.filter((s) => s.role === 'tool_result' && s.pairIndex === undefined).length;
  if (orphans) warnings.push(`${orphans} tool result(s) had no matching tool call`);
  return {
    name,
    format,
    steps,
    warnings,
    skipped: input.skipped,
    usage,
    hasTimestamps: steps.filter((s) => s.timestamp !== undefined).length >= 2,
    model: out.model,
  };
}
