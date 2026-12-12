#!/usr/bin/env node
// trace-scope local helper: serves the app on 127.0.0.1 with your local Claude
// Code sessions. Zero dependencies, Node >= 22.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultCachePath, SummaryCache } from '../server/cache.mjs';
import { createHelper } from '../server/server.mjs';

const HELP = `trace-scope: local viewer for your Claude Code sessions

Usage: npx github:subtlegrain/trace-scope [--port <n>] [--no-open]

  --port <n>   port on 127.0.0.1 (default 4783; a free one is used if taken)
  --no-open    don't open a browser
  -h, --help   show this help

Sessions are read from $CLAUDE_CONFIG_DIR/projects (default ~/.claude/projects).`;

function parseArgs(argv) {
  const o = { port: Number(process.env.TRACE_SCOPE_PORT) || 4783, open: !process.env.TRACE_SCOPE_NO_OPEN };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') o.help = true;
    else if (a === '--no-open') o.open = false;
    else if (a === '--port') o.port = Number(argv[++i]);
    else if (a.startsWith('--port=')) o.port = Number(a.slice(7));
    else {
      console.error(`Unknown argument: ${a}\n\n${HELP}`);
      process.exit(2);
    }
  }
  if (!Number.isInteger(o.port) || o.port < 0 || o.port > 65535) {
    console.error('--port must be an integer between 0 and 65535');
    process.exit(2);
  }
  return o;
}

function openBrowser(url) {
  const cmd =
    process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : ['xdg-open', [url]];
  try {
    const p = spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true });
    p.on('error', () => {});
    p.unref();
  } catch {
    /* no browser available: the URL is printed anyway */
  }
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  console.log(HELP);
  process.exit(0);
}

const distDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!existsSync(join(distDir, 'index.html'))) {
  console.error(`trace-scope: built app not found at ${distDir}. Run \`npm run build\` first.`);
  process.exit(1);
}

const cache = new SummaryCache(process.env, { persistPath: process.env.TRACE_SCOPE_NO_CACHE ? undefined : defaultCachePath() });
const helper = createHelper({ distDir, cache });
const port = await helper.listen(opts.port);
const url = `http://127.0.0.1:${port}/`;
console.log(`trace-scope is running at ${url}`);
console.log(`  sessions: ${helper.root}${existsSync(helper.root) ? '' : ' (not found yet)'}`);
console.log('  read-only, bound to 127.0.0.1. Press Ctrl+C to stop.');
if (opts.open) openBrowser(url);

const stop = () => helper.close().then(() => process.exit(0));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
