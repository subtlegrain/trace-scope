// "Sessions" sidebar: real local Claude Code sessions from the helper, newest
// first, filterable by project path or title.

import type { LocalSession } from '../helper';
import { esc, fmtTokens } from './util';

export function relTime(ms: number | undefined, now = Date.now()): string {
  if (!ms) return '';
  const d = now - ms;
  if (d < 60_000) return 'just now';
  if (d < 3_600_000) return `${Math.floor(d / 60_000)}m ago`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)}h ago`;
  if (d < 7 * 86_400_000) return `${Math.floor(d / 86_400_000)}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d > 300 * 86_400_000 ? 'numeric' : undefined });
}

const billed = (s: LocalSession) => s.usage.input + s.usage.output + s.usage.cacheRead + s.usage.cacheCreation;

export function matchSessions(list: LocalSession[], query: string, showSubagents = false): LocalSession[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((s) => {
    if (s.isSubagent && !showSubagents) return false;
    if (!terms.length) return true;
    const hay = `${s.project} ${s.title ?? ''} ${s.sessionId ?? ''}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

export function renderSidebar(root: HTMLElement, list: LocalSession[], current: string | null, total: number): void {
  if (!total) {
    root.innerHTML = '<li class="sb-empty">No Claude Code sessions found yet.</li>';
    return;
  }
  if (!list.length) {
    root.innerHTML = '<li class="sb-empty">No session matches.</li>';
    return;
  }
  root.innerHTML = list
    .slice(0, 500)
    .map(
      (s) => `<li><button class="sb-item${s.id === current ? ' on' : ''}" data-local="${esc(s.id)}" title="${esc(s.project)}">
        <span class="sb-top"><span class="sb-proj">${esc(s.projectName)}</span><span class="sb-when">${esc(relTime(s.end ?? s.mtimeMs))}</span></span>
        <span class="sb-title">${esc(s.title ?? s.sessionId ?? s.id)}</span>
        <span class="sb-meta">${s.messages} msgs · ${fmtTokens(billed(s))} tok${s.model ? ` · ${esc(s.model.replace(/^claude-/, ''))}` : ''}</span>
      </button></li>`,
    )
    .join('');
}
