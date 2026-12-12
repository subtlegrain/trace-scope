// Per-file summary cache keyed by path + mtime + size. Unchanged files are never
// re-read; a limited number of files are parsed concurrently. Optionally
// persisted to disk so a restart doesn't re-parse months of history.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { summarizeFile } from './summarize.mjs';

/** Bump when the summary shape changes so stale caches are ignored. */
export const CACHE_VERSION = 3;

/** Default on-disk cache location: $XDG_CACHE_HOME, %LOCALAPPDATA% or ~/.cache. */
export function defaultCachePath(env = process.env) {
  const base = env.XDG_CACHE_HOME || (process.platform === 'win32' && env.LOCALAPPDATA) || join(homedir(), '.cache');
  return join(base, 'trace-scope', 'summaries.json');
}

export class SummaryCache {
  /**
   * @param {NodeJS.ProcessEnv} [_env]
   * @param {{ concurrency?: number, persistPath?: string }} [opts]
   */
  constructor(_env = process.env, opts = {}) {
    const { concurrency = 4, persistPath } = opts;
    this.concurrency = concurrency;
    this.persistPath = persistPath;
    /** @type {Map<string, { size: number, mtimeMs: number, summary: any }>} */
    this.map = new Map();
    this.parsed = 0;
    this.inflight = null;
    if (persistPath) {
      try {
        const data = JSON.parse(readFileSync(persistPath, 'utf8'));
        if (data.version === CACHE_VERSION) for (const [k, v] of Object.entries(data.entries)) this.map.set(k, v);
      } catch {
        /* no cache yet, or unreadable: start empty */
      }
    }
  }

  get(entry) {
    const hit = this.map.get(entry.file);
    return hit && hit.size === entry.size && hit.mtimeMs === entry.mtimeMs ? hit.summary : undefined;
  }

  /**
   * Concurrent callers share one pass, so a page firing two requests parses once.
   * @param {{ id: string, file: string, size: number, mtimeMs: number }[]} entries
   * @returns {Promise<any[]>}
   */
  summarize(entries) {
    const run = () => this.#summarize(entries);
    this.inflight = (this.inflight ?? Promise.resolve()).then(run, run);
    return this.inflight;
  }

  async #summarize(entries) {
    const out = new Array(entries.length);
    const todo = [];
    entries.forEach((e, i) => {
      const hit = this.get(e);
      if (hit) out[i] = { ...hit, id: e.id };
      else todo.push(i);
    });
    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        const i = todo[next++];
        const e = entries[i];
        try {
          const summary = await summarizeFile(e);
          this.map.set(e.file, { size: e.size, mtimeMs: e.mtimeMs, summary });
          this.parsed++;
          out[i] = summary;
        } catch {
          out[i] = null; // unreadable (deleted mid-scan, permissions): skip it
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(this.concurrency, todo.length) }, worker));
    // Forget files that disappeared.
    const live = new Set(entries.map((e) => e.file));
    let dropped = false;
    for (const k of this.map.keys()) if (!live.has(k)) dropped = this.map.delete(k) || dropped;
    if (todo.length || dropped) this.#persist();
    return out.filter(Boolean);
  }

  #persist() {
    if (!this.persistPath) return;
    try {
      mkdirSync(dirname(this.persistPath), { recursive: true });
      const tmp = `${this.persistPath}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify({ version: CACHE_VERSION, entries: Object.fromEntries(this.map) }));
      renameSync(tmp, this.persistPath);
    } catch {
      /* cache is an optimisation; never fail a request over it */
    }
  }
}
