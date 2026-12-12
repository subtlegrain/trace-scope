// Client for the local helper (`npx github:subtlegrain/trace-scope`). When the
// page is served by the helper, it carries a per-run token in a meta tag; every
// other way of opening the app (Pages, a file, vite dev) has no token and the
// app runs fully offline with drag-and-drop.

import type { Usage } from './core/types';
import type { SessionSummary } from './core/usage';

const meta = typeof document !== 'undefined' ? document.querySelector<HTMLMetaElement>('meta[name="trace-scope-token"]') : null;
const token = meta?.content || null;

export const hasHelper = !!token && /^(127\.0\.0\.1|localhost)$/.test(location.hostname);

export interface LocalSession {
  id: string;
  sessionId?: string;
  file: string;
  project: string;
  projectName: string;
  cwd?: string;
  title?: string;
  start?: number;
  end?: number;
  messages: number;
  usage: Usage;
  model?: string;
  size: number;
  mtimeMs: number;
  isSubagent: boolean;
}

export class HelperError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  if (!token) throw new HelperError('No local helper', 0);
  const headers = new Headers(init.headers);
  headers.set('X-Trace-Scope-Token', token);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(init.json);
  }
  const res = await fetch(path, { ...init, body, headers, credentials: 'same-origin', cache: 'no-store' });
  const type = res.headers.get('content-type') ?? '';
  const data = type.startsWith('application/json') ? await res.json() : await res.text();
  if (!res.ok) throw new HelperError((data as { error?: string })?.error ?? `HTTP ${res.status}`, res.status);
  return data as T;
}

export const listSessions = () => api<{ root: string; sessions: LocalSession[] }>('/api/sessions');
export const sessionText = (id: string) => api<string>(`/api/sessions/${encodeURIComponent(id)}`);
export const usageSummaries = () => api<{ root: string; generatedAt: number; summaries: SessionSummary[] }>('/api/usage');
