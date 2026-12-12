// Per-file summary cache keyed by path + mtime + size. Unchanged files are never
// re-read; a limited number of files are parsed concurrently.

import { summarizeFile } from './summarize.mjs';

export class SummaryCache {
  constructor(env = process.env, { concurrency = 4 } = {}) {
    this.env = env;
    this.concurrency = concurrency;
    /** @type {Map<string, { size: number, mtimeMs: number, summary: any }>} */
    this.map = new Map();
    this.parsed = 0;
  }

  get(entry) {
    const hit = this.map.get(entry.file);
    return hit && hit.size === entry.size && hit.mtimeMs === entry.mtimeMs ? hit.summary : undefined;
  }

  async summarize(entries) {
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
    for (const k of this.map.keys()) if (!live.has(k)) this.map.delete(k);
    return out.filter(Boolean);
  }
}
