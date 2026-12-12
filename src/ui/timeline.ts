// Virtualised waterfall: one row per (filtered) step, bars positioned by
// cumulative tokens or by wall-clock time.

import type { Span } from '../core/aggregate';
import type { Step } from '../core/types';
import { esc, fmtInt, fmtMs, fmtTokens, ROLE_LABEL, type ToolColors } from './util';

const ROW = 28;
const OVERSCAN = 12;

export interface TimelineInput {
  steps: Step[];
  rows: number[]; // filtered step indices
  spans: Span[];
  total: number;
  mode: 'tokens' | 'time';
  colors: ToolColors;
  selected: number;
  maxIdx: number;
  loopSteps: Set<number>;
  highlight: Set<number>;
}

export class Timeline {
  private d: TimelineInput | null = null;
  private scroller: HTMLDivElement;
  private spacer: HTMLDivElement;
  private body: HTMLDivElement;
  private axis: HTMLDivElement;
  private raf = 0;

  constructor(private root: HTMLElement, private onSelect: (i: number) => void) {
    root.innerHTML = `
      <div class="tl-head">
        <span>#</span><span>step</span><span>label</span><div class="tl-axis"></div><span class="r">tokens</span><span class="r">time</span>
      </div>
      <div class="tl-scroll" tabindex="-1"><div class="tl-spacer"><div class="tl-body"></div></div></div>
      <div class="tl-empty" hidden>No steps match the filter.</div>`;
    this.scroller = root.querySelector('.tl-scroll')!;
    this.spacer = root.querySelector('.tl-spacer')!;
    this.body = root.querySelector('.tl-body')!;
    this.axis = root.querySelector('.tl-axis')!;
    this.scroller.addEventListener('scroll', () => this.schedule());
    this.body.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
      if (row) this.onSelect(Number(row.dataset.i));
    });
    new ResizeObserver(() => this.schedule()).observe(this.scroller);
  }

  update(d: TimelineInput) {
    this.d = d;
    this.spacer.style.height = `${d.rows.length * ROW}px`;
    (this.root.querySelector('.tl-empty') as HTMLElement).hidden = d.rows.length > 0;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const v = d.total * f;
      const label = d.mode === 'time' ? fmtMs(v) : fmtTokens(Math.round(v));
      return `<i style="left:${f * 100}%"><b>${f === 0 ? '0' : label}</b></i>`;
    });
    this.axis.innerHTML = ticks.join('');
    this.render();
  }

  /** Scroll so the selected step is visible. */
  reveal(i: number) {
    if (!this.d) return;
    const pos = this.d.rows.indexOf(i);
    if (pos < 0) return;
    const top = pos * ROW;
    const h = this.scroller.clientHeight;
    if (top < this.scroller.scrollTop + ROW) this.scroller.scrollTop = Math.max(0, top - ROW * 2);
    else if (top + ROW > this.scroller.scrollTop + h - ROW) this.scroller.scrollTop = top - h + ROW * 3;
  }

  private schedule() {
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.render());
  }

  private render() {
    const d = this.d;
    if (!d) return;
    const h = this.scroller.clientHeight || 600;
    const first = Math.max(0, Math.floor(this.scroller.scrollTop / ROW) - OVERSCAN);
    const last = Math.min(d.rows.length, Math.ceil((this.scroller.scrollTop + h) / ROW) + OVERSCAN);
    const pair = d.selected >= 0 ? d.steps[d.selected]?.pairIndex : undefined;
    const total = d.total || 1;
    let html = '';
    for (let r = first; r < last; r++) {
      const i = d.rows[r];
      const s = d.steps[i];
      const sp = d.spans[i];
      const color = d.colors.colorOf(s);
      const isMax = i === d.maxIdx;
      const cls = [
        'tl-row',
        `role-${s.role}`,
        i === d.selected ? 'sel' : '',
        i === pair ? 'pair' : '',
        s.isError ? 'err' : '',
        isMax ? 'max' : '',
        d.highlight.has(i) ? 'hl' : '',
      ].join(' ');
      const left = (sp.start / total) * 100;
      const width = (sp.width / total) * 100;
      const chip = s.role === 'tool_call' || s.role === 'tool_result' ? esc(s.toolName ?? 'tool') : ROLE_LABEL[s.role];
      const arrow = s.role === 'tool_call' ? '<span class="dir">→</span>' : s.role === 'tool_result' ? '<span class="dir">←</span>' : '';
      const flags =
        (s.isError ? '<em class="flag f-err">error</em>' : '') +
        (d.loopSteps.has(i) ? '<em class="flag f-loop" title="Repeated identical call">loop</em>' : '') +
        (isMax ? '<em class="flag f-max">max</em>' : '');
      const tok = `${fmtTokens(s.tokens)}${s.tokensEstimated ? '<sup>est</sup>' : ''}`;
      const dur = s.durationMs !== undefined ? fmtMs(s.durationMs) : '';
      html += `<div class="${cls}" data-i="${i}" style="top:${r * ROW}px;--c:${color}" title="${esc(s.label)}">
        <span class="idx">${i + 1}</span>
        <span class="chip"><span class="sw"></span>${arrow}${chip}</span>
        <span class="lbl">${flags}${esc(s.label)}</span>
        <span class="track"><span class="bar" style="left:${left.toFixed(3)}%;width:${width.toFixed(3)}%"></span></span>
        <span class="num r">${tok}</span>
        <span class="num r dim">${dur}</span>
      </div>`;
    }
    this.body.innerHTML = html;
  }
}

export const describeStep = (s: Step) =>
  `${s.role}${s.toolName ? ` ${s.toolName}` : ''} · ${fmtInt(s.tokens)} tokens${s.tokensEstimated ? ' (est.)' : ''}`;
