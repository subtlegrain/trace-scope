# trace-scope

<!-- Screenshot placeholder: replace with a real capture of the app -->
![trace-scope screenshot](docs/screenshot.png)

**Drop an agent/LLM transcript, see exactly where the tokens and time went.** A waterfall of every turn and tool call, a context-growth chart climbing toward the window limit, loop/error/oversized-result insights, and the most expensive step flagged in red. Everything runs in your browser. Nothing leaves the machine.

## Run it on your own Claude Code sessions

```sh
npx github:subtlegrain/trace-scope
```

This starts a small local helper (Node 22+, zero runtime dependencies) that serves the app on `http://127.0.0.1:4783/` (or a free port), opens your browser, and adds a **Sessions** sidebar with every session in `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR/projects`), newest first and searchable by project. Options: `--port <n>`, `--no-open`.

### Usage view

With the helper running, **Usage** aggregates every local session over the last 30 days:

- tokens per day (input, output, cache read, cache write),
- cost by project and the most expensive sessions, ranked in input-token equivalents (cache read 0.1×, cache write 1.25×, output 5×, the ratios shared by current Claude models; no price table to go stale),
- cache hit rate, average context peak, and how many sessions reached 80% of the window,
- which tools burn the most tokens, and loops / errors that recur across sessions of the same project.

Every row opens its session. Files are summarised in one streaming pass each and cached by mtime + size (in memory and in `~/.cache/trace-scope/summaries.json`; set `TRACE_SCOPE_NO_CACHE=1` to skip the disk cache), so only new or changed sessions are re-read.

### Security model

- Binds to `127.0.0.1` only. Read-only access to the sessions directory.
- A random token is generated on every run and injected into the served page. Every `/api` call must send it in `X-Trace-Scope-Token`.
- `Host` must be the helper's own `127.0.0.1:<port>` (blocks DNS rebinding). A present `Origin` or `Sec-Fetch-Site` must be same-origin; POSTs must carry `Origin`.
- Session content is served only by an id from the discovered list. No request path is ever joined onto the filesystem, and symlinks inside the sessions dir are skipped.
- The page is served with a strict CSP (`script-src 'self'`, `connect-src 'self'`).

Opened any other way (GitHub Pages, `npm run dev`, a file), the app works exactly as before with drag-and-drop, and nothing is sent anywhere.

## Develop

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
| `npm run build` | type-check + production build to `dist/` (relative `base`, so it works from any path). `dist/` is committed so `npx github:…` needs no build; rebuild before committing UI changes |
| `npm start` | run the local helper from a checkout (serves `dist/`) |
| `npm run smoke:helper` | puppeteer-core smoke test of the helper against a fixture `CLAUDE_CONFIG_DIR` (needs Chrome) |
| `npm run smoke` | optional Playwright smoke test. Runs only if Chrome/Chromium is already installed (`CHROME_PATH`) |
| `npm run gen:samples` | regenerate the bundled sample traces |

## Deploying

`.github/workflows/pages.yml` builds and deploys to GitHub Pages on every push to `main`. **Note:** GitHub Pages needs the repository to be public (or a paid plan). While the repo is private, the deploy job fails and nothing is published.

## License

MIT
