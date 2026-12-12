// Streaming, line-by-line summary of one Claude Code session file. Never holds
// the whole file in memory; malformed lines are skipped.

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { basename, dirname } from 'node:path';
import { createInterface } from 'node:readline';
import { decodeProjectDir } from './discover.mjs';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);

export function readUsage(u) {
  if (!isObj(u)) return null;
  return {
    input: num(u.input_tokens),
    output: num(u.output_tokens),
    cacheRead: num(u.cache_read_input_tokens),
    cacheCreation: num(u.cache_creation_input_tokens),
  };
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((b) => (isObj(b) && b.type === 'text' && typeof b.text === 'string' ? b.text : '')).join(' ');
}

/** Results above this many (estimated) tokens are "oversized", as in the session view. */
export const OVERSIZED_TOKENS = 4000;
/** Identical tool calls in one session needed to count as a loop. */
export const LOOP_MIN = 3;

const estTokens = (chars) => Math.ceil(chars / 4);

/** Local calendar day (YYYY-MM-DD) of an epoch ms, in the helper's time zone. */
export function localDay(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Deterministic JSON with sorted keys, so {a,b} and {b,a} are the same call. */
function stable(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'undefined';
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
}
const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

function argLabel(input) {
  if (isObj(input)) {
    const main = input.command ?? input.file_path ?? input.pattern ?? input.path ?? input.url ?? input.query;
    if (typeof main === 'string') return oneLine(main, 80);
  }
  return oneLine(JSON.stringify(input) ?? '', 80);
}

function resultChars(content) {
  if (typeof content === 'string') return content.length;
  if (!Array.isArray(content)) return content == null ? 0 : JSON.stringify(content).length;
  let n = 0;
  for (const b of content) n += isObj(b) && typeof b.text === 'string' ? b.text.length : isObj(b) && b.type === 'image' ? 6000 : 0;
  return n;
}

function resultText(content) {
  if (typeof content === 'string') return content;
  return Array.isArray(content) ? content.map((b) => (isObj(b) && typeof b.text === 'string' ? b.text : '')).join('\n') : '';
}

/** Normalised first line of an error, so the same failure groups across sessions. */
export function errorKey(text) {
  const line = text.split('\n').map((l) => l.trim()).find((l) => l && !/^<\/?tool_use_error>$/.test(l)) ?? '';
  return oneLine(line.replace(/<\/?tool_use_error>/g, '').replace(/\b0x[0-9a-f]+\b/gi, 'N').replace(/\d+/g, 'N'), 100);
}

const isPathLike = (p) => typeof p === 'string' && p.length < 400;

function oneLine(s, max = 100) {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

/**
 * Incremental summariser: feed it parsed records with `add`, then `finish`.
 * Kept separate from file IO so it can be unit-tested on in-memory records.
 */
export function createSummarizer() {
  const s = {
    sessionId: undefined,
    cwd: undefined,
    model: undefined,
    title: undefined,
    firstPrompt: undefined,
    start: undefined,
    end: undefined,
    userMessages: 0,
    assistantIds: new Set(),
    perMsg: new Map(),
    skipped: 0,
    calls: new Map(), // tool_use id -> { name, input }
    tools: new Map(), // name -> { calls, tokens, resultTokens, errors }
    sigs: new Map(), // sig -> { tool, count, label }
    errors: new Map(), // tool + key -> { tool, key, count }
    oversized: new Map(), // tool -> { count, tokens, paths }
  };
  const tool = (name) => {
    let t = s.tools.get(name);
    if (!t) s.tools.set(name, (t = { calls: 0, tokens: 0, resultTokens: 0, errors: 0 }));
    return t;
  };
  return {
    add(r) {
      if (!isObj(r)) {
        s.skipped++;
        return;
      }
      if (r.type === 'summary' && typeof r.summary === 'string' && !s.title) s.title = oneLine(r.summary);
      if (typeof r.sessionId === 'string') s.sessionId ??= r.sessionId;
      if (typeof r.cwd === 'string' && r.cwd) s.cwd ??= r.cwd;
      const ts = typeof r.timestamp === 'string' ? Date.parse(r.timestamp) : NaN;
      if (!isNaN(ts)) {
        if (s.start === undefined || ts < s.start) s.start = ts;
        if (s.end === undefined || ts > s.end) s.end = ts;
      }
      if ((r.type !== 'user' && r.type !== 'assistant') || !isObj(r.message)) return;
      const m = r.message;
      if (r.type === 'user') {
        const content = m.content;
        const isToolResult = Array.isArray(content) && content.some((b) => isObj(b) && b.type === 'tool_result');
        if (isToolResult) {
          for (const b of content) {
            if (!isObj(b) || b.type !== 'tool_result') continue;
            const call = s.calls.get(b.tool_use_id);
            const name = call?.name ?? 'unknown';
            const t = tool(name);
            const tok = estTokens(resultChars(b.content));
            t.tokens += tok;
            t.resultTokens += tok;
            if (b.is_error === true) {
              t.errors++;
              const key = errorKey(resultText(b.content));
              const k = `${name}\u0000${key}`;
              const e = s.errors.get(k);
              if (e) e.count++;
              else s.errors.set(k, { tool: name, key, count: 1 });
            }
            if (tok > OVERSIZED_TOKENS) {
              let o = s.oversized.get(name);
              if (!o) s.oversized.set(name, (o = { count: 0, tokens: 0, paths: [] }));
              o.count++;
              o.tokens += tok;
              const p = isObj(call?.input) ? call.input.file_path ?? call.input.path : undefined;
              if (isPathLike(p) && !o.paths.includes(p) && o.paths.length < 10) o.paths.push(p);
            }
          }
        }
        if (!isToolResult && !r.isMeta) {
          s.userMessages++;
          if (!s.firstPrompt) {
            const t = textOf(content);
            if (t && !t.startsWith('<')) s.firstPrompt = oneLine(t);
          }
        }
        return;
      }
      const key = (typeof m.id === 'string' && m.id) || (typeof r.uuid === 'string' && r.uuid) || `l${s.assistantIds.size}`;
      s.assistantIds.add(key);
      if (typeof m.model === 'string' && m.model !== '<synthetic>') s.model ??= m.model;
      if (Array.isArray(m.content)) {
        for (const b of m.content) {
          if (!isObj(b) || b.type !== 'tool_use' || typeof b.name !== 'string') continue;
          if (typeof b.id === 'string' && s.calls.has(b.id)) continue; // repeated streaming line
          if (typeof b.id === 'string') s.calls.set(b.id, { name: b.name, input: b.input });
          const t = tool(b.name);
          t.calls++;
          t.tokens += estTokens(JSON.stringify(b.input ?? '').length);
          const sig = hash(`${b.name}\u0000${stable(b.input ?? null)}`);
          const g = s.sigs.get(sig);
          if (g) g.count++;
          else s.sigs.set(sig, { tool: b.name, count: 1, label: argLabel(b.input) });
        }
      }
      const u = readUsage(m.usage);
      if (u) {
        const prev = s.perMsg.get(key);
        // Streaming logs repeat a message's usage on each content block; values only grow.
        s.perMsg.set(key, prev ? {
          input: Math.max(prev.input, u.input), output: Math.max(prev.output, u.output),
          cacheRead: Math.max(prev.cacheRead, u.cacheRead), cacheCreation: Math.max(prev.cacheCreation, u.cacheCreation),
          ts: prev.ts ?? ts,
        } : { ...u, ts: isNaN(ts) ? undefined : ts });
      }
    },
    skip() {
      s.skipped++;
    },
    finish() {
      const usage = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
      const byDay = {};
      let peakContext = 0;
      for (const u of s.perMsg.values()) {
        usage.input += u.input;
        usage.output += u.output;
        usage.cacheRead += u.cacheRead;
        usage.cacheCreation += u.cacheCreation;
        peakContext = Math.max(peakContext, u.input + u.cacheRead + u.cacheCreation + u.output);
        const ts = u.ts ?? s.start;
        if (ts === undefined) continue;
        const d = (byDay[localDay(ts)] ??= { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 });
        d.input += u.input;
        d.output += u.output;
        d.cacheRead += u.cacheRead;
        d.cacheCreation += u.cacheCreation;
      }
      return {
        sessionId: s.sessionId,
        cwd: s.cwd,
        model: s.model,
        title: s.title ?? s.firstPrompt,
        start: s.start,
        end: s.end,
        messages: s.userMessages + s.assistantIds.size,
        usage,
        byDay,
        peakContext,
        tools: Object.fromEntries(s.tools),
        loops: [...s.sigs.entries()].filter(([, g]) => g.count >= LOOP_MIN).map(([sig, g]) => ({ sig, ...g })),
        errors: [...s.errors.values()],
        oversized: Object.fromEntries(s.oversized),
        skipped: s.skipped,
        _perMsg: s.perMsg,
      };
    },
  };
}

/** Summarise one discovered session file ({ id, file, size, mtimeMs }). */
export async function summarizeFile(entry) {
  const sum = createSummarizer();
  const rl = createInterface({ input: createReadStream(entry.file, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      sum.skip();
      continue;
    }
    sum.add(r);
  }
  const { _perMsg, ...out } = sum.finish();
  const parts = entry.id.split('/');
  const projectFolder = parts[0];
  return {
    id: entry.id,
    file: entry.file,
    size: entry.size,
    mtimeMs: entry.mtimeMs,
    ...out,
    project: out.cwd ?? decodeProjectDir(projectFolder),
    projectName: basename(out.cwd ?? decodeProjectDir(projectFolder)) || projectFolder,
    isSubagent: parts.includes('subagents') || basename(dirname(entry.file)) === 'subagents',
  };
}
