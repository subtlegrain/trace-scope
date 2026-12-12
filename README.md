# trace-scope

<!-- Screenshot placeholder: replace with a real capture of the app -->
![trace-scope screenshot](docs/screenshot.png)

**Drop an agent/LLM transcript, see exactly where the tokens and time went.** A waterfall of every turn and tool call, a context-growth chart climbing toward the window limit, loop/error/oversized-result insights, and the most expensive step flagged in red. Everything runs in your browser. Nothing leaves the machine.

```sh
npm install && npm run dev
```

## Supported formats (auto-detected, JSON array or JSONL)

- **OpenAI chat messages**: `tool_calls`, `role: "tool"`, optional `usage` (`prompt_tokens` / `completion_tokens`)
- **Anthropic messages**: `tool_use` / `tool_result` blocks, a bare array or a `{system, messages}` request body, optional `usage`
- **Claude Code session JSONL** (`~/.claude/projects/**.jsonl`): one event per line with `type` / `message` / `timestamp` / `usage`

Three sample traces (one per format, each with a loop or an error) load on open. Dropped files are kept in IndexedDB.

## How it works

1. `src/core/input.ts` reads JSON or JSONL. Malformed lines are skipped and counted, never fatal.
2. `detect.ts` sniffs the format and `parsers.ts` turns each one into a single `Step` type (`types.ts`). The UI only knows about `Step`.
3. `normalize.ts` pairs calls with results, attributes real `usage` (deduplicated per message), falls back to chars/4 (labelled "est."), and derives latencies from timestamps.
4. `detectors.ts` / `aggregate.ts` are pure functions (loops, errors, oversized results, context series, per-tool table), unit-tested with Vitest.
5. The UI is hand-rolled SVG + DOM with no framework or chart library: a virtualised waterfall, the context chart and a detail pane. Keys: `j`/`k`, `p` (jump to pair), `/` (filter).

## Scripts

| | |
|---|---|
| `npm test` | Vitest: fixture tests for all three formats, detectors, malformed input, 5,000-step perf budget (<500 ms) |
| `npm run build` | type-check + production build to `dist/` (relative `base`, so it works from any path) |
| `npm run smoke` | optional Playwright smoke test. Runs only if Chrome/Chromium is already installed (`CHROME_PATH`) |
| `npm run gen:samples` | regenerate the bundled sample traces |

## Deploying

`.github/workflows/pages.yml` builds and deploys to GitHub Pages on every push to `main`. **Note:** GitHub Pages needs the repository to be public (or a paid plan). While the repo is private, the deploy job fails and nothing is published.

## License

MIT
