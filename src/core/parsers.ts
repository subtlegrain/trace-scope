// One parser per supported format. Each emits Drafts; nothing here knows about the UI.

import {
  anthropicMessageDrafts, contentText, isObj, looksLikeError, parseTime, readUsage, stringify,
  type Draft, type ParseOutput, type UsageRecord,
} from './draft';

/* ---------------- OpenAI chat messages ---------------- */

export function parseOpenAI(records: unknown[], system?: unknown): ParseOutput {
  const drafts: Draft[] = [];
  const usage: UsageRecord[] = [];
  const warnings: string[] = [];
  const toolNames = new Map<string, string>();
  let model: string | undefined;

  if (system != null) {
    drafts.push({ role: 'system', text: contentText(system), isError: false, messageKey: 'system', raw: system });
  }

  records.forEach((r, i) => {
    if (!isObj(r)) {
      warnings.push(`Item ${i + 1}: not an object, skipped`);
      return;
    }
    // Accept a raw API response ({choices:[{message}]}) as well.
    let m: Record<string, unknown> = r;
    if (Array.isArray(r.choices) && isObj(r.choices[0]) && isObj(r.choices[0].message)) {
      m = { ...r.choices[0].message, usage: r.usage, created: r.created, model: r.model };
    }
    if (typeof m.model === 'string') model ??= m.model;
    const key = typeof m.id === 'string' ? m.id : `m${i}`;
    const ts = parseTime(m.timestamp ?? m.created ?? m.created_at);
    const role = typeof m.role === 'string' ? m.role : 'user';
    const u = readUsage(m.usage);
    if (u) usage.push({ messageKey: key, usage: u });

    if (role === 'tool' || role === 'function') {
      const id = typeof m.tool_call_id === 'string' ? m.tool_call_id : undefined;
      const text = contentText(m.content);
      const name = (id && toolNames.get(id)) || (typeof m.name === 'string' ? m.name : undefined);
      drafts.push({
        role: 'tool_result', text, toolCallId: id, toolName: name,
        isError: m.is_error === true || looksLikeError(text), timestamp: ts, messageKey: key, raw: m,
      });
      return;
    }

    const text = contentText(m.content);
    const baseRole = role === 'assistant' ? 'assistant' : role === 'system' || role === 'developer' ? 'system' : 'user';
    const calls = Array.isArray(m.tool_calls) ? m.tool_calls : [];
    if (text || calls.length === 0) {
      drafts.push({ role: baseRole, text, isError: false, timestamp: ts, messageKey: key, raw: m });
    }
    const fc = isObj(m.function_call) ? [{ id: undefined, function: m.function_call }] : [];
    for (const c of [...calls, ...fc]) {
      if (!isObj(c)) continue;
      const fn = isObj(c.function) ? c.function : {};
      const name = typeof fn.name === 'string' ? fn.name : 'tool';
      const id = typeof c.id === 'string' ? c.id : undefined;
      if (id) toolNames.set(id, name);
      let args: unknown = fn.arguments;
      if (typeof args === 'string') {
        try {
          args = JSON.parse(args);
        } catch {
          /* keep the raw string */
        }
      }
      drafts.push({
        role: 'tool_call', text: stringify(args), toolName: name, toolCallId: id, args,
        isError: false, timestamp: ts, messageKey: key, raw: c,
      });
    }
  });
  return { drafts, usage, warnings, model };
}

/* ---------------- Anthropic messages ---------------- */

export function parseAnthropic(records: unknown[], system?: unknown): ParseOutput {
  const drafts: Draft[] = [];
  const usage: UsageRecord[] = [];
  const warnings: string[] = [];
  const toolNames = new Map<string, string>();
  let model: string | undefined;

  if (system != null) {
    drafts.push({ role: 'system', text: contentText(system), isError: false, messageKey: 'system', raw: system });
  }
  records.forEach((r, i) => {
    if (!isObj(r)) {
      warnings.push(`Item ${i + 1}: not an object, skipped`);
      return;
    }
    if (typeof r.model === 'string') model ??= r.model;
    const key = typeof r.id === 'string' ? r.id : `m${i}`;
    const u = readUsage(r.usage);
    if (u) usage.push({ messageKey: key, usage: u });
    const ts = parseTime(r.timestamp ?? r.created_at);
    const role = typeof r.role === 'string' ? r.role : r.type === 'message' ? 'assistant' : 'user';
    drafts.push(...anthropicMessageDrafts(role, r.content, key, r, ts, toolNames));
  });
  return { drafts, usage, warnings, model };
}

/* ---------------- Claude Code session JSONL ---------------- */

export function parseClaudeCode(records: unknown[]): ParseOutput {
  const drafts: Draft[] = [];
  const usage: UsageRecord[] = [];
  const warnings: string[] = [];
  const toolNames = new Map<string, string>();
  let model: string | undefined;

  records.forEach((r, i) => {
    if (!isObj(r)) {
      warnings.push(`Line ${i + 1}: not an object, skipped`);
      return;
    }
    const ts = parseTime(r.timestamp);
    const type = r.type;
    if (type === 'user' || type === 'assistant') {
      const msg = isObj(r.message) ? r.message : null;
      if (!msg) {
        warnings.push(`Line ${i + 1}: ${type} event without message, skipped`);
        return;
      }
      const key = (typeof msg.id === 'string' && msg.id) || (typeof r.uuid === 'string' && r.uuid) || `e${i}`;
      if (typeof msg.model === 'string' && msg.model !== '<synthetic>') model ??= msg.model;
      const u = readUsage(msg.usage);
      if (u) usage.push({ messageKey: key, usage: u });
      const role = typeof msg.role === 'string' ? msg.role : type;
      drafts.push(...anthropicMessageDrafts(role, msg.content, key, r, ts, toolNames));
    } else if (type === 'system' && (typeof r.content === 'string' || r.content != null)) {
      const key = typeof r.uuid === 'string' ? r.uuid : `e${i}`;
      const text = contentText(r.content);
      const isError = r.level === 'error';
      drafts.push({ role: 'system', text, isError, timestamp: ts, messageKey: key, raw: r });
    }
    // summary, file-history-snapshot, progress etc. carry no conversation content.
  });
  return { drafts, usage, warnings, model };
}
