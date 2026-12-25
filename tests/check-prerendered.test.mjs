import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createBuilder } from 'vite';
import { prerenderMigrations } from '../src/lib/prerender-migrations.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const page = '<!DOCTYPE html><html><body>Docs</body></html>';
const migrationError =
  'Database migrations are required. Apply the deployment migration manifest and retry.';

// Runs the real scripts/build-pages.mjs with a stub astro command that writes
// the given pages, and reports whether the build went on to bundle the worker.
async function build(pages) {
  const cwd = await mkdtemp(join(tmpdir(), 'check-prerendered-'));
  try {
    await mkdir(join(cwd, 'bin'));
    await mkdir(join(cwd, 'scripts'));
    await cp(join(root, 'wrangler.toml'), join(cwd, 'wrangler.toml'));
    await writeFile(
      join(cwd, 'scripts/bundle-worker.mjs'),
      "import { writeFileSync } from 'node:fs'; writeFileSync('bundled', '');",
    );
    await writeFile(
      join(cwd, 'bin/astro'),
      `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
for (const [file, html] of Object.entries(${JSON.stringify(pages)})) {
  fs.mkdirSync(path.dirname('dist/client/' + file), { recursive: true });
  fs.writeFileSync('dist/client/' + file, html);
}
`,
      { mode: 0o755 },
    );
    const error = await promisify(execFile)(
      process.execPath,
      [join(root, 'scripts/build-pages.mjs')],
      { cwd, env: { ...process.env, PATH: join(cwd, 'bin') + delimiter + process.env.PATH } },
    ).then(() => null, (err) => err.stderr);
    const bundled = await access(join(cwd, 'bundled')).then(() => true, () => false);
    return { error, bundled };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

test('the build passes when every static page is a page', async () => {
  const result = await build({ 'index.html': page, 'docs/overview/index.html': page });
  assert.deepEqual(result, { error: null, bundled: true });
});

test('the build fails when a static page holds the pending migrations error', async () => {
  for (const html of [migrationError, page.replace('Docs', migrationError)]) {
    const { error, bundled } = await build({
      'index.html': page,
      'docs/overview/index.html': html,
    });
    assert.match(error, /1 of 2 static pages .*: docs\/overview\/index\.html/);
    assert.equal(bundled, false);
  }
});

test('the build fails on any other error text, an empty page or no pages', async () => {
  assert.match((await build({ 'index.html': 'Internal error' })).error, /1 of 1 static pages/);
  assert.match((await build({ 'index.html': '' })).error, /1 of 1 static pages/);
  assert.match((await build({})).error, /No HTML pages found|ENOENT/);
});

test('only the static page renderer migrates its empty build database', async () => {
  const input = 'virtual:mode';
  const environment = {
    consumer: 'server',
    build: { ssr: true, write: false, rollupOptions: { input } },
  };
  const builder = await createBuilder({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'mode',
        resolveId: (id) => (id === input ? id : null),
        load: (id) => (id === input ? 'export default import.meta.env.EMDASH_MIGRATIONS_MODE' : null),
      },
      prerenderMigrations(),
    ],
    environments: { prerender: environment, ssr: environment },
  });
  const builtCode = async (name) =>
    (await builder.build(builder.environments[name])).output[0].code;

  assert.match(await builtCode('prerender'), /"auto"/);
  // The live worker is built as `ssr` and must keep its own setting.
  assert.doesNotMatch(await builtCode('ssr'), /auto/);

  const config = await readFile(join(root, 'astro.config.mjs'), 'utf8');
  assert.match(config, /plugins: \[tailwindcss\(\), prerenderMigrations\(\)\]/);
});
