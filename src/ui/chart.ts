// Cumulative context chart: hand-rolled SVG area with a window-limit line.

import type { Step } from '../core/types';
import { esc, fmtInt, fmtTokens, niceStep } from './util';

export interface ChartInput {
  steps: Step[];
  series: number[];
  limit: number;
  selected: number;
  maxIdx: number;
}

const H = 196;
const PAD = { l: 44, r: 14, t: 14, b: 22 };

export class ContextChart {
  private svg!: SVGSVGElement;
  private tip: HTMLDivElement;
  private data: ChartInput | null = null;
  private width = 600;

  constructor(private root: HTMLElement, private onSelect: (i: number) => void) {
    this.tip = document.createElement('div');
    this.tip.className = 'chart-tip';
    root.append(this.tip);
    new ResizeObserver(() => {
      const w = Math.floor(root.clientWidth);
      if (w && w !== this.width) {
        this.width = w;
        this.draw();
      }
    }).observe(root);
    root.addEventListener('mousemove', (e) => this.hover(e));
    root.addEventListener('mouseleave', () => {
      this.tip.style.opacity = '0';
      this.svg?.querySelector('.hover')?.setAttribute('opacity', '0');
    });
    root.addEventListener('click', (e) => {
      const i = this.indexAt(e);
      if (i >= 0) this.onSelect(i);
    });
  }

  update(d: ChartInput) {
    this.data = d;
    this.width = Math.floor(this.root.clientWidth) || this.width;
    this.draw();
  }

  private x(i: number): number {
    const n = Math.max(1, (this.data?.steps.length ?? 1) - 1);
    return PAD.l + (i / n) * (this.width - PAD.l - PAD.r);
  }

  private yMax(): number {
    const d = this.data!;
    const peak = d.series.reduce((a, b) => Math.max(a, b), 0);
    return Math.max(d.limit * 1.08, peak * 1.08, 1000);
  }

  private y(v: number): number {
    return PAD.t + (1 - v / this.yMax()) * (H - PAD.t - PAD.b);
  }

  private indexAt(e: MouseEvent): number {
    const d = this.data;
    if (!d || !d.steps.length) return -1;
    const rect = this.root.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const n = d.steps.length - 1;
    const i = Math.round(((px - PAD.l) / (this.width - PAD.l - PAD.r)) * n);
    return Math.max(0, Math.min(n, i));
  }

  private hover(e: MouseEvent) {
    const d = this.data;
    const i = this.indexAt(e);
    if (!d || i < 0) return;
    const v = d.series[i];
    const s = d.steps[i];
    const x = this.x(i);
    const g = this.svg.querySelector('.hover');
    if (g) {
      g.setAttribute('opacity', '1');
      g.setAttribute('transform', `translate(${x},0)`);
      g.querySelector('circle')?.setAttribute('cy', String(this.y(v)));
    }
    const pct = d.limit ? Math.round((v / d.limit) * 100) : 0;
    this.tip.innerHTML = `<b>#${i + 1}</b> ${esc(s.toolName ?? s.role)}<br><span>${fmtInt(v)} tokens · ${pct}% of window</span>`;
    this.tip.style.opacity = '1';
    const left = Math.min(this.width - 170, Math.max(4, x + 10));
    this.tip.style.transform = `translate(${left}px, ${Math.max(4, this.y(v) - 46)}px)`;
  }

  private draw() {
    const d = this.data;
    if (!d) return;
    const W = this.width;
    const n = d.steps.length;
    const ymax = this.yMax();
    const step = niceStep(ymax, 4);
    const grid: string[] = [];
    for (let v = 0; v <= ymax; v += step) {
      const y = this.y(v).toFixed(1);
      grid.push(`<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${y}" y2="${y}" class="grid"/>`);
      grid.push(`<text x="${PAD.l - 8}" y="${y}" class="ax" text-anchor="end" dominant-baseline="middle">${fmtTokens(v)}</text>`);
    }
    // x ticks: step numbers
    const xt = niceStep(Math.max(1, n - 1), 6);
    for (let i = 0; i < n; i += xt) {
      grid.push(`<text x="${this.x(i).toFixed(1)}" y="${H - 6}" class="ax" text-anchor="middle">${i + 1}</text>`);
    }

    // Downsample the path to ~2 points per pixel for very large traces.
    const stride = Math.max(1, Math.floor(n / (W * 2)));
    let line = '';
    for (let i = 0; i < n; i += stride) line += `${i ? 'L' : 'M'}${this.x(i).toFixed(1)},${this.y(d.series[i]).toFixed(1)}`;
    if (n && (n - 1) % stride) line += `L${this.x(n - 1).toFixed(1)},${this.y(d.series[n - 1]).toFixed(1)}`;
    const base = this.y(0).toFixed(1);
    const area = n ? `${line}L${this.x(n - 1).toFixed(1)},${base}L${this.x(0).toFixed(1)},${base}Z` : '';

    const yl = this.y(d.limit);
    const y80 = this.y(d.limit * 0.8);
    const yTop = PAD.t;
    const yBot = H - PAD.b;
    // Gradient stops relative to chart height: violet, amber at 80%, red at the limit.
    const stop = (y: number) => Math.min(1, Math.max(0, (y - yTop) / (yBot - yTop))).toFixed(3);

    const markers: string[] = [];
    for (const s of d.steps) {
      if (s.isError) {
        markers.push(`<circle cx="${this.x(s.index).toFixed(1)}" cy="${this.y(d.series[s.index]).toFixed(1)}" r="3" class="m-err"/>`);
      }
    }
    if (d.maxIdx >= 0 && n) {
      const mx = this.x(d.maxIdx);
      const my = this.y(d.series[d.maxIdx]);
      markers.push(`<g class="m-max"><line x1="${mx}" x2="${mx}" y1="${my}" y2="${yBot}"/><circle cx="${mx}" cy="${my}" r="4"/></g>`);
    }
    if (d.selected >= 0 && d.selected < n) {
      const sx = this.x(d.selected);
      markers.push(`<g class="m-sel"><line x1="${sx}" x2="${sx}" y1="${yTop}" y2="${yBot}"/><circle cx="${sx}" cy="${this.y(d.series[d.selected])}" r="4.5"/></g>`);
    }
    const peak = d.series.reduce((a, b) => Math.max(a, b), 0);
    const peakIdx = d.series.indexOf(peak);
    const pct = d.limit ? Math.round((peak / d.limit) * 100) : 0;

    this.root.querySelector('svg')?.remove();
    const html = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Cumulative context tokens per step">
      <defs>
        <linearGradient id="ctxStroke" gradientUnits="userSpaceOnUse" x1="0" y1="${yTop}" x2="0" y2="${yBot}">
          <stop offset="0" stop-color="#ff4d5e"/>
          <stop offset="${stop(yl)}" stop-color="#ff4d5e"/>
          <stop offset="${stop(y80)}" stop-color="#f3b33d"/>
          <stop offset="1" stop-color="#8b7cf6"/>
        </linearGradient>
        <linearGradient id="ctxFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#8b7cf6" stop-opacity=".32"/>
          <stop offset="1" stop-color="#8b7cf6" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${grid.join('')}
      <rect x="${PAD.l}" y="${yl.toFixed(1)}" width="${W - PAD.l - PAD.r}" height="${Math.max(0, y80 - yl).toFixed(1)}" class="danger-band"/>
      <path d="${area}" fill="url(#ctxFill)"/>
      <path d="${line}" fill="none" stroke="url(#ctxStroke)" stroke-width="1.75" stroke-linejoin="round"/>
      <line x1="${PAD.l}" x2="${W - PAD.r}" y1="${yl.toFixed(1)}" y2="${yl.toFixed(1)}" class="limit"/>
      <text x="${W - PAD.r - 4}" y="${(yl - 6).toFixed(1)}" text-anchor="end" class="limit-label">window ${fmtTokens(d.limit)}</text>
      ${n ? (() => {
        const px = this.x(peakIdx);
        const right = px > W * 0.6;
        return `<text x="${(right ? px - 8 : px + 8).toFixed(1)}" y="${Math.max(PAD.t + 22, this.y(peak) - 9).toFixed(1)}" text-anchor="${right ? 'end' : 'start'}" class="peak-label">peak ${fmtTokens(peak)} · ${pct}%</text>`;
      })() : ''}
      ${markers.join('')}
      <g class="hover" opacity="0"><line x1="0" x2="0" y1="${yTop}" y2="${yBot}"/><circle cx="0" cy="0" r="3.5"/></g>
    </svg>`;
    this.root.insertAdjacentHTML('afterbegin', html);
    this.svg = this.root.querySelector('svg')!;
  }
}
