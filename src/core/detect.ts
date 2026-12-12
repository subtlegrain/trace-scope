import type { Format } from './types';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

const CC_TYPES = new Set(['user', 'assistant', 'system', 'summary', 'file-history-snapshot', 'progress']);

function isClaudeCodeEvent(r: Obj): boolean {
  if (typeof r.type !== 'string' || !CC_TYPES.has(r.type)) return false;
  return isObj(r.message) || 'sessionId' in r || 'uuid' in r || 'leafUuid' in r;
}

function hasAnthropicBlocks(r: Obj): boolean {
  if (!Array.isArray(r.content)) return false;
  return r.content.some(
    (b) => isObj(b) && (b.type === 'tool_use' || b.type === 'tool_result' || b.type === 'thinking'),
  );
}

function isOpenAI(r: Obj): boolean {
  return Array.isArray(r.tool_calls) || r.role === 'tool' || r.role === 'function' || 'function_call' in r;
}

/** Inspect records and decide which of the three supported formats they are. */
export function detectFormat(records: unknown[]): Format {
  let cc = 0;
  let anth = 0;
  let oai = 0;
  let textBlocks = 0;
  const sample = records.length > 400 ? records.slice(0, 400) : records;
  for (const r of sample) {
    if (!isObj(r)) continue;
    if (isClaudeCodeEvent(r)) cc++;
    else if (hasAnthropicBlocks(r)) anth++;
    else if (isOpenAI(r)) oai++;
    else if (Array.isArray(r.content) && r.content.some((b) => isObj(b) && b.type === 'text')) textBlocks++;
  }
  if (cc > 0 && cc >= anth && cc >= oai) return 'claude-code';
  if (anth > 0 && anth >= oai) return 'anthropic';
  if (oai > 0) return 'openai';
  if (textBlocks > 0) return 'anthropic';
  return 'openai';
}
