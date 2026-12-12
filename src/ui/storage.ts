// Session persistence in IndexedDB via idb-keyval. Every call is wrapped so a
// blocked / unavailable IndexedDB (private mode, file://, quota) never breaks the app.

import { createStore, del, get, set } from 'idb-keyval';

export interface SessionMeta {
  id: string;
  name: string;
  addedAt: number;
  bytes: number;
}

let store: ReturnType<typeof createStore> | null = null;
function db() {
  if (!store) store = createStore('trace-scope', 'kv');
  return store;
}

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    if (typeof indexedDB === 'undefined') return fallback;
    return await fn();
  } catch (err) {
    console.warn('[trace-scope] storage unavailable:', err);
    return fallback;
  }
}

export const listSessions = () => safe(async () => ((await get<SessionMeta[]>('sessions', db())) ?? []), [] as SessionMeta[]);

export const loadSessionText = (id: string) => safe(() => get<string>(`session:${id}`, db()), undefined);

export async function saveSession(name: string, text: string): Promise<SessionMeta | null> {
  const meta: SessionMeta = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, name, addedAt: Date.now(), bytes: text.length };
  return safe(async () => {
    await set(`session:${meta.id}`, text, db());
    const list = (await get<SessionMeta[]>('sessions', db())) ?? [];
    await set('sessions', [meta, ...list].slice(0, 50), db());
    return meta;
  }, null);
}

export async function deleteSession(id: string): Promise<void> {
  await safe(async () => {
    await del(`session:${id}`, db());
    const list = (await get<SessionMeta[]>('sessions', db())) ?? [];
    await set('sessions', list.filter((s) => s.id !== id), db());
  }, undefined);
}

export const getPref = <T>(key: string) => safe(() => get<T>(`pref:${key}`, db()), undefined);
export const setPref = (key: string, value: unknown) => safe(() => set(`pref:${key}`, value, db()), undefined);
