// Streaming, line-by-line summary of one Claude Code session file. Never holds
// the whole file in memory; malformed lines are skipped.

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
      for (const u of s.perMsg.values()) {
        usage.input += u.input;
        usage.output += u.output;
        usage.cacheRead += u.cacheRead;
        usage.cacheCreation += u.cacheCreation;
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
