// Detail pane for the selected step: metadata, paired call + result, raw JSON.

import type { Step, Trace } from '../core/types';
import { esc, fmtInt, fmtMs, jsonHtml, ROLE_LABEL, tryJson, type ToolColors } from './util';

const MAX_INLINE = 60_000;

function body(text: string, expanded: boolean): string {
  const parsed = tryJson(text);
  const shown = expanded ? text : text.slice(0, MAX_INLINE);
  const { html } = parsed !== undefined && (expanded || text.length <= MAX_INLINE) ? jsonHtml(parsed) : jsonHtml(shown);
  const more = !expanded && text.length > MAX_INLINE
    ? `<button class="link more" data-act="expand">Show all ${fmtInt(text.length)} chars</button>`
    : '';
  return `<pre class="code${parsed === undefined ? ' wrap' : ''}">${html || '<span class="dim">(empty)</span>'}</pre>${more}`;
}

function card(s: Step, current: boolean, colors: ToolColors, expanded: boolean): string {
  const title = s.role === 'tool_call' ? 'Tool call' : 'Tool result';
  const content = s.role === 'tool_call' ? (s.args !== undefined ? JSON.stringify(s.args, null, 2) : s.text) : s.text;
  return `<section class="pcard${current ? ' current' : ''}${s.isError ? ' err' : ''}" style="--c:${colors.colorOf(s)}">
    <header>
      <span class="sw"></span><b>${title}</b><span class="mono">${esc(s.toolName ?? 'tool')}</span>
      ${s.isError ? '<em class="flag f-err">error</em>' : ''}
      <span class="grow"></span>
      <span class="mono dim">${fmtInt(s.tokens)}${s.tokensEstimated ? ' est.' : ''} tok${s.durationMs ? ` · ${fmtMs(s.durationMs)}` : ''}</span>
      ${current ? '' : `<button class="link" data-goto="${s.index}">#${s.index + 1} ↗</button>`}
    </header>
    ${body(content, expanded)}
  </section>`;
}

export function renderDetail(
  root: HTMLElement,
  trace: Trace,
  i: number,
  series: number[],
  colors: ToolColors,
  limit: number,
  expanded = false,
): void {
  const s = trace.steps[i];
  if (!s) {
    root.innerHTML = '<div class="empty-detail">Select a step to inspect it.</div>';
    return;
  }
  const pair = s.pairIndex !== undefined ? trace.steps[s.pairIndex] : undefined;
  const ctx = series[i];
  const meta: [string, string][] = [
    ['Tokens', `${fmtInt(s.tokens)} ${s.tokensEstimated ? '<span class="pill">est.</span>' : '<span class="pill real">usage</span>'}`],
    ['Context after', `${fmtInt(ctx)} <span class="dim">(${limit ? Math.round((ctx / limit) * 100) : 0}%)</span>`],
  ];
  if (s.durationMs !== undefined) meta.push(['Latency', fmtMs(s.durationMs)]);
  if (s.timestamp !== undefined) meta.push(['Time', new Date(s.timestamp).toISOString().replace('T', ' ').replace('Z', '')]);
  if (s.toolCallId) meta.push(['Call id', `<span class="mono">${esc(s.toolCallId)}</span>`]);
  if (s.contextTokens !== undefined) meta.push(['Usage ctx', fmtInt(s.contextTokens)]);

  let main: string;
  if (s.role === 'tool_call' || s.role === 'tool_result') {
    const call = s.role === 'tool_call' ? s : pair;
    const result = s.role === 'tool_result' ? s : pair;
    main = `<div class="pairs">
      ${call ? card(call, call === s, colors, expanded) : '<div class="missing">No matching tool call in this trace.</div>'}
      ${result ? card(result, result === s, colors, expanded) : '<div class="missing">No result recorded for this call.</div>'}
    </div>`;
  } else {
    main = `<section class="pcard current" style="--c:${colors.colorOf(s)}"><header><span class="sw"></span><b>${ROLE_LABEL[s.role]}</b><span class="grow"></span></header>${body(s.text, expanded)}</section>`;
  }

  const raw = jsonHtml(s.raw, 120_000);
  root.innerHTML = `
    <div class="d-head" style="--c:${colors.colorOf(s)}">
      <span class="d-idx">#${i + 1}</span>
      <span class="chip big"><span class="sw"></span>${s.toolName ? esc(s.toolName) : ROLE_LABEL[s.role]}</span>
      <span class="dim">${s.role.replace('_', ' ')}</span>
      ${s.isError ? '<em class="flag f-err">error</em>' : ''}
      <span class="grow"></span>
      ${pair ? `<button class="btn sm" data-goto="${pair.index}" title="Jump to paired step (p)">${s.role === 'tool_call' ? 'Result' : 'Call'} ↗</button>` : ''}
      <button class="btn sm icon" data-nav="-1" title="Previous (k)">↑</button>
      <button class="btn sm icon" data-nav="1" title="Next (j)">↓</button>
    </div>
    <dl class="meta">${meta.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${main}
    <details class="raw"><summary>Raw event</summary><pre class="code">${raw.html}${raw.truncated ? '\n<span class="dim">… truncated</span>' : ''}</pre></details>`;
}
