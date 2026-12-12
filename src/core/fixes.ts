// Maps session insights and cross-session findings to fix-prompt findings.
// Only structured metadata is carried over: never labels, details or step text.

import type { FixFinding } from '../../shared/fix.mjs';
import type { Insight } from './detectors';
import type { Finding } from './usage';

export function findingFromInsight(ins: Insight, o: { transcript?: string }): FixFinding | null {
  const m = ins.meta ?? {};
  const transcripts = o.transcript ? [o.transcript] : [];
  const base = { scope: 'session' as const, sessions: 1, transcripts };
  switch (ins.kind) {
    case 'loop':
    case 'error':
      return { ...base, kind: ins.kind, tool: m.tool, count: m.count ?? ins.steps.length };
    case 'oversized':
      return { ...base, kind: 'oversized', tool: m.tool, count: m.count, tokens: m.tokens, paths: m.paths };
    case 'context':
      return { ...base, kind: 'context', ratio: m.ratio, windowLimit: m.windowLimit };
    case 'cache':
      return { ...base, kind: 'cache', ratio: m.ratio };
    default:
      return null;
  }
}

export function findingFromCross(f: Finding): FixFinding | null {
  return {
    kind: f.kind,
    scope: 'project',
    tool: f.tool,
    count: f.count,
    sessions: f.sessions.length,
    tokens: f.tokens,
    ratio: f.ratio,
    windowLimit: f.windowLimit,
    paths: f.paths,
    transcripts: f.sessions.slice(0, 3).map((s) => s.file),
  };
}

/** Key used to match a launched fix back to the finding it came from. */
export const fixKey = (kind: string, tool: string | undefined, project: string | undefined) => `${kind}|${tool ?? ''}|${project ?? ''}`;
