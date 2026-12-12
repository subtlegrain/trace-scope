// Finds local Claude Code session files. Read-only, never follows symlinks out
// of the projects directory.

import { lstat, readdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';

/** Root of Claude Code's config: $CLAUDE_CONFIG_DIR or ~/.claude. */
export function configDir(env = process.env) {
  const v = env.CLAUDE_CONFIG_DIR;
  return resolve(v && v.trim() ? v.trim() : join(homedir(), '.claude'));
}

export const projectsDir = (env = process.env) => join(configDir(env), 'projects');

/** True when `child` is `root` itself or lies inside it. Both must be absolute + normalised. */
export function isInside(root, child) {
  const rel = relative(root, child);
  return rel === '' || (!rel.startsWith('..') && !rel.startsWith(sep) && !/^[a-zA-Z]:/.test(rel));
}

/**
 * Walk `root` for *.jsonl files. Symlinks are skipped (lstat), so nothing outside
 * root can be reached. Returns [{ id, file, size, mtimeMs }], where id is the path
 * relative to root with forward slashes and no extension.
 */
export async function discoverSessions(root, { maxDepth = 6 } = {}) {
  let realRoot;
  try {
    realRoot = await realpath(root);
  } catch {
    return [];
  }
  const out = [];
  async function walk(dir, depth) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (depth < maxDepth) await walk(p, depth + 1);
      } else if (e.isFile() && e.name.endsWith('.jsonl')) {
        let st;
        try {
          st = await lstat(p);
        } catch {
          continue;
        }
        if (!isInside(realRoot, p)) continue;
        const id = relative(realRoot, p).split(sep).join('/').replace(/\.jsonl$/, '');
        out.push({ id, file: p, size: st.size, mtimeMs: Math.round(st.mtimeMs) });
      }
    }
  }
  await walk(realRoot, 0);
  return out;
}

/**
 * Best-effort decode of Claude Code's project folder name ("-Users-me-src-app")
 * when no `cwd` field is present in the transcript. Lossy: dashes in real
 * folder names are indistinguishable from separators.
 */
export function decodeProjectDir(name) {
  if (/^[A-Za-z]--/.test(name)) return `${name[0]}:\\${name.slice(3).replace(/-/g, '\\')}`;
  return name.startsWith('-') ? name.replace(/-/g, '/') : name;
}
