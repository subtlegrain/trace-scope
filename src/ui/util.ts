import type { Role, Step } from '../core/types';

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T => {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`missing element ${sel}`);
  return el;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c]);

export function fmtTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 2)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(0)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export const fmtInt = (n: number): string => n.toLocaleString('en-US');

export function fmtMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)}s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.round((ms % 60_000) / 1000);
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export const ROLE_LABEL: Record<Role, string> = {
  system: 'system',
  user: 'user',
  assistant: 'assistant',
  tool_call: 'call',
  tool_result: 'result',
};

export const ROLE_COLOR: Record<'system' | 'user' | 'assistant', string> = {
  system: '#7c8599',
  user: '#4f9dff',
  assistant: '#a48bfa',
};

// Distinct hues for tools, assigned in order of first appearance. Red is
// reserved for errors and the most expensive step.
const TOOL_PALETTE = ['#2fd6b5', '#f3b33d', '#5fd36a', '#f06bb5', '#3cc2f0', '#ff9152', '#b4e33d', '#7d8cff', '#e7d74a', '#33b3a6'];

export class ToolColors {
  private map = new Map<string, string>();
  constructor(steps: Step[]) {
    for (const s of steps) {
      if ((s.role === 'tool_call' || s.role === 'tool_result') && s.toolName && !this.map.has(s.toolName)) {
        this.map.set(s.toolName, TOOL_PALETTE[this.map.size % TOOL_PALETTE.length]);
      }
    }
  }
  get(name?: string): string {
    return (name && this.map.get(name)) || '#8a93a6';
  }
  colorOf(s: Step): string {
    if (s.role === 'tool_call' || s.role === 'tool_result') return this.get(s.toolName);
    return ROLE_COLOR[s.role];
  }
  entries(): [string, string][] {
    return [...this.map];
  }
}

/** Syntax-highlight a value as pretty JSON (returns safe HTML). */
export function jsonHtml(value: unknown, maxChars = 200_000): { html: string; truncated: boolean } {
  let text: string;
  try {
    text = typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? String(value));
  } catch {
    text = String(value);
  }
  const truncated = text.length > maxChars;
  if (truncated) text = text.slice(0, maxChars);
  if (typeof value === 'string') return { html: esc(text), truncated };
  const html = esc(text).replace(
    /(&quot;|")((?:\\.|(?!\1)[^\\])*?)\1(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
    (m, _q, _s, colon, lit, num) => {
      if (lit) return `<span class="j-lit">${m}</span>`;
      if (num) return `<span class="j-num">${m}</span>`;
      if (colon) return `<span class="j-key">${m.slice(0, -colon.length)}</span>${colon}`;
      return `<span class="j-str">${m}</span>`;
    },
  );
  return { html, truncated };
}

/** If a string is JSON, return the parsed value, else undefined. */
export function tryJson(s: string): unknown {
  const t = s.trim();
  if (!t || (t[0] !== '{' && t[0] !== '[')) return undefined;
  try {
    return JSON.parse(t);
  } catch {
    return undefined;
  }
}

export function niceStep(max: number, ticks = 4): number {
  const raw = max / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
}
