// Usage view: aggregates every local session (via the helper) into the numbers
// that decide what to fix: where tokens go per day/project/session/tool, cache
// and context health, and patterns that recur across sessions.

import { billed, type Finding, type UsageReport } from '../core/usage';
import type { Usage } from '../core/types';
import { relTime } from './sidebar';
import { esc, fmtInt, fmtTokens, niceStep } from './util';

/** Series in stack order (bottom → top). Palette validated for CVD on the panel surface. */
export const SERIES: { key: keyof Usage; label: string; color: string }[] = [
  { key: 'input', label: 'input', color: '#338ced' },
  { key: 'output', label: 'output', color: '#e76624' },
  { key: 'cacheRead', label: 'cache read', color: '#00a888' },
  { key: 'cacheCreation', label: 'cache write', color: '#d28e05' },
];

const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;

export function findingTitle(f: Finding): string {
  const n = f.sessions.length;
  const across = `${n} session${n === 1 ? '' : 's'}`;
  switch (f.kind) {
    case 'loop':
      return `${f.tool} loops on the same call in ${across} (${f.count} repeats)`;
    case 'error':
      return `${f.tool} fails the same way in ${across} (${f.count} errors)`;
    case 'oversized':
      return `${f.count} oversized ${f.tool} results in ${across} (${fmtTokens(f.tokens ?? 0)} tokens est.)`;
    case 'context':
      return `${across} reached ≥80% of the context window (worst ${pct(f.ratio ?? 0)})`;
    case 'cache':
      return `Cache hit rate only ${pct(f.ratio ?? 0)} across ${across}`;
  }
}

function tiles(r: UsageReport, limit: number): string {
  const t = r.totals;
  const hitLevel = r.cacheHitRate < 0.5 ? 'bad' : r.cacheHitRate < 0.75 ? 'warnc' : '';
  return `
    <div class="tile"><label>Billed tokens</label><b>${fmtTokens(billed(t))}</b>
      <small>in ${fmtTokens(t.input)} · out ${fmtTokens(t.output)} · cache r ${fmtTokens(t.cacheRead)} · w ${fmtTokens(t.cacheCreation)}</small></div>
    <div class="tile" title="Input-token equivalents: input 1×, cache write 1.25×, cache read 0.1×, output 5× (the ratios shared by current Claude models)"><label>Cost-weighted</label><b>${fmtTokens(Math.round(r.cost))}</b><small>input-token equivalents</small></div>
    <div class="tile ${hitLevel}"><label>Cache hit rate</label><b>${pct(r.cacheHitRate)}</b><small>prompt tokens read from cache</small></div>
    <div class="tile"><label>Avg context peak</label><b>${fmtTokens(r.avgPeak)}<span class="of"> / ${fmtTokens(limit)}</span></b><small>per session</small></div>
    <div class="tile ${r.overLimit ? 'warnc' : ''}"><label>Sessions ≥80% of window</label><b>${r.overLimit}<span class="of"> / ${r.sessions}</span></b><small>candidates for /compact or subagents</small></div>`;
}

export function dailyChart(root: HTMLElement, days: UsageReport['days'], showCacheRead: boolean): void {
  const series = SERIES.filter((s) => showCacheRead || s.key !== 'cacheRead');
  const W = Math.max(320, root.clientWidth || 900);
  const H = 190;
  const m = { l: 44, r: 8, t: 10, b: 22 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const totals = days.map((d) => series.reduce((a, s) => a + d.usage[s.key], 0));
  const max = Math.max(1, ...totals);
  const step = niceStep(max, 4);
  const top = Math.ceil(max / step) * step;
  const y = (v: number) => m.t + ih - (v / top) * ih;
  const slot = iw / days.length;
  const bw = Math.max(2, Math.min(28, slot - 4));
  let svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tokens per day, last ${days.length} days">`;
  for (let v = 0; v <= top + 1e-9; v += step) {
    svg += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${m.l - 6}" y="${y(v) + 3}" text-anchor="end">${fmtTokens(v)}</text>`;
  }
  days.forEach((d, i) => {
    const x = m.l + i * slot + (slot - bw) / 2;
    let acc = 0;
    const segs = series.filter((s) => d.usage[s.key] > 0);
    segs.forEach((s, k) => {
      const v = d.usage[s.key];
      const y0 = y(acc);
      const y1 = y(acc + v);
      acc += v;
      const h = Math.max(0, y0 - y1 - (k < segs.length - 1 ? 2 : 0)); // 2px surface gap between segments
      if (h <= 0) return;
      const r = k === segs.length - 1 ? Math.min(3, bw / 2, h) : 0;
      svg += r
        ? `<path fill="${s.color}" d="M${x},${y1 + h}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + bw - r}Q${x + bw},${y1} ${x + bw},${y1 + r}V${y1 + h}Z"/>`
        : `<rect fill="${s.color}" x="${x}" y="${y1 + (y0 - y1 - h)}" width="${bw}" height="${h}"/>`;
    });
    const every = Math.ceil(days.length / 8);
    if ((i % every === 0 && days.length - 1 - i >= every / 2) || i === days.length - 1) {
      const lab = new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      svg += `<text class="ax" x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${lab}</text>`;
    }
    svg += `<rect class="hit" data-day="${i}" x="${m.l + i * slot}" y="${m.t}" width="${slot}" height="${ih}" fill="transparent"/>`;
  });
  svg += '</svg>';
  root.innerHTML = svg + '<div class="chart-tip"></div>';
  const tip = root.querySelector<HTMLElement>('.chart-tip')!;
  root.onmousemove = (e) => {
    const hit = (e.target as Element).closest<SVGElement>('[data-day]');
    if (!hit) {
      tip.style.opacity = '0';
      return;
    }
    const d = days[Number(hit.dataset.day)];
    const total = series.reduce((a, s) => a + d.usage[s.key], 0);
    tip.innerHTML = `<b>${esc(new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))}</b> · ${fmtInt(total)}<br>${series
      .map((s) => `<i class="sw" style="--c:${s.color}"></i> ${s.label} <span>${fmtInt(d.usage[s.key])}</span>`)
      .join('<br>')}`;
    const box = root.getBoundingClientRect();
    const x = e.clientX - box.left;
    tip.style.opacity = '1';
    tip.style.transform = `translate(${Math.min(x + 12, box.width - 190)}px, 8px)`;
  };
  root.onmouseleave = () => (tip.style.opacity = '0');
}

export interface UsageRenderOpts {
  limit: number;
  showCacheRead: boolean;
  /** Extra HTML for a finding's action cell (the Fix button), if any. */
  findingAction?: (f: Finding, i: number) => string;
}

export function renderUsage(root: HTMLElement, r: UsageReport, o: UsageRenderOpts): void {
  const maxProj = Math.max(1, ...r.projects.map((p) => p.cost));
  const maxTool = Math.max(1, ...r.tools.map((t) => t.tokens));
  const projects = r.projects
    .slice(0, 12)
    .map(
      (p) => `<tr data-drill-project="${esc(p.project)}" data-drill="${esc(p.newestId)}" title="${esc(p.project)}">
        <td class="mono ell">${esc(p.projectName)}</td><td class="r num">${p.sessions}</td>
        <td><div class="tbar"><span style="width:${((p.cost / maxProj) * 100).toFixed(1)}%;--c:var(--accent)"></span></div><span class="num">${fmtTokens(Math.round(p.cost))}</span></td>
        <td class="r num dim">${relTime(p.last)}</td></tr>`,
    )
    .join('');
  const sessions = r.topSessions
    .map(
      (s) => `<tr data-drill="${esc(s.id)}" title="${esc(s.project)}">
        <td class="ell"><span class="mono">${esc(s.projectName)}</span> <span class="dim">${esc(s.title ?? '')}</span></td>
        <td class="r num">${fmtTokens(Math.round(s.cost))}</td><td class="r num ${s.peak >= 0.8 * o.limit ? 'warnc' : 'dim'}">${fmtTokens(s.peak)}</td>
        <td class="r num dim">${relTime(s.when)}</td></tr>`,
    )
    .join('');
  const tools = r.tools
    .slice(0, 12)
    .map(
      (t) => `<tr data-drill="${esc(t.topSessionId)}" title="Open the session where ${esc(t.name)} used the most tokens">
        <td class="mono ell">${esc(t.name)}</td><td class="r num">${fmtInt(t.calls)}</td>
        <td><div class="tbar"><span style="width:${((t.tokens / maxTool) * 100).toFixed(1)}%;--c:var(--muted)"></span></div><span class="num">${fmtTokens(t.tokens)}</span></td>
        <td class="r num ${t.errors ? 'bad' : 'dim'}">${t.errors}</td><td class="r num dim">${t.sessions}</td></tr>`,
    )
    .join('');
  const findings = r.findings
    .map(
      (f, i) => `<li class="ins sev-${f.severity} kind-${f.kind}" data-drill="${esc(f.sessions[0]?.id ?? '')}">
        <div class="ins-body"><div class="ins-title">${esc(findingTitle(f))}</div>
        <div class="ins-detail"><span class="proj">${esc(f.projectName)}</span>${f.label ? ` · ${esc(f.label)}` : ''}${f.paths?.length ? ` · ${esc(f.paths.slice(0, 2).join(', '))}` : ''}</div></div>
        ${o.findingAction ? `<div class="ins-act">${o.findingAction(f, i)}</div>` : ''}</li>`,
    )
    .join('');
  const empty = (cols: number, msg: string) => `<tr><td class="dim" colspan="${cols}">${msg}</td></tr>`;

  root.innerHTML = `
    <section class="stats u-stats">${tiles(r, o.limit)}</section>
    <section class="panel u-days">
      <header class="ph"><h2>Tokens per day</h2><span class="sub">last ${r.days.length} days · ${r.sessions} sessions</span><span class="grow"></span>
        <div class="legend">${SERIES.filter((s) => o.showCacheRead || s.key !== 'cacheRead').map((s) => `<span style="--c:${s.color}"><i></i>${s.label}</span>`).join('')}</div>
        <label class="chk"><input type="checkbox" id="u-cache" ${o.showCacheRead ? 'checked' : ''}/> cache reads</label></header>
      <div id="u-chart" class="chart u-chart"></div>
    </section>
    <div class="u-grid">
      <section class="panel"><header class="ph"><h2>Recurring across sessions</h2><span class="badge">${r.findings.length || ''}</span><span class="sub">patterns worth fixing once, per project</span></header>
        <ul class="insights u-findings">${findings || '<li class="ins-none">Nothing recurs across sessions in this period.</li>'}</ul></section>
      <section class="panel"><header class="ph"><h2>Most expensive sessions</h2><span class="sub">cost-weighted tokens</span></header>
        <table class="tools u-table"><thead><tr><th>Session</th><th class="r">Cost</th><th class="r">Peak ctx</th><th class="r">When</th></tr></thead><tbody>${sessions || empty(4, 'No sessions in this period.')}</tbody></table></section>
      <section class="panel"><header class="ph"><h2>Projects</h2><span class="sub">click to filter sessions</span></header>
        <table class="tools u-table"><thead><tr><th>Project</th><th class="r">Sessions</th><th>Cost-weighted</th><th class="r">Last</th></tr></thead><tbody>${projects || empty(4, 'No projects.')}</tbody></table></section>
      <section class="panel"><header class="ph"><h2>Tools</h2><span class="sub">call args + results, chars/4</span></header>
        <table class="tools u-table"><thead><tr><th>Tool</th><th class="r">Calls</th><th>Tokens est.</th><th class="r">Errors</th><th class="r">Sessions</th></tr></thead><tbody>${tools || empty(5, 'No tool calls.')}</tbody></table></section>
    </div>`;
  dailyChart(root.querySelector<HTMLElement>('#u-chart')!, r.days, o.showCacheRead);
}
