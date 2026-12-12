import './style.css';
import { contextSeries, filterSteps, toolTable, totals, waterfall, type Totals } from './core/aggregate';
import { detectLoops, mostExpensiveStep, runDetectors, type Insight } from './core/detectors';
import { parseTrace } from './core/normalize';
import type { Trace } from './core/types';
import { findingFromCross, findingFromInsight } from './core/fixes';
import { aggregateUsage, type SessionSummary, type UsageReport } from './core/usage';
import { hasHelper, listSessions as listLocal, sessionText, usageSummaries, type LocalSession } from './helper';
import { ContextChart } from './ui/chart';
import { renderDetail } from './ui/detail';
import { formatName, renderInsights, renderStats, renderTools } from './ui/panels';
import { matchSessions, renderSidebar } from './ui/sidebar';
import { dailyChart, findingTitle, renderUsage } from './ui/usage';
import { canLaunch, copyFix, fixButtonHtml, handleFixesClick, initFixDialog, openFixDialog, renderFixes, type FixRequest } from './ui/fix';
import * as store from './ui/storage';
import { Timeline } from './ui/timeline';
import { $, esc, fmtMs, fmtTokens, ToolColors } from './ui/util';

/* ---------------- bundled samples (lazy chunks) ---------------- */

const SAMPLE_LOADERS = import.meta.glob<string>('./samples/*', { query: '?raw', import: 'default' });
const SAMPLES = [
  { id: 'sample:claude-code', file: './samples/claude-code-session.jsonl', name: 'Claude Code · flaky webhook test fix' },
  { id: 'sample:openai', file: './samples/openai-rag-agent.json', name: 'OpenAI · RAG support agent' },
  { id: 'sample:anthropic', file: './samples/anthropic-etl-fix.json', name: 'Anthropic · ETL KeyError patch' },
];

/* ---------------- state ---------------- */

interface View {
  id: string;
  trace: Trace;
  series: number[];
  totals: Totals;
  colors: ToolColors;
  loopSteps: Set<number>;
  insights: Insight[];
}

const state = {
  view: null as View | null,
  sessions: [] as store.SessionMeta[],
  filter: '',
  rows: [] as number[],
  selected: -1,
  mode: 'tokens' as 'tokens' | 'time',
  modeTouched: false,
  limit: 200_000,
  highlight: new Set<number>(),
  expanded: false,
  /** Sessions discovered by the local helper (empty without it). */
  local: [] as LocalSession[],
  sbQuery: '',
  sbSubagents: false,
  page: 'session' as Page,
  summaries: null as SessionSummary[] | null,
  report: null as UsageReport | null,
  showCacheRead: false,
};

const LOCAL_PREFIX = 'cc:';
type Page = 'session' | 'usage' | 'fixes';

/* ---------------- DOM ---------------- */

const els = {
  session: $<HTMLSelectElement>('#session'),
  del: $<HTMLButtonElement>('#delete'),
  format: $('#format'),
  filter: $<HTMLInputElement>('#filter'),
  count: $('#filter-count'),
  mode: $('#mode'),
  limit: $<HTMLInputElement>('#limit'),
  open: $<HTMLButtonElement>('#open'),
  file: $<HTMLInputElement>('#file'),
  stats: $('#stats'),
  insights: $('#insights'),
  insCount: $('#ins-count'),
  tools: $('#tools'),
  detail: $('#detail'),
  legend: $('#legend'),
  drop: $('#drop'),
  toast: $('#toast'),
  tlMeta: $('#tl-meta'),
  sidebar: $('#sidebar'),
  sbList: $('#sb-list'),
  sbFilter: $<HTMLInputElement>('#sb-filter'),
  sbCount: $('#sb-count'),
  sbRefresh: $<HTMLButtonElement>('#sb-refresh'),
  sbSub: $<HTMLInputElement>('#sb-subagents'),
  footNote: $('#foot-note'),
  views: $('#views'),
  usage: $('#usage'),
  fixes: $('#fixes'),
};

const chart = new ContextChart($('#chart'), (i) => select(i));
const timeline = new Timeline($('#timeline'), (i) => select(i));

function toast(msg: string, kind: 'ok' | 'err' = 'ok') {
  els.toast.textContent = msg;
  els.toast.className = `toast show ${kind}`;
  clearTimeout((toast as unknown as { t: number }).t);
  (toast as unknown as { t: number }).t = window.setTimeout(() => (els.toast.className = 'toast'), 3200);
}

/* ---------------- loading ---------------- */

function buildView(id: string, trace: Trace): View {
  const series = contextSeries(trace.steps);
  const t = totals(trace.steps, series);
  const loops = detectLoops(trace.steps);
  return {
    id,
    trace,
    series,
    totals: t,
    colors: new ToolColors(trace.steps),
    loopSteps: new Set(loops.flatMap((l) => l.steps)),
    insights: runDetectors(trace.steps, t.peakContext, { windowLimit: state.limit, usage: trace.usage }),
  };
}

function show(id: string, text: string, name: string) {
  const t0 = performance.now();
  let trace: Trace;
  try {
    trace = parseTrace(text, name);
  } catch (err) {
    toast(`Could not parse ${name}: ${(err as Error).message}`, 'err');
    return false;
  }
  if (!trace.steps.length) {
    toast(`${name}: no steps found${trace.skipped ? ` (${trace.skipped} malformed lines)` : ''}`, 'err');
    return false;
  }
  state.view = buildView(id, trace);
  state.selected = -1;
  state.expanded = false;
  state.highlight.clear();
  if (!state.modeTouched) state.mode = trace.hasTimestamps ? 'time' : 'tokens';
  if (!trace.hasTimestamps) state.mode = 'tokens';
  applyFilter();
  renderAll();
  const first = state.view.insights.find((i) => i.steps.length)?.steps[0] ?? 0;
  select(first);
  renderSessionPicker();
  els.session.value = id;
  els.del.hidden = id.startsWith('sample:') || id.startsWith(LOCAL_PREFIX);
  renderLocalList();
  void store.setPref('last', id);
  const ms = performance.now() - t0;
  els.tlMeta.textContent = `parsed in ${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;
  return true;
}

async function openLocal(id: string): Promise<boolean> {
  const meta = state.local.find((s) => s.id === id);
  if (!meta) return false;
  try {
    const text = await sessionText(id);
    return show(LOCAL_PREFIX + id, text, `${meta.projectName} · ${meta.title ?? meta.sessionId ?? id}`);
  } catch (err) {
    toast(`Could not load session: ${(err as Error).message}`, 'err');
    return false;
  }
}

async function refreshLocal(): Promise<void> {
  if (!hasHelper) return;
  try {
    const { sessions } = await listLocal();
    state.local = sessions;
  } catch (err) {
    toast(`Local helper unavailable: ${(err as Error).message}`, 'err');
  }
  renderLocalList();
}

function renderLocalList() {
  if (!hasHelper) return;
  const list = matchSessions(state.local, state.sbQuery, state.sbSubagents);
  const cur = state.view?.id.startsWith(LOCAL_PREFIX) ? state.view.id.slice(LOCAL_PREFIX.length) : null;
  renderSidebar(els.sbList, list, cur, state.local.length);
  const visible = state.local.filter((s) => state.sbSubagents || !s.isSubagent).length;
  els.sbCount.textContent = state.sbQuery ? `${list.length}/${visible}` : String(visible);
}

async function openSession(id: string) {
  if (id.startsWith(LOCAL_PREFIX)) {
    if (await openLocal(id.slice(LOCAL_PREFIX.length))) return;
    return openSession(SAMPLES[0].id);
  }
  const sample = SAMPLES.find((s) => s.id === id);
  if (sample) {
    const text = await SAMPLE_LOADERS[sample.file]();
    show(id, text, sample.name);
    return;
  }
  const meta = state.sessions.find((s) => s.id === id);
  const text = await store.loadSessionText(id);
  if (meta && text) show(id, text, meta.name);
  else {
    toast('That session is no longer in storage', 'err');
    await openSession(SAMPLES[0].id);
  }
}

async function ingestFile(file: File) {
  const text = await file.text();
  const tmpId = `local:${Date.now()}`;
  if (!show(tmpId, text, file.name)) return;
  const meta = await store.saveSession(file.name, text);
  if (meta) {
    state.sessions = await store.listSessions();
    renderSessionPicker();
    state.view!.id = meta.id;
    els.session.value = meta.id;
    els.del.hidden = false;
    void store.setPref('last', meta.id);
    toast(`Loaded ${file.name}, saved locally`);
  } else {
    // Storage unavailable: still show it, just don't persist.
    const opt = new Option(`${file.name} (unsaved)`, tmpId);
    els.session.add(opt);
    els.session.value = tmpId;
    toast(`Loaded ${file.name} (storage unavailable, not saved)`);
  }
}

function renderSessionPicker() {
  const cur = els.session.value;
  const samples = SAMPLES.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  const mine = state.sessions.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  const v = state.view;
  const local = v && v.id.startsWith(LOCAL_PREFIX) ? `<optgroup label="Local Claude Code session"><option value="${esc(v.id)}">${esc(v.trace.name)}</option></optgroup>` : '';
  els.session.innerHTML = `${local}<optgroup label="Samples">${samples}</optgroup>${mine ? `<optgroup label="Your sessions (IndexedDB)">${mine}</optgroup>` : ''}`;
  if (cur) els.session.value = cur;
}

/* ---------------- rendering ---------------- */

function maxIdx(): number {
  const v = state.view!;
  return mostExpensiveStep(v.trace.steps, state.mode);
}

function applyFilter() {
  const v = state.view;
  if (!v) return;
  state.rows = filterSteps(v.trace.steps, state.filter);
  els.count.textContent = state.filter ? `${state.rows.length}/${v.trace.steps.length}` : '';
}

function renderAll() {
  const v = state.view;
  if (!v) return;
  const mi = maxIdx();
  const ms = v.trace.steps[mi];
  const maxLabel = ms ? `#${mi + 1} ${ms.toolName ?? ms.role} · ${state.mode === 'time' ? fmtMs(ms.durationMs ?? 0) : `${fmtTokens(ms.tokens)} tok`}` : '–';
  renderStats(els.stats, v.trace, v.totals, state.limit, maxLabel);
  els.format.innerHTML = `${formatName(v.trace.format)}${v.trace.model ? ` · <span class="mono">${esc(v.trace.model)}</span>` : ''}`;
  renderInsights(els.insights, v.insights, v.trace.warnings, v.trace.skipped, (_ins, k) => fixButtonHtml(`i:${k}`, insightFixRequest(k)));
  els.insCount.textContent = String(v.insights.filter((i) => i.severity !== 'info').length);
  renderTools(els.tools, toolTable(v.trace.steps), v.colors, v.trace.hasTimestamps, v.totals.tokens);
  els.legend.innerHTML =
    ['user', 'assistant', 'system']
      .filter((r) => v.trace.steps.some((s) => s.role === r))
      .map((r) => `<span style="--c:var(--${r})"><i></i>${r}</span>`)
      .join('') +
    v.colors.entries().slice(0, 8).map(([n, c]) => `<span style="--c:${c}"><i></i>${esc(n)}</span>`).join('') +
    '<span class="lg-max"><i></i>most expensive</span>';
  for (const b of els.mode.querySelectorAll<HTMLButtonElement>('button')) {
    b.classList.toggle('on', b.dataset.mode === state.mode);
    b.disabled = b.dataset.mode === 'time' && !v.trace.hasTimestamps;
    if (b.disabled) b.title = 'This trace has no timestamps';
  }
  renderTimeline();
  renderChart();
}

function renderTimeline() {
  const v = state.view!;
  const wf = waterfall(v.trace.steps, state.mode);
  timeline.update({
    steps: v.trace.steps,
    rows: state.rows,
    spans: wf.spans,
    total: wf.total,
    mode: state.mode,
    colors: v.colors,
    selected: state.selected,
    maxIdx: maxIdx(),
    loopSteps: v.loopSteps,
    highlight: state.highlight,
  });
}

function renderChart() {
  const v = state.view!;
  chart.update({ steps: v.trace.steps, series: v.series, limit: state.limit, selected: state.selected, maxIdx: maxIdx() });
}

function select(i: number) {
  const v = state.view;
  if (!v || i < 0 || i >= v.trace.steps.length) return;
  if (i !== state.selected) state.expanded = false;
  state.selected = i;
  renderDetail(els.detail, v.trace, i, v.series, v.colors, state.limit, state.expanded);
  renderTimeline();
  renderChart();
  timeline.reveal(i);
}

function stepBy(delta: number) {
  if (!state.rows.length) return;
  const pos = state.rows.indexOf(state.selected);
  let next: number;
  if (pos < 0) {
    // selection is filtered out: jump to the nearest visible row in that direction
    next = delta > 0 ? (state.rows.find((r) => r > state.selected) ?? state.rows[state.rows.length - 1]) : ([...state.rows].reverse().find((r) => r < state.selected) ?? state.rows[0]);
  } else next = state.rows[Math.max(0, Math.min(state.rows.length - 1, pos + delta))];
  select(next);
}

/* ---------------- events ---------------- */

els.session.addEventListener('change', () => void openSession(els.session.value));
els.del.addEventListener('click', async () => {
  const id = els.session.value;
  if (id.startsWith('sample:')) return;
  await store.deleteSession(id);
  state.sessions = await store.listSessions();
  renderSessionPicker();
  await openSession(SAMPLES[0].id);
  toast('Session removed from local storage');
});

let filterTimer = 0;
els.filter.addEventListener('input', () => {
  clearTimeout(filterTimer);
  filterTimer = window.setTimeout(() => {
    state.filter = els.filter.value;
    applyFilter();
    renderTimeline();
    if (state.rows.length && !state.rows.includes(state.selected)) select(state.rows[0]);
  }, 60);
});

els.mode.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-mode]');
  if (!b || b.disabled) return;
  state.mode = b.dataset.mode as 'tokens' | 'time';
  state.modeTouched = true;
  renderAll();
});

els.limit.addEventListener('change', () => {
  const n = Math.round(Number(els.limit.value));
  if (!isFinite(n) || n < 1000) {
    els.limit.value = String(state.limit);
    return;
  }
  state.limit = n;
  void store.setPref('limit', n);
  if (state.page === 'usage') renderUsageView();
  if (state.view) {
    state.view.insights = runDetectors(state.view.trace.steps, state.view.totals.peakContext, { windowLimit: n, usage: state.view.trace.usage });
    renderAll();
    if (state.selected >= 0) renderDetail(els.detail, state.view.trace, state.selected, state.view.series, state.view.colors, n, state.expanded);
  }
});
document.querySelectorAll<HTMLButtonElement>('[data-limit]').forEach((b) =>
  b.addEventListener('click', () => {
    els.limit.value = b.dataset.limit!;
    els.limit.dispatchEvent(new Event('change'));
  }),
);

els.open.addEventListener('click', () => els.file.click());
els.file.addEventListener('change', () => {
  const f = els.file.files?.[0];
  if (f) void ingestFile(f);
  els.file.value = '';
});

// Generic click delegation: data-goto jumps to a step, data-nav steps, data-act expands.
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const fix = t.closest<HTMLElement>('[data-fix]');
  if (fix) {
    e.stopPropagation();
    startFix(fix.dataset.fix!);
    return;
  }
  const goto = t.closest<HTMLElement>('[data-goto]');
  if (goto) {
    select(Number(goto.dataset.goto));
    return;
  }
  const nav = t.closest<HTMLElement>('[data-nav]');
  if (nav) return stepBy(Number(nav.dataset.nav));
  if (t.closest('[data-act="expand"]') && state.view) {
    state.expanded = true;
    renderDetail(els.detail, state.view.trace, state.selected, state.view.series, state.view.colors, state.limit, true);
    return;
  }
  const local = t.closest<HTMLElement>('[data-local]');
  if (local) {
    void openLocal(local.dataset.local!);
    return;
  }
  const toolRow = t.closest<HTMLElement>('tr[data-tool]');
  if (toolRow) {
    els.filter.value = toolRow.dataset.tool!;
    els.filter.dispatchEvent(new Event('input'));
  }
});

// Hovering an insight highlights its steps in the timeline.
els.insights.addEventListener('mouseover', (e) => {
  const li = (e.target as HTMLElement).closest<HTMLElement>('[data-ins]');
  const ins = li && state.view?.insights[Number(li.dataset.ins)];
  const next = new Set(ins ? ins.steps : []);
  if (next.size === state.highlight.size && [...next].every((x) => state.highlight.has(x))) return;
  state.highlight = next;
  renderTimeline();
});
els.insights.addEventListener('mouseleave', () => {
  state.highlight = new Set();
  renderTimeline();
});

document.addEventListener('keydown', (e) => {
  if ((document.getElementById('fix-dialog') as HTMLDialogElement | null)?.open) return;
  const inField = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
  if (e.key === 'Escape') {
    if (els.filter.value) {
      els.filter.value = '';
      els.filter.dispatchEvent(new Event('input'));
    }
    (document.activeElement as HTMLElement | null)?.blur();
    return;
  }
  if (inField || e.metaKey || e.ctrlKey || e.altKey) return;
  switch (e.key) {
    case 'j':
    case 'ArrowDown':
      e.preventDefault();
      stepBy(1);
      break;
    case 'k':
    case 'ArrowUp':
      e.preventDefault();
      stepBy(-1);
      break;
    case 'g':
      if (state.rows.length) select(state.rows[0]);
      break;
    case 'G':
      if (state.rows.length) select(state.rows[state.rows.length - 1]);
      break;
    case 'p': {
      const s = state.view?.trace.steps[state.selected];
      if (s?.pairIndex !== undefined) select(s.pairIndex);
      break;
    }
    case '/':
      e.preventDefault();
      els.filter.focus();
      els.filter.select();
      break;
  }
});

// Drag and drop anywhere in the window.
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  dragDepth++;
  els.drop.classList.add('show');
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) els.drop.classList.remove('show');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  els.drop.classList.remove('show');
  const f = e.dataTransfer?.files?.[0];
  if (f) void ingestFile(f);
});

// Paste a transcript straight from the clipboard.
window.addEventListener('paste', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  const text = e.clipboardData?.getData('text') ?? '';
  if (text.trim().length < 2) return;
  void ingestFile(new File([text], `pasted-${new Date().toISOString().slice(11, 19)}.jsonl`));
});

/* ---------------- fix with Claude Code ---------------- */

/** The project directory a trace ran in (Claude Code events carry `cwd`). */
function traceCwd(v: View): string | undefined {
  for (const s of v.trace.steps) {
    const cwd = (s.raw as { cwd?: unknown } | null)?.cwd;
    if (typeof cwd === 'string' && cwd) return cwd;
  }
  return undefined;
}

function currentLocal(): LocalSession | undefined {
  const id = state.view?.id;
  return id?.startsWith(LOCAL_PREFIX) ? state.local.find((s) => LOCAL_PREFIX + s.id === id) : undefined;
}

function insightFixRequest(k: number): FixRequest | null {
  const v = state.view;
  const ins = v?.insights[k];
  if (!v || !ins) return null;
  const local = currentLocal();
  const finding = findingFromInsight(ins, { transcript: local?.file });
  if (!finding) return null;
  const projectDir = local?.project ?? traceCwd(v);
  return {
    finding,
    title: ins.title,
    projectDir,
    projectName: local?.projectName ?? projectDir?.split(/[\\/]/).filter(Boolean).pop(),
    sessionIds: local ? [local.id] : undefined,
  };
}

function crossFixRequest(i: number): FixRequest | null {
  const f = state.report?.findings[i];
  const finding = f && findingFromCross(f);
  if (!f || !finding) return null;
  return { finding, title: findingTitle(f), projectDir: f.project, projectName: f.projectName, sessionIds: f.sessions.map((s) => s.id) };
}

function startFix(ref: string) {
  const [src, n] = ref.split(':');
  const req = src === 'x' ? crossFixRequest(Number(n)) : insightFixRequest(Number(n));
  if (!req) return;
  if (canLaunch(req)) openFixDialog(req);
  else void copyFix(req, toast);
}

function refreshFixMarks() {
  if (state.page === 'usage') renderUsageView();
  else if (state.page === 'fixes') renderFixes(els.fixes);
  else if (state.view) renderInsights(els.insights, state.view.insights, state.view.trace.warnings, state.view.trace.skipped, (_ins, k) => fixButtonHtml(`i:${k}`, insightFixRequest(k)));
}
initFixDialog(toast, refreshFixMarks);
els.fixes.addEventListener('click', (e) => handleFixesClick(e, toast, () => renderFixes(els.fixes)));

/* ---------------- usage view ---------------- */

function setPage(page: Page) {
  state.page = page;
  document.body.classList.toggle('view-usage', page === 'usage');
  document.body.classList.toggle('view-fixes', page === 'fixes');
  els.usage.hidden = page !== 'usage';
  els.fixes.hidden = page !== 'fixes';
  if (page === 'fixes') renderFixes(els.fixes);
  for (const b of els.views.querySelectorAll<HTMLButtonElement>('[data-view]')) {
    b.classList.toggle('on', b.dataset.view === page);
    b.setAttribute('aria-selected', String(b.dataset.view === page));
  }
  if (page === 'usage') void loadUsage();
  else if (state.view) renderAll();
}

function renderUsageView() {
  if (!state.summaries) return;
  const t0 = performance.now();
  state.report = aggregateUsage(state.summaries, { now: Date.now(), days: 30, windowLimit: state.limit });
  renderUsage(els.usage, state.report, { limit: state.limit, showCacheRead: state.showCacheRead, findingAction: (_f, i) => fixButtonHtml(`x:${i}`, crossFixRequest(i)) });
  els.tlMeta.dataset.usageMs = String(Math.round(performance.now() - t0));
}

let usageLoading: Promise<void> | null = null;
function loadUsage(): Promise<void> {
  if (usageLoading) return usageLoading;
  if (!state.summaries) els.usage.innerHTML = '<div class="u-loading">Scanning ~/.claude/projects… (cached per file after the first run)</div>';
  usageLoading = usageSummaries()
    .then(({ summaries }) => {
      state.summaries = summaries;
      renderUsageView();
    })
    .catch((err) => {
      els.usage.innerHTML = `<div class="u-loading">Could not load usage: ${esc((err as Error).message)}</div>`;
    })
    .finally(() => (usageLoading = null));
  return usageLoading;
}

els.views.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-view]');
  if (b) setPage(b.dataset.view as Page);
});
els.usage.addEventListener('change', (e) => {
  if ((e.target as HTMLElement).id !== 'u-cache') return;
  state.showCacheRead = (e.target as HTMLInputElement).checked;
  renderUsageView();
});
els.usage.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('button, a, input, label')) return;
  const row = t.closest<HTMLElement>('[data-drill]');
  if (!row?.dataset.drill) return;
  const project = row.dataset.drillProject;
  if (project) {
    els.sbFilter.value = project;
    state.sbQuery = project;
  }
  setPage('session');
  void openLocal(row.dataset.drill);
});
let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    const el = els.usage.querySelector<HTMLElement>('#u-chart');
    if (state.page === 'usage' && el && state.report) dailyChart(el, state.report.days, state.showCacheRead);
  }, 120);
});

let sbTimer = 0;
els.sbFilter.addEventListener('input', () => {
  clearTimeout(sbTimer);
  sbTimer = window.setTimeout(() => {
    state.sbQuery = els.sbFilter.value;
    renderLocalList();
  }, 60);
});
els.sbSub.addEventListener('change', () => {
  state.sbSubagents = els.sbSub.checked;
  renderLocalList();
});
els.sbRefresh.addEventListener('click', () =>
  void refreshLocal().then(() => {
    state.summaries = null;
    if (state.page === 'usage') void loadUsage();
    toast('Session list refreshed');
  }),
);
// New sessions appear when you come back to the tab.
let lastFocusRefresh = Date.now();
window.addEventListener('focus', () => {
  if (!hasHelper || Date.now() - lastFocusRefresh < 15_000) return;
  lastFocusRefresh = Date.now();
  void refreshLocal();
  if (state.page === 'usage') void loadUsage();
});

/* ---------------- boot ---------------- */

async function boot() {
  const [sessions, last, limit] = await Promise.all([store.listSessions(), store.getPref<string>('last'), store.getPref<number>('limit')]);
  state.sessions = sessions;
  if (limit && limit >= 1000) state.limit = limit;
  els.limit.value = String(state.limit);
  renderSessionPicker();
  if (hasHelper) {
    document.body.classList.add('has-helper');
    els.sidebar.hidden = false;
    els.views.querySelector<HTMLElement>('[data-view="usage"]')!.hidden = false;
    els.footNote.innerHTML = '<span class="dot"></span>Served by your local helper on 127.0.0.1 · read-only access to ~/.claude/projects';
    await refreshLocal();
  }
  const newest = state.local.find((s) => !s.isSubagent);
  const valid =
    last &&
    (SAMPLES.some((s) => s.id === last) || sessions.some((s) => s.id === last) || (last.startsWith(LOCAL_PREFIX) && state.local.some((s) => LOCAL_PREFIX + s.id === last)));
  await openSession(valid ? last! : newest ? LOCAL_PREFIX + newest.id : SAMPLES[0].id);
  document.body.classList.add('ready');
}

void boot();

// Exposed for the smoke test / debugging.
(window as unknown as { __traceScope: unknown }).__traceScope = { state, select };
