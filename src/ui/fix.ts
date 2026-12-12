// "Fix with Claude Code": confirm dialog, launch via the helper (or copy the
// command without it), and a local history of launched fixes.

import { buildFixPrompt, CLAUDE_DOCS, CLAUDE_INSTALL, fixCommand, type FixFinding } from '../../shared/fix.mjs';
import { fixKey } from '../core/fixes';
import { api, hasHelper, HelperError } from '../helper';
import { relTime } from './sidebar';
import { $, esc } from './util';

export interface FixRequest {
  finding: FixFinding;
  /** Human title of the finding (display only). */
  title: string;
  /** Project directory to run in (from the session's cwd), if known. */
  projectDir?: string;
  projectName?: string;
  /** Helper session ids the finding came from; needed to launch. */
  sessionIds?: string[];
}

export interface FixRecord {
  id: string;
  at: number;
  key: string;
  title: string;
  kind: string;
  tool?: string;
  projectDir?: string;
  projectName?: string;
  command: string;
  status: 'launched' | 'copied';
  terminal?: string;
  request?: FixRequest;
}

/* ---------------- history (localStorage, never fatal) ---------------- */

const KEY = 'trace-scope:fixes';

export function loadHistory(): FixRecord[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function saveHistory(list: FixRecord[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 200)));
  } catch {
    /* storage full or blocked: history is best-effort */
  }
}

export function removeHistory(id?: string): void {
  saveHistory(id ? loadHistory().filter((r) => r.id !== id) : []);
}

function record(req: FixRequest, command: string, status: FixRecord['status'], terminal?: string): void {
  const r: FixRecord = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: Date.now(),
    key: fixKey(req.finding.kind, req.finding.tool, req.projectDir),
    title: req.title,
    kind: req.finding.kind,
    tool: req.finding.tool,
    projectDir: req.projectDir,
    projectName: req.projectName,
    command,
    status,
    terminal,
    request: req,
  };
  saveHistory([r, ...loadHistory()]);
}

/** Most recent fix launched/copied for this finding, if any. */
export function lastFixFor(kind: string, tool: string | undefined, projectDir: string | undefined): FixRecord | undefined {
  const k = fixKey(kind, tool, projectDir);
  return loadHistory().find((r) => r.key === k);
}

/* ---------------- commands ---------------- */

export const shell = (): 'posix' | 'powershell' => (/Win/i.test(navigator.platform || navigator.userAgent) ? 'powershell' : 'posix');

export const canLaunch = (req: FixRequest) => hasHelper && !!req.sessionIds?.length && !!req.projectDir;

export function commandFor(req: FixRequest): { prompt: string; command: string } {
  const prompt = buildFixPrompt(req.finding);
  return { prompt, command: fixCommand(req.projectDir, prompt, shell()) };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard API needs a secure context / permission: fall back to a hidden textarea.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/** Button HTML for a finding. `ref` is resolved back to a FixRequest by the caller. */
export function fixButtonHtml(ref: string, req: FixRequest | null): string {
  if (!req) return '';
  const last = lastFixFor(req.finding.kind, req.finding.tool, req.projectDir);
  const tag = last ? `<span class="fix-last" title="${esc(last.status === 'launched' ? `Launched in ${last.terminal ?? 'a terminal'}` : 'Command copied')}">${last.status} ${esc(relTime(last.at))}</span>` : '';
  const label = canLaunch(req) ? 'Fix with Claude Code' : 'Copy command';
  return `${tag}<button class="btn sm fix" data-fix="${esc(ref)}" title="${esc(canLaunch(req) ? 'Open a terminal in this project with Claude Code and a fix prompt' : 'Copy a shell command that starts Claude Code with a fix prompt')}">${canLaunch(req) ? '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M2.5 4 6 7.5 2.5 11M7.5 12h6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}${label}</button>`;
}

/* ---------------- dialog ---------------- */

type Toast = (msg: string, kind?: 'ok' | 'err') => void;

let current: FixRequest | null = null;
let onChange: () => void = () => {};

export function initFixDialog(toast: Toast, changed: () => void): void {
  onChange = changed;
  const dlg = $<HTMLDialogElement>('#fix-dialog');
  $('#fx-copy').addEventListener('click', async () => {
    if (!current) return;
    const { command } = commandFor(current);
    if (await copyText(command)) {
      record(current, command, 'copied');
      toast('Command copied. Paste it in a terminal.');
      dlg.close();
      onChange();
    } else toast('Could not access the clipboard; select the command and copy it.', 'err');
  });
  $('#fx-run').addEventListener('click', async () => {
    if (!current) return;
    const req = current;
    const { prompt, command } = commandFor(req);
    const btn = $<HTMLButtonElement>('#fx-run');
    btn.disabled = true;
    btn.textContent = 'Opening…';
    try {
      const r = await api<{ terminal: string; command: string }>('/api/fix', {
        method: 'POST',
        json: { finding: req.finding, sessionIds: req.sessionIds, projectDir: req.projectDir, expectPrompt: prompt },
      });
      record(req, r.command ?? command, 'launched', r.terminal);
      toast(`Opened ${r.terminal} in ${req.projectName ?? req.projectDir}`);
      dlg.close();
      onChange();
    } catch (err) {
      showError(err as HelperError, command);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Open terminal and run';
    }
  });
}

function showError(err: HelperError, command: string): void {
  const box = $('#fx-error');
  box.hidden = false;
  if (err.message === 'claude-missing') {
    box.innerHTML = `<b>Claude Code isn't on your PATH.</b> Install it, then try again:
      <pre class="fx-pre">${esc(CLAUDE_INSTALL)}</pre>
      <span class="dim">Docs: ${esc(CLAUDE_DOCS)}</span>`;
    $('#fx-run').hidden = true;
  } else {
    box.innerHTML = `<b>Could not open a terminal:</b> ${esc(err.message)}<br><span class="dim">You can still copy the command and run it yourself.</span>`;
  }
  void command;
}

export function openFixDialog(req: FixRequest): void {
  current = req;
  const dlg = $<HTMLDialogElement>('#fix-dialog');
  let built: { prompt: string; command: string };
  try {
    built = commandFor(req);
  } catch (err) {
    console.warn('[trace-scope] cannot build fix prompt', err);
    return;
  }
  const launch = canLaunch(req);
  $('#fx-title').textContent = req.title;
  $('#fx-cwd').textContent = req.projectDir ?? '(unknown: run it from your project directory)';
  $('#fx-cmd').textContent = built.command;
  $('#fx-note').innerHTML = launch
    ? 'Opens a <b>new terminal window</b> in this directory and starts Claude Code with the prompt above. The prompt is built from a fixed template with tool names, counts and file paths only; no transcript text is pasted into it.'
    : 'Paste this in a terminal to start Claude Code with the prompt above. The prompt is built from a fixed template with tool names, counts and file paths only; no transcript text is pasted into it.';
  $('#fx-error').hidden = true;
  $('#fx-run').hidden = !launch;
  dlg.showModal();
  ($(launch ? '#fx-run' : '#fx-copy') as HTMLButtonElement).focus();
}

/* ---------------- Fixes view ---------------- */

export function renderFixes(root: HTMLElement): void {
  const list = loadHistory();
  const rows = list
    .map(
      (r) => `<li class="fx-item">
        <div class="fx-main">
          <div class="fx-top"><span class="pill ${r.status === 'launched' ? 'real' : ''}">${r.status}</span><b>${esc(r.title)}</b></div>
          <div class="fx-meta">${esc(r.projectName ?? r.projectDir ?? 'unknown project')} · ${esc(new Date(r.at).toLocaleString())}${r.terminal ? ` · ${esc(r.terminal)}` : ''}</div>
          <details><summary>Command</summary><pre class="fx-pre">${esc(r.command)}</pre></details>
        </div>
        <div class="fx-act">
          <button class="btn sm" data-fx-copy="${esc(r.id)}">Copy command</button>
          ${r.request && canLaunch(r.request) ? `<button class="btn sm" data-fx-again="${esc(r.id)}">Run again…</button>` : ''}
          <button class="btn sm icon ghost" data-fx-del="${esc(r.id)}" title="Remove from history"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
        </div></li>`,
    )
    .join('');
  root.innerHTML = `<section class="panel fx-panel">
    <header class="ph"><h2>Fixes</h2><span class="sub">fixes you launched or copied, stored in this browser only</span><span class="grow"></span>
      ${list.length ? '<button class="btn sm" data-fx-clear>Clear history</button>' : ''}</header>
    <ul class="fx-list">${rows || '<li class="sb-empty">No fixes yet. Use "Fix with Claude Code" on an insight or a recurring finding.</li>'}</ul></section>`;
}

export function handleFixesClick(e: MouseEvent, toast: Toast, rerender: () => void): void {
  const t = e.target as HTMLElement;
  const id = (a: string) => t.closest<HTMLElement>(`[${a}]`)?.getAttribute(a);
  const rec = (rid: string | null | undefined) => loadHistory().find((r) => r.id === rid);
  if (t.closest('[data-fx-clear]')) {
    removeHistory();
    rerender();
  } else if (id('data-fx-del')) {
    removeHistory(id('data-fx-del')!);
    rerender();
  } else if (id('data-fx-copy')) {
    const r = rec(id('data-fx-copy'));
    if (r) void copyText(r.command).then((ok) => toast(ok ? 'Command copied' : 'Could not access the clipboard', ok ? 'ok' : 'err'));
  } else if (id('data-fx-again')) {
    const r = rec(id('data-fx-again'));
    if (r?.request) openFixDialog(r.request);
  }
}

/** Without a launchable target: copy the command straight away and remember it. */
export async function copyFix(req: FixRequest, toast: Toast): Promise<void> {
  const { command } = commandFor(req);
  if (await copyText(command)) {
    record(req, command, 'copied');
    toast(req.projectDir ? 'Command copied. Paste it in a terminal.' : 'Command copied. Run it from your project directory.');
    onChange();
  } else toast('Could not access the clipboard', 'err');
}
