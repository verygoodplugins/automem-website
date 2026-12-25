import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const root = fileURLToPath(new URL('..', import.meta.url));

// Runs the real scripts/build-pages.mjs with a stub astro command that reports
// the heap limit it was started with.
async function astroHeap(nodeOptions) {
  const cwd = await mkdtemp(join(tmpdir(), 'build-pages-'));
  try {
    await mkdir(join(cwd, 'bin'));
    await mkdir(join(cwd, 'scripts'));
    await cp(join(root, 'wrangler.toml'), join(cwd, 'wrangler.toml'));
    await writeFile(join(cwd, 'scripts/bundle-worker.mjs'), '');
    await writeFile(
      join(cwd, 'bin/astro'),
      `#!/usr/bin/env node
const limit = require('node:v8').getHeapStatistics().heap_size_limit / 2 ** 20;
console.log('astro: ' + JSON.stringify({ limit, nodeOptions: process.env.NODE_OPTIONS }));
// The build fails when Astro writes no pages.
require('node:fs').mkdirSync('dist/client', { recursive: true });
require('node:fs').writeFileSync('dist/client/index.html', '<!DOCTYPE html>');
`,
      { mode: 0o755 },
    );
    const env = { ...process.env, PATH: join(cwd, 'bin') + delimiter + process.env.PATH };
    delete env.NODE_OPTIONS;
    if (nodeOptions) env.NODE_OPTIONS = nodeOptions;
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [join(root, 'scripts/build-pages.mjs')],
      { cwd, env },
    );
    return JSON.parse(stdout.match(/^astro: (.*)$/m)[1]);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

test('the Astro build gets at least a 6 GB heap by default', async () => {
  const { limit } = await astroHeap();
  assert.ok(limit >= 6144, `heap limit was ${limit} MB`);
});

test("the Astro build raises the 4 GB heap that Cloudflare's builder sets", async () => {
  const { limit, nodeOptions } = await astroHeap('--use-openssl-ca --max_old_space_size=4096');
  assert.ok(limit >= 6144, `heap limit was ${limit} MB`);
  assert.match(nodeOptions, /--use-openssl-ca/);
});

test('the Astro build keeps the larger heap that the GitHub workflows set', async () => {
  const { limit } = await astroHeap('--max-old-space-size=8192');
  assert.ok(limit >= 8192, `heap limit was ${limit} MB`);
});
