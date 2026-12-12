// POST /api/fix: validate the request against discovered sessions, rebuild the
// prompt from the shared template, and open a terminal.

import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildFixPrompt, CLAUDE_DOCS, CLAUDE_INSTALL, fixCommand } from '../shared/fix.mjs';
import { findOnPath, launchFix } from './launch.mjs';

const isDir = (p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/**
 * @param {any} body { finding, sessionIds, projectDir, expectPrompt }
 * @param {{ sessions: () => Promise<any[]>, env?: NodeJS.ProcessEnv, platform?: NodeJS.Platform, launch?: typeof launchFix }} ctx
 * @returns {Promise<{ status: number, body: any }>}
 */
export async function handleFix(body, ctx) {
  const env = ctx.env ?? process.env;
  const platform = ctx.platform ?? process.platform;
  if (!body || typeof body !== 'object') return { status: 400, body: { error: 'bad request' } };
  const { finding, sessionIds, projectDir, expectPrompt } = body;
  if (typeof projectDir !== 'string' || !projectDir) return { status: 400, body: { error: 'projectDir required' } };
  if (!Array.isArray(sessionIds) || !sessionIds.length || sessionIds.length > 50 || !sessionIds.every((s) => typeof s === 'string'))
    return { status: 400, body: { error: 'sessionIds required' } };

  // The directory must be the project of a discovered session, and exist.
  const all = await ctx.sessions();
  const byId = new Map(all.map((s) => [s.id, s]));
  const picked = sessionIds.map((id) => byId.get(id));
  if (picked.some((s) => !s)) return { status: 404, body: { error: 'unknown session' } };
  if (!picked.every((s) => s.project === projectDir)) return { status: 403, body: { error: 'projectDir does not match the sessions' } };
  const cwd = resolve(projectDir);
  if (!isDir(cwd)) return { status: 404, body: { error: `project directory not found: ${projectDir}` } };

  let prompt;
  try {
    // Transcript paths come from discovery, never from the request.
    prompt = buildFixPrompt({ ...finding, transcripts: picked.slice(0, 3).map((s) => s.file) });
  } catch (err) {
    return { status: 400, body: { error: err.message } };
  }
  const command = fixCommand(projectDir, prompt, platform === 'win32' ? 'powershell' : 'posix');
  if (typeof expectPrompt === 'string' && expectPrompt !== prompt) return { status: 409, body: { error: 'prompt mismatch', prompt, command } };

  if (!findOnPath('claude', env, platform)) {
    return { status: 412, body: { error: 'claude-missing', install: CLAUDE_INSTALL, docs: CLAUDE_DOCS, command, cwd } };
  }
  const r = await (ctx.launch ?? launchFix)({ cwd, prompt, env, platform });
  if (!r.ok) return { status: 500, body: { error: r.error ?? 'launch failed', tried: r.tried, command, cwd } };
  return { status: 200, body: { ok: true, terminal: r.terminal, cwd, command, prompt } };
}
