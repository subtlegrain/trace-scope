import { describe, expect, it } from 'vitest';
import { contextSeries, toolTable, totals, waterfall } from '../src/core/aggregate';
import { runDetectors } from '../src/core/detectors';
import { parseTrace } from '../src/core/normalize';

/** Build a Claude Code style session with exactly `n` steps. */
function bigSession(n: number): string {
  const lines: string[] = [];
  const t0 = Date.parse('2026-12-10T10:00:00Z');
  let i = 0;
  lines.push(JSON.stringify({ type: 'user', message: { role: 'user', content: 'Refactor the whole repo.' }, uuid: 'u0', timestamp: new Date(t0).toISOString() }));
  let steps = 1;
  while (steps < n) {
    const id = `toolu_${i}`;
    const ts = new Date(t0 + i * 1500).toISOString();
    lines.push(JSON.stringify({
      type: 'assistant', uuid: `a${i}`, timestamp: ts,
      message: { id: `msg_${i}`, role: 'assistant', content: [{ type: 'tool_use', id, name: ['Read', 'Bash', 'Grep', 'Edit'][i % 4], input: { file_path: `/repo/src/file_${i % 97}.ts` } }], usage: { input_tokens: 5, cache_read_input_tokens: 1000 + i * 40, cache_creation_input_tokens: 40, output_tokens: 25 } },
    }));
    steps++;
    if (steps >= n) break;
    lines.push(JSON.stringify({
      type: 'user', uuid: `r${i}`, timestamp: new Date(t0 + i * 1500 + 700).toISOString(),
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: `line ${i}\n`.repeat(30), ...(i % 50 === 0 ? { is_error: true } : {}) }] },
    }));
    steps++;
    i++;
  }
  return lines.join('\n');
}

describe('performance', () => {
  it('parses + analyses a 5,000-step trace in under 500 ms', () => {
    const text = bigSession(5000);
    // warm-up JIT on a small input so we measure steady state, as in a browser
    parseTrace(bigSession(50));
    const start = performance.now();
    const t = parseTrace(text, 'big');
    const series = contextSeries(t.steps);
    const tot = totals(t.steps, series);
    runDetectors(t.steps, tot.peakContext);
    toolTable(t.steps);
    waterfall(t.steps, 'time');
    const ms = performance.now() - start;
    expect(t.steps).toHaveLength(5000);
    expect(t.format).toBe('claude-code');
    console.log(`5,000-step trace parsed + analysed in ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(500);
  });
});
