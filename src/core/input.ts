// Turns raw text (JSON array, JSON object, or JSONL) into a list of records.
// Malformed JSONL lines are skipped and counted, never thrown.

export interface RawInput {
  records: unknown[];
  /** Top-level system prompt (Anthropic / OpenAI request bodies). */
  system?: unknown;
  warnings: string[];
  skipped: number;
}

function unwrap(value: unknown): { records: unknown[]; system?: unknown } | null {
  if (Array.isArray(value)) return { records: value };
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (Array.isArray(o.messages)) return { records: o.messages, system: o.system };
    // A single event / message.
    return { records: [value] };
  }
  return null;
}

export function readInput(text: string): RawInput {
  const trimmed = text.replace(/^﻿/, '').trim();
  const warnings: string[] = [];
  if (!trimmed) return { records: [], warnings: ['Input is empty'], skipped: 0 };

  if (trimmed[0] === '[' || trimmed[0] === '{') {
    try {
      const whole = JSON.parse(trimmed);
      const u = unwrap(whole);
      if (u) return { ...u, warnings, skipped: 0 };
    } catch {
      // Not a single JSON document: fall through to JSONL.
    }
  }

  const records: unknown[] = [];
  let skipped = 0;
  const lines = trimmed.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      records.push(JSON.parse(line));
    } catch {
      skipped++;
      if (skipped <= 20) warnings.push(`Line ${i + 1}: malformed JSON, skipped`);
    }
  }
  if (skipped > 20) warnings.push(`…and ${skipped - 20} more malformed lines`);
  return { records, warnings, skipped };
}
