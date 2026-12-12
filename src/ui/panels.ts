// Stats strip, insights list and per-tool table.

import type { Totals, ToolRow } from '../core/aggregate';
import type { Insight } from '../core/detectors';
import type { Trace } from '../core/types';
import { esc, fmtInt, fmtMs, fmtTokens, type ToolColors } from './util';

const FORMAT_NAME: Record<Trace['format'], string> = {
  openai: 'OpenAI chat',
  anthropic: 'Anthropic messages',
  'claude-code': 'Claude Code session',
};
export const formatName = (f: Trace['format']) => FORMAT_NAME[f];

export function renderStats(root: HTMLElement, trace: Trace, t: Totals, limit: number, maxLabel: string): void {
  const pct = limit ? t.peakContext / limit : 0;
  const level = pct >= 1 ? 'crit' : pct >= 0.8 ? 'warn' : 'ok';
  const u = trace.usage;
  const tiles: string[] = [];
  tiles.push(`<div class="tile"><label>Steps</label><b>${fmtInt(t.steps)}</b><small>${t.toolCalls} tool calls</small></div>`);
  tiles.push(`<div class="tile"><label>Transcript tokens ${t.anyEstimated ? '<span class="pill">est.</span>' : '<span class="pill real">usage</span>'}</label><b>${fmtTokens(t.tokens)}</b><small>${u ? 'output from usage, rest chars/4' : 'chars / 4'}</small></div>`);
  tiles.push(`<div class="tile ctx ${level}"><label>Peak context</label><b>${fmtTokens(t.peakContext)}<span class="of"> / ${fmtTokens(limit)}</span></b>
    <div class="meter"><span style="width:${Math.min(100, pct * 100).toFixed(1)}%"></span><i style="left:80%"></i></div></div>`);
  if (u) {
    tiles.push(`<div class="tile wide"><label>Billed usage <span class="pill real">usage</span></label><b>${fmtTokens(u.input + u.cacheRead + u.cacheCreation + u.output)}</b>
      <small>in ${fmtTokens(u.input)} · cache read ${fmtTokens(u.cacheRead)} · cache write ${fmtTokens(u.cacheCreation)} · out ${fmtTokens(u.output)}</small></div>`);
  }
  if (t.durationMs) tiles.push(`<div class="tile"><label>Wall time</label><b>${fmtMs(t.durationMs)}</b><small>first → last event</small></div>`);
  tiles.push(`<div class="tile ${t.errors ? 'bad' : ''}"><label>Errors</label><b>${t.errors}</b><small>${t.errors ? 'tool results failed' : 'none detected'}</small></div>`);
  tiles.push(`<div class="tile max"><label>Most expensive</label><b class="mono-b">${esc(maxLabel)}</b><small>flagged red in the timeline</small></div>`);
  root.innerHTML = tiles.join('');
}

const SEV_ICON: Record<Insight['severity'], string> = {
  critical: '<svg viewBox="0 0 16 16"><path d="M8 1.5 15 14H1L8 1.5Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 6v3.6M8 11.6v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  warning: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.8v3.8M8 10.9v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  info: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 7.2v4M8 4.9v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
};

export function renderInsights(root: HTMLElement, insights: Insight[], warnings: string[], skipped: number, action?: (ins: Insight, k: number) => string): void {
  const items = insights.map((ins, k) => {
    const chips = ins.steps.slice(0, 8).map((i) => `<button class="stepchip" data-goto="${i}">#${i + 1}</button>`).join('');
    const more = ins.steps.length > 8 ? `<span class="dim">+${ins.steps.length - 8}</span>` : '';
    return `<li class="ins sev-${ins.severity} kind-${ins.kind}" data-ins="${k}" ${ins.steps.length ? `data-goto="${ins.steps[0]}"` : ''}>
      <span class="ico">${SEV_ICON[ins.severity]}</span>
      <div class="ins-body"><div class="ins-title">${esc(ins.title)}</div><div class="ins-detail">${esc(ins.detail)}</div>
      ${chips ? `<div class="chips">${chips}${more}</div>` : ''}</div>${(() => {
        const a = action?.(ins, k);
        return a ? `<div class="ins-act">${a}</div>` : '';
      })()}</li>`;
  });
  if (skipped || warnings.length) {
    items.push(`<li class="ins sev-warning kind-parse"><span class="ico">${SEV_ICON.warning}</span><div class="ins-body">
      <div class="ins-title">${skipped ? `${skipped} malformed line${skipped > 1 ? 's' : ''} skipped` : 'Parser warnings'}</div>
      <div class="ins-detail">${warnings.slice(0, 4).map(esc).join('<br>')}</div></div></li>`);
  }
  root.innerHTML = items.length ? items.join('') : '<li class="ins-none">No loops, errors or oversized results. Clean run.</li>';
}

export function renderTools(root: HTMLElement, rows: ToolRow[], colors: ToolColors, hasTime: boolean, totalTokens: number): void {
  if (!rows.length) {
    root.innerHTML = '<tbody><tr><td class="dim" colspan="6">No tool calls in this trace.</td></tr></tbody>';
    return;
  }
  const max = Math.max(...rows.map((r) => r.tokens), 1);
  root.innerHTML = `<thead><tr><th>Tool</th><th class="r">Calls</th><th>Tokens (call + result)</th><th class="r">Share</th><th class="r">Errors</th>${hasTime ? '<th class="r">Tool time</th>' : ''}</tr></thead>
  <tbody>${rows
    .map(
      (r) => `<tr data-tool="${esc(r.name)}" style="--c:${colors.get(r.name)}" title="Filter timeline to ${esc(r.name)}">
      <td><span class="sw"></span><span class="mono">${esc(r.name)}</span></td>
      <td class="r num">${r.calls}</td>
      <td><div class="tbar"><span style="width:${((r.tokens / max) * 100).toFixed(1)}%"></span></div><span class="num">${fmtInt(r.tokens)}</span></td>
      <td class="r num dim">${totalTokens ? ((r.tokens / totalTokens) * 100).toFixed(1) : '0'}%</td>
      <td class="r num ${r.errors ? 'bad' : 'dim'}">${r.errors}</td>
      ${hasTime ? `<td class="r num dim">${fmtMs(r.durationMs)}</td>` : ''}
    </tr>`,
    )
    .join('')}</tbody>`;
}
