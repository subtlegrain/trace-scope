// Shared helpers used by the per-format parsers. Parsers emit `Draft`s plus
// usage records; `normalize` turns those into final `Step`s.

import type { Role, Usage } from './types';

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

export interface Draft {
  role: Role;
  text: string;
  toolName?: string;
  toolCallId?: string;
  args?: unknown;
  isError: boolean;
  timestamp?: number;
  messageKey: string;
  raw: unknown;
}

export interface UsageRecord {
  messageKey: string;
  usage: Usage;
}

export interface ParseOutput {
  drafts: Draft[];
  usage: UsageRecord[];
  warnings: string[];
  model?: string;
}

export function estimateTokens(text: string): number {
  return text.length === 0 ? 0 : Math.ceil(text.length / 4);
}

export function stringify(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

/** Parse a timestamp: ISO string, epoch seconds or epoch ms. */
export function parseTime(v: unknown): number | undefined {
  if (typeof v === 'number' && isFinite(v)) return v < 1e12 ? v * 1000 : v;
  if (typeof v === 'string' && v) {
    const t = Date.parse(v);
    return isNaN(t) ? undefined : t;
  }
  return undefined;
}

const ERROR_RE = /^\s*(error|exception|traceback|fatal|failed)\b|traceback \(most recent call last\)|"error"\s*:\s*[{"]|\bexit code [1-9]\d*/i;

export function looksLikeError(text: string): boolean {
  return ERROR_RE.test(text.slice(0, 2000));
}

const num = (v: unknown): number => (typeof v === 'number' && isFinite(v) ? v : 0);

/** Read either an Anthropic-style or OpenAI-style usage object. */
export function readUsage(u: unknown): Usage | null {
  if (!isObj(u)) return null;
  if ('input_tokens' in u || 'output_tokens' in u) {
    return {
      input: num(u.input_tokens),
      output: num(u.output_tokens),
      cacheRead: num(u.cache_read_input_tokens),
      cacheCreation: num(u.cache_creation_input_tokens),
    };
  }
  if ('prompt_tokens' in u || 'completion_tokens' in u) {
    const details = isObj(u.prompt_tokens_details) ? u.prompt_tokens_details : {};
    const cached = num(details.cached_tokens);
    return {
      input: Math.max(0, num(u.prompt_tokens) - cached),
      output: num(u.completion_tokens),
      cacheRead: cached,
      cacheCreation: 0,
    };
  }
  return null;
}

/** Flatten Anthropic/OpenAI content (string or block array) to text. */
export function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return content == null ? '' : stringify(content);
  const parts: string[] = [];
  for (const b of content) {
    if (typeof b === 'string') parts.push(b);
    else if (isObj(b)) {
      if (typeof b.text === 'string') parts.push(b.text);
      else if (b.type === 'image' || b.type === 'image_url') parts.push('[image]');
      else if (typeof b.content === 'string' || Array.isArray(b.content)) parts.push(contentText(b.content));
      else parts.push(stringify(b));
    }
  }
  return parts.join('\n');
}

/**
 * Turn one Anthropic-shaped message (role + content blocks) into drafts.
 * Used by both the Anthropic and Claude Code parsers.
 */
export function anthropicMessageDrafts(
  role: string,
  content: unknown,
  messageKey: string,
  raw: unknown,
  timestamp: number | undefined,
  toolNames: Map<string, string>,
): Draft[] {
  const out: Draft[] = [];
  const baseRole: Role = role === 'assistant' ? 'assistant' : role === 'system' ? 'system' : 'user';
  if (!Array.isArray(content)) {
    const text = contentText(content);
    out.push({ role: baseRole, text, isError: false, timestamp, messageKey, raw });
    return out;
  }
  let pendingText: string[] = [];
  const flush = () => {
    if (pendingText.length) {
      out.push({ role: baseRole, text: pendingText.join('\n'), isError: false, timestamp, messageKey, raw });
      pendingText = [];
    }
  };
  for (const b of content) {
    if (!isObj(b)) {
      if (typeof b === 'string') pendingText.push(b);
      continue;
    }
    if (b.type === 'tool_use' || b.type === 'server_tool_use') {
      flush();
      const id = typeof b.id === 'string' ? b.id : undefined;
      const name = typeof b.name === 'string' ? b.name : 'tool';
      if (id) toolNames.set(id, name);
      out.push({
        role: 'tool_call', text: stringify(b.input), toolName: name, toolCallId: id,
        args: b.input, isError: false, timestamp, messageKey, raw: b,
      });
    } else if (b.type === 'tool_result') {
      flush();
      const id = typeof b.tool_use_id === 'string' ? b.tool_use_id : undefined;
      const text = contentText(b.content);
      out.push({
        role: 'tool_result', text, toolCallId: id, toolName: id ? toolNames.get(id) : undefined,
        isError: b.is_error === true || (b.is_error === undefined && looksLikeError(text)),
        timestamp, messageKey, raw,
      });
    } else if (b.type === 'thinking') {
      pendingText.push(typeof b.thinking === 'string' ? `[thinking] ${b.thinking}` : '[thinking]');
    } else if (b.type === 'redacted_thinking') {
      pendingText.push('[redacted thinking]');
    } else if (typeof b.text === 'string') {
      pendingText.push(b.text);
    } else if (b.type === 'image') {
      pendingText.push('[image]');
    } else {
      pendingText.push(stringify(b));
    }
  }
  flush();
  return out;
}
