# trace-scope

**See where your Claude Code tokens go, then fix the cause in one click.** Run one command and get every local Claude Code session in a browser tab: a waterfall of each turn and tool call, context growth toward the window limit, loops / errors / oversized results, and a 30-day usage view across all your projects. Click **Fix with Claude Code** on any finding and a new terminal opens in that project with Claude Code and a concrete prompt to fix it.

![Sessions sidebar with a local session open](docs/helper-sessions.png)

It also works as a plain in-browser viewer for any OpenAI, Anthropic or Claude Code transcript (drag and drop, nothing leaves the machine).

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

![Usage view](docs/usage.png)

### Fix with Claude Code

Every session insight and every recurring finding has a **Fix with Claude Code** button. Clicking it shows the exact working directory and the full command, and on confirm the helper opens a **new terminal window** in that project running `claude '<prompt>'`.

![Confirm dialog](docs/fix-dialog.png)

The prompt is a fixed template per finding type, filled only with metadata (tool name, counts, token totals, file paths, and the transcript path so Claude can look things up itself). Transcript text is never pasted into the prompt, so a hostile file or tool output can't inject instructions into it.

| Finding | What Claude is asked to do |
|---|---|
| Repeated identical Bash calls (loop) | find why it kept re-running, fix the cause, add a CLAUDE.md note or a script so it runs once |
| Repeated tool errors | diagnose the failing command in this environment, fix it, note the working invocation in CLAUDE.md |
| Oversized Read (or other) results | add CLAUDE.md guidance to grep/glob first and read with offset/limit; suggest ignore rules for generated/vendored files |
| Context near the window | propose CLAUDE.md trimming, splitting the task, `/compact` and subagents |
| Low cache hit rate | find what changes the prompt prefix between turns; propose trimming, splitting, `/compact`, subagents |

How the terminal is opened:

- **macOS**: `osascript` tells iTerm to open a window if iTerm is running, otherwise Terminal (`do script`).
- **Linux**: the first of `x-terminal-emulator`, `gnome-terminal`, `konsole`, `kitty`, `alacritty`, `wezterm` found on `PATH`.
- **Windows**: `wt` (Windows Terminal) running PowerShell, falling back to `cmd /c start powershell`.

The prompt is written to a private temp file (mode 600) and a generated `sh` / PowerShell launcher reads it into a variable and passes it as a single argument, so no untrusted string is ever interpolated into a shell command line. The project dir is embedded with single-quote quoting, and terminals are spawned with argument arrays, never through a shell. The helper only runs in a directory that is the `cwd` of a discovered session and exists, takes transcript paths from discovery (never from the request), and rebuilds the prompt itself, refusing if it differs from what the page showed. If `claude` isn't on `PATH`, the dialog shows how to install it (`npm install -g @anthropic-ai/claude-code`) instead.

Without the helper (GitHub Pages, a dropped file, a bundled sample), the button becomes **Copy command** and copies `cd '<dir>' && claude '<prompt>'` (PowerShell syntax on Windows). The **Fixes** tab keeps a history of what you launched or copied, in this browser's `localStorage`.

### Security model

- Binds to `127.0.0.1` only. Read-only access to the sessions directory. The only action it can take is opening a terminal for a Fix you confirmed (see above).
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
| `npm test` | Vitest (single fork): parsers for all three formats, detectors, 5,000-step perf budget, plus the helper: discovery on a fixture dir, usage aggregation numbers, prompt templates (no raw content leaks), quoting against a path with spaces, quotes and `$()` (executed through `/bin/sh` with a stub `claude`), token/Origin rejection, and the per-OS terminal command builder |
| `npm run build` | type-check + production build to `dist/` (relative `base`, so it works from any path). `dist/` is committed so `npx github:…` needs no build; rebuild before committing UI changes |
| `npm start` | run the local helper from a checkout (serves `dist/`) |
| `npm run smoke:helper` | puppeteer-core smoke test of the helper against a fixture `CLAUDE_CONFIG_DIR` with `TRACE_SCOPE_FAKE_LAUNCH` (records the terminal command instead of opening one): sessions list, Usage numbers, Fix → confirm → request, Copy command, zero console errors. Needs Chrome. Writes the screenshots in `docs/` |
| `npm run smoke` | optional Playwright smoke test. Runs only if Chrome/Chromium is already installed (`CHROME_PATH`) |
| `npm run gen:samples` | regenerate the bundled sample traces |

## Deploying

`.github/workflows/pages.yml` builds and deploys to GitHub Pages on every push to `main`. **Note:** GitHub Pages needs the repository to be public (or a paid plan). While the repo is private, the deploy job fails and nothing is published.

## License

MIT
